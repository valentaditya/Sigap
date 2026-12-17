// ============================================================
// SIGAP — Password hashing (server only)
// ------------------------------------------------------------
// Memakai scrypt bawaan Node (tanpa dependency baru).
// Format tersimpan: $scrypt$N$r$p$<salt-base64>$<hash-base64>
//
// Kompatibel mundur: password lama yang masih plaintext tetap bisa
// login; saat login berhasil, nilainya langsung di-upgrade ke hash
// (lazy migration). Nilai password tidak pernah di-log.
// ============================================================

import { randomBytes, scrypt as scryptCb, timingSafeEqual, type ScryptOptions } from "crypto";

const PREFIX = "$scrypt$";
const N = 16384;
const R = 8;
const P = 1;
const KEYLEN = 64;

function scrypt(password: string, salt: Buffer, keylen: number, opts: ScryptOptions): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scryptCb(password, salt, keylen, opts, (err, key) => (err ? reject(err) : resolve(key)));
  });
}

export function isHashed(stored: string | null | undefined): boolean {
  return typeof stored === "string" && stored.startsWith(PREFIX);
}

export async function hashPassword(plain: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scrypt(plain, salt, KEYLEN, { N, r: R, p: P, maxmem: 64 * 1024 * 1024 });
  return `${PREFIX}${N}$${R}$${P}$${salt.toString("base64")}$${key.toString("base64")}`;
}

export interface VerifyResult {
  ok: boolean;
  /** true bila tersimpan sebagai plaintext lama dan perlu di-upgrade ke hash. */
  needsRehash: boolean;
}

export async function verifyPassword(
  plain: string,
  stored: string | null | undefined
): Promise<VerifyResult> {
  if (!stored || typeof plain !== "string") return { ok: false, needsRehash: false };

  if (isHashed(stored)) {
    const parts = stored.slice(PREFIX.length).split("$");
    if (parts.length !== 5) return { ok: false, needsRehash: false };
    const [n, r, p, saltB64, hashB64] = parts;
    const expected = Buffer.from(hashB64, "base64");
    let actual: Buffer;
    try {
      actual = await scrypt(plain, Buffer.from(saltB64, "base64"), expected.length, {
        N: Number(n),
        r: Number(r),
        p: Number(p),
        maxmem: 64 * 1024 * 1024,
      });
    } catch {
      return { ok: false, needsRehash: false };
    }
    const ok = actual.length === expected.length && timingSafeEqual(actual, expected);
    return { ok, needsRehash: false };
  }

  // Legacy plaintext: bandingkan constant-time.
  const a = Buffer.from(plain);
  const b = Buffer.from(stored);
  const ok = a.length === b.length && timingSafeEqual(a, b);
  return { ok, needsRehash: ok };
}
