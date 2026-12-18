import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/otp";
import { checkSameOrigin, rowToDbUser, setSessionCookie, toPublicUser } from "@/lib/authz";
import { checkRateLimit } from "@/lib/rateLimit";
import type { SessionRole } from "@/lib/session";

export const dynamic = "force-dynamic";

const DEMO_ACCOUNTS: Record<SessionRole, string> = {
  warga: "budi@gmail.com",
  dinas: "staf.dinas@slemankab.go.id",
  petugas: "surya@petugaslapangan.go.id",
  kepala: "kepala.dinas@slemankab.go.id",
  admin: "admin@sigap.go.id",
};

/**
 * POST /api/auth/demo — Akses cepat akun demo 5 peran untuk evaluasi dosen & juri Techcomfest 2027.
 * Hanya mengizinkan 5 email demo allowlisted; tidak mengekspos kredensial ke klien.
 * Dapat dinonaktifkan pasca-lomba dengan env ENABLE_JUDGE_DEMO=false.
 */
export async function POST(req: NextRequest) {
  if (process.env.ENABLE_JUDGE_DEMO === "false") {
    return NextResponse.json({ error: "Mode demo dinonaktifkan." }, { status: 403 });
  }
  const csrf = checkSameOrigin(req);
  if (csrf) return csrf;
  const limited = checkRateLimit(req, "auth:demo", 20, 60_000);
  if (limited) return limited;

  let role: SessionRole;
  try {
    const body = (await req.json()) as { role?: string };
    const r = String(body.role ?? "").toLowerCase();
    if (r !== "warga" && r !== "petugas" && r !== "dinas" && r !== "kepala" && r !== "admin") {
      return NextResponse.json({ error: "Peran demo tidak valid." }, { status: 400 });
    }
    role = r;
  } catch {
    return NextResponse.json({ error: "Body tidak valid." }, { status: 400 });
  }

  const email = DEMO_ACCOUNTS[role];
  const { data, error } = await getSupabaseAdmin()
    .from("users")
    .select("*")
    .ilike("email", email)
    .maybeSingle();

  if (error || !data) {
    return NextResponse.json({ error: "Akun demo tidak tersedia di basis data." }, { status: 404 });
  }

  const dbUser = rowToDbUser(data as Record<string, unknown>);
  if (!dbUser.aktif) {
    return NextResponse.json({ error: "Akun demo sedang nonaktif." }, { status: 403 });
  }

  const res = NextResponse.json({ success: true, user: toPublicUser(data as Record<string, unknown>) });
  await setSessionCookie(res, dbUser);
  return res;
}
