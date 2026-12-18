import { NextRequest, NextResponse } from "next/server";
import { requireFreshRole } from "@/lib/authz";
import { jalankanAlur } from "@/lib/alurLaporan";
import { loadLaporan, muatNamaPetugas, projectLaporan } from "@/lib/laporanServer";
import { cleanStr, isValidLaporanId } from "@/lib/validation";

type Ctx = { params: Promise<{ id: string }> };

// POST /api/laporan/[id]/revisi — dinas meminta petugas memperbaiki bukti.
// Body: { catatan } (wajib). Status tetap in_progress; laporan ditandai
// "perlu perbaikan" sampai petugas mengirim bukti baru.
export async function POST(req: NextRequest, { params }: Ctx) {
  const gate = await requireFreshRole(req, ["admin", "dinas", "warga"]);
  if (!gate.ok) return gate.response;
  const { id } = await params;
  if (!isValidLaporanId(id)) return NextResponse.json({ error: "ID tidak valid." }, { status: 400 });

  let b: Record<string, unknown>;
  try {
    b = await req.json();
  } catch {
    return NextResponse.json({ error: "Body tidak valid." }, { status: 400 });
  }
  const catatan = cleanStr(b.catatan, 1000);
  if (!catatan) {
    return NextResponse.json({ code: "CATATAN_WAJIB", error: "Tulis catatan perbaikan untuk petugas." }, { status: 400 });
  }

  const report = await loadLaporan(id);
  if (!report) return NextResponse.json({ error: "Laporan tidak ditemukan." }, { status: 404 });

  const hasil = await jalankanAlur(report, gate.user, { jenis: "revisi", catatan });
  if (!hasil.ok) {
    return NextResponse.json({ code: hasil.code, error: hasil.error }, { status: hasil.status });
  }
  const nama = await muatNamaPetugas([hasil.data]);
  return NextResponse.json({ ok: true, data: projectLaporan(hasil.data, gate.user, nama) });
}
