// ============================================================
// SIGAP — Hash semua password plaintext lama sekaligus (OPSIONAL)
// ------------------------------------------------------------
// Tanpa skrip ini, password lama tetap di-upgrade otomatis saat user
// berhasil login (lazy migration di /api/auth/login). Skrip ini untuk
// meng-hash SEMUA sisanya sekaligus, agar tak ada plaintext tersisa.
//
// Default: DRY-RUN (hanya menghitung, tidak mengubah apa pun).
//   node scripts/hash-existing-passwords.mjs
// Terapkan (SETELAH backup database):
//   node scripts/hash-existing-passwords.mjs --apply
//
// Skrip TIDAK PERNAH mencetak nilai password.
// Format hash identik dengan src/lib/password.ts.
// ============================================================

import { readFileSync } from "node:fs";
import { randomBytes, scryptSync } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const APPLY = process.argv.includes("--apply");

function loadEnv(path) {
  try {
    for (const line of readFileSync(path, "utf8").split("\n")) {
      const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
      if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim().replace(/^['"]|['"]$/g, "");
    }
  } catch {}
}
loadEnv(".env.local");

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error("NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY belum diset.");
  process.exit(1);
}

const PREFIX = "$scrypt$";
const N = 16384, R = 8, P = 1, KEYLEN = 64;
function hashPassword(plain) {
  const salt = randomBytes(16);
  const k = scryptSync(plain, salt, KEYLEN, { N, r: R, p: P, maxmem: 64 * 1024 * 1024 });
  return `${PREFIX}${N}$${R}$${P}$${salt.toString("base64")}$${k.toString("base64")}`;
}

const db = createClient(url, key, { auth: { persistSession: false } });
const { data, error } = await db.from("users").select("id, sandi");
if (error) {
  console.error("Gagal membaca users:", error.code);
  process.exit(1);
}

const pending = data.filter((u) => typeof u.sandi === "string" && u.sandi && !u.sandi.startsWith(PREFIX));
const empty = data.filter((u) => !u.sandi).length;
console.log(`Total user: ${data.length} | sudah hash: ${data.length - pending.length - empty} | plaintext: ${pending.length} | kosong: ${empty}`);

if (!APPLY) {
  console.log("DRY-RUN: tidak ada yang diubah. Jalankan dengan --apply setelah backup database.");
  process.exit(0);
}

let ok = 0, fail = 0;
for (const u of pending) {
  const { error: upErr } = await db.from("users").update({ sandi: hashPassword(u.sandi) }).eq("id", u.id);
  if (upErr) fail++; else ok++;
}
console.log(`Selesai. Di-hash: ${ok} | gagal: ${fail}`);
