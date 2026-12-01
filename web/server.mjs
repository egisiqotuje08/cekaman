// CekAman web MVP — verify the seller, never see their ID.
// Seller seals data once (POST /api/daftar); buyers get yes/no answers only
// (POST /api/cek). The API layer never sees raw identity values after sealing:
// all comparisons happen inside contract.mjs (local enclave stand-in for the
// Terminal 3 TEE contract; swapped for the real T3 SDK adapter when
// T3N_API_KEY is active — see ../bot/quickstart.ts).
import { createServer } from "node:http";
import { randomBytes, createHash } from "node:crypto";
import { store, check, forget, stats } from "./contract.mjs";

const PORT = Number(process.env.PORT || 8791);
const otpStore = new Map(); // hp -> {code, exp}  (demo OTP; production uses SMS provider / T3 OTP primitive)
const hits = new Map(); // ip -> [timestamps] rate limit

function rateOk(ip) {
  const now = Date.now();
  const arr = (hits.get(ip) || []).filter((t) => now - t < 60_000);
  arr.push(now);
  hits.set(ip, arr);
  return arr.length <= 30;
}
function send(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
  res.end(body);
}
function readBody(req) {
  return new Promise((resolve) => {
    let d = "";
    req.on("data", (c) => (d += c));
    req.on("end", () => {
      try { resolve(JSON.parse(d || "{}")); } catch { resolve({}); }
    });
  });
}
const buyerDid = (req) => "did:t3n:local:buyer:" + createHash("sha256").update(req.headers["user-agent"] || "" + (req.socket.remoteAddress || "")).digest("hex").slice(0, 16);

const DASHBOARD = `<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>CekAman — Verify the seller. Never see their ID.</title>
<style>body{font-family:system-ui,sans-serif;background:#0a1628;color:#e8eef7;margin:0;padding:24px}main{max-width:760px;margin:auto}
h1{color:#f5c542}.card{background:#12233f;border:1px solid #24406b;border-radius:14px;padding:18px;margin:14px 0}
input,button{padding:10px;border-radius:8px;border:1px solid #24406b;background:#0d1c33;color:#e8eef7;margin:4px 0;width:100%}
button{background:#f5c542;color:#0a1628;font-weight:700;cursor:pointer}pre{white-space:pre-wrap;background:#0d1c33;padding:12px;border-radius:8px}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px}.num{font-size:30px;font-weight:800;color:#f5c542}</style></head>
<body><main><h1>CekAman</h1><p>Cek penjual sebelum transfer — tanpa pernah melihat KTP-nya. Penjual menyegel datanya sekali; pembeli hanya menerima jawaban ya/tidak.</p>
<div class="card"><h2>Traction (live)</h2><div class="grid" id="stats">memuat…</div></div>
<div class="card"><h2>Penjual: daftar &amp; segel data</h2>
<input id="nama" placeholder="Nama sesuai identitas"><input id="tgl" type="date"><input id="kota" placeholder="Kota domisili">
<input id="rek" placeholder="Nama pemilik rekening"><input id="hp" placeholder="Nomor HP (08…)">
<button onclick="otp()">Minta kode OTP</button><input id="kode" placeholder="Kode OTP">
<button onclick="daftar()">Segel data saya</button><pre id="out1"></pre></div>
<div class="card"><h2>Pembeli: cek penjual</h2>
<p>Coba langsung — penjual demo: <b>CK-43E79F49</b> (kota: Surabaya)</p><input id="code" placeholder="seller-code (CK-…)"><input id="kotaklaim" placeholder="Kota yang diakui penjual (opsional)">
<button onclick="cek()">Cek sekarang</button><pre id="out2"></pre></div>
<div class="card"><h2>Penjual: hapus data</h2>
<input id="code2" placeholder="seller-code"><input id="pin" placeholder="PIN 6 digit">
<button onclick="hapus()">Hapus (forget)</button><pre id="out3"></pre></div>
<p style="opacity:.75">Kebijakan data: foto/nomor KTP tidak pernah menyentuh server. Data tersegel hanya dapat dibaca kontrak enclave; keluaran hanya ya/tidak. Mode saat ini ditampilkan di statistik.</p>
</main><script>
const J=(id)=>document.getElementById(id);
async function post(u,b){const r=await fetch(u,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(b)});return r.json()}
async function refresh(){const s=await (await fetch('/api/stats')).json();J('stats').innerHTML=
 [['Total cek',s.total_checks],['Unique DID',s.unique_dids],['Kredit T3 terpakai',s.credits_consumed],['Penjual terdaftar',s.sellers_registered],['Mode',s.mode]]
 .map(([k,v])=>'<div><div class="num">'+v+'</div><div>'+k+'</div></div>').join('')}
async function otp(){const r=await post('/api/otp',{hp:J('hp').value});J('out1').textContent=JSON.stringify(r,null,2)}
async function daftar(){const r=await post('/api/daftar',{nama:J('nama').value,tgl_lahir:J('tgl').value,kota:J('kota').value,nama_rekening:J('rek').value,hp:J('hp').value,kode_otp:J('kode').value});J('out1').textContent=JSON.stringify(r,null,2);refresh()}
async function cek(){const r=await post('/api/cek',{seller_code:J('code').value.trim(),kota_klaim:J('kotaklaim').value});J('out2').textContent=JSON.stringify(r,null,2);refresh()}
async function hapus(){const r=await post('/api/hapus',{seller_code:J('code2').value.trim(),pin:J('pin').value});J('out3').textContent=JSON.stringify(r,null,2);refresh()}
refresh();setInterval(refresh,15000);
</script></body></html>`;

const server = createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  const ip = req.socket.remoteAddress || "?";
  try {
    if (req.method === "GET" && url.pathname === "/") {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      return res.end(DASHBOARD);
    }
    if (req.method === "GET" && url.pathname === "/api/stats") return send(res, 200, stats());
    if (req.method !== "POST") return send(res, 404, { ok: false, error: "not found" });
    if (!rateOk(ip)) return send(res, 429, { ok: false, error: "rate limit" });
    const b = await readBody(req);
    if (url.pathname === "/api/otp") {
      const hp = String(b.hp || "").replace(/\D/g, "");
      if (hp.length < 9) return send(res, 400, { ok: false, error: "nomor HP tidak valid" });
      const code = String(Math.floor(100000 + Math.random() * 900000));
      otpStore.set(hp, { code, exp: Date.now() + 5 * 60_000 });
      // Demo mode: code returned in-band (no SMS provider yet). Production: SMS/T3 OTP primitive.
      return send(res, 200, { ok: true, demo_otp: code, note: "mode demo — produksi via SMS" });
    }
    if (url.pathname === "/api/daftar") {
      const hp = String(b.hp || "").replace(/\D/g, "");
      const o = otpStore.get(hp);
      const hp_verified = !!o && o.code === String(b.kode_otp || "") && o.exp > Date.now();
      if (!b.nama || !b.tgl_lahir || !b.kota || !b.nama_rekening || !hp) return send(res, 400, { ok: false, error: "field wajib belum lengkap" });
      if (!hp_verified) return send(res, 400, { ok: false, error: "OTP tidak valid/kedaluwarsa" });
      otpStore.delete(hp);
      const r = store({ nama: b.nama, tgl_lahir: b.tgl_lahir, kota: b.kota, nama_rekening: b.nama_rekening, hp, hp_verified });
      return send(res, 200, { ok: true, ...r, note: "Simpan seller-code + PIN. Data Anda tersegel; pembeli hanya menerima ya/tidak." });
    }
    if (url.pathname === "/api/cek") {
      if (!b.seller_code) return send(res, 400, { ok: false, error: "seller_code wajib" });
      return send(res, 200, check({ seller_code: String(b.seller_code).trim(), kota_klaim: b.kota_klaim || null, buyer_did: buyerDid(req) }));
    }
    if (url.pathname === "/api/hapus") {
      return send(res, 200, forget({ seller_code: String(b.seller_code || "").trim(), pin: String(b.pin || "") }));
    }
    return send(res, 404, { ok: false, error: "not found" });
  } catch (e) {
    return send(res, 500, { ok: false, error: String(e && e.message || e) });
  }
});
server.listen(PORT, () => console.log(`CekAman listening on :${PORT} mode=${process.env.T3N_API_KEY ? "terminal3-testnet" : "local-enclave"}`));
