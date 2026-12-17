import { NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE, sessionCookieOptions } from "@/lib/session";
import { bumpSessionVersion, checkSameOrigin, getSession } from "@/lib/authz";

// POST /api/auth/logout
// 1. Naikkan session_version user → token lama (termasuk yang mungkin tercuri)
//    tidak lagi diterima oleh endpoint server mana pun.
// 2. Hapus cookie sesi di browser.
export async function POST(req: NextRequest) {
  const csrf = checkSameOrigin(req);
  if (csrf) return csrf;

  const session = await getSession(req);
  if (session) await bumpSessionVersion(session.sub);

  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE, "", { ...sessionCookieOptions(0), maxAge: 0 });
  return res;
}
