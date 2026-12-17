"use client";

// ============================================================
// SIGAP — Riwayat aktivitas satu laporan (Tahap 4C)
// Data dari GET /api/laporan/[id]/aktivitas; server yang menentukan
// apa yang boleh dilihat (staf: lengkap; pelapor: tanpa nama aktor &
// catatan internal). Bila tidak berhak (401/403), komponen tidak tampil.
// ============================================================

import { useEffect, useState } from "react";
import { History } from "lucide-react";

interface Entri {
  id: number;
  aksi: string;
  ke_status: string | null;
  aktor_role: string | null;
  aktor_nama?: string | null;
  catatan: string | null;
  created_at: string;
}

const LABEL: Record<string, string> = {
  lapor: "Laporan diterima",
  verifikasi: "Diverifikasi dinas",
  tugaskan: "Diteruskan ke petugas lapangan",
  alihkan: "Penanggung jawab diganti",
  mulai: "Penanganan dimulai",
  bukti: "Bukti penanganan dikirim",
  revisi: "Dinas meminta perbaikan",
  selesai: "Selesai & disetujui dinas",
  tutup: "Ditutup oleh dinas",
  buka_ulang: "Status dikoreksi admin",
  hapus: "Laporan dihapus",
};

const WARNA: Record<string, string> = {
  selesai: "bg-success",
  tutup: "bg-success",
  revisi: "bg-amber-500",
  buka_ulang: "bg-amber-500",
  hapus: "bg-danger",
};

const PERAN: Record<string, string> = {
  admin: "Admin",
  dinas: "Dinas",
  petugas: "Petugas",
  warga: "Warga",
  tamu: "Tamu",
};

function waktu(iso: string) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? "-"
    : d.toLocaleString("id-ID", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

export function RiwayatAktivitas({
  laporanId,
  waktuLapor,
  versi,
}: {
  laporanId: string;
  /** Waktu laporan dibuat — dipakai bila log "lapor" tidak ada (laporan lama). */
  waktuLapor?: string;
  /** Ubah nilai ini (mis. status) agar riwayat dimuat ulang. */
  versi?: string;
}) {
  const [hasil, setHasil] = useState<{ kunci: string; data: Entri[] | null; ditolak: boolean } | null>(null);
  const kunci = `${laporanId}|${versi ?? ""}`;

  useEffect(() => {
    let batal = false;
    fetch(`/api/laporan/${encodeURIComponent(laporanId)}/aktivitas`, { cache: "no-store" })
      .then(async (res) => {
        if (batal) return;
        if (res.status === 401 || res.status === 403) {
          setHasil({ kunci, data: null, ditolak: true });
          return;
        }
        const json = res.ok ? await res.json() : null;
        if (!batal) setHasil({ kunci, data: Array.isArray(json?.data) ? json.data : [], ditolak: false });
      })
      .catch(() => {
        if (!batal) setHasil({ kunci, data: [], ditolak: false });
      });
    return () => {
      batal = true;
    };
  }, [laporanId, kunci]);

  if (hasil?.ditolak) return null;
  const memuat = !hasil || hasil.kunci !== kunci;
  const data = hasil?.data ?? [];

  const entri: Entri[] =
    !memuat && waktuLapor && !data.some((e) => e.aksi === "lapor")
      ? [{ id: -1, aksi: "lapor", ke_status: "reported", aktor_role: null, catatan: null, created_at: waktuLapor }, ...data]
      : data;
  const tanpaRiwayatLama = !memuat && data.length === 0;

  return (
    <div className="rounded-2xl border border-ink-300/40 bg-ground/50 p-5">
      <h4 className="flex items-center gap-2 font-display text-sm font-extrabold text-cream">
        <History size={16} className="text-brand-600" /> Riwayat Aktivitas
      </h4>

      {memuat ? (
        <p className="mt-3 text-xs text-ink-500">Memuat riwayat…</p>
      ) : (
        <ol className="relative mt-4 space-y-4 border-l border-ink-300/40 pl-5">
          {entri.map((e) => (
            <li key={e.id} className="relative">
              <span
                className={`absolute -left-[26px] top-1 h-2.5 w-2.5 rounded-full ring-4 ring-surface ${WARNA[e.aksi] ?? "bg-brand-600"}`}
              />
              <p className="text-xs font-bold text-cream">{LABEL[e.aksi] ?? e.aksi}</p>
              <p className="mt-0.5 font-mono text-[10px] text-ink-500">
                {waktu(e.created_at)}
                {e.aktor_nama
                  ? ` · ${e.aktor_nama}${e.aktor_role ? ` (${PERAN[e.aktor_role] ?? e.aktor_role})` : ""}`
                  : e.aktor_role && e.id !== -1
                  ? ` · ${PERAN[e.aktor_role] ?? e.aktor_role}`
                  : ""}
              </p>
              {e.catatan && <p className="mt-1 text-[11px] text-ink-500">“{e.catatan}”</p>}
            </li>
          ))}
        </ol>
      )}

      {tanpaRiwayatLama && (
        <p className="mt-3 text-[11px] text-ink-500">
          Aktivitas sebelum 13 Des 2026 tidak tercatat rinci; status terkini tetap ditampilkan di atas.
        </p>
      )}
    </div>
  );
}
