import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/otp";
import { requireFreshRole } from "@/lib/authz";
import { loadLaporan, wilayahDinas } from "@/lib/laporanServer";
import { isValidLaporanId } from "@/lib/validation";

type Ctx = { params: Promise<{ id: string }> };

// Aksi yang catatannya boleh dibaca pelapor (alasan penutupan/penyelesaian).
// Catatan revisi & catatan internal lain hanya untuk staf.
const CATATAN_UNTUK_PELAPOR = new Set(["selesai", "tutup"]);

// GET /api/laporan/[id]/aktivitas — riwayat aktivitas satu laporan.
//   admin   : semua laporan; lengkap dengan nama aktor & catatan.
//   dinas   : laporan di wilayahnya; lengkap.
//   petugas : tugas miliknya (atau tugas lama tanpa penanggung jawab); lengkap.
//   pelapor : laporannya sendiri (termasuk yang anonim); tanpa nama aktor,
//             tanpa catatan internal (revisi), tanpa aksi 'hapus'.
//   lainnya : 403. Tamu: 401.
export async function GET(req: NextRequest, { params }: Ctx) {
  const gate = await requireFreshRole(req);
  if (!gate.ok) return gate.response;
  const { id } = await params;
  if (!isValidLaporanId(id)) return NextResponse.json({ error: "ID tidak valid." }, { status: 400 });

  const report = await loadLaporan(id);
  if (!report) return NextResponse.json({ error: "Laporan tidak ditemukan." }, { status: 404 });

  const u = gate.user;
  const assignedTo = typeof report.assigned_to === "string" ? report.assigned_to : null;
  const staf =
    u.role === "admin" ||
    ((u.role === "dinas" || u.role === "kepala") && report.wilayah === wilayahDinas(u)) ||
    (u.role === "petugas" && (assignedTo === u.id || !assignedTo));
  const pemilik = !!report.user_id && report.user_id === u.id;
  if (!staf && !pemilik) {
    return NextResponse.json({ code: "FORBIDDEN", error: "Anda tidak dapat melihat riwayat laporan ini." }, { status: 403 });
  }

  const db = getSupabaseAdmin();
  const { data, error } = await db
    .from("laporan_aktivitas")
    .select("id,aksi,dari_status,ke_status,catatan,aktor_id,aktor_role,created_at")
    .eq("laporan_id", id)
    .order("id", { ascending: true })
    .limit(200);
  if (error) return NextResponse.json({ error: "Gagal memuat riwayat." }, { status: 500 });
  const rows = data ?? [];

  if (!staf) {
    return NextResponse.json(
      {
        data: rows
          .filter((r) => r.aksi !== "hapus")
          .map((r) => ({
            id: r.id,
            aksi: r.aksi,
            ke_status: r.ke_status,
            aktor_role: r.aktor_role,
            catatan: CATATAN_UNTUK_PELAPOR.has(r.aksi) || (r.aksi === "revisi" && r.aktor_role === "warga") ? r.catatan : null,
            created_at: r.created_at,
          })),
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  }

  const ids = Array.from(new Set(rows.map((r) => r.aktor_id).filter((x): x is string => typeof x === "string")));
  const nama = new Map<string, string>();
  if (ids.length > 0) {
    const { data: users } = await db.from("users").select("id,nama").in("id", ids);
    for (const x of users ?? []) nama.set(String(x.id), String(x.nama ?? ""));
  }

  return NextResponse.json(
    {
      data: rows.map((r) => ({
        id: r.id,
        aksi: r.aksi,
        dari_status: r.dari_status,
        ke_status: r.ke_status,
        aktor_role: r.aktor_role,
        aktor_nama: r.aktor_id ? nama.get(String(r.aktor_id)) ?? "(akun dihapus)" : r.aktor_role === "tamu" ? "Tamu" : null,
        catatan: r.catatan,
        created_at: r.created_at,
      })),
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
