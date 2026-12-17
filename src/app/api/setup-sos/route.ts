import { NextResponse } from "next/server";

// ============================================================
// /api/setup-sos — DINONAKTIFKAN (Tahap 3.0 Emergency Containment)
// ------------------------------------------------------------
// Sebelumnya endpoint ini:
//   - POST: tanpa autentikasi, memakai SERVICE ROLE, memanggil rpc("exec_sql")
//     untuk membuat tabel `sinyal_darurat` + policy `allow_all` (USING true).
//   - GET : tanpa autentikasi, memakai SERVICE ROLE, mengembalikan SELURUH
//     isi tabel `sinyal_darurat` (pelapor, lat, lng, wilayah) ke siapa pun.
//
// Hasil audit (lihat SIGAP-TAHAP3-0-CONTAINMENT.md):
//   - Fungsi `exec_sql` terverifikasi TIDAK ADA di database → POST selalu
//     jatuh ke fallback (praktis no-op).
//   - Tidak ada satu pun fitur SIGAP yang memanggil endpoint ini. Fitur SOS
//     yang asli menyimpan sinyal sebagai baris `laporan` (prefix SOS-).
//
// Karena itu endpoint dinonaktifkan (404) tanpa menghapus file. Service role
// tidak lagi dipakai di sini. Implementasi lama tersedia di riwayat git
// (tag `backup/pre-p0-containment`).
// ============================================================

export const dynamic = "force-dynamic";

function disabled() {
  return NextResponse.json(
    { code: "ENDPOINT_DISABLED", error: "Not found." },
    { status: 404 }
  );
}

export async function POST() {
  return disabled();
}

export async function GET() {
  return disabled();
}
