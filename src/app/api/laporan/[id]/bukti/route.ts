import { NextRequest, NextResponse } from "next/server";
import { requireFreshRole } from "@/lib/authz";
import { jalankanAlur } from "@/lib/alurLaporan";
import {
  cleanBukti,
  composeDampakWithBukti,
  loadLaporan,
  muatNamaPetugas,
  projectLaporan,
} from "@/lib/laporanServer";
import { STATUS_IDS, isOneOf, isValidLaporanId } from "@/lib/validation";

type Ctx = { params: Promise<{ id: string }> };

// POST /api/laporan/[id]/bukti — petugas mengirim bukti penanganan.
// Body: { bukti: { fotoUrls, catatan, waktu }, targetStatus? }
//   petugas : hanya penanggung jawab laporan (atau laporan lama tanpa
//             penanggung jawab → otomatis menjadi miliknya), status harus
//             in_progress dan tetap in_progress (dinas yang memverifikasi);
//             nama petugas diambil dari sesi, bukan dari body.
//   admin   : boleh menentukan targetStatus.
export async function POST(req: NextRequest, { params }: Ctx) {
  const gate = await requireFreshRole(req, ["admin", "petugas"]);
  if (!gate.ok) return gate.response;
  const { id } = await params;
  if (!isValidLaporanId(id)) return NextResponse.json({ error: "ID tidak valid." }, { status: 400 });

  let b: Record<string, unknown>;
  try {
    b = await req.json();
  } catch {
    return NextResponse.json({ error: "Body tidak valid." }, { status: 400 });
  }

  const report = await loadLaporan(id);
  if (!report) return NextResponse.json({ error: "Laporan tidak ditemukan." }, { status: 404 });

  const isAdmin = gate.user.role === "admin";
  const bukti = cleanBukti(b.bukti, gate.user.nama);
  if (bukti.fotoUrls.length === 0 && !bukti.catatan) {
    return NextResponse.json({ error: "Bukti harus berisi foto atau catatan." }, { status: 400 });
  }

  // Foto bukti disimpan HANYA di data bukti (tag di ai_dampak), tidak
  // dicampur ke foto_urls — kolom itu khusus foto kiriman pelapor.
  const patch: Record<string, unknown> = {
    ai_dampak: composeDampakWithBukti(report.ai_dampak, bukti),
  };

  // Aturan (petugas penanggung jawab, status in_progress) di alurLaporan.ts.
  const hasil = await jalankanAlur(report, gate.user, {
    jenis: "bukti",
    patch,
    keAdmin: isAdmin && isOneOf(STATUS_IDS, b.targetStatus) ? b.targetStatus : null,
  });
  if (!hasil.ok) {
    return NextResponse.json({ code: hasil.code, error: hasil.error }, { status: hasil.status });
  }
  const nama = await muatNamaPetugas([hasil.data]);
  return NextResponse.json({ ok: true, data: projectLaporan(hasil.data, gate.user, nama) });
}
