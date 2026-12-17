import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/otp";
import { requireFreshRole } from "@/lib/authz";

// GET /api/notifikasi — 50 notifikasi terbaru MILIK pengguna yang login,
// plus jumlah yang belum dibaca. Tamu: 401.
export async function GET(req: NextRequest) {
  const gate = await requireFreshRole(req);
  if (!gate.ok) return gate.response;

  const db = getSupabaseAdmin();
  const [list, belum] = await Promise.all([
    db
      .from("notifikasi")
      .select("id,judul,pesan,tone,link,laporan_id,dibaca_at,created_at")
      .eq("user_id", gate.user.id)
      .order("created_at", { ascending: false })
      .limit(50),
    db
      .from("notifikasi")
      .select("id", { count: "exact", head: true })
      .eq("user_id", gate.user.id)
      .is("dibaca_at", null),
  ]);
  if (list.error) return NextResponse.json({ error: "Gagal memuat notifikasi." }, { status: 500 });

  return NextResponse.json(
    { data: list.data ?? [], belum_dibaca: belum.count ?? 0 },
    { headers: { "Cache-Control": "no-store" } }
  );
}
