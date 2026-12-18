// ============================================================
// SIGAP — Notifikasi lintas pengguna (Tahap 4D)
// ------------------------------------------------------------
// Notifikasi dibuat SERVER saat aksi alur berhasil (lihat alurLaporan.ts)
// atau saat laporan darurat/SOS masuk, lalu disimpan di tabel `notifikasi`
// per penerima. Klien hanya membaca miliknya lewat GET /api/notifikasi.
//
// Aturan penerima mengikuti matriks di SIGAP-TAHAP4-ALUR-PLAN.md §6.
// Privasi: pesan untuk pelapor tidak memuat nama petugas maupun catatan
// revisi internal; pelaku aksi tidak menerima notifikasi atas aksinya sendiri.
// Pengiriman bersifat best effort: kegagalan tidak membatalkan aksi.
// ============================================================

import { getSupabaseAdmin } from "@/lib/otp";
import type { DbUser } from "@/lib/authz";
import type { LogAktivitas } from "@/lib/alurLaporan";
import { isSosRow, type LaporanRow } from "@/lib/laporanServer";

type Tone = "info" | "success" | "warning" | "danger";

interface Pesan {
  userId: string;
  judul: string;
  pesan: string;
  tone: Tone;
  link: string;
}

const BERANDA: Record<string, string> = {
  warga: "/warga",
  petugas: "/petugas",
  dinas: "/dinas",
  admin: "/dashboard",
};

function ringkas(s: unknown, max: number): string {
  const t = String(s ?? "").replace(/\s+/g, " ").trim();
  return t.length > max ? t.slice(0, max - 1) + "…" : t;
}

function label(r: LaporanRow): string {
  return `${r.id} "${ringkas(r.judul, 70)}"`;
}

/** Id akun dinas aktif yang berwenang atas wilayah laporan. */
async function idDinas(wilayah: unknown): Promise<string[]> {
  const { data } = await getSupabaseAdmin().from("users").select("id,wilayah").eq("role", "dinas").eq("aktif", true);
  // Sama dengan wilayahDinas(): akun dinas tanpa wilayah dianggap Sleman.
  return (data ?? []).filter((u) => (u.wilayah || "sleman") === wilayah).map((u) => String(u.id));
}

async function idAdmin(): Promise<string[]> {
  const { data } = await getSupabaseAdmin().from("users").select("id").eq("role", "admin").eq("aktif", true);
  return (data ?? []).map((u) => String(u.id));
}

async function simpan(laporanId: string, pesan: Pesan[], kecuali: string | null) {
  // Satu pesan per (penerima, judul); pelaku tidak diberi tahu aksinya sendiri.
  const unik = new Map<string, Pesan>();
  for (const p of pesan) {
    if (!p.userId || p.userId === kecuali) continue;
    unik.set(`${p.userId}|${p.judul}`, p);
  }
  if (unik.size === 0) return;
  const rows = [...unik.values()].map((p) => ({
    user_id: p.userId,
    judul: ringkas(p.judul, 200),
    pesan: ringkas(p.pesan, 1000),
    tone: p.tone,
    link: p.link,
    laporan_id: laporanId,
  }));
  const { error } = await getSupabaseAdmin().from("notifikasi").insert(rows);
  if (error) console.error(`[notifikasi] gagal menyimpan untuk ${laporanId}: ${error.code ?? ""} ${error.message}`);
}

/**
 * Notifikasi setelah aksi alur berhasil.
 * `sebelum` = baris sebelum aksi (untuk petugas lama saat dialihkan),
 * `sesudah` = baris hasil update.
 */
export async function notifikasiAlur(
  sebelum: LaporanRow,
  sesudah: LaporanRow,
  aktor: DbUser,
  log: LogAktivitas[]
): Promise<void> {
  try {
    const aksi = new Set(log.map((l) => l.aksi));
    const pelapor = typeof sesudah.user_id === "string" ? sesudah.user_id : null;
    const pjBaru = typeof sesudah.assigned_to === "string" ? sesudah.assigned_to : null;
    const pjLama = typeof sebelum.assigned_to === "string" ? sebelum.assigned_to : null;
    const L = label(sesudah);
    const out: Pesan[] = [];
    const catatanDari = (a: string) => log.find((l) => l.aksi === a)?.catatan ?? null;
    let dinas: string[] | null = null;
    const keDinas = async (judul: string, pesan: string, tone: Tone) => {
      dinas ??= await idDinas(sesudah.wilayah);
      for (const id of dinas) out.push({ userId: id, judul, pesan, tone, link: BERANDA.dinas });
    };

    // --- Pelapor ---
    if (pelapor) {
      const ke = (judul: string, pesan: string, tone: Tone) =>
        out.push({ userId: pelapor, judul, pesan, tone, link: BERANDA.warga });
      if (aksi.has("tugaskan")) ke("Laporan sedang ditindaklanjuti", `${L} telah diteruskan ke petugas lapangan.`, "info");
      else if (aksi.has("verifikasi")) ke("Laporan diverifikasi", `${L} sudah diverifikasi dinas dan akan ditindaklanjuti.`, "info");
      if (aksi.has("mulai")) ke("Laporan sedang ditangani", `Petugas mulai menangani ${L} di lapangan.`, "info");
      if (aksi.has("bukti")) {
        ke(
          "Bukti penanganan tersedia — mohon verifikasi",
          `Petugas telah mengunggah bukti penanganan untuk ${L}. Silakan periksa dan konfirmasi kesesuaian di portal Warga.`,
          "info"
        );
      }
      if (aksi.has("selesai")) {
        const c = catatanDari("selesai");
        ke("Laporan selesai", `${L} telah selesai ditangani.${c ? ` Catatan dinas: ${c}` : ""}`, "success");
      }
      if (aksi.has("tutup")) {
        const c = catatanDari("tutup");
        ke("Laporan ditutup", `${L} ditutup oleh dinas.${c ? ` Alasan: ${c}` : ""}`, "info");
      }
      if (aksi.has("buka_ulang")) ke("Laporan dibuka kembali", `${L} dibuka kembali untuk ditinjau ulang.`, "warning");
    }

    // --- Petugas ---
    if ((aksi.has("tugaskan") || aksi.has("alihkan")) && pjBaru && pjBaru !== pjLama) {
      out.push({ userId: pjBaru, judul: "Tugas baru", pesan: `${L} ditugaskan kepada Anda.`, tone: "info", link: BERANDA.petugas });
      if (pjLama) {
        out.push({ userId: pjLama, judul: "Tugas dialihkan", pesan: `${L} kini ditangani petugas lain.`, tone: "warning", link: BERANDA.petugas });
      }
    }
    if (aksi.has("revisi") && pjBaru) {
      const oleh = aktor.role === "warga" ? "Pelapor" : "Staf Dinas";
      out.push({
        userId: pjBaru,
        judul: `Perbaikan diminta oleh ${oleh}`,
        pesan: `${L}: ${catatanDari("revisi") ?? `${oleh} meminta perbaikan bukti.`}`,
        tone: "warning",
        link: BERANDA.petugas,
      });
    }
    if ((aksi.has("selesai") || aksi.has("tutup")) && pjBaru) {
      const oleh = aktor.role === "warga" ? "pelapor" : "staf dinas";
      out.push({ userId: pjBaru, judul: "Tugas selesai", pesan: `${L} telah dikonfirmasi selesai oleh ${oleh}.`, tone: "success", link: BERANDA.petugas });
    }
    if (aksi.has("buka_ulang") && pjBaru) {
      out.push({ userId: pjBaru, judul: "Tugas dibuka kembali", pesan: `${L} dibuka kembali oleh admin.`, tone: "warning", link: BERANDA.petugas });
    }

    // --- Staf Dinas wilayah ---
    if (aksi.has("mulai")) await keDinas("Penanganan dimulai", `${L} mulai ditangani ${aktor.nama}.`, "info");
    if (aksi.has("bukti")) await keDinas("Bukti penanganan masuk", `${aktor.nama} mengirim bukti untuk ${L}. Perlu diverifikasi.`, "info");
    if (aksi.has("revisi") && aktor.role === "warga") {
      await keDinas("Pelapor meminta perbaikan", `Pelapor menilai penanganan ${L} belum sesuai: ${catatanDari("revisi") ?? "-"}`, "warning");
    }
    if (aksi.has("selesai") && aktor.role === "warga") {
      await keDinas("Pelapor mengonfirmasi selesai", `Pelapor telah memverifikasi bahwa penanganan ${L} sesuai kondisi lapangan.`, "success");
    }
    if (aksi.has("buka_ulang")) await keDinas("Laporan dibuka kembali", `${L} dibuka kembali oleh admin.`, "warning");

    await simpan(String(sesudah.id), out, aktor.id);
  } catch (e) {
    console.error(`[notifikasi] ${String(sesudah.id)}: ${e instanceof Error ? e.message : String(e)}`);
  }
}

/** Notifikasi saat laporan baru masuk: SOS → dinas wilayah + admin; prioritas ≥ 9 → dinas wilayah. */
export async function notifikasiLaporanBaru(row: LaporanRow, pelapor: DbUser | null): Promise<void> {
  try {
    const sos = isSosRow(row);
    const skor = typeof row.ai_priority_score === "number" ? row.ai_priority_score : 0;
    if (!sos && skor < 9) return;
    const L = label(row);
    const out: Pesan[] = [];
    for (const id of await idDinas(row.wilayah)) {
      out.push({
        userId: id,
        judul: sos ? "🚨 Sinyal SOS masuk" : "🚨 Laporan darurat masuk",
        pesan: sos ? `${L} memerlukan respons segera.` : `${L} berprioritas ${skor.toFixed(1)} dan memerlukan penanganan segera.`,
        tone: "danger",
        link: BERANDA.dinas,
      });
    }
    if (sos) {
      for (const id of await idAdmin()) {
        out.push({ userId: id, judul: "🚨 Sinyal SOS masuk", pesan: `${L} memerlukan respons segera.`, tone: "danger", link: BERANDA.admin });
      }
    }
    await simpan(String(row.id), out, pelapor?.id ?? null);
  } catch (e) {
    console.error(`[notifikasi] laporan baru ${String(row.id)}: ${e instanceof Error ? e.message : String(e)}`);
  }
}
