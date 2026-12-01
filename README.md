# CekAman — Verify the seller. Never see their ID.

**Cek penjual sebelum transfer — tanpa pernah melihat KTP-nya.**

CekAman is a free Telegram bot that lets online buyers verify a seller's claims —
bank-account name matches ID, age ≥ 18, city matches, phone OTP-verified —
without ever seeing the seller's identity data. Sellers seal their data once into a
Terminal 3 TEE vault; buyers receive only yes/no answers computed inside the enclave.

Built for the **Terminal 3 Build+Scale Agent Micro Grant** (DoraHacks, closes
24 Dec 2026, 15:59 UTC). Judging is 80% traction + 20% visibility, so CekAman is a
free public tool: no signup, no wallet, pick a seller code, get yes/no answers.

## How it works

```
Seller (Telegram) ── /daftar + OTP ──► Bot (Node/TS, @terminal3/t3n-sdk)
                                          │ invoke store()
                                          ▼
                                    T3 vault (TEE, map z:<tid>:seller-vault)
Buyer (Telegram) ── /cek <code> ──► Bot ── invoke check() + delegation grant ──► ✅/❌ per item
Public dashboard ── total checks · unique DIDs · T3 credits consumed · daily chart
```

## Checks (all yes/no — raw values never leave the enclave)

1. Bank-account holder name = sealed ID name?
2. Age ≥ 18?
3. City of domicile = seller's claimed city?
4. OTP-verified phone = registered phone?
5. How many previous checks has this seller passed? (reputation count, no identity)

## Why Terminal 3

The product is impossible without TEE execution: the comparison runs inside the
enclave and only a boolean leaves it. Primitives used: TEE contract (Rust/WASM,
`store`/`check`/`forget`), `did:t3n` identities, Member Delegation grants
(revocable by the seller via `/hapus`), maps storage, OTP verification.
Our server stores **no identity data** — only DID hashes, check counts, yes/no results.

## Data policy

- ID photos/numbers never touch our server. v1 collects name, date of birth, city,
  bank-account holder name, phone — forwarded to the vault, then the chat message is deleted.
- Sellers can delete everything at any time (`/hapus` → `forget`).
- No free-form queries (anti-doxxing), no full names in output, rate-limited per DID.

## Status (1 Dec 2026)

- **Web MVP live (local enclave mode):** `web/server.mjs` — seller registration with
  OTP, yes/no checks, forget, public traction dashboard. End-to-end test
  `web/test-e2e.mjs`: **10/10 PASS** (seal → check → wrong-city fail → forget →
  post-forget refusal → stats). Until the T3 API key is active, `web/contract.mjs`
  mirrors the TEE contract's trust boundary locally (AES-256-GCM sealed vault,
  booleans only); the API layer never returns raw identity values.
- **TEE contract:** `tee-contract/` — Rust logic, `cargo test` **6/6 PASS**,
  `cargo build --target wasm32-wasip2 --release` produces `cekaman_vault.wasm`
  (14,556 bytes, sha256 `e90f9f1994496fa8f81b518e384526a7bb57826f0af6977b191c8738a08bfa44`).
  WIT guest bindings + testnet registration follow the official
  agent-vault-starter pattern once the T3 key is claimed.
- **SDK:** `@terminal3/t3n-sdk` installed; `bot/quickstart.ts` follows the official
  quickstart verbatim and typechecks clean. Run it with `T3N_API_KEY` set to print
  `Connected as: did:t3n:…`.
- **Next:** T3 claim (browser) → quickstart live → register contract on testnet →
  public deploy → traction push → BUIDL submit (target 22 Dec 2026).

Run the MVP: `node web/server.mjs` (port 8791), test: `node web/test-e2e.mjs`.

## License

MIT
