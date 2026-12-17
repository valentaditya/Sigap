import { NextRequest, NextResponse } from "next/server";
import { requireFreshRole } from "@/lib/authz";
import { jalankanAlur } from "@/lib/alurLaporan";
import { loadLaporan, muatNamaPetugas, projectLaporan } from "@/lib/laporanServer";
import { cleanStr, isUuid, isValidLaporanId } from "@/lib/validation";

type Ctx = { params: Promise<{ id: string }> };

// POST /api/laporan/[id]/tugaskan — tetapkan / alihkan petugas penanggung jawab.
// Body: { petugasId, catatan? }
//   dinas : laporan di wilayahnya; petugas harus aktif & di wilayah yang
//           sama (atau belum punya wilayah = lintas wilayah).
//   admin : laporan mana pun (aturan petugas sama).
// reported/verified → assigned; assigned/in_progress → ganti penanggung jawab.
export async function POST(req: NextRequest, { params }: Ctx) {
  const gate = await requireFreshRole(req, ["admin", "dinas"]);
  if (!gate.ok) return gate.response;
  const { id } = await params;
  if (!isValidLaporanId(id)) return NextResponse.json({ error: "ID tidak valid." }, { status: 400 });

  let b: Record<string, unknown>;
  try {
    b = await req.json();
  } catch {
    return NextResponse.json({ error: "Body tidak valid." }, { status: 400 });
  }
  if (!isUuid(b.petugasId)) {
    return NextResponse.json({ code: "PETUGAS_WAJIB", error: "Pilih petugas yang akan ditugaskan." }, { status: 400 });
  }

  const report = await loadLaporan(id);
  if (!report) return NextResponse.json({ error: "Laporan tidak ditemukan." }, { status: 404 });

  const hasil = await jalankanAlur(report, gate.user, {
    jenis: "tugaskan",
    petugasId: b.petugasId,
    catatan: cleanStr(b.catatan, 1000),
  });
  if (!hasil.ok) {
    return NextResponse.json({ code: hasil.code, error: hasil.error }, { status: hasil.status });
  }
  const nama = await muatNamaPetugas([hasil.data]);
  return NextResponse.json({ ok: true, data: projectLaporan(hasil.data, gate.user, nama) });
}
