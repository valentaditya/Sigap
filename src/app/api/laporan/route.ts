import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/otp";
import { checkSameOrigin, getFreshUserOptional } from "@/lib/authz";
import { catatAktivitas } from "@/lib/alurLaporan";
import { notifikasiLaporanBaru } from "@/lib/notifikasi";
import { deteksiWilayah } from "@/lib/data";
import { muatDukunganSaya, muatNamaPetugas, nomorLaporanBerikut, projectLaporan, type LaporanRow } from "@/lib/laporanServer";
import {
  KATEGORI_IDS,
  STATUS_IDS,
  WILAYAH_IDS,
  cleanFotoList,
  cleanNum,
  cleanStr,
  isAnonymousName,
  isOneOf,
  isValidLaporanId,
} from "@/lib/validation";

export const dynamic = "force-dynamic";

// GET /api/laporan — daftar laporan untuk peta, statistik & dashboard.
// Publik (tamu boleh). `user_id` tidak pernah dikirim; lihat projectLaporan().
export async function GET(req: NextRequest) {
  const viewer = await getFreshUserOptional(req);
  const { data, error } = await getSupabaseAdmin()
    .from("laporan")
    .select("*")
    .order("waktu", { ascending: false });

  if (error) {
    return NextResponse.json({ error: "Gagal memuat laporan." }, { status: 500 });
  }

  const rows = data ?? [];
  const isStaff = !!viewer && viewer.role !== "warga";
  const [namaPetugas, didukung] = await Promise.all([
    isStaff ? muatNamaPetugas(rows) : Promise.resolve(undefined),
    viewer ? muatDukunganSaya(viewer.id) : Promise.resolve(undefined),
  ]);

  return NextResponse.json(
    { data: rows.map((row) => projectLaporan(row, viewer, namaPetugas, didukung)) },
    { headers: { "Cache-Control": "no-store" } }
  );
}

// POST /api/laporan — buat laporan baru (termasuk sinyal SOS).
// Tamu boleh (jalur "lapor tanpa akun"); identitas & nilai sensitif ditentukan
// server: user_id dari sesi, status awal "reported", dukungan 0.
export async function POST(req: NextRequest) {
  const csrf = checkSameOrigin(req);
  if (csrf) return csrf;

  const viewer = await getFreshUserOptional(req);
  const isAdmin = viewer?.role === "admin";

  let b: Record<string, unknown>;
  try {
    b = await req.json();
  } catch {
    return NextResponse.json({ error: "Body tidak valid." }, { status: 400 });
  }

  // Nomor laporan ditentukan SERVER (unik & berurutan). ID dari klien hanya
  // dipakai untuk sinyal SOS ("SOS-…"), karena sinyal di peta dirujuk dengan ID itu.
  if (b.id !== undefined && !isValidLaporanId(b.id)) {
    return NextResponse.json({ error: "ID laporan tidak valid." }, { status: 400 });
  }
  const idSos = typeof b.id === "string" && b.id.startsWith("SOS-") ? b.id : null;
  if (!isOneOf(KATEGORI_IDS, b.kategori)) {
    return NextResponse.json({ error: "Kategori tidak valid." }, { status: 400 });
  }
  if (!isOneOf(WILAYAH_IDS, b.wilayah)) {
    return NextResponse.json({ error: "Wilayah tidak valid." }, { status: 400 });
  }
  const lat = cleanNum(b.lat, -90, 90);
  const lng = cleanNum(b.lng, -180, 180);
  const judul = cleanStr(b.judul, 200);
  if (lat === null || lng === null || !judul) {
    return NextResponse.json({ error: "Judul dan koordinat wajib diisi." }, { status: 400 });
  }

  // Identitas pelapor ditentukan server, bukan dipercaya dari klien.
  const anonim = b.anonim === true || isAnonymousName(b.pelapor);
  let pelapor: string;
  if (isAdmin) pelapor = cleanStr(b.pelapor, 120) ?? viewer!.nama;
  else if (anonim) pelapor = "Anonim";
  else if (viewer) pelapor = viewer.nama;
  else pelapor = "Warga";

  const waktuReq = typeof b.waktu === "string" ? Date.parse(b.waktu) : NaN;
  const waktu =
    isAdmin && Number.isFinite(waktuReq) ? new Date(waktuReq).toISOString() : new Date().toISOString();

  const fotoUrls = cleanFotoList(b.foto_urls) ?? [];

  const alamat = cleanStr(b.alamat, 300) ?? `GPS ${lat.toFixed(5)}, ${lng.toFixed(5)}`;
  // Wilayah dinas tujuan ditentukan SERVER dari alamat & koordinat (aturan yang
  // sama dengan layar lapor), agar laporan tidak salah rute karena browser.
  // Admin boleh memilih wilayah; sinyal SOS memakai wilayah yang dikirim
  // tombol SOS (wilayah akun atau koordinat).
  const wilayah = isAdmin || idSos ? b.wilayah : deteksiWilayah(alamat, { lat, lng });

  const insertPayload: Record<string, unknown> = {
    id: idSos ?? (await nomorLaporanBerikut()),
    user_id: viewer?.id ?? null,
    pelapor,
    judul,
    kategori: b.kategori,
    status: isAdmin && isOneOf(STATUS_IDS, b.status) ? b.status : "reported",
    waktu,
    lat,
    lng,
    alamat,
    wilayah,
    foto: fotoUrls.length || (cleanNum(b.foto, 0, 20) ?? 0),
    dukungan: isAdmin ? cleanNum(b.dukungan, 0, 1_000_000) ?? 0 : 0,
    sla: cleanStr(b.sla, 60) ?? "48 jam",
    ai_kategori: cleanStr(b.ai_kategori, 200),
    ai_confidence: cleanNum(b.ai_confidence, 0, 1),
    ai_severity: cleanNum(b.ai_severity, 0, 10),
    ai_dampak: cleanStr(b.ai_dampak, 4000),
    ai_priority_score: cleanNum(b.ai_priority_score, 0, 10),
    ai_model_used: cleanStr(b.ai_model_used, 100) ?? "Local Intelligent Rules",
  };
  if (fotoUrls.length > 0) insertPayload.foto_urls = fotoUrls;

  const db = getSupabaseAdmin();
  let data: Record<string, unknown> | null = null;
  let error: { code?: string; message: string } | null = null;
  // Dua pelapor bisa mendapat nomor yang sama bersamaan → ulangi dengan nomor baru.
  for (let percobaan = 0; percobaan < 5; percobaan++) {
    ({ data, error } = await db.from("laporan").insert(insertPayload).select("*").single());

    // Kompatibilitas lama: kolom foto_urls belum ada di beberapa instalasi.
    if (error && (error.code === "42703" || error.message.includes("foto_urls"))) {
      const { foto_urls, ...withoutFoto } = insertPayload;
      void foto_urls;
      ({ data, error } = await db.from("laporan").insert(withoutFoto).select("*").single());
    }
    if (error?.code !== "23505") break;
    insertPayload.id = idSos
      ? `${idSos.slice(0, 50)}-${Math.random().toString(36).slice(2, 8)}`
      : await nomorLaporanBerikut();
  }

  if (error || !data) {
    if (error?.code === "23505") {
      return NextResponse.json({ error: "Nomor laporan bentrok. Coba kirim lagi." }, { status: 409 });
    }
    return NextResponse.json({ error: "Gagal menyimpan laporan." }, { status: 500 });
  }

  await catatAktivitas(String(data.id), viewer, [
    { aksi: "lapor", dari: null, ke: String(data.status ?? "reported"), catatan: null },
  ]);
  await notifikasiLaporanBaru(data as LaporanRow, viewer);
  return NextResponse.json({ ok: true, data: projectLaporan(data, viewer) }, { status: 201 });
}
