import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/otp";
import { requireFreshRole } from "@/lib/authz";

// POST /api/notifikasi/baca — tandai dibaca. Body: { id } atau { semua: true }.
// Hanya notifikasi milik pengguna yang login yang bisa ditandai; id milik
// orang lain tidak berpengaruh (diperbarui: 0).
export async function POST(req: NextRequest) {
  const gate = await requireFreshRole(req);
  if (!gate.ok) return gate.response;

  let b: Record<string, unknown>;
  try {
    b = await req.json();
  } catch {
    return NextResponse.json({ error: "Body tidak valid." }, { status: 400 });
  }

  let q = getSupabaseAdmin()
    .from("notifikasi")
    .update({ dibaca_at: new Date().toISOString() })
    .eq("user_id", gate.user.id)
    .is("dibaca_at", null);

  if (b.semua === true) {
    // semua milik sendiri
  } else if (typeof b.id === "number" && Number.isSafeInteger(b.id) && b.id > 0) {
    q = q.eq("id", b.id);
  } else {
    return NextResponse.json({ error: "Kirim { id } atau { semua: true }." }, { status: 400 });
  }

  const { data, error } = await q.select("id");
  if (error) return NextResponse.json({ error: "Gagal memperbarui notifikasi." }, { status: 500 });
  return NextResponse.json({ ok: true, diperbarui: data?.length ?? 0 });
}
