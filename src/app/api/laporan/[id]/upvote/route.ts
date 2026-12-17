import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/otp";
import { requireFreshRole } from "@/lib/authz";
import { loadLaporan } from "@/lib/laporanServer";
import { isValidLaporanId } from "@/lib/validation";

type Ctx = { params: Promise<{ id: string }> };

// POST /api/laporan/[id]/upvote — dukung laporan (wajib login), SATU KALI per akun.
// Tabel laporan_dukungan (PK laporan_id + user_id) mencatat siapa mendukung;
// kolom laporan.dukungan adalah jumlah tampilan (angka lama dipertahankan +
// dukungan baru). Dukungan ulang dari akun yang sama tidak menambah angka.
// Respons: { ok, dukungan, sudah } — sudah=true bila akun ini pernah mendukung.
export async function POST(req: NextRequest, { params }: Ctx) {
  const gate = await requireFreshRole(req);
  if (!gate.ok) return gate.response;
  const { id } = await params;
  if (!isValidLaporanId(id)) return NextResponse.json({ error: "ID tidak valid." }, { status: 400 });

  const report = await loadLaporan(id);
  if (!report) return NextResponse.json({ error: "Laporan tidak ditemukan." }, { status: 404 });

  const db = getSupabaseAdmin();
  const { error: insErr } = await db.from("laporan_dukungan").insert({ laporan_id: id, user_id: gate.user.id });
  if (insErr?.code === "23505") {
    return NextResponse.json({ ok: true, sudah: true, dukungan: Number(report.dukungan) || 0 });
  }
  if (insErr) return NextResponse.json({ error: "Gagal menyimpan dukungan." }, { status: 500 });

  // Tambah 1 secara aman terhadap dukungan bersamaan dari akun lain:
  // update hanya berhasil bila nilai belum berubah sejak dibaca (compare-and-set).
  let terakhir = Number(report.dukungan) || 0;
  for (let percobaan = 0; percobaan < 6; percobaan++) {
    const { data, error } = await db
      .from("laporan")
      .update({ dukungan: terakhir + 1 })
      .eq("id", id)
      .eq("dukungan", terakhir)
      .select("dukungan")
      .maybeSingle();
    if (error) break;
    if (data) return NextResponse.json({ ok: true, sudah: false, dukungan: Number(data.dukungan) });
    const segar = await loadLaporan(id);
    if (!segar) break;
    terakhir = Number(segar.dukungan) || 0;
  }

  // Angka tidak bisa diperbarui → batalkan catatan dukungan agar bisa dicoba lagi.
  await db.from("laporan_dukungan").delete().eq("laporan_id", id).eq("user_id", gate.user.id);
  return NextResponse.json({ error: "Dukungan sedang ramai diproses. Coba lagi." }, { status: 503 });
}
