// ============================================================
// SIGAP — Helper server untuk tabel `laporan`
// ------------------------------------------------------------
// Semua baca/tulis laporan lewat server (service role) + aturan di sini.
// Data yang dikirim ke klien TIDAK PERNAH memuat `user_id`.
// ============================================================

import { getSupabaseAdmin } from "@/lib/otp";
import type { DbUser } from "@/lib/authz";
import { cleanFotoList, cleanStr, isAnonymousName } from "@/lib/validation";

export type LaporanRow = Record<string, unknown> & { id: string };

const STAFF_ROLES = new Set(["dinas", "kepala", "petugas", "admin"]);

/** Wilayah kewenangan dinas. Sama dengan UI dinas: tanpa wilayah → "sleman". */
export function wilayahDinas(user: DbUser): string {
  return user.wilayah || "sleman";
}

export function isSosRow(row: Record<string, unknown>): boolean {
  return (
    String(row.id ?? "").startsWith("SOS-") ||
    row.ai_model_used === "Emergency SOS" ||
    row.ai_model_used === "Emergency SOS Broadcast" ||
    /sos darurat/i.test(String(row.judul ?? ""))
  );
}

function round3(n: unknown): unknown {
  return typeof n === "number" ? Math.round(n * 1000) / 1000 : n;
}

/** Kolom alur internal (Tahap 4) — hanya untuk staf. */
const KOLOM_INTERNAL = [
  "assigned_to",
  "assigned_at",
  "catatan_revisi",
  "revisi_at",
  "bukti_at",
  "resolved_at",
] as const;

const BUKTI_TAG_TEST = /\[BUKTI_PETUGAS\]:/;

/** Laporan sudah punya bukti petugas (kolom baru atau tag lama di ai_dampak). */
export function hasBukti(row: Record<string, unknown>): boolean {
  return !!row.bukti_at || BUKTI_TAG_TEST.test(String(row.ai_dampak ?? ""));
}

/** Dinas sudah meminta perbaikan dan petugas belum mengirim bukti baru. */
export function isPerluPerbaikan(row: Record<string, unknown>): boolean {
  const revisi = typeof row.revisi_at === "string" ? Date.parse(row.revisi_at) : NaN;
  if (!Number.isFinite(revisi)) return false;
  const bukti = typeof row.bukti_at === "string" ? Date.parse(row.bukti_at) : NaN;
  return !Number.isFinite(bukti) || bukti < revisi;
}

/**
 * Proyeksi aman sebuah baris laporan untuk `viewer` (null = tamu).
 * - `user_id` selalu dibuang; diganti flag `milik_saya`.
 * - Laporan anonim selalu tampil sebagai "Anonim".
 * - Sinyal SOS (lokasi orang yang sedang dalam bahaya) hanya tampil penuh
 *   untuk petugas/dinas/admin dan pengirimnya sendiri; publik melihat lokasi
 *   yang dibulatkan (~100 m) dan nama disamarkan.
 * - Kolom alur internal (penanggung jawab, catatan revisi, dst.) hanya untuk
 *   staf; publik & pelapor hanya mendapat flag `ditangani`.
 * `namaPetugas` (opsional): peta id → nama petugas untuk ditampilkan ke staf.
 */
export function projectLaporan(
  row: Record<string, unknown>,
  viewer: DbUser | null,
  namaPetugas?: Map<string, string>,
  /** Id laporan yang sudah didukung `viewer` (untuk flag didukung_saya). */
  didukungViewer?: Set<string>
) {
  const { user_id, ...rest } = row;
  const own = !!viewer && !!user_id && user_id === viewer.id;
  const isStaff = !!viewer && STAFF_ROLES.has(viewer.role);
  const assignedTo = typeof rest.assigned_to === "string" ? rest.assigned_to : null;
  const out: Record<string, unknown> = { ...rest, milik_saya: own };
  if (didukungViewer) out.didukung_saya = didukungViewer.has(String(rest.id));

  if (isStaff) {
    out.assigned_to = assignedTo;
    out.petugas_nama = assignedTo ? namaPetugas?.get(assignedTo) ?? null : null;
    out.perlu_perbaikan = isPerluPerbaikan(rest);
    out.ditugaskan_ke_saya = viewer!.role === "petugas" && assignedTo === viewer!.id;
  } else {
    for (const k of KOLOM_INTERNAL) delete out[k];
    out.ditangani = !!assignedTo;
    if (own) {
      out.perlu_perbaikan = isPerluPerbaikan(rest);
      out.catatan_revisi = typeof rest.catatan_revisi === "string" ? rest.catatan_revisi : null;
    }
    // Bukti penanganan (foto & catatan) tetap terlihat sebagai bukti selesai,
    // tetapi nama petugas hanya untuk staf (keputusan D5).
    if (typeof rest.ai_dampak === "string") out.ai_dampak = tanpaNamaPetugas(rest.ai_dampak);
  }

  if (isAnonymousName(rest.pelapor)) out.pelapor = "Anonim";

  if (isSosRow(rest) && !isStaff && !own) {
    out.pelapor = "Disamarkan";
    out.lat = round3(rest.lat);
    out.lng = round3(rest.lng);
    out.alamat = "Lokasi darurat (disamarkan)";
  }
  return out;
}

/** Hapus field `petugas` dari tag [BUKTI_PETUGAS] di ai_dampak (untuk non-staf). */
function tanpaNamaPetugas(dampak: string): string {
  return dampak.replace(/\[BUKTI_PETUGAS\]:(.+?)\[\/BUKTI_PETUGAS\]/, (full, json: string) => {
    try {
      const b = JSON.parse(json) as Record<string, unknown>;
      delete b.petugas;
      return `[BUKTI_PETUGAS]:${JSON.stringify(b)}[/BUKTI_PETUGAS]`;
    } catch {
      // Tag rusak: buang seluruhnya daripada membocorkan isinya.
      return "";
    }
  });
}

/** Id laporan yang sudah didukung pengguna ini (tabel laporan_dukungan). */
export async function muatDukunganSaya(userId: string): Promise<Set<string>> {
  const { data } = await getSupabaseAdmin().from("laporan_dukungan").select("laporan_id").eq("user_id", userId);
  return new Set((data ?? []).map((r) => String(r.laporan_id)));
}

/** Peta id → nama untuk semua petugas yang tercantum di `rows` (untuk staf). */
export async function muatNamaPetugas(rows: Record<string, unknown>[]): Promise<Map<string, string>> {
  const ids = Array.from(
    new Set(rows.map((r) => r.assigned_to).filter((x): x is string => typeof x === "string"))
  );
  const map = new Map<string, string>();
  if (ids.length === 0) return map;
  const { data } = await getSupabaseAdmin().from("users").select("id,nama").in("id", ids);
  for (const u of data ?? []) map.set(String(u.id), String(u.nama ?? ""));
  return map;
}

/**
 * Nomor laporan berikutnya: SGP-<tahun>-<urut 4 digit>, satu lebih besar dari
 * nomor terbesar tahun itu. Bentrok karena kiriman bersamaan ditangani
 * pemanggil dengan mencoba ulang.
 */
export async function nomorLaporanBerikut(now: Date = new Date()): Promise<string> {
  const tahun = now.getFullYear();
  const prefix = `SGP-${tahun}-`;
  const { data } = await getSupabaseAdmin().from("laporan").select("id").like("id", `${prefix}%`);
  let maks = 0;
  for (const r of data ?? []) {
    const n = Number.parseInt(String(r.id).slice(prefix.length), 10);
    if (Number.isFinite(n) && n > maks) maks = n;
  }
  return `${prefix}${String(maks + 1).padStart(4, "0")}`;
}

export async function loadLaporan(id: string): Promise<LaporanRow | null> {
  const { data, error } = await getSupabaseAdmin().from("laporan").select("*").eq("id", id).maybeSingle();
  if (error || !data) return null;
  return data as LaporanRow;
}

const BUKTI_TAG_RE = /\[BUKTI_PETUGAS\]:.+?\[\/BUKTI_PETUGAS\]/;

export interface BuktiInput {
  fotoUrls: string[];
  catatan: string;
  waktu: string;
  petugas: string;
}

/** Bersihkan objek bukti dari klien. Nama petugas diambil dari sesi. */
export function cleanBukti(raw: unknown, petugasNama: string): BuktiInput {
  const b = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const catatan = (cleanStr(b.catatan, 2000) ?? "").replace(/\[\/?BUKTI_PETUGAS\]/g, "");
  const waktuRaw = typeof b.waktu === "string" ? Date.parse(b.waktu) : NaN;
  return {
    fotoUrls: cleanFotoList(b.fotoUrls) ?? [],
    catatan,
    waktu: Number.isFinite(waktuRaw) ? new Date(waktuRaw).toISOString() : new Date().toISOString(),
    petugas: petugasNama,
  };
}

/** Gabungkan tag bukti ke kolom ai_dampak (format yang sudah dipakai klien). */
export function composeDampakWithBukti(currentDampak: unknown, bukti: BuktiInput): string {
  const clean = String(currentDampak ?? "Dianalisis AI").replace(BUKTI_TAG_RE, "").trim() || "Dianalisis AI";
  return `${clean} [BUKTI_PETUGAS]:${JSON.stringify(bukti)}[/BUKTI_PETUGAS]`.trim();
}
