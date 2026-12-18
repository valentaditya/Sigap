// ============================================================
// SIGAP — Server-side session (HS256, signed, HttpOnly cookie)
// ------------------------------------------------------------
// Tahap 2 keamanan: sumber kebenaran OTORISASI dipindah dari
// localStorage (bisa dimanipulasi klien) ke cookie HttpOnly yang
// ditandatangani di server. Token tidak dapat dibaca/diubah dari
// JavaScript browser dan diverifikasi di setiap request.
//
// Implementasi memakai Web Crypto (globalThis.crypto.subtle) agar
// berjalan DI DUA runtime sekaligus: Node (route handlers) dan Edge
// (proxy.ts Next 16). Tidak menambah dependency baru.
// ============================================================

export const SESSION_COOKIE = "sigap_session";
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 hari

export type SessionRole = "warga" | "dinas" | "kepala" | "petugas" | "admin";

export interface SessionPayload {
  sub: string; // users.id
  email: string;
  nama: string;
  role: SessionRole;
  wilayah?: string | null;
  /** users.session_version saat token diterbitkan (invalidasi sesi). */
  sv?: number;
  iat: number;
  exp: number;
}

// Rahasia penandatanganan. SESSION_SECRET diutamakan; fallback ke
// SUPABASE_SERVICE_ROLE_KEY agar sesi tetap berfungsi sebelum env baru
// dikonfigurasi. Rahasia TIDAK PERNAH dikirim ke klien.
function getSecret(): string {
  const s = process.env.SESSION_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!s) {
    throw new Error(
      "SESSION_SECRET atau SUPABASE_SERVICE_ROLE_KEY belum dikonfigurasi untuk menandatangani sesi."
    );
  }
  return s;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function b64urlFromBytes(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function b64urlFromString(s: string): string {
  return b64urlFromBytes(encoder.encode(s));
}

function stringFromB64url(s: string): string {
  const pad = s.length % 4 === 0 ? "" : "=".repeat(4 - (s.length % 4));
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/") + pad);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return decoder.decode(bytes);
}

async function hmacSign(data: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(getSecret()),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, encoder.encode(data));
  return b64urlFromBytes(new Uint8Array(sig));
}

function timingSafeEqualStr(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** Buat token sesi bertanda tangan untuk user yang sudah terautentikasi. */
export async function createSessionToken(
  input: Omit<SessionPayload, "iat" | "exp">
): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const payload: SessionPayload = {
    ...input,
    iat: now,
    exp: now + SESSION_TTL_SECONDS,
  };
  const header = b64urlFromString(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const body = b64urlFromString(JSON.stringify(payload));
  const sig = await hmacSign(`${header}.${body}`);
  return `${header}.${body}.${sig}`;
}

/** Verifikasi tanda tangan + kedaluwarsa. Mengembalikan payload atau null. */
export async function verifySessionToken(
  token: string | undefined | null
): Promise<SessionPayload | null> {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [header, body, sig] = parts;
  let expected: string;
  try {
    expected = await hmacSign(`${header}.${body}`);
  } catch {
    return null;
  }
  if (!timingSafeEqualStr(sig, expected)) return null;
  let payload: SessionPayload;
  try {
    payload = JSON.parse(stringFromB64url(body)) as SessionPayload;
  } catch {
    return null;
  }
  const now = Math.floor(Date.now() / 1000);
  if (typeof payload.exp !== "number" || payload.exp < now) return null;
  if (!payload.sub || !payload.role) return null;
  return payload;
}

/** Opsi cookie sesi (HttpOnly, SameSite=Lax, Secure di produksi). */
export function sessionCookieOptions(maxAgeSeconds: number = SESSION_TTL_SECONDS) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: maxAgeSeconds,
  };
}
