import { NextRequest, NextResponse } from "next/server";
import { requireFreshRole, setSessionCookie, toPublicUser } from "@/lib/authz";

// GET /api/auth/me — sesi terverifikasi untuk hidrasi klien.
// Pemeriksaan OTORITATIF ke DB (via requireFreshRole):
//   - akun nonaktif / sesi dibatalkan → 401 + cookie dihapus;
//   - bila role/wilayah/nama di DB berubah sejak token terbit, cookie
//     diterbitkan ulang sehingga proxy langsung memakai role terbaru.
export async function GET(req: NextRequest) {
  const gate = await requireFreshRole(req);
  if (!gate.ok) return gate.response;

  const { session, user } = gate;
  const res = NextResponse.json({ ok: true, user: toPublicUser({ ...user }) });

  const stale =
    session.role !== user.role ||
    (session.wilayah ?? null) !== (user.wilayah ?? null) ||
    session.nama !== user.nama ||
    session.email !== user.email;
  if (stale) await setSessionCookie(res, user);

  return res;
}
