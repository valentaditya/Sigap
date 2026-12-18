// ============================================================
// SIGAP — Authorization helpers untuk Route Handlers (Node runtime)
// ------------------------------------------------------------
// "Data Access Layer": pemeriksaan OTORITATIF (proxy.ts hanya
// optimistic). Endpoint sensitif memakai requireFreshRole(), yang:
//   1. memverifikasi cookie sesi bertanda tangan,
//   2. memuat user dari DB (role, wilayah, aktif, session_version),
//   3. menolak akun nonaktif / sesi yang sudah dibatalkan,
//   4. memakai ROLE DARI DB (perubahan role berlaku seketika),
//   5. memblokir request lintas situs (CSRF) untuk metode yang mengubah data.
// Role dari body/localStorage/header klien TIDAK PERNAH dipercaya.
// ============================================================

import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/otp";
import {
  SESSION_COOKIE,
  createSessionToken,
  sessionCookieOptions,
  verifySessionToken,
  type SessionPayload,
  type SessionRole,
} from "@/lib/session";

/** Ambil & verifikasi sesi dari cookie request (tanpa cek DB). */
export async function getSession(req: NextRequest): Promise<SessionPayload | null> {
  const token = req.cookies.get(SESSION_COOKIE)?.value;
  return verifySessionToken(token);
}

export type AuthzResult =
  | { ok: true; session: SessionPayload }
  | { ok: false; response: NextResponse };

function deny(status: number, code: string, error: string): NextResponse {
  return NextResponse.json({ code, error }, { status });
}

function denyAndClear(code: string, error: string): NextResponse {
  const res = deny(401, code, error);
  res.cookies.set(SESSION_COOKIE, "", { ...sessionCookieOptions(0), maxAge: 0 });
  return res;
}

// ---------------- CSRF ----------------
const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * Tolak request yang mengubah data bila berasal dari situs lain.
 * Browser selalu mengirim Origin / Sec-Fetch-Site pada fetch POST/PATCH/DELETE;
 * request tanpa header itu (mis. server-to-server) tidak membawa cookie korban.
 */
export function checkSameOrigin(req: NextRequest): NextResponse | null {
  if (SAFE_METHODS.has(req.method.toUpperCase())) return null;

  const site = req.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") {
    return deny(403, "CSRF_BLOCKED", "Permintaan lintas situs ditolak.");
  }

  const origin = req.headers.get("origin");
  if (origin) {
    const host = req.headers.get("x-forwarded-host") || req.headers.get("host");
    let originHost = "";
    try {
      originHost = new URL(origin).host;
    } catch {
      return deny(403, "CSRF_BLOCKED", "Origin tidak valid.");
    }
    if (!host || originHost !== host) {
      return deny(403, "CSRF_BLOCKED", "Permintaan lintas situs ditolak.");
    }
  }
  return null;
}

// ---------------- Sesi dasar (token saja) ----------------
/** Wajib login (verifikasi token + CSRF). Tanpa cek DB. */
export async function requireSession(req: NextRequest): Promise<AuthzResult> {
  const csrf = checkSameOrigin(req);
  if (csrf) return { ok: false, response: csrf };
  const session = await getSession(req);
  if (!session) {
    return {
      ok: false,
      response: deny(401, "UNAUTHENTICATED", "Sesi tidak ditemukan atau sudah kedaluwarsa."),
    };
  }
  return { ok: true, session };
}

/** Wajib login DAN peran dari TOKEN termasuk `roles`. (Lebih baik pakai requireFreshRole.) */
export async function requireRole(req: NextRequest, roles: SessionRole[]): Promise<AuthzResult> {
  const base = await requireSession(req);
  if (!base.ok) return base;
  if (!roles.includes(base.session.role)) {
    return { ok: false, response: deny(403, "FORBIDDEN", "Anda tidak memiliki kewenangan untuk tindakan ini.") };
  }
  return base;
}

// ---------------- User dari DB ----------------
export interface DbUser {
  id: string;
  nama: string;
  email: string;
  role: SessionRole;
  wilayah: string | null;
  telepon: string | null;
  alamat: string | null;
  foto: string | null;
  aktif: boolean;
  created_at?: string | null;
  session_version: number;
}

type RawUserRow = Record<string, unknown>;

// shortcut: sebelum migrasi db/20261218_add_role_kepala.sql dijalankan pada constraint users_role_check,
// akun kepala.dinas@* dipetakan sebagai role "kepala" (read-only); hapus fallback ini setelah migrasi diterapkan.
function resolveEffectiveRole(row: RawUserRow): SessionRole {
  const raw = (row.role as SessionRole) ?? "warga";
  const email = String(row.email ?? "").toLowerCase();
  if (raw === "dinas" && email.startsWith("kepala.dinas@")) return "kepala";
  return raw;
}

/** Bentuk aman user untuk dikirim ke klien (tanpa sandi & session_version). */
export function toPublicUser(row: RawUserRow) {
  const { sandi: _sandi, session_version: _sv, ...rest } = row;
  void _sandi;
  void _sv;
  return { ...rest, role: resolveEffectiveRole(row) };
}

function toDbUser(row: RawUserRow): DbUser {
  return {
    id: String(row.id),
    nama: String(row.nama ?? ""),
    email: String(row.email ?? ""),
    role: resolveEffectiveRole(row),
    wilayah: (row.wilayah as string | null) ?? null,
    telepon: (row.telepon as string | null) ?? null,
    alamat: (row.alamat as string | null) ?? null,
    foto: (row.foto as string | null) ?? null,
    aktif: row.aktif !== false,
    created_at: (row.created_at as string | null) ?? null,
    // Kolom opsional: bila migration belum dijalankan, anggap 0.
    session_version: typeof row.session_version === "number" ? row.session_version : 0,
  };
}

/** Muat user dari DB (service role). Null bila tidak ada. */
export async function loadDbUser(userId: string): Promise<DbUser | null> {
  const { data, error } = await getSupabaseAdmin()
    .from("users")
    .select("*")
    .eq("id", userId)
    .maybeSingle();
  if (error || !data) return null;
  return toDbUser(data as RawUserRow);
}

export type FreshResult =
  | { ok: true; session: SessionPayload; user: DbUser }
  | { ok: false; response: NextResponse };

/**
 * Pemeriksaan otoritatif: token sah + user aktif di DB + session_version cocok
 * + (opsional) role DB termasuk `roles`. Juga menegakkan CSRF.
 */
export async function requireFreshRole(
  req: NextRequest,
  roles?: SessionRole[]
): Promise<FreshResult> {
  const base = await requireSession(req);
  if (!base.ok) return base;

  let user: DbUser | null;
  try {
    user = await loadDbUser(base.session.sub);
  } catch {
    return { ok: false, response: deny(503, "AUTH_UNAVAILABLE", "Tidak dapat memverifikasi sesi saat ini.") };
  }
  if (!user || !user.aktif) {
    return { ok: false, response: denyAndClear("INVALIDATED", "Akun tidak aktif atau tidak ditemukan.") };
  }
  if ((base.session.sv ?? 0) !== user.session_version) {
    return { ok: false, response: denyAndClear("INVALIDATED", "Sesi sudah dibatalkan. Silakan masuk kembali.") };
  }
  if (roles && !roles.includes(user.role)) {
    return { ok: false, response: deny(403, "FORBIDDEN", "Anda tidak memiliki kewenangan untuk tindakan ini.") };
  }
  return { ok: true, session: base.session, user };
}

/**
 * Untuk endpoint yang boleh diakses tamu: kembalikan user DB bila sesi sah,
 * atau null bila tidak login / sesi tidak berlaku (tidak menolak request).
 */
export async function getFreshUserOptional(req: NextRequest): Promise<DbUser | null> {
  const session = await getSession(req);
  if (!session) return null;
  try {
    const user = await loadDbUser(session.sub);
    if (!user || !user.aktif) return null;
    if ((session.sv ?? 0) !== user.session_version) return null;
    return user;
  } catch {
    return null;
  }
}

/** Naikkan session_version → semua sesi user tsb batal. Aman bila kolom belum ada. */
export async function bumpSessionVersion(userId: string): Promise<number | null> {
  try {
    const db = getSupabaseAdmin();
    const { data, error } = await db.from("users").select("*").eq("id", userId).maybeSingle();
    if (error || !data || typeof (data as RawUserRow).session_version !== "number") return null;
    const next = ((data as RawUserRow).session_version as number) + 1;
    const { error: upErr } = await db.from("users").update({ session_version: next }).eq("id", userId);
    return upErr ? null : next;
  } catch {
    return null;
  }
}

/** Terbitkan cookie sesi untuk user DB pada response. */
export async function setSessionCookie(res: NextResponse, user: DbUser): Promise<void> {
  const token = await createSessionToken({
    sub: user.id,
    email: user.email,
    nama: user.nama,
    role: user.role,
    wilayah: user.wilayah ?? null,
    sv: user.session_version,
  });
  res.cookies.set(SESSION_COOKIE, token, sessionCookieOptions());
}

/** Ubah baris users mentah menjadi DbUser (untuk route auth yang sudah memuat baris). */
export function rowToDbUser(row: RawUserRow): DbUser {
  return toDbUser(row);
}
