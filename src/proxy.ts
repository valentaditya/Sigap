// ============================================================
// SIGAP — Proxy (Next.js 16; dulu bernama "middleware")
// ------------------------------------------------------------
// Pemeriksaan OTORISASI sisi-server yang berjalan SEBELUM halaman &
// endpoint dirender. Ini menghilangkan kepercayaan pada role di
// localStorage: walau klien memalsukan localStorage, proxy menolak
// akses berdasarkan cookie sesi HttpOnly yang ditandatangani.
//
// Sifat: pemeriksaan "optimistic" (verifikasi tanda tangan + peran).
// Pemeriksaan otoritatif terhadap DB (mis. status `aktif`) dilakukan
// di route handler (src/lib/authz.ts).
// ============================================================

import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { SESSION_COOKIE, verifySessionToken } from "./lib/session";
import { AKSES_RUTE } from "./lib/roles";

// API yang hanya boleh diakses admin.
const API_ADMIN_ONLY = ["/api/admin-user", "/api/admin/"];
// API yang minimal butuh sesi login (authz detail diurus route-nya).
const API_AUTH_REQUIRED = ["/api/profile", "/api/change-password"];

function berandaUntuk(role: string | undefined): string {
  switch (role) {
    case "admin":
      return "/dashboard";
    case "petugas":
      return "/petugas";
    case "dinas":
      return "/dinas";
    case "kepala":
      return "/kepala";
    case "warga":
      return "/warga";
    default:
      return "/";
  }
}

export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const token = req.cookies.get(SESSION_COOKIE)?.value;
  const session = await verifySessionToken(token);

  // ---- Proteksi API ----
  if (pathname.startsWith("/api/")) {
    const needsAdmin = API_ADMIN_ONLY.some((p) => pathname.startsWith(p));
    const needsAuth =
      needsAdmin || API_AUTH_REQUIRED.some((p) => pathname.startsWith(p));

    if (needsAuth && !session) {
      return NextResponse.json(
        { code: "UNAUTHENTICATED", error: "Sesi tidak ditemukan atau kedaluwarsa." },
        { status: 401 }
      );
    }
    if (needsAdmin && session?.role !== "admin") {
      return NextResponse.json(
        { code: "FORBIDDEN", error: "Hanya admin yang diizinkan." },
        { status: 403 }
      );
    }
    return NextResponse.next();
  }

  // ---- Proteksi Halaman ----
  const entri = Object.entries(AKSES_RUTE).find(([p]) => pathname.startsWith(p));
  if (!entri) return NextResponse.next(); // rute publik

  if (!session) {
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    url.search = `?next=${encodeURIComponent(pathname)}`;
    return NextResponse.redirect(url);
  }

  const rolesDiizinkan = entri[1] as readonly string[];
  if (!rolesDiizinkan.includes(session.role)) {
    const url = req.nextUrl.clone();
    url.pathname = berandaUntuk(session.role);
    url.search = "";
    return NextResponse.redirect(url);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/dashboard/:path*",
    "/dinas/:path*",
    "/kepala/:path*",
    "/petugas/:path*",
    "/warga/:path*",
    "/profil/:path*",
    "/api/admin-user",
    "/api/admin/:path*",
    "/api/profile",
    "/api/change-password",
  ],
};
