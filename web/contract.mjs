// CekAman "enclave" contract — local stand-in for the Terminal 3 TEE contract.
//
// The production contract is Rust/WASM (tee-contract/src/logic.rs) running inside
// Terminal 3's TEE: it is the ONLY code that ever reads sealed seller data, and it
// only ever returns booleans. This module mirrors that contract's logic and trust
// boundary locally so the product is fully testable before the T3 API key is active:
//  - seller records are stored ONLY as AES-256-GCM ciphertext (vault file),
//  - the decryption key lives in this module's key file (mode 600), never in the API layer,
//  - check() decrypts inside this module, compares, and returns booleans only.
// When T3N_API_KEY is set, server.mjs swaps this for the real T3 SDK adapter
// (t3-adapter.mjs) which invokes the registered TEE contract instead.
import { createCipheriv, createDecipheriv, createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";

const KEY_PATH = process.env.CEKAMAN_ENCLAVE_KEY_PATH || new URL("./.enclave-key", import.meta.url).pathname;
const VAULT_PATH = process.env.CEKAMAN_VAULT_PATH || new URL("./vault.json", import.meta.url).pathname;

function loadKey() {
  if (existsSync(KEY_PATH)) return Buffer.from(readFileSync(KEY_PATH, "utf8").trim(), "hex");
  const key = randomBytes(32);
  mkdirSync(dirname(KEY_PATH), { recursive: true });
  writeFileSync(KEY_PATH, key.toString("hex"), { mode: 0o600 });
  return key;
}
const KEY = loadKey();

function loadVault() {
  if (!existsSync(VAULT_PATH)) return { sellers: {}, stats: { totalChecks: 0, dids: {}, credits: 0 } };
  return JSON.parse(readFileSync(VAULT_PATH, "utf8"));
}
function saveVault(v) {
  mkdirSync(dirname(VAULT_PATH), { recursive: true });
  writeFileSync(VAULT_PATH, JSON.stringify(v, null, 2), { mode: 0o600 });
}

const norm = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9 ]/g, "").replace(/\s+/g, " ").trim();
const sha = (s) => createHash("sha256").update(String(s)).digest("hex");

function seal(record) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", KEY, iv);
  const ct = Buffer.concat([cipher.update(JSON.stringify(record), "utf8"), cipher.final()]);
  return { iv: iv.toString("hex"), tag: cipher.getAuthTag().toString("hex"), ct: ct.toString("hex") };
}
function unseal(blob) {
  const decipher = createDecipheriv("aes-256-gcm", KEY, Buffer.from(blob.iv, "hex"));
  decipher.setAuthTag(Buffer.from(blob.tag, "hex"));
  return JSON.parse(Buffer.concat([decipher.update(Buffer.from(blob.ct, "hex")), decipher.final()]).toString("utf8"));
}

function ageYears(dobISO, now = new Date()) {
  const dob = new Date(dobISO);
  if (isNaN(dob)) return -1;
  let age = now.getFullYear() - dob.getFullYear();
  const m = now.getMonth() - dob.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < dob.getDate())) age--;
  return age;
}

// store(): seller-only. Mirrors tee-contract store().
export function store({ nama, tgl_lahir, kota, nama_rekening, hp, hp_verified }) {
  const v = loadVault();
  const code = "CK-" + randomBytes(4).toString("hex").toUpperCase();
  const pin = String(Math.floor(100000 + Math.random() * 900000));
  const did = "did:t3n:local:" + sha(code + hp).slice(0, 24);
  v.sellers[code] = {
    did,
    pin_hash: sha(pin),
    sealed: seal({ nama, tgl_lahir, kota, nama_rekening, hp_hash: sha(hp), hp_verified: !!hp_verified }),
    checks_passed: 0,
    checks_total: 0,
    created_at: new Date().toISOString(),
  };
  v.stats.dids[did] = 1;
  saveVault(v);
  return { seller_code: code, pin, did };
}

// check(): callable by buyers under the seller's delegation grant (grant = active record).
// Returns booleans only — never raw values. Mirrors tee-contract check().
export function check({ seller_code, kota_klaim, buyer_did }) {
  const v = loadVault();
  const s = v.sellers[seller_code];
  if (!s) return { ok: false, error: "seller_code tidak ditemukan atau sudah dihapus" };
  const r = unseal(s.sealed);
  const rekening_cocok = norm(r.nama_rekening) === norm(r.nama);
  const usia_18plus = ageYears(r.tgl_lahir) >= 18;
  const kota_cocok = kota_klaim ? norm(r.kota) === norm(kota_klaim) : null;
  const hp_terverifikasi = !!r.hp_verified;
  const items = [rekening_cocok, usia_18plus, hp_terverifikasi, ...(kota_cocok === null ? [] : [kota_cocok])];
  const lolos = items.filter(Boolean).length;
  s.checks_total += 1;
  if (lolos === items.length) s.checks_passed += 1;
  v.stats.totalChecks += 1;
  v.stats.credits += 1; // 1 T3 credit per check (testnet accounting until real key)
  if (buyer_did) v.stats.dids[buyer_did] = 1;
  saveVault(v);
  return {
    ok: true,
    rekening_cocok,
    usia_18plus,
    kota_cocok,
    hp_terverifikasi,
    ringkasan: `${lolos} dari ${items.length} cek lolos`,
    reputasi: { cek_lolos_total: s.checks_passed, cek_total: s.checks_total },
  };
}

// forget(): seller-only deletion. Mirrors tee-contract forget().
export function forget({ seller_code, pin }) {
  const v = loadVault();
  const s = v.sellers[seller_code];
  if (!s) return { ok: false, error: "seller_code tidak ditemukan" };
  const given = Buffer.from(sha(pin || ""), "hex");
  const want = Buffer.from(s.pin_hash, "hex");
  if (given.length !== want.length || !timingSafeEqual(given, want)) return { ok: false, error: "PIN salah" };
  delete v.sellers[seller_code];
  saveVault(v);
  return { ok: true };
}

export function stats() {
  const v = loadVault();
  return {
    total_checks: v.stats.totalChecks,
    unique_dids: Object.keys(v.stats.dids).length,
    credits_consumed: v.stats.credits,
    sellers_registered: Object.keys(v.sellers).length,
    mode: process.env.T3N_API_KEY ? "terminal3-testnet" : "local-enclave (pre-key)",
  };
}
