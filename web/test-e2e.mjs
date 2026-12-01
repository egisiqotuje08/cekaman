// CekAman end-to-end test: daftar (seal) -> cek (yes/no only) -> hapus (forget) -> cek menolak.
const BASE = process.env.CEKAMAN_BASE || "http://127.0.0.1:8791";
const post = async (u, b) => (await fetch(BASE + u, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) })).json();
const get = async (u) => (await fetch(BASE + u)).json();
let fail = 0;
const ok = (cond, name, extra = "") => { console.log((cond ? "PASS" : "FAIL") + " " + name + (extra ? " — " + extra : "")); if (!cond) fail++; };

const hp = "081234567890";
const o = await post("/api/otp", { hp });
ok(o.ok && o.demo_otp, "otp issued");

const d = await post("/api/daftar", { nama: "Budi Santoso", tgl_lahir: "1995-04-12", kota: "Bandung", nama_rekening: "Budi Santoso", hp, kode_otp: o.demo_otp });
ok(d.ok && d.seller_code && d.pin, "daftar seals seller", d.seller_code || JSON.stringify(d));
ok(!JSON.stringify(d).includes("Budi"), "daftar response leaks no raw name");

const c1 = await post("/api/cek", { seller_code: d.seller_code, kota_klaim: "Bandung" });
ok(c1.ok && c1.rekening_cocok === true && c1.usia_18plus === true && c1.kota_cocok === true && c1.hp_terverifikasi === true, "cek all-pass seller", c1.ringkasan);
ok(!JSON.stringify(c1).includes("Budi") && !JSON.stringify(c1).includes("1995"), "cek response leaks no raw identity");

const c2 = await post("/api/cek", { seller_code: d.seller_code, kota_klaim: "Jakarta" });
ok(c2.ok && c2.kota_cocok === false, "cek wrong-city claim fails city item", c2.ringkasan);

const bad = await post("/api/hapus", { seller_code: d.seller_code, pin: "000000" });
ok(bad.ok === false, "forget with wrong PIN rejected");

const h = await post("/api/hapus", { seller_code: d.seller_code, pin: d.pin });
ok(h.ok === true, "forget with correct PIN deletes vault");

const c3 = await post("/api/cek", { seller_code: d.seller_code });
ok(c3.ok === false, "cek after forget is refused");

const s = await get("/api/stats");
ok(s.total_checks >= 2 && s.unique_dids >= 1 && s.credits_consumed >= 2, "stats count checks/DIDs/credits", JSON.stringify(s));

console.log(fail === 0 ? "ALL E2E PASS" : `${fail} FAILURES`);
process.exit(fail === 0 ? 0 : 1);
