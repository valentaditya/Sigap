import { NextRequest, NextResponse } from "next/server";
import { requireFreshRole } from "@/lib/authz";
import { jalankanAlur } from "@/lib/alurLaporan";
import { loadLaporan, muatNamaPetugas, projectLaporan } from "@/lib/laporanServer";
import { STATUS_IDS, cleanStr, isOneOf, isUuid, isValidLaporanId } from "@/lib/validation";

type Ctx = { params: Promise<{ id: string }> };

// PATCH /api/laporan/[id]/status — ubah status laporan.
// Body: { status, catatan?, petugasId? }
// Aturan transisi ada di src/lib/alurLaporan.ts (satu sumber kebenaran):
//   dinas   : verifikasi, tugaskan (wajib petugasId), selesaikan/tutup —
//             hanya di wilayahnya; tidak bisa memundurkan status.
//   petugas : hanya memulai penanganan tugas miliknya (atau tugas lama
//             tanpa penanggung jawab).
//   admin   : koreksi status apa pun (dicatat di log aktivitas).
export async function PATCH(req: NextRequest, { params }: Ctx) {
  const gate = await requireFreshRole(req, ["admin", "dinas", "petugas", "warga"]);
  if (!gate.ok) return gate.response;
  const { id } = await params;
  if (!isValidLaporanId(id)) return NextResponse.json({ error: "ID tidak valid." }, { status: 400 });

  let b: Record<string, unknown>;
  try {
    b = await req.json();
  } catch {
    return NextResponse.json({ error: "Body tidak valid." }, { status: 400 });
  }
  if (!isOneOf(STATUS_IDS, b.status)) {
    return NextResponse.json({ error: "Status tidak valid." }, { status: 400 });
  }
  if (b.petugasId !== undefined && b.petugasId !== null && !isUuid(b.petugasId)) {
    return NextResponse.json({ error: "Petugas tidak valid." }, { status: 400 });
  }

  const report = await loadLaporan(id);
  if (!report) return NextResponse.json({ error: "Laporan tidak ditemukan." }, { status: 404 });

  const catatan = cleanStr(b.catatan, 1000);
  const hasil =
    b.status === "assigned" && isUuid(b.petugasId)
      ? await jalankanAlur(report, gate.user, { jenis: "tugaskan", petugasId: b.petugasId, catatan })
      : await jalankanAlur(report, gate.user, { jenis: "status", ke: b.status, catatan });

  if (!hasil.ok) {
    return NextResponse.json({ code: hasil.code, error: hasil.error }, { status: hasil.status });
  }
  const nama = await muatNamaPetugas([hasil.data]);
  return NextResponse.json({ ok: true, data: projectLaporan(hasil.data, gate.user, nama) });
}
