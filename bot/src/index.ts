/**
 * CekAman Telegram bot — skeleton (M3 target: live 8–13 Dec 2026).
 *
 * Flow:
 *  Seller: /daftar -> collect minimal data -> OTP verify -> T3 vault store() -> seller-code
 *  Buyer:  /cek <seller-code> -> T3 check() with seller's delegation grant -> yes/no summary
 *  Seller: /hapus -> T3 forget() -> vault deleted, future checks refuse
 *
 * Privacy rules enforced here:
 *  - Identity values are forwarded to the T3 vault and never logged or persisted locally.
 *  - The registration message is deleted from chat right after sealing.
 *  - Only fixed questions exist (no free-form queries); rate limit per buyer DID.
 *
 * T3 integration points (fill at M1–M2, see docs.terminal3.io quickstart):
 *  - T3nClient + authenticate() -> tenantDid (did:t3n:...)
 *  - TenantClient.contracts.register() -> contract_id (record in README)
 *  - invoke(contract_id, "store" | "check" | "forget", ...) with delegation grant
 */

import { Bot } from "grammy";

const token = process.env.TELEGRAM_BOT_TOKEN;
if (!token) throw new Error("TELEGRAM_BOT_TOKEN missing");

const bot = new Bot(token);

// In-memory only: seller-code -> seller DID hash + pass count mirror for the dashboard.
// No identity data is ever stored here.
const sellers = new Map<string, { didHash: string; passed: number; checks: number }>();

bot.command("start", (ctx) =>
  ctx.reply(
    "CekAman — cek penjual sebelum transfer, tanpa melihat KTP-nya.\n\n" +
      "Penjual: /daftar untuk menyegel data sekali.\n" +
      "Pembeli: /cek <seller-code> untuk jawaban ya/tidak.",
  ),
);

bot.command("daftar", async (ctx) => {
  // TODO(M3): multi-step form (name, birth year, city, bank holder name, phone)
  // -> OTP via T3 otpRequest/otpVerify -> invoke store() -> delete message -> issue seller-code.
  await ctx.reply("Pendaftaran penjual segera dibuka. Data Anda disegel ke vault Terminal 3 — bahkan kami tidak bisa membacanya.");
});

bot.command("cek", async (ctx) => {
  const code = ctx.match?.trim();
  if (!code) return ctx.reply("Format: /cek <seller-code>");
  const seller = sellers.get(code);
  if (!seller) return ctx.reply("Seller-code tidak ditemukan atau penjual sudah menghapus datanya.");
  // TODO(M3): invoke T3 check() with the seller's delegation grant; render per-item ✅/❌.
  seller.checks += 1;
  await ctx.reply(`Mengecek penjual ${code}… (integrasi T3 menyusul di M2–M3)`);
});

bot.command("hapus", async (ctx) => {
  // TODO(M3): verify seller identity -> invoke forget() -> remove seller-code.
  await ctx.reply("Penghapusan data: vault Anda akan dihapus permanen dari Terminal 3.");
});

bot.start();
