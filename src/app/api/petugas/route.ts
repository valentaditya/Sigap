import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/otp";
import { requireFreshRole } from "@/lib/authz";
import { wilayahDinas } from "@/lib/laporanServer";
import { WILAYAH_IDS, isOneOf } from "@/lib/validation";

// GET /api/petugas — daftar petugas aktif untuk pemilih penugasan.
//   dinas : petugas di wilayahnya + petugas tanpa wilayah (lintas wilayah).
//   admin : semua petugas aktif.
// Hanya id, nama, wilayah, dan jumlah tugas aktif — tanpa email/telepon.
export async function GET(req: NextRequest) {
  const gate = await requireFreshRole(req, ["admin", "dinas"]);
  if (!gate.ok) return gate.response;

  const db = getSupabaseAdmin();
  let q = db.from("users").select("id,nama,wilayah").eq("role", "petugas").eq("aktif", true).order("nama");
  if (gate.user.role === "dinas") {
    const w = wilayahDinas(gate.user);
    // Nilai disisipkan ke filter PostgREST → wajib dari daftar tetap.
    q = isOneOf(WILAYAH_IDS, w) ? q.or(`wilayah.is.null,wilayah.eq.${w}`) : q.is("wilayah", null);
  }
  const { data, error } = await q;
  if (error) return NextResponse.json({ error: "Gagal memuat daftar petugas." }, { status: 500 });

  const { data: aktif } = await db
    .from("laporan")
    .select("assigned_to")
    .in("status", ["assigned", "in_progress"])
    .not("assigned_to", "is", null);
  const beban = new Map<string, number>();
  for (const r of aktif ?? []) {
    const k = String(r.assigned_to);
    beban.set(k, (beban.get(k) ?? 0) + 1);
  }

  return NextResponse.json(
    {
      data: (data ?? []).map((u) => ({
        id: u.id,
        nama: u.nama,
        wilayah: u.wilayah ?? null,
        tugas_aktif: beban.get(String(u.id)) ?? 0,
      })),
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
