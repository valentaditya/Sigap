import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/otp";
import { requireFreshRole, toPublicUser } from "@/lib/authz";

export const dynamic = "force-dynamic";

// GET /api/admin/users — daftar pengguna untuk dashboard admin.
// Hanya admin. Kolom `sandi` & `session_version` tidak pernah dikirim.
export async function GET(req: NextRequest) {
  const gate = await requireFreshRole(req, ["admin"]);
  if (!gate.ok) return gate.response;

  const { data, error } = await getSupabaseAdmin()
    .from("users")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) return NextResponse.json({ error: "Gagal memuat pengguna." }, { status: 500 });

  return NextResponse.json(
    { data: (data ?? []).map((row) => toPublicUser(row)) },
    { headers: { "Cache-Control": "no-store" } }
  );
}
