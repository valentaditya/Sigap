// ============================================================
// SIGAP — Aturan alur laporan (Tahap 4)
// ------------------------------------------------------------
// SATU-SATUNYA tempat aturan perpindahan status, penugasan petugas,
// bukti, dan revisi. Semua route yang mengubah alur memanggil
// jalankanAlur(); route tidak menulis status sendiri.
//
// Status tetap lima: reported → verified → assigned → in_progress → resolved.
// "Perlu perbaikan" bukan status: diturunkan dari revisi_at vs bukti_at.
// ============================================================

import { getSupabaseAdmin } from "@/lib/otp";
import type { DbUser } from "@/lib/authz";
import {
  hasBukti,
  isPerluPerbaikan,
  isSosRow,
  wilayahDinas,
  type LaporanRow,
} from "@/lib/laporanServer";
import type { StatusValue } from "@/lib/validation";
import { notifikasiAlur } from "@/lib/notifikasi";

export type Aksi =
  | "lapor"
  | "verifikasi"
  | "tugaskan"
  | "alihkan"
  | "mulai"
  | "bukti"
  | "revisi"
  | "selesai"
  | "tutup"
  | "buka_ulang"
  | "hapus";

export type Permintaan =
  | { jenis: "status"; ke: StatusValue; catatan?: string | null }
  | { jenis: "tugaskan"; petugasId: string; catatan?: string | null }
  | { jenis: "revisi"; catatan: string }
  | { jenis: "bukti"; patch: Record<string, unknown>; keAdmin?: StatusValue | null };

export interface LogAktivitas {
  aksi: Aksi;
  dari: string | null;
  ke: string | null;
  catatan: string | null;
}

export interface Rencana {
  ke: string;
  patch: Record<string, unknown>;
  log: LogAktivitas[];
  /** Petugas tujuan yang wajib divalidasi ke DB sebelum menulis. */
  petugasId?: string;
  /** Tidak ada perubahan (mis. klik ganda) — kembalikan data apa adanya. */
  noop?: boolean;
}

export interface Tolak {
  status: number;
  code: string;
  error: string;
}

const tolak = (status: number, code: string, error: string): Tolak => ({ status, code, error });
const SELESAI = tolak(409, "INVALID_TRANSITION", "Laporan sudah selesai.");

export function isTolak(x: Rencana | Tolak): x is Tolak {
  return "code" in x;
}

/** Aksi log untuk perubahan status langsung oleh admin. */
function aksiUntukStatus(dari: string, ke: string): Aksi {
  if (dari === "resolved" || ke === "reported") return "buka_ulang";
  switch (ke) {
    case "verified":
      return "verifikasi";
    case "assigned":
      return "tugaskan";
    case "in_progress":
      return "mulai";
    default:
      return "selesai";
  }
}

/**
 * Rencanakan perubahan (murni, tanpa I/O). Mengembalikan patch kolom & log,
 * atau penolakan dengan status HTTP yang sesuai.
 */
export function rencanakan(
  report: LaporanRow,
  aktor: DbUser,
  req: Permintaan,
  now: Date = new Date()
): Rencana | Tolak {
  const ts = now.toISOString();
  const dari = String(report.status ?? "reported");
  const role = aktor.role;
  const admin = role === "admin";
  const dinas = role === "dinas";
  const kepala = role === "kepala";
  const petugas = role === "petugas";
  const warga = role === "warga";
  const pemilik = !!report.user_id && report.user_id === aktor.id;
  const assignedTo = typeof report.assigned_to === "string" ? report.assigned_to : null;
  const tanpaPj = !assignedTo;
  const catatan = "catatan" in req ? req.catatan ?? null : null;

  if (kepala) {
    return tolak(
      403,
      "FORBIDDEN",
      "Akun Kepala Dinas bersifat hanya-lihat (read-only) dan tidak dapat mengubah status laporan."
    );
  }
  if (!admin && !dinas && !petugas && !warga) {
    return tolak(403, "FORBIDDEN", "Anda tidak memiliki kewenangan untuk tindakan ini.");
  }
  if (dinas && report.wilayah !== wilayahDinas(aktor)) {
    return tolak(403, "FORBIDDEN", "Laporan di luar wilayah kewenangan Anda.");
  }

  switch (req.jenis) {
    // ---------- Tugaskan / alihkan petugas ----------
    case "tugaskan": {
      if (!admin && !dinas) return tolak(403, "FORBIDDEN", "Hanya dinas yang dapat menugaskan petugas.");
      if (dari === "resolved") return SELESAI;
      const pid = req.petugasId;
      if (dari === "reported" || dari === "verified") {
        const log: LogAktivitas[] = [];
        if (dari === "reported") log.push({ aksi: "verifikasi", dari, ke: "verified", catatan: null });
        log.push({ aksi: "tugaskan", dari: "verified", ke: "assigned", catatan });
        return {
          ke: "assigned",
          patch: { status: "assigned", assigned_to: pid, assigned_at: ts },
          log,
          petugasId: pid,
        };
      }
      // assigned / in_progress: ganti (atau tetapkan) penanggung jawab, status tetap.
      if (assignedTo === pid) {
        return tolak(409, "INVALID_TRANSITION", "Petugas tersebut sudah menjadi penanggung jawab.");
      }
      return {
        ke: dari,
        patch: { assigned_to: pid, assigned_at: ts },
        log: [{ aksi: tanpaPj ? "tugaskan" : "alihkan", dari, ke: dari, catatan }],
        petugasId: pid,
      };
    }

    // ---------- Minta perbaikan bukti ----------
    case "revisi": {
      if (!admin && !dinas && !warga) return tolak(403, "FORBIDDEN", "Hanya staf dinas atau pelapor yang dapat meminta perbaikan.");
      if (warga && !pemilik) return tolak(403, "FORBIDDEN", "Anda hanya dapat memverifikasi laporan milik Anda sendiri.");
      if (dari !== "in_progress") {
        return tolak(409, "INVALID_TRANSITION", "Perbaikan hanya bisa diminta saat laporan sedang ditangani.");
      }
      if (!hasBukti(report)) {
        return tolak(409, "INVALID_TRANSITION", "Belum ada bukti penanganan yang bisa direvisi.");
      }
      return {
        ke: dari,
        patch: { catatan_revisi: req.catatan, revisi_at: ts },
        log: [{ aksi: "revisi", dari, ke: dari, catatan: req.catatan }],
      };
    }

    // ---------- Kirim bukti penanganan ----------
    case "bukti": {
      if (admin) {
        const ke = req.keAdmin ?? (dari === "resolved" ? "resolved" : "in_progress");
        const patch: Record<string, unknown> = { ...req.patch, status: ke, bukti_at: ts };
        if (ke === "resolved" && dari !== "resolved") patch.resolved_at = ts;
        return { ke, patch, log: [{ aksi: "bukti", dari, ke, catatan: null }] };
      }
      if (!petugas) return tolak(403, "FORBIDDEN", "Hanya petugas yang dapat mengirim bukti.");
      if (dari === "resolved") return SELESAI;
      if (dari !== "in_progress") {
        return tolak(409, "INVALID_TRANSITION", "Mulai penanganan terlebih dahulu sebelum mengirim bukti.");
      }
      if (!tanpaPj && assignedTo !== aktor.id) {
        return tolak(403, "FORBIDDEN", "Laporan ini ditugaskan ke petugas lain.");
      }
      const patch: Record<string, unknown> = { ...req.patch, status: "in_progress", bukti_at: ts };
      if (tanpaPj) {
        patch.assigned_to = aktor.id;
        patch.assigned_at = ts;
      }
      return {
        ke: "in_progress",
        patch,
        log: [
          {
            aksi: "bukti",
            dari,
            ke: "in_progress",
            catatan: tanpaPj ? "Petugas mengambil alih laporan tanpa penanggung jawab." : null,
          },
        ],
      };
    }

    // ---------- Ubah status ----------
    case "status": {
      const ke = req.ke;
      const noop: Rencana = { ke, patch: {}, log: [], noop: true };

      // Admin: boleh memindah ke status mana pun (koreksi data), tetap dicatat.
      if (admin) {
        if (ke === dari) return noop;
        const patch: Record<string, unknown> = { status: ke };
        if (ke === "resolved") patch.resolved_at = ts;
        if (dari === "resolved") patch.resolved_at = null;
        return { ke, patch, log: [{ aksi: aksiUntukStatus(dari, ke), dari, ke, catatan }] };
      }

      if (petugas) {
        if (ke !== "in_progress") {
          return tolak(403, "FORBIDDEN", "Petugas hanya dapat memulai penanganan.");
        }
        if (dari === "resolved") return SELESAI;
        if (!tanpaPj && assignedTo !== aktor.id) {
          return tolak(403, "FORBIDDEN", "Laporan ini ditugaskan ke petugas lain.");
        }
        // Klik ganda pada tugas sendiri: tidak ada perubahan.
        if (dari === "in_progress") return noop;
        if (dari !== "assigned") {
          return tolak(409, "INVALID_TRANSITION", "Laporan belum ditugaskan ke petugas.");
        }
        const patch: Record<string, unknown> = { status: "in_progress" };
        if (tanpaPj) {
          patch.assigned_to = aktor.id;
          patch.assigned_at = ts;
        }
        return {
          ke,
          patch,
          log: [
            {
              aksi: "mulai",
              dari,
              ke,
              catatan: tanpaPj ? "Petugas mengambil alih laporan tanpa penanggung jawab." : null,
            },
          ],
        };
      }

      // warga (verifikasi hasil penanganan oleh pelapor pemilik laporan)
      if (warga) {
        if (!pemilik) {
          return tolak(403, "FORBIDDEN", "Anda hanya dapat memverifikasi laporan milik Anda sendiri.");
        }
        if (ke !== "resolved") {
          return tolak(403, "FORBIDDEN", "Pelapor hanya dapat mengonfirmasi penyelesaian laporan.");
        }
        if (dari === "resolved") return noop;
        if (dari !== "in_progress" || !hasBukti(report)) {
          return tolak(
            409,
            "INVALID_TRANSITION",
            "Verifikasi pelapor hanya tersedia setelah petugas mengunggah bukti penanganan."
          );
        }
        return {
          ke: "resolved",
          patch: { status: "resolved", resolved_at: ts },
          log: [{ aksi: "selesai", dari, ke: "resolved", catatan: catatan ?? "Dikonfirmasi sesuai oleh pelapor." }],
        };
      }

      // dinas (staf dinas operasional)
      if (ke === dari) return noop;
      if (dari === "resolved") return SELESAI;
      switch (ke) {
        case "verified":
          if (dari !== "reported") return tolak(409, "INVALID_TRANSITION", "Hanya laporan baru yang dapat diverifikasi.");
          return { ke, patch: { status: ke }, log: [{ aksi: "verifikasi", dari, ke, catatan }] };
        case "assigned":
          return tolak(400, "PETUGAS_WAJIB", "Pilih petugas yang akan ditugaskan.");
        case "in_progress":
          return tolak(403, "FORBIDDEN", "Penanganan dimulai oleh petugas yang ditugaskan.");
        case "reported":
          return tolak(409, "INVALID_TRANSITION", "Status laporan tidak dapat dikembalikan.");
        case "resolved": {
          const patch = { status: "resolved", resolved_at: ts };
          if (isSosRow(report)) {
            return { ke, patch, log: [{ aksi: "tutup", dari, ke, catatan: catatan ?? "Sinyal SOS ditutup." }] };
          }
          if (dari === "in_progress" && hasBukti(report) && !isPerluPerbaikan(report)) {
            return { ke, patch, log: [{ aksi: "selesai", dari, ke, catatan }] };
          }
          if (!catatan) {
            return tolak(
              400,
              "CATATAN_WAJIB",
              dari === "in_progress"
                ? isPerluPerbaikan(report)
                  ? "Perbaikan bukti belum dikirim petugas. Tulis catatan bila tetap ingin menyelesaikan."
                  : "Belum ada bukti penanganan. Tulis catatan alasan penyelesaian."
                : "Tulis catatan alasan laporan ditutup."
            );
          }
          return {
            ke,
            patch,
            log: [{ aksi: dari === "in_progress" ? "selesai" : "tutup", dari, ke, catatan }],
          };
        }
      }
    }
  }
  return tolak(400, "BAD_REQUEST", "Permintaan tidak dikenali.");
}

export type HasilAlur =
  | { ok: true; data: LaporanRow }
  | { ok: false; status: number; code: string; error: string };

/** Petugas tujuan harus aktif dan berada di wilayah laporan (atau lintas wilayah). */
async function validasiPetugas(petugasId: string, wilayahLaporan: unknown): Promise<Tolak | null> {
  const { data } = await getSupabaseAdmin()
    .from("users")
    .select("id,role,aktif,wilayah")
    .eq("id", petugasId)
    .maybeSingle();
  if (!data || data.role !== "petugas" || data.aktif === false) {
    return tolak(400, "PETUGAS_TIDAK_VALID", "Petugas tidak ditemukan atau tidak aktif.");
  }
  if (data.wilayah && data.wilayah !== wilayahLaporan) {
    return tolak(400, "PETUGAS_TIDAK_VALID", "Petugas tersebut bertugas di wilayah lain.");
  }
  return null;
}

/** Catat aktivitas (best effort: kegagalan log tidak membatalkan aksi). */
export async function catatAktivitas(laporanId: string, aktor: DbUser | null, log: LogAktivitas[]) {
  if (log.length === 0) return;
  const rows = log.map((l) => ({
    laporan_id: laporanId,
    aktor_id: aktor?.id ?? null,
    aktor_role: aktor?.role ?? "tamu",
    aksi: l.aksi,
    dari_status: l.dari,
    ke_status: l.ke,
    catatan: l.catatan ? l.catatan.slice(0, 2000) : null,
  }));
  const { error } = await getSupabaseAdmin().from("laporan_aktivitas").insert(rows);
  if (error) console.error(`[alur] gagal mencatat aktivitas ${laporanId}: ${error.code ?? ""} ${error.message}`);
}

/**
 * Jalankan permintaan alur: validasi → tulis dengan penjaga konkurensi
 * (status & penanggung jawab harus masih sama) → catat aktivitas.
 */
export async function jalankanAlur(report: LaporanRow, aktor: DbUser, req: Permintaan): Promise<HasilAlur> {
  const r = rencanakan(report, aktor, req);
  if (isTolak(r)) return { ok: false, ...r };
  if (r.noop) return { ok: true, data: report };

  if (r.petugasId) {
    const bad = await validasiPetugas(r.petugasId, report.wilayah);
    if (bad) return { ok: false, ...bad };
  }

  let q = getSupabaseAdmin()
    .from("laporan")
    .update(r.patch)
    .eq("id", report.id)
    .eq("status", String(report.status ?? "reported"));
  if ("assigned_to" in r.patch) {
    q = typeof report.assigned_to === "string" ? q.eq("assigned_to", report.assigned_to) : q.is("assigned_to", null);
  }
  const { data, error } = await q.select("*").maybeSingle();
  if (error) {
    console.error(`[alur] gagal memperbarui ${report.id}: ${error.code ?? ""} ${error.message}`);
    return { ok: false, status: 500, code: "DB_ERROR", error: "Gagal memperbarui laporan." };
  }
  if (!data) {
    return {
      ok: false,
      status: 409,
      code: "CONFLICT",
      error: "Laporan baru saja diubah pengguna lain. Muat ulang lalu coba lagi.",
    };
  }

  await catatAktivitas(report.id, aktor, r.log);
  await notifikasiAlur(report, data as LaporanRow, aktor, r.log);
  return { ok: true, data: data as LaporanRow };
}
