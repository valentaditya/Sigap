"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import {
  Building2,
  Eye,
  FileText,
  Clock,
  CheckCircle2,
  AlertTriangle,
  MapPin,
  Search,
  Download,
  Map as MapIcon,
  BarChart3,
  X,
  Lock,
} from "lucide-react";
import { useApp } from "@/lib/store";
import {
  WILAYAH,
  KATEGORI,
  STATUS_LABEL_ID as STATUS_LABEL,
  statusTone,
  getKategori,
  getFotoUrls,
  type Laporan,
  type WilayahId,
} from "@/lib/data";
import { evaluateSla } from "@/lib/sla";
import { Chip } from "@/components/Chip";
import { CityInsightsAI } from "@/components/CityInsightsAI";
import { BeforeAfterSlider } from "@/components/BeforeAfterSlider";
import { RiwayatAktivitas } from "@/components/RiwayatAktivitas";

const AdminMap = dynamic(() => import("@/components/AdminMap").then((m) => m.AdminMap), {
  ssr: false,
  loading: () => <div className="grid h-full place-items-center text-sm text-ink-500">Memuat peta…</div>,
});

type TabKepala = "ringkasan" | "laporan" | "peta";

export default function KepalaPage() {
  const { user, hydrated, laporanWarga } = useApp();
  const router = useRouter();

  const [tab, setTab] = useState<TabKepala>("ringkasan");
  const [cari, setCari] = useState("");
  const [filterStatus, setFilterStatus] = useState("all");
  const [filterKat, setFilterKat] = useState("all");
  const [detail, setDetail] = useState<Laporan | null>(null);

  useEffect(() => {
    if (!hydrated) return;
    if (!user) {
      router.replace("/login?role=kepala");
      return;
    }
    if (user.role !== "kepala") {
      router.replace(
        user.role === "admin"
          ? "/dashboard"
          : user.role === "dinas"
            ? "/dinas"
            : user.role === "petugas"
              ? "/petugas"
              : "/warga"
      );
    }
  }, [user, hydrated, router]);

  const wilayahId: WilayahId = user?.wilayah ?? "sleman";
  const wilayahInfo = WILAYAH.find((w) => w.id === wilayahId);

  const laporanWilayah = useMemo(
    () => laporanWarga.filter((l) => l.wilayah === wilayahId),
    [laporanWarga, wilayahId]
  );

  const stats = useMemo(() => {
    const total = laporanWilayah.length;
    const baru = laporanWilayah.filter((l) => l.status === "reported" || l.status === "verified").length;
    const proses = laporanWilayah.filter((l) => l.status === "assigned" || l.status === "in_progress").length;
    const selesai = laporanWilayah.filter((l) => l.status === "resolved").length;
    const overdue = laporanWilayah.filter(
      (l) => evaluateSla({ waktu: l.waktu, sla: l.sla, kategori: l.kategori, status: l.status }).state === "overdue"
    ).length;
    const persenTuntas = total > 0 ? Math.round((selesai / total) * 100) : 0;
    return { total, baru, proses, selesai, overdue, persenTuntas };
  }, [laporanWilayah]);

  const filtered = useMemo(() => {
    const q = cari.trim().toLowerCase();
    return laporanWilayah.filter((l) => {
      if (filterStatus !== "all" && l.status !== filterStatus) return false;
      if (filterKat !== "all" && l.kategori !== filterKat) return false;
      if (q && !l.judul.toLowerCase().includes(q) && !l.id.toLowerCase().includes(q) && !l.lokasi.alamat.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [laporanWilayah, cari, filterStatus, filterKat]);

  const exportCsv = () => {
    const header = ["ID", "Judul", "Kategori", "Status", "Wilayah", "Alamat", "SLA", "Prioritas", "Waktu"];
    const rows = laporanWilayah.map((l) => [
      l.id,
      `"${(l.judul || "").replace(/"/g, '""')}"`,
      getKategori(l.kategori).nama,
      STATUS_LABEL[l.status],
      wilayahInfo?.nama ?? l.wilayah,
      `"${(l.lokasi.alamat || "").replace(/"/g, '""')}"`,
      l.sla,
      l.ai.priorityScore.toFixed(1),
      l.waktu,
    ]);
    const csv = [header.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `monitoring-kepala-${wilayahId}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!hydrated || !user || user.role !== "kepala") {
    return (
      <div className="grid min-h-[60vh] place-items-center text-sm text-sage">
        Memuat portal monitoring Kepala Dinas…
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-ground pb-20 text-cream">
      <main className="mx-auto max-w-7xl px-3.5 pt-4 sm:px-6 sm:pt-6">
        {/* Header Read-Only Pimpinan */}
        <div className="mb-6 flex flex-col justify-between gap-4 border-b border-ink-300/40 pb-5 sm:flex-row sm:items-center">
          <div className="flex min-w-0 items-center gap-3">
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-tan/15 text-tan">
              <Building2 size={24} />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-display text-xl font-extrabold text-cream-hi sm:text-2xl md:text-3xl">
                  Monitoring Kepala Dinas
                </h1>
                <span className="inline-flex items-center gap-1 rounded-full border border-tan/40 bg-tan/15 px-2.5 py-0.5 text-[11px] font-extrabold text-tan">
                  <Eye size={12} /> Hanya Lihat (Read-Only)
                </span>
              </div>
              <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-sage sm:text-sm">
                <span className="inline-flex items-center gap-1 font-semibold text-success">
                  <MapPin size={14} /> {wilayahInfo?.nama ?? wilayahId}
                </span>
                <span>•</span>
                <span>{user.nama} ({user.email})</span>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex rounded-2xl border border-ink-300/40 bg-surface p-1">
              {(
                [
                  { id: "ringkasan", label: "Ringkasan", icon: BarChart3 },
                  { id: "laporan", label: "Daftar Laporan", icon: FileText },
                  { id: "peta", label: "Peta Wilayah", icon: MapIcon },
                ] as const
              ).map((t) => {
                const Icon = t.icon;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setTab(t.id)}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-extrabold transition ${
                      tab === t.id ? "bg-brand-600 text-white shadow-sm" : "text-sage hover:text-cream"
                    }`}
                  >
                    <Icon size={14} /> {t.label}
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={exportCsv}
              className="inline-flex items-center gap-1.5 rounded-xl border border-ink-300 bg-surface px-3.5 py-2.5 text-xs font-bold text-cream-hi hover:border-tan hover:text-tan"
            >
              <Download size={14} /> Ekspor CSV
            </button>
          </div>
        </div>

        {/* Banner Informasi Pemisahan Kewenangan */}
        <div className="mb-6 flex items-start gap-3 rounded-2xl border border-tan/30 bg-tan/10 p-4 text-xs leading-relaxed text-cream">
          <Lock size={16} className="mt-0.5 shrink-0 text-tan" />
          <div>
            <p className="font-bold text-cream-hi">Hak Akses Eksekutif — Khusus Pengawasan (Read-Only)</p>
            <p className="mt-0.5 text-sage-pale">
              Halaman ini dirancang khusus bagi Kepala Dinas untuk memantau kinerja wilayah, kepatuhan SLA, dan bukti hasil penanganan.
              Seluruh operasional verifikasi laporan masuk, penugasan petugas lapangan, dan permintaan revisi dikelola oleh <strong>Staf Dinas</strong> di portal operasional.
            </p>
          </div>
        </div>

        {/* KPI Cards */}
        <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-2xl border border-ink-300/40 bg-surface p-4">
            <div className="flex items-center justify-between text-xs text-sage">
              <span>Total Laporan</span>
              <FileText size={15} className="text-tan" />
            </div>
            <p className="mt-2 font-display text-2xl font-extrabold text-cream-hi">{stats.total}</p>
            <p className="mt-1 text-[11px] text-sage">{stats.baru} menunggu verifikasi staf</p>
          </div>
          <div className="rounded-2xl border border-ink-300/40 bg-surface p-4">
            <div className="flex items-center justify-between text-xs text-sage">
              <span>Sedang Ditangani</span>
              <Clock size={15} className="text-amber-400" />
            </div>
            <p className="mt-2 font-display text-2xl font-extrabold text-cream-hi">{stats.proses}</p>
            <p className="mt-1 text-[11px] text-sage">Dikerjakan petugas lapangan</p>
          </div>
          <div className="rounded-2xl border border-ink-300/40 bg-surface p-4">
            <div className="flex items-center justify-between text-xs text-sage">
              <span>Tuntas</span>
              <CheckCircle2 size={15} className="text-success" />
            </div>
            <p className="mt-2 font-display text-2xl font-extrabold text-success">{stats.selesai}</p>
            <p className="mt-1 text-[11px] text-sage">Tingkat penyelesaian {stats.persenTuntas}%</p>
          </div>
          <div className="rounded-2xl border border-ink-300/40 bg-surface p-4">
            <div className="flex items-center justify-between text-xs text-sage">
              <span>Melewati SLA</span>
              <AlertTriangle size={15} className="text-danger" />
            </div>
            <p className="mt-2 font-display text-2xl font-extrabold text-danger">{stats.overdue}</p>
            <p className="mt-1 text-[11px] text-sage">Perlu evaluasi pimpinan</p>
          </div>
        </div>

        {/* Tab Ringkasan */}
        {tab === "ringkasan" && (
          <div className="space-y-6">
            <CityInsightsAI laporan={laporanWilayah} />

            <div className="rounded-2xl border border-ink-300/40 bg-surface p-5">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="font-display text-base font-extrabold text-cream-hi">
                  Distribusi Kategori di {wilayahInfo?.nama}
                </h2>
                <span className="text-xs text-sage">{stats.total} laporan tercatat</span>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {KATEGORI.map((k) => {
                  const jml = laporanWilayah.filter((l) => l.kategori === k.id).length;
                  const pct = stats.total > 0 ? Math.round((jml / stats.total) * 100) : 0;
                  return (
                    <div key={k.id} className="rounded-xl border border-ink-300/30 bg-ground/60 p-3.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-cream-hi">{k.nama}</span>
                        <span className="font-mono text-tan">{jml} ({pct}%)</span>
                      </div>
                      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-ink-300/40">
                        <div className="h-full rounded-full bg-tan" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* Tab Daftar Laporan (Read-Only) */}
        {tab === "laporan" && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-ink-300/40 bg-surface p-3">
              <div className="relative flex-1 min-w-[200px]">
                <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sage" />
                <input
                  type="text"
                  value={cari}
                  onChange={(e) => setCari(e.target.value)}
                  placeholder="Cari nomor tiket, judul, atau lokasi…"
                  className="w-full rounded-xl border border-ink-300 bg-ground py-2 pl-9 pr-3 text-xs text-cream-hi outline-none focus:border-tan"
                />
              </div>
              <select
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
                className="rounded-xl border border-ink-300 bg-ground px-3 py-2 text-xs text-cream-hi outline-none"
              >
                <option value="all">Semua Status</option>
                <option value="reported">Dilaporkan</option>
                <option value="verified">Diverifikasi Staf</option>
                <option value="assigned">Ditugaskan</option>
                <option value="in_progress">Sedang Ditangani</option>
                <option value="resolved">Selesai</option>
              </select>
              <select
                value={filterKat}
                onChange={(e) => setFilterKat(e.target.value)}
                className="rounded-xl border border-ink-300 bg-ground px-3 py-2 text-xs text-cream-hi outline-none"
              >
                <option value="all">Semua Kategori</option>
                {KATEGORI.map((k) => (
                  <option key={k.id} value={k.id}>{k.nama}</option>
                ))}
              </select>
            </div>

            <div className="overflow-hidden rounded-2xl border border-ink-300/40 bg-surface">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-ink-300/40 bg-ground/60 text-[11px] uppercase tracking-wider text-sage">
                    <tr>
                      <th className="px-4 py-3">Tiket &amp; Judul</th>
                      <th className="px-4 py-3">Kategori</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">SLA</th>
                      <th className="px-4 py-3">Petugas</th>
                      <th className="px-4 py-3 text-right">Detail</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-ink-300/30">
                    {filtered.map((l) => {
                      const sla = evaluateSla({ waktu: l.waktu, sla: l.sla, kategori: l.kategori, status: l.status });
                      return (
                        <tr key={l.id} className="hover:bg-ground/40">
                          <td className="px-4 py-3">
                            <p className="font-mono text-[11px] text-tan">{l.id}</p>
                            <p className="font-bold text-cream-hi">{l.judul}</p>
                            <p className="text-[11px] text-sage">{l.lokasi.alamat}</p>
                          </td>
                          <td className="px-4 py-3 text-sage-pale">{getKategori(l.kategori).nama}</td>
                          <td className="px-4 py-3">
                            <Chip tone={statusTone(l.status)}>{STATUS_LABEL[l.status]}</Chip>
                          </td>
                          <td className="px-4 py-3">
                            <span className={sla.state === "overdue" ? "font-bold text-danger" : "text-sage-pale"}>
                              {sla.label}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-sage-pale">{l.petugasNama || "—"}</td>
                          <td className="px-4 py-3 text-right">
                            <button
                              type="button"
                              onClick={() => setDetail(l)}
                              className="inline-flex items-center gap-1 rounded-lg border border-ink-300 bg-ground px-2.5 py-1.5 text-[11px] font-bold text-cream-hi hover:border-tan hover:text-tan"
                            >
                              <Eye size={12} /> Lihat
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                    {filtered.length === 0 && (
                      <tr>
                        <td colSpan={6} className="px-4 py-10 text-center text-sage">
                          Tidak ada laporan yang cocok dengan filter saat ini.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* Tab Peta Wilayah */}
        {tab === "peta" && (
          <div className="h-[540px] overflow-hidden rounded-2xl border border-ink-300/40 bg-surface">
            <AdminMap fill wilayahFilter={wilayahId} onSelectLaporan={(l) => setDetail(l)} />
          </div>
        )}
      </main>

      {/* Modal Detail Read-Only */}
      {detail && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-ink-300 bg-surface p-5 shadow-2xl">
            <div className="flex items-start justify-between gap-3 border-b border-ink-300/40 pb-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs font-bold text-tan">{detail.id}</span>
                  <Chip tone={statusTone(detail.status)}>{STATUS_LABEL[detail.status]}</Chip>
                  <span className="inline-flex items-center gap-1 rounded-full border border-tan/30 bg-tan/10 px-2 py-0.5 text-[10px] font-bold text-tan">
                    <Eye size={10} /> Read-Only
                  </span>
                </div>
                <h3 className="mt-1.5 font-display text-lg font-extrabold text-cream-hi">{detail.judul}</h3>
                <p className="mt-0.5 text-xs text-sage">{detail.lokasi.alamat}</p>
              </div>
              <button
                type="button"
                onClick={() => setDetail(null)}
                className="rounded-lg p-1.5 text-sage hover:bg-ground hover:text-cream"
                aria-label="Tutup detail"
              >
                <X size={18} />
              </button>
            </div>

            <div className="mt-4 space-y-4">
              {(() => {
                const fotoAwal = getFotoUrls(detail)[0];
                const fotoBukti = detail.buktiPetugas?.fotoUrls?.[0];
                if (fotoAwal && fotoBukti) {
                  return <BeforeAfterSlider beforeSrc={fotoAwal} afterSrc={fotoBukti} alt={detail.judul} />;
                }
                if (fotoAwal) {
                  return (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={fotoAwal} alt={detail.judul} className="max-h-64 w-full rounded-xl object-cover" />
                  );
                }
                return null;
              })()}

              <div className="grid grid-cols-2 gap-3 rounded-xl border border-ink-300/30 bg-ground/60 p-3.5 text-xs">
                <div>
                  <span className="text-sage">Pelapor:</span>
                  <p className="font-bold text-cream-hi">{detail.pelapor}</p>
                </div>
                <div>
                  <span className="text-sage">Petugas Lapangan:</span>
                  <p className="font-bold text-cream-hi">{detail.petugasNama || "Belum ditugaskan Staf"}</p>
                </div>
                <div>
                  <span className="text-sage">Kategori:</span>
                  <p className="font-bold text-cream-hi">{getKategori(detail.kategori).nama}</p>
                </div>
                <div>
                  <span className="text-sage">Target SLA:</span>
                  <p className="font-bold text-cream-hi">{detail.sla}</p>
                </div>
              </div>

              {detail.buktiPetugas?.catatan && (
                <div className="rounded-xl border border-success/30 bg-success-bg/40 p-3.5 text-xs">
                  <p className="font-bold text-success">Catatan Bukti Petugas</p>
                  <p className="mt-1 text-cream">{detail.buktiPetugas.catatan}</p>
                </div>
              )}

              <div>
                <p className="mb-2 text-xs font-bold uppercase tracking-wider text-sage">Riwayat Aktivitas</p>
                <RiwayatAktivitas laporanId={detail.id} />
              </div>

              <p className="rounded-xl border border-ink-300/40 bg-ground/50 px-3 py-2 text-[11px] text-sage">
                Akun Kepala Dinas hanya menampilkan informasi pemantauan. Perubahan status dan penugasan dilakukan oleh Staf Dinas.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
