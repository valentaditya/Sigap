"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  ShieldCheck,
  Clock,
  MapPin,
  Copy,
  Check,
  Printer,
  Search,
  Sparkles,
  AlertTriangle,
  CheckCircle2,
  History,
  ArrowLeft,
  ExternalLink,
  ThumbsUp,
  Fingerprint,
} from "lucide-react";
import { BeforeAfterSlider } from "@/components/BeforeAfterSlider";
import { Chip } from "@/components/Chip";
import {
  getKategori,
  getWilayah,
  priorityColor,
  priorityLabel,
  STATUS_LABEL_ID,
  STATUS_ORDER,
  statusTone,
  type BuktiPetugas,
  type KategoriId,
  type StatusId,
  type WilayahId,
} from "@/lib/data";
import type { SlaEvaluation } from "@/lib/sla";

interface PublicTicket {
  id: string;
  judul: string;
  pelapor: string;
  kategori: KategoriId;
  wilayah: WilayahId;
  status: StatusId;
  waktu: string;
  resolvedAt: string | null;
  lokasi: { lat: number; lng: number; alamat: string };
  dukungan: number;
  sla: string;
  slaEval: SlaEvaluation;
  ditangani: boolean;
  fotoUrls: string[];
  buktiPetugas: BuktiPetugas | null;
  ai: {
    kategori: string;
    confidence: number;
    severity: number;
    priorityScore: number;
    dampak: string;
    modelUsed: string;
  };
  aktivitas: Array<{
    id: number;
    aksi: string;
    ke_status: string | null;
    aktor_role: string | null;
    catatan: string | null;
    created_at: string;
  }>;
  integritas: {
    algoritma: string;
    hash: string;
    shortId: string;
    jumlahJejak: number;
  };
}

const AKSI_LABEL: Record<string, string> = {
  lapor: "Laporan diterima & dicatat sistem",
  verifikasi: "Diverifikasi oleh Dinas Wilayah",
  tugaskan: "Petugas lapangan ditugaskan",
  alihkan: "Penanggung jawab dialihkan",
  mulai: "Penanganan dimulai di lapangan",
  bukti: "Foto bukti penanganan diunggah petugas",
  revisi: "Dinas meminta verifikasi ulang",
  selesai: "Dikonfirmasi selesai & terverifikasi",
  tutup: "Ditutup dengan catatan resmi dinas",
  buka_ulang: "Status diperbarui oleh admin",
};

function fmtWaktu(iso: string) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? "-"
    : d.toLocaleString("id-ID", {
        day: "numeric",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
}

function slaBadgeClass(state: SlaEvaluation["state"]) {
  switch (state) {
    case "resolved_ontime":
      return "border-success/40 bg-success-bg text-success";
    case "resolved_late":
    case "warning":
      return "border-warning/40 bg-warning-bg text-warning";
    case "overdue":
      return "border-danger/40 bg-danger-bg text-danger";
    default:
      return "border-tan/40 bg-tan/10 text-tan";
  }
}

export default function LacakTiketPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const ticketId = decodeURIComponent(String(params?.id ?? ""));

  const [hasil, setHasil] = useState<{
    id: string;
    data: PublicTicket | null;
    error: string | null;
  } | null>(null);
  const [cari, setCari] = useState(ticketId);
  const [copied, setCopied] = useState<"link" | "hash" | null>(null);

  useEffect(() => {
    let active = true;
    fetch(`/api/lacak/${encodeURIComponent(ticketId)}`, { cache: "no-store" })
      .then(async (res) => {
        const json = await res.json().catch(() => null);
        if (!active) return;
        if (!res.ok || !json?.data) {
          setHasil({ id: ticketId, data: null, error: json?.error || "Tiket tidak ditemukan." });
        } else {
          setHasil({ id: ticketId, data: json.data, error: null });
        }
      })
      .catch(() => {
        if (active) setHasil({ id: ticketId, data: null, error: "Tidak dapat memuat data pelacakan." });
      });
    return () => {
      active = false;
    };
  }, [ticketId]);

  const loading = !hasil || hasil.id !== ticketId;
  const data = loading ? null : hasil.data;
  const error = loading ? null : hasil.error;

  async function copyText(val: string, kind: "link" | "hash") {
    try {
      await navigator.clipboard.writeText(val);
      setCopied(kind);
      setTimeout(() => setCopied(null), 1800);
    } catch {}
  }

  function handleCari(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = cari.trim().toUpperCase();
    if (cleaned && cleaned !== ticketId) {
      router.push(`/lacak/${encodeURIComponent(cleaned)}`);
    }
  }

  const kat = data ? getKategori(data.kategori) : null;
  const wil = data ? getWilayah(data.wilayah) : null;
  const currentIdx = data ? STATUS_ORDER.indexOf(data.status) : 0;
  const beforeImg = data?.fotoUrls?.[0];
  const afterImg = data?.buktiPetugas?.fotoUrls?.[0];

  return (
    <main className="mx-auto max-w-[1040px] px-4 py-8 sm:px-6 sm:py-12">
      {/* Bar navigasi & cari tiket lain */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link
          href="/peta"
          className="inline-flex items-center gap-2 text-xs font-bold text-sage-pale hover:text-cream-hi no-underline"
        >
          <ArrowLeft size={15} /> Kembali ke Peta Laporan
        </Link>

        <form onSubmit={handleCari} className="flex items-center gap-2">
          <div className="relative">
            <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sage" />
            <input
              type="text"
              value={cari}
              onChange={(e) => setCari(e.target.value)}
              placeholder="SGP-2026-0153"
              aria-label="Cari nomor tiket"
              className="h-9 w-48 rounded-xl border border-ink-400 bg-surface pl-8 pr-3 font-mono text-xs text-cream-hi outline-none focus:border-tan"
            />
          </div>
          <button
            type="submit"
            className="h-9 rounded-xl bg-tan-solid px-4 text-xs font-bold text-white hover:bg-brand-700"
          >
            Lacak
          </button>
        </form>
      </div>

      {loading && (
        <div className="rounded-3xl border border-ink-300 bg-surface p-10 text-center shadow-[var(--shadow-card)]">
          <p className="font-mono text-xs uppercase tracking-wider text-sage">
            Memverifikasi jejak audit tiket {ticketId}…
          </p>
        </div>
      )}

      {!loading && error && (
        <div className="rounded-3xl border border-danger/30 bg-surface p-10 text-center shadow-[var(--shadow-card)] space-y-4">
          <AlertTriangle size={36} className="mx-auto text-danger" />
          <h1 className="font-display text-2xl font-extrabold text-cream-hi">Tiket Tidak Ditemukan</h1>
          <p className="text-sm text-sage-pale">{error}</p>
          <div className="flex justify-center gap-3 pt-2">
            <Link
              href="/peta"
              className="rounded-xl bg-tan-solid px-5 py-2.5 text-xs font-bold text-white no-underline hover:bg-brand-700"
            >
              Lihat Semua di Peta
            </Link>
            <Link
              href="/lapor"
              className="rounded-xl border border-ink-300 bg-ground px-5 py-2.5 text-xs font-bold text-cream-hi no-underline"
            >
              Buat Laporan Baru
            </Link>
          </div>
        </div>
      )}

      {!loading && data && kat && wil && (
        <div className="space-y-6">
          {/* Header Bukti Transparansi Publik */}
          <section className="rounded-3xl border border-ink-300 bg-surface p-6 sm:p-8 shadow-[var(--shadow-card)]">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-ink-300 pb-5">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-success/30 bg-success-bg px-3 py-1 font-mono text-[11px] font-bold uppercase tracking-wider text-success">
                    <ShieldCheck size={13} /> Bukti Audit Publik · SDG 16
                  </span>
                  <span className="rounded-full border border-ink-300 bg-ground px-3 py-1 font-mono text-xs font-bold text-cream-hi">
                    {data.id}
                  </span>
                  <Chip tone={statusTone(data.status)}>{STATUS_LABEL_ID[data.status]}</Chip>
                </div>
                <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-cream-hi">
                  {data.judul}
                </h1>
                <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-sage-pale">
                  <span className="inline-flex items-center gap-1.5">
                    <MapPin size={13} className="text-tan" /> {data.lokasi.alamat}
                  </span>
                  <span>• {wil.nama}</span>
                  <span>• Pelapor: {data.pelapor}</span>
                </p>
              </div>

              <div className="flex flex-wrap gap-2 print:hidden">
                <button
                  type="button"
                  onClick={() => copyText(window.location.href, "link")}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-ink-300 bg-ground px-3.5 py-2 text-xs font-bold text-cream-hi hover:border-tan"
                >
                  {copied === "link" ? <Check size={14} className="text-success" /> : <Copy size={14} />}
                  {copied === "link" ? "Tautan Disalin" : "Bagikan Tautan"}
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-tan-solid px-3.5 py-2 text-xs font-bold text-white hover:bg-brand-700"
                >
                  <Printer size={14} /> Cetak Resi
                </button>
              </div>
            </div>

            {/* Banner SLA Akuntabilitas + Stepper 5 Tahap */}
            <div className="mt-5 grid gap-4 md:grid-cols-[1.2fr_1fr]">
              <div className={`rounded-2xl border p-4 ${slaBadgeClass(data.slaEval.state)}`}>
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider">
                    <Clock size={14} /> Kepatuhan SLA Dinas
                  </span>
                  <span className="font-mono text-xs font-bold">{data.sla || `${data.slaEval.targetHours} jam`}</span>
                </div>
                <p className="mt-1.5 font-display text-lg font-extrabold">{data.slaEval.label}</p>
                <p className="mt-1 text-[11px] opacity-85">
                  Dilaporkan {fmtWaktu(data.waktu)} · Batas SLA {fmtWaktu(data.slaEval.deadlineIso)}
                </p>
              </div>

              <div className="rounded-2xl border border-ink-300 bg-ground/60 p-4 flex items-center justify-between gap-3">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-sage">Skor Prioritas AI</p>
                  <p
                    className="mt-0.5 font-display text-2xl font-extrabold"
                    style={{ color: priorityColor(data.ai.priorityScore) }}
                  >
                    {data.ai.priorityScore.toFixed(1)} / 10{" "}
                    <span className="text-xs font-bold">({priorityLabel(data.ai.priorityScore)})</span>
                  </p>
                  <p className="text-[11px] text-sage-pale">
                    {kat.nama} · Confidence {Math.round(data.ai.confidence * 100)}%
                  </p>
                </div>
                <div className="text-right">
                  <span className="inline-flex items-center gap-1 rounded-full border border-ink-300 bg-surface px-3 py-1 text-xs font-bold text-cream-hi">
                    <ThumbsUp size={12} className="text-tan" /> {data.dukungan}
                  </span>
                  <p className="mt-1 text-[10px] text-sage">Dukungan warga</p>
                </div>
              </div>
            </div>

            {/* Stepper 5 Tahap */}
            <ol className="mt-6 grid grid-cols-2 gap-2 sm:grid-cols-5">
              {STATUS_ORDER.map((st, idx) => {
                const done = idx <= currentIdx;
                return (
                  <li
                    key={st}
                    className={`rounded-xl border px-3 py-2.5 text-xs transition-colors ${
                      done
                        ? "border-tan/40 bg-tan/10 text-cream-hi font-bold"
                        : "border-ink-300/60 bg-ground/40 text-sage"
                    }`}
                  >
                    <span className="font-mono text-[10px] text-tan">0{idx + 1}</span>
                    <p className="mt-0.5 leading-tight">{STATUS_LABEL_ID[st]}</p>
                  </li>
                );
              })}
            </ol>
          </section>

          {/* Grid Konten: Foto Before/After + Analisis AI & Jejak Audit */}
          <div className="grid gap-6 lg:grid-cols-[1.25fr_1fr]">
            {/* Kiri: Bukti Visual & Analisis AI */}
            <div className="space-y-6">
              <section className="rounded-3xl border border-ink-300 bg-surface p-6 shadow-[var(--shadow-card)] space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display text-lg font-extrabold text-cream-hi">
                    {beforeImg && afterImg ? "Perbandingan Bukti Sebelum & Sesudah" : "Dokumentasi Lapangan"}
                  </h2>
                  {afterImg && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-success-bg px-2.5 py-1 text-[11px] font-bold text-success">
                      <CheckCircle2 size={12} /> Bukti Petugas Terlampir
                    </span>
                  )}
                </div>

                {beforeImg && afterImg ? (
                  <BeforeAfterSlider beforeSrc={beforeImg} afterSrc={afterImg} alt={data.judul} />
                ) : beforeImg ? (
                  <div className="overflow-hidden rounded-2xl border border-ink-300 bg-ground">
                    <img src={beforeImg} alt={data.judul} className="max-h-[340px] w-full object-cover" />
                  </div>
                ) : (
                  <div className="rounded-2xl border border-dashed border-ink-300 bg-ground/40 p-8 text-center text-xs text-sage">
                    Belum ada foto dokumentasi pada tiket ini.
                  </div>
                )}

                {data.buktiPetugas?.catatan && (
                  <div className="rounded-2xl border border-success/30 bg-success-bg/50 p-4 text-xs">
                    <p className="font-bold text-success">Catatan Penyelesaian Lapangan</p>
                    <p className="mt-1 text-cream-hi leading-relaxed">{data.buktiPetugas.catatan}</p>
                    {data.buktiPetugas.waktu && (
                      <p className="mt-1 font-mono text-[10px] text-sage">
                        Diunggah: {fmtWaktu(data.buktiPetugas.waktu)}
                      </p>
                    )}
                  </div>
                )}
              </section>

              <section className="rounded-3xl border border-tan/30 bg-surface p-6 shadow-[var(--shadow-card)] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="flex items-center gap-2 font-display text-base font-extrabold text-cream-hi">
                    <Sparkles size={16} className="text-tan" /> Penilaian AI Multi-Agent
                  </h2>
                  <span className="font-mono text-[10px] text-sage">{data.ai.modelUsed}</span>
                </div>
                <p className="text-sm leading-relaxed text-sage-pale">{data.ai.dampak}</p>
                <div className="grid grid-cols-3 gap-3 pt-1 text-center">
                  <div className="rounded-xl border border-ink-300 bg-ground/60 p-3">
                    <p className="font-mono text-lg font-extrabold text-cream-hi">{data.ai.severity.toFixed(1)}</p>
                    <p className="text-[11px] text-sage">Severity</p>
                  </div>
                  <div className="rounded-xl border border-ink-300 bg-ground/60 p-3">
                    <p className="font-mono text-lg font-extrabold text-cream-hi">
                      {Math.round(data.ai.confidence * 100)}%
                    </p>
                    <p className="text-[11px] text-sage">Confidence</p>
                  </div>
                  <div className="rounded-xl border border-ink-300 bg-ground/60 p-3">
                    <p className="font-mono text-lg font-extrabold text-tan">{data.ai.priorityScore.toFixed(1)}</p>
                    <p className="text-[11px] text-sage">Priority</p>
                  </div>
                </div>
              </section>
            </div>

            {/* Kanan: Audit Trail Publik & Integritas SHA-256 */}
            <div className="space-y-6">
              <section className="rounded-3xl border border-ink-300 bg-surface p-6 shadow-[var(--shadow-card)]">
                <h2 className="flex items-center gap-2 font-display text-base font-extrabold text-cream-hi">
                  <History size={16} className="text-tan" /> Jejak Audit Publik (Immutable Log)
                </h2>
                <p className="mt-1 text-xs text-sage-pale">
                  Setiap perpindahan status tercatat otomatis di server dengan stempel waktu resmi.
                </p>

                <ol className="relative mt-5 space-y-4 border-l border-ink-300 pl-5">
                  {(data.aktivitas.length > 0
                    ? data.aktivitas
                    : [
                        {
                          id: 0,
                          aksi: "lapor",
                          ke_status: "reported",
                          aktor_role: "warga",
                          catatan: null,
                          created_at: data.waktu,
                        },
                      ]
                  ).map((item) => (
                    <li key={item.id} className="relative">
                      <span className="absolute -left-[25px] top-1 h-2.5 w-2.5 rounded-full bg-tan ring-4 ring-surface" />
                      <p className="text-xs font-bold text-cream-hi">
                        {AKSI_LABEL[item.aksi] ?? item.aksi}
                      </p>
                      <p className="mt-0.5 font-mono text-[10px] text-sage">
                        {fmtWaktu(item.created_at)}
                        {item.aktor_role ? ` · ${item.aktor_role.toUpperCase()}` : ""}
                      </p>
                      {item.catatan && (
                        <p className="mt-1 rounded-lg bg-ground/60 p-2 text-[11px] text-sage-pale">
                          “{item.catatan}”
                        </p>
                      )}
                    </li>
                  ))}
                </ol>
              </section>

              <section className="rounded-3xl border border-ink-300 bg-ground/70 p-6 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="flex items-center gap-2 font-display text-sm font-extrabold text-cream-hi">
                    <Fingerprint size={16} className="text-success" /> Sidik Integritas Data
                  </h2>
                  <span className="rounded-full bg-success-bg px-2.5 py-0.5 font-mono text-[10px] font-bold text-success">
                    {data.integritas.algoritma}
                  </span>
                </div>
                <p className="text-xs leading-relaxed text-sage-pale">
                  Digest kriptografis ini dihitung dari seluruh rantai status, foto bukti, dan timestamp audit tiket{" "}
                  <strong className="text-cream-hi">{data.id}</strong> untuk menjamin akuntabilitas bebas manipulasi.
                </p>
                <div className="rounded-xl border border-ink-300 bg-surface p-3 font-mono text-[11px] text-cream-hi break-all">
                  {data.integritas.hash}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <span className="font-mono text-[11px] font-bold text-tan">{data.integritas.shortId}</span>
                  <button
                    type="button"
                    onClick={() => copyText(data.integritas.hash, "hash")}
                    className="inline-flex items-center gap-1 text-xs font-bold text-sage-pale hover:text-cream-hi print:hidden"
                  >
                    {copied === "hash" ? <Check size={13} className="text-success" /> : <Copy size={13} />}
                    {copied === "hash" ? "Hash Disalin" : "Salin Hash"}
                  </button>
                </div>
                <div className="pt-2 border-t border-ink-300 flex flex-wrap gap-3 text-xs font-bold print:hidden">
                  <Link href="/dampak" className="inline-flex items-center gap-1 text-tan no-underline hover:underline">
                    Lihat Rapor Kinerja Dinas <ExternalLink size={12} />
                  </Link>
                </div>
              </section>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
