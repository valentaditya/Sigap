"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useApp } from "@/lib/store";
import { Chip } from "@/components/Chip";
import { Reveal } from "@/components/Reveal";
import { EvidenceVerifyCard } from "@/components/EvidenceVerifyCard";
import { RiwayatAktivitas } from "@/components/RiwayatAktivitas";
import type { DispatchPlanResult } from "@/app/api/ai/dispatch-plan/route";
import ProfileClient from "../profil/ProfileClient";
import {
  KATEGORI,
  WILAYAH,
  STATUS_LABEL_ID as STATUS_LABEL,
  statusTone,
  priorityColor,
  priorityLabel,
  getKategori,
  KEGIATAN,
  KEGIATAN_LABEL,
  TREN_BULANAN,
  getFotoUrls,
  type Laporan,
  type StatusId,
  type WilayahId,
} from "@/lib/data";
import {
  FileText,
  Clock,
  CheckCircle2,
  TrendingUp,
  Flame,
  MapPin,
  Search,
  Filter,
  Sparkles,
  ShieldAlert,
  Building2,
  X,
  Map as MapIcon,
  CheckSquare,
  Home,
  BarChart3,
  History,
  Activity,
  User,
  ArrowRight,
  Layers,
  AlertCircle,
  Camera,
  Siren,
} from "lucide-react";
import dynamic from "next/dynamic";
import { useKunciGulir } from "@/lib/useKunciGulir";

const AdminMap = dynamic(() => import("@/components/AdminMap").then((m) => m.AdminMap), {
  ssr: false,
  loading: () => <div className="grid h-full place-items-center text-sm text-ink-500">Memuat peta…</div>,
});

const ChartBox = dynamic(() => import("@/components/ChartBox").then((m) => m.ChartBox), {
  ssr: false,
  loading: () => <div className="grid h-[260px] place-items-center text-xs text-ink-500">Memuat grafik…</div>,
});

type TabDinas = "home" | "analitik" | "laporan" | "profil";
type SubTabLaporan = "semua" | "riwayat";
type TimeRange = "hari_ini" | "minggu_ini" | "bulan_ini" | "tahun_ini" | "all";

export default function DinasClient() {
  const { user, laporanWarga, updateLaporanStatus, tugaskanPetugas, mintaRevisi, tambahNotif, sinyalDarurat, hapusSinyalDarurat } = useApp();
  const router = useRouter();

  // Redirect jika bukan staf dinas
  useEffect(() => {
    if (user && user.role !== "dinas") {
      router.replace(user.role === "admin" ? "/dashboard" : user.role === "kepala" ? "/kepala" : "/warga");
    } else if (!user) {
      let isLoggingOut = false;
      try {
        isLoggingOut = sessionStorage.getItem("sigap_logging_out") === "1";
        if (isLoggingOut) sessionStorage.removeItem("sigap_logging_out");
      } catch {}
      router.replace(isLoggingOut ? "/" : "/login?role=dinas");
    }
  }, [user, router]);

  const [activeTab, setActiveTab] = useState<TabDinas>("home");
  const [subTabLaporan, setSubTabLaporan] = useState<SubTabLaporan>("semua");
  const [search, setSearch] = useState("");
  const [filterKategori, setFilterKategori] = useState("all");
  const [filterStatus, setFilterStatus] = useState("all");
  const [selectedLaporanAwal, setSelectedLaporan] = useState<Laporan | null>(null);
  // Detail yang dibuka selalu memakai data terbaru dari server (polling / setelah aksi).
  const selectedLaporan = useMemo(
    () =>
      selectedLaporanAwal
        ? laporanWarga.find((l) => l.id === selectedLaporanAwal.id) ?? selectedLaporanAwal
        : null,
    [selectedLaporanAwal, laporanWarga]
  );
  const [dispatchPlan, setDispatchPlan] = useState<DispatchPlanResult | null>(null);
  const [dispatchLoading, setDispatchLoading] = useState(false);

  useEffect(() => {
    setDispatchPlan(null);
  }, [selectedLaporan?.id]);

  async function handleGenerateDispatch(l: Laporan) {
    if (dispatchLoading) return;
    setDispatchLoading(true);
    try {
      const res = await fetch("/api/ai/dispatch-plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          judul: l.judul,
          kategori: l.kategori,
          deskripsi: l.ai.dampak || l.lokasi.alamat,
          alamat: l.lokasi.alamat,
          priorityScore: l.ai.priorityScore,
        }),
      });
      const json = await res.json();
      if (json.success && json.data) {
        setDispatchPlan(json.data);
      }
    } catch {}
    setDispatchLoading(false);
  }
  const [lightboxFoto, setLightboxFoto] = useState<string | null>(null);

  // Modal Revisi Bukti oleh Dinas
  const [revisionModalLaporan, setRevisionModalLaporan] = useState<Laporan | null>(null);
  const [catatanRevisiText, setCatatanRevisiText] = useState("");

  // Modal Tugaskan / Alihkan Petugas (Tahap 4: penugasan ke petugas tertentu)
  const [assignModalLaporan, setAssignModalLaporan] = useState<Laporan | null>(null);
  const [daftarPetugas, setDaftarPetugas] = useState<{ id: string; nama: string; wilayah: string | null; tugas_aktif: number }[]>([]);
  const [petugasDipilih, setPetugasDipilih] = useState("");
  const [memuatPetugas, setMemuatPetugas] = useState(false);

  // Modal Tutup laporan dengan catatan (tanpa bukti petugas)
  const [tutupModalLaporan, setTutupModalLaporan] = useState<Laporan | null>(null);
  const [catatanTutup, setCatatanTutup] = useState("");
  useKunciGulir(!!selectedLaporan || !!lightboxFoto || !!revisionModalLaporan || !!assignModalLaporan || !!tutupModalLaporan);

  // Pesan penolakan dari server untuk aksi terakhir
  const [aksiError, setAksiError] = useState<string | null>(null);
  const [aksiBerjalan, setAksiBerjalan] = useState(false);
  // Naik setiap aksi selesai di server → riwayat dimuat ulang setelah log tercatat
  // (perubahan status optimistis terjadi SEBELUM server mencatat aktivitas).
  const [versiRiwayat, setVersiRiwayat] = useState(0);

  // SOS Toast alert real-time
  const [sosToast, setSosToast] = useState<typeof sinyalDarurat[0] | null>(null);
  const prevSosCountRef = useRef(0);

  // Time Range Filter untuk Analitik
  const [analitikTimeRange, setAnalitikTimeRange] = useState<TimeRange>("all");

  const dinasWilayah = user?.wilayah ?? "sleman";
  const wilayahInfo = useMemo(() => WILAYAH.find((w) => w.id === dinasWilayah)!, [dinasWilayah]);
  const [mapWilayahFilter, setMapWilayahFilter] = useState<WilayahId | "semua">(dinasWilayah);

  useEffect(() => {
    if (dinasWilayah) setMapWilayahFilter(dinasWilayah);
  }, [dinasWilayah]);

  const liveLaporan = useMemo(() => {
    return laporanWarga.filter((l) => l.wilayah === dinasWilayah);
  }, [laporanWarga, dinasWilayah]);

  // Sinyal SOS darurat yang masuk ke wilayah dinas ini
  const sosDinas = useMemo(() => {
    return sinyalDarurat.filter((s) => s.wilayah === dinasWilayah);
  }, [sinyalDarurat, dinasWilayah]);

  // Pantau sosDinas — munculkan toast saat ada SOS baru
  useEffect(() => {
    const dinasCount = sosDinas.length;
    if (dinasCount > prevSosCountRef.current && dinasCount > 0) {
      setSosToast(sosDinas[0]);
      // Auto-dismiss setelah 8 detik
      const t = setTimeout(() => setSosToast(null), 8000);
      return () => clearTimeout(t);
    }
    prevSosCountRef.current = dinasCount;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sosDinas.length]);

  // Live laporan terfilter rentang waktu analitik
  const liveLaporanAnalitik = useMemo(() => {
    if (analitikTimeRange === "all") return liveLaporan;
    const now = new Date("2026-01-15T23:59:59+07:00").getTime();
    const dayMs = 24 * 60 * 60 * 1000;
    return liveLaporan.filter((l) => {
      const t = new Date(l.waktu).getTime();
      const diffDays = (now - t) / dayMs;
      if (analitikTimeRange === "hari_ini") return diffDays <= 1;
      if (analitikTimeRange === "minggu_ini") return diffDays <= 7;
      if (analitikTimeRange === "bulan_ini") return diffDays <= 30;
      if (analitikTimeRange === "tahun_ini") return diffDays <= 365;
      return true;
    });
  }, [liveLaporan, analitikTimeRange]);

  // Filtered laporan berdasarkan subTab & dropdown
  const filteredLaporan = useMemo(() => {
    return liveLaporan.filter((l) => {
      const matchSub = subTabLaporan === "riwayat" ? l.status === "resolved" : true;
      const matchSearch =
        l.judul.toLowerCase().includes(search.toLowerCase()) ||
        l.id.toLowerCase().includes(search.toLowerCase()) ||
        l.lokasi.alamat.toLowerCase().includes(search.toLowerCase());
      const matchKategori = filterKategori === "all" || l.kategori === filterKategori;
      const matchStatus = filterStatus === "all" || l.status === filterStatus;
      return matchSub && matchSearch && matchKategori && matchStatus;
    });
  }, [liveLaporan, subTabLaporan, search, filterKategori, filterStatus]);

  // Log kegiatan hari ini untuk wilayah ini
  const logHariIni = useMemo(() => {
    const idsWilayah = new Set(liveLaporan.map((l) => l.id));
    const hariIniLogs = KEGIATAN["2026-01-15"] ?? [];
    return hariIniLogs.filter((k) => idsWilayah.has(k.laporanId));
  }, [liveLaporan]);
  // Pie Chart Data
  const pieLabels = useMemo(() => KATEGORI.map((k) => k.nama), []);
  const pieData = useMemo(
    () => KATEGORI.map((k) => liveLaporanAnalitik.filter((l) => l.kategori === k.id).length),
    [liveLaporanAnalitik]
  );
  const pieColors = useMemo(() => KATEGORI.map((k) => k.warna), []);

  if (!user || user.role !== "dinas") return null;

  // KPIs Summary metrics
  const total = liveLaporan.length;
  const baru = liveLaporan.filter((l) => l.status === "reported").length;
  const diproses = liveLaporan.filter((l) => ["verified", "assigned", "in_progress"].includes(l.status)).length;
  const selesai = liveLaporan.filter((l) => l.status === "resolved").length;
  const mendesak = liveLaporan.filter((l) => l.ai.priorityScore >= 7.5 && l.status !== "resolved").length;
  const laporanPerluPenanganan = liveLaporan
    .filter((l) => l.status !== "resolved")
    .sort((a, b) => b.ai.priorityScore - a.ai.priorityScore);

  const handleUpdateStatus = async (id: string, nextStatus: StatusId, catatan?: string) => {
    setAksiError(null);
    setAksiBerjalan(true);
    const hasil = await updateLaporanStatus(id, nextStatus, catatan);
    setAksiBerjalan(false);
    setVersiRiwayat((v) => v + 1);
    if (!hasil.ok) {
      setAksiError(hasil.error ?? "Aksi ditolak server.");
      return false;
    }
    tambahNotif({
      judul: "Status Laporan Diperbarui",
      pesan: `Laporan ${id} kini berstatus: ${STATUS_LABEL[nextStatus]}.`,
      waktu: "Baru saja",
      tone: nextStatus === "resolved" ? "success" : "warning",
    });
    return true;
  };

  async function bukaModalTugaskan(l: Laporan) {
    setAssignModalLaporan(l);
    setPetugasDipilih("");
    setAksiError(null);
    setMemuatPetugas(true);
    try {
      const res = await fetch("/api/petugas", { cache: "no-store" });
      const json = res.ok ? await res.json() : null;
      setDaftarPetugas(Array.isArray(json?.data) ? json.data : []);
    } catch {
      setDaftarPetugas([]);
    }
    setMemuatPetugas(false);
  }

  async function kirimPenugasan() {
    if (!assignModalLaporan || !petugasDipilih) return;
    setAksiError(null);
    setAksiBerjalan(true);
    const target = assignModalLaporan;
    const hasil = await tugaskanPetugas(target.id, petugasDipilih);
    setAksiBerjalan(false);
    setVersiRiwayat((v) => v + 1);
    if (!hasil.ok) {
      setAksiError(hasil.error ?? "Penugasan ditolak server.");
      return;
    }
    const nama = daftarPetugas.find((p) => p.id === petugasDipilih)?.nama ?? "petugas";
    tambahNotif({
      judul: target.assignedTo ? "Petugas Dialihkan" : "Laporan Ditugaskan",
      pesan: `${target.id} ditugaskan ke ${nama}.`,
      waktu: "Baru saja",
      tone: "info",
    });
    setAssignModalLaporan(null);
  }

  return (
    <div className="min-h-screen bg-ground pb-12">

      {/* ===== SOS TOAST ALERT — muncul di pojok kanan atas saat SOS baru masuk ===== */}
      {sosToast && (
        <div
          role="alertdialog"
          aria-live="assertive"
          aria-label="Peringatan darurat masuk"
          style={{
            position: "fixed",
            top: "76px",
            right: "16px",
            left: "16px",
            margin: "0 auto",
            zIndex: 9999,
            width: "min(400px, calc(100vw - 32px))",
            animation: "sos-toast-in 0.4s cubic-bezier(0.34,1.56,0.64,1) forwards",
          }}
        >
          <style>{`
            @keyframes sos-toast-in {
              0%   { opacity: 0; transform: translateY(-20px) scale(0.9); }
              100% { opacity: 1; transform: translateY(0) scale(1); }
            }
            @keyframes sos-siren-spin {
              0%   { transform: rotate(-15deg); }
              50%  { transform: rotate(15deg); }
              100% { transform: rotate(-15deg); }
            }
          `}</style>
          <div
            style={{
              background: "linear-gradient(135deg, #7f1d1d 0%, #991b1b 50%, #b91c1c 100%)",
              border: "2px solid #E02424",
              borderRadius: "20px",
              padding: "18px 20px",
              boxShadow: "0 0 40px rgba(224,36,36,0.5), 0 20px 60px rgba(0,0,0,0.4)",
              position: "relative",
              overflow: "hidden",
            }}
          >
            {/* Scanline pulse background */}
            <div style={{
              position: "absolute", inset: 0, borderRadius: "18px",
              background: "rgba(255,255,255,0.04)",
              animation: "pulse 1.2s ease-in-out infinite",
              pointerEvents: "none",
            }} />

            {/* Header */}
            <div style={{ display: "flex", alignItems: "center", gap: "12px", marginBottom: "12px", position: "relative" }}>
              <span style={{
                display: "flex", width: "44px", height: "44px", flexShrink: 0,
                alignItems: "center", justifyContent: "center",
                borderRadius: "12px", background: "rgba(255,255,255,0.15)",
                animation: "sos-siren-spin 0.8s ease-in-out infinite",
              }}>
                <Siren size={24} color="#fff" />
              </span>
              <div style={{ flex: 1 }}>
                <p style={{ margin: 0, fontSize: "10px", fontWeight: 800, letterSpacing: "0.12em", textTransform: "uppercase", color: "rgba(255,200,200,0.85)" }}>
                  Sinyal Darurat Masuk
                </p>
                <h4 style={{ margin: "2px 0 0", fontSize: "15px", fontWeight: 900, color: "#fff", lineHeight: 1.3 }}>
                  {sosToast.jenisLabel}
                </h4>
              </div>
              <button
                onClick={() => setSosToast(null)}
                aria-label="Tutup peringatan darurat"
                style={{
                  background: "rgba(255,255,255,0.12)", border: "none", borderRadius: "8px",
                  width: "28px", height: "28px", cursor: "pointer",
                  display: "flex", alignItems: "center", justifyContent: "center",
                  color: "#fff", flexShrink: 0,
                }}
              >
                <X size={14} />
              </button>
            </div>

            {/* Info detail */}
            <div style={{ position: "relative", display: "flex", flexDirection: "column", gap: "6px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "12px", color: "rgba(255,220,220,0.9)", fontWeight: 600 }}>
                <MapPin size={13} style={{ flexShrink: 0 }} />
                <span>Pelapor: <strong style={{ color: "#fff" }}>{sosToast.pelapor}</strong></span>
              </div>
              <div style={{ fontFamily: "monospace", fontSize: "11px", color: "rgba(255,190,190,0.75)", paddingLeft: "19px" }}>
                📍 {sosToast.lat.toFixed(5)}, {sosToast.lng.toFixed(5)}
              </div>
              <div style={{ fontSize: "11px", color: "rgba(255,200,200,0.7)", paddingLeft: "19px" }}>
                {new Date(sosToast.waktu).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
              </div>
            </div>

            {/* Action buttons */}
            <div style={{ position: "relative", marginTop: "14px", display: "flex", gap: "8px" }}>
              <button
                onClick={() => { setActiveTab("home"); setSosToast(null); }}
                style={{
                  flex: 1, padding: "9px 14px", borderRadius: "10px",
                  background: "#fff", color: "#b91c1c",
                  border: "none", fontWeight: 800, fontSize: "12px",
                  cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: "6px",
                }}
              >
                <MapPin size={13} /> Lihat di Peta
              </button>
              <button
                onClick={() => hapusSinyalDarurat(sosToast.id)}
                style={{
                  padding: "9px 14px", borderRadius: "10px",
                  background: "rgba(255,255,255,0.15)", color: "#fff",
                  border: "1px solid rgba(255,255,255,0.2)", fontWeight: 700, fontSize: "12px",
                  cursor: "pointer",
                }}
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      <main className="mx-auto max-w-7xl px-3.5 sm:px-6 pt-4 sm:pt-6">
        {/* Header Dinas & Navigasi Tab */}
        <div className="anim-fade-up mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-ink-300/40 pb-5">
          <div className="flex min-w-0 items-center gap-3">
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-success-bg text-success shadow-inner">
              <Building2 size={24} />
            </span>
            <div className="min-w-0">
              <h1 className="font-display text-xl sm:text-2xl md:text-3xl font-extrabold text-cream-hi">
                Portal Staf Dinas
              </h1>
              <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs sm:text-sm font-semibold text-success">
                <MapPin size={14} /> {wilayahInfo?.nama} <span className="min-w-0 break-all text-ink-500 font-normal">• Operasional Laporan Masuk &amp; Penugasan</span>
              </p>
            </div>
          </div>

          {/* Navigation Tabs (Home, Analitik, Laporan) */}
          <div className="grid w-full grid-cols-2 gap-1.5 rounded-2xl border border-ink-300/40 bg-surface p-1.5 shadow-sm sm:flex sm:w-auto sm:items-center sm:overflow-x-auto sm:no-scrollbar">
            <button
              onClick={() => setActiveTab("home")}
              className={`flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-xl px-3.5 py-2 text-xs font-extrabold transition-all ${
                activeTab === "home"
                  ? "bg-brand-600 text-white shadow-md"
                  : "text-ink-500 hover:text-cream hover:bg-ground/50"
              }`}
            >
              <Home size={15} /> Beranda
            </button>
            <button
              onClick={() => setActiveTab("analitik")}
              className={`flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-xl px-3.5 py-2 text-xs font-extrabold transition-all ${
                activeTab === "analitik"
                  ? "bg-brand-600 text-white shadow-md"
                  : "text-ink-500 hover:text-cream hover:bg-ground/50"
              }`}
            >
              <BarChart3 size={15} /> Analitik
            </button>
            <button
              onClick={() => setActiveTab("laporan")}
              className={`flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-xl px-3.5 py-2 text-xs font-extrabold transition-all ${
                activeTab === "laporan"
                  ? "bg-brand-600 text-white shadow-md"
                  : "text-ink-500 hover:text-cream hover:bg-ground/50"
              }`}
            >
              <FileText size={15} /> Laporan ({total})
            </button>
            <button
              onClick={() => setActiveTab("profil")}
              className={`flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-xl px-3.5 py-2 text-xs font-extrabold transition-all ${
                activeTab === "profil"
                  ? "bg-brand-600 text-white shadow-md"
                  : "text-ink-500 hover:text-cream hover:bg-ground/50"
              }`}
            >
              <User size={15} /> Profil
            </button>
          </div>
        </div>

        {/* TAB 1: HOME */}
        {activeTab === "home" && (
          <Reveal>
            <div className="space-y-6">

              {/* BANNER SINYAL DARURAT SOS */}
              {sosDinas.length > 0 && (
                <div className="relative overflow-hidden rounded-3xl border-2 border-danger bg-danger/10 p-5 shadow-lg shadow-danger/20">
                  <div className="pointer-events-none absolute inset-0 animate-pulse rounded-3xl bg-danger/5" />

                  <div className="relative flex flex-wrap items-start justify-between gap-4">
                    <div className="flex items-center gap-4">
                      <span className="flex h-12 w-12 shrink-0 animate-bounce items-center justify-center rounded-2xl bg-danger text-white shadow-lg shadow-danger/40">
                        <Siren size={24} />
                      </span>
                      <div>
                        <p className="text-xs font-bold uppercase tracking-widest text-danger">Sinyal Darurat Masuk</p>
                        <h3 className="font-display text-xl font-extrabold text-danger">
                          {sosDinas.length} Sinyal Darurat — {sosDinas[0].jenisLabel}
                        </h3>
                        <p className="mt-0.5 text-xs font-medium text-danger/80">
                          Lokasi darurat terlampir. Segera lakukan penanganan.
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        onClick={() => setActiveTab("home")}
                        className="flex items-center gap-1.5 rounded-xl bg-danger px-4 py-2 text-xs font-bold text-white shadow hover:bg-red-700 transition-colors"
                      >
                        <MapPin size={14} /> Lihat di Peta
                      </button>
                      {sosDinas.map((s) => (
                        <button
                          key={s.id}
                          onClick={() => hapusSinyalDarurat(s.id)}
                          title="Tandai sudah ditangani"
                          className="flex items-center gap-1.5 rounded-xl border border-danger/40 bg-danger-bg px-3 py-2 text-xs font-semibold text-danger hover:bg-danger/20 transition-colors"
                        >
                          <X size={12} /> Tutup
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Detail per sinyal */}
                  <div className="relative mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {sosDinas.map((s) => (
                      <div key={s.id} className="flex items-center gap-3 rounded-2xl border border-danger/20 bg-surface/60 p-3">
                        <Siren size={18} className="shrink-0 text-danger" />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-bold text-cream">{s.jenisLabel}</p>
                          <p className="text-xs text-sage">
                            {s.pelapor} · {new Date(s.waktu).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })}
                          </p>
                          <p className="font-mono text-[11px] text-ink-500">
                            📍 {s.lat.toFixed(4)}, {s.lng.toFixed(4)}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* 1. RINGKASAN LAPORAN */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-4">
                {/* Total Laporan Wilayah */}
                <div className="rounded-3xl border border-ink-300/40 bg-surface p-5 shadow-[var(--shadow-card)]">
                  <p className="text-xs font-bold text-ink-500">Total Laporan</p>
                  <p className="font-display text-3xl font-extrabold text-cream mt-2">{total}</p>
                  <p className="text-xs font-semibold text-brand-600 mt-2">
                    Wilayah {wilayahInfo?.nama}
                  </p>
                </div>

                {/* Prioritas Darurat */}
                <div className="rounded-3xl border border-danger/30 bg-surface p-5 shadow-[var(--shadow-card)]">
                  <p className="text-xs font-bold text-danger flex items-center gap-1.5">
                    <Flame size={14} className="text-danger shrink-0" /> Prioritas Darurat
                  </p>
                  <p className="font-display text-3xl font-extrabold text-danger mt-2">{mendesak}</p>
                  <p className="text-xs text-ink-500 mt-2">Target respons cepat</p>
                </div>

                {/* Sedang Diproses */}
                <div className="rounded-3xl border border-warning/30 bg-surface p-5 shadow-[var(--shadow-card)]">
                  <p className="text-xs font-bold text-warning">Sedang Diproses</p>
                  <p className="font-display text-3xl font-extrabold text-warning mt-2">{diproses}</p>
                  <p className="text-xs text-ink-500 mt-2">Dalam pengerjaan petugas</p>
                </div>

                {/* Selesai Dituntaskan */}
                <div className="rounded-3xl border border-success/30 bg-surface p-5 shadow-[var(--shadow-card)]">
                  <p className="text-xs font-bold text-success">Selesai</p>
                  <p className="font-display text-3xl font-extrabold text-success mt-2">{selesai}</p>
                  <p className="text-xs font-bold text-success mt-2">
                    {total > 0 ? Math.round((selesai / total) * 100) : 0}% Tingkat Penyelesaian
                  </p>
                </div>
              </div>

              {/* 2. MIDDLE SECTION: PERLU PENANGANAN & PETA MONITORING */}
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
                {/* PERLU PENANGANAN */}
                <div className="flex flex-col justify-between rounded-3xl border border-ink-300/40 bg-surface p-6 shadow-[var(--shadow-card)]">
                  <div>
                    <h3 className="font-display text-base font-extrabold text-cream flex items-center gap-2 mb-4">
                      Perlu Ditangani
                    </h3>

                    {laporanPerluPenanganan.length === 0 ? (
                      <div className="py-8 text-center text-ink-500 text-xs">
                        Tidak ada laporan yang memerlukan penanganan saat ini.
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {laporanPerluPenanganan.slice(0, 4).map((l) => {
                          const isHigh = l.ai.priorityScore >= 8.5;
                          return (
                            <div
                              key={l.id}
                              onClick={() => setSelectedLaporan(l)}
                              className="card-hover flex cursor-pointer items-center justify-between gap-3 rounded-2xl border border-ink-300/30 bg-ground/50 p-4 transition-all hover:border-brand-600/50"
                            >
                              <div className="min-w-0 flex-1">
                                <p className="font-semibold text-cream text-sm truncate">{l.judul}</p>
                                <p className="mt-0.5 text-xs text-ink-500 flex items-center gap-1">
                                  <MapPin size={11} /> {l.lokasi.alamat}
                                </p>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <span className="font-display text-sm font-extrabold text-cream">
                                  {l.ai.priorityScore}
                                </span>
                                <span className={`h-3 w-3 rounded-full ${isHigh ? "bg-danger animate-ping" : "bg-warning"}`} />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <div className="mt-5 border-t border-ink-300/30 pt-4">
                    <button
                      onClick={() => setActiveTab("laporan")}
                      className="text-xs font-extrabold text-brand-600 hover:text-brand-700 flex items-center gap-1.5 transition-all"
                    >
                      Lihat semua <ArrowRight size={14} />
                    </button>
                  </div>
                </div>

                {/* PETA MONITORING */}
                <div className="rounded-3xl border border-ink-300/40 bg-surface p-6 shadow-[var(--shadow-card)] flex flex-col justify-between">
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                      <h3 className="font-display text-base font-extrabold text-cream flex items-center gap-2">
                        Peta Sebaran Laporan
                      </h3>
                      {/* Filter Segmented Peta */}
                      <div className="flex items-center gap-1 rounded-xl bg-ground p-1 border border-ink-300/40 text-xs">
                        <button
                          onClick={() => setMapWilayahFilter("semua")}
                          className={`rounded-lg px-2.5 py-1 font-bold transition-all ${
                            mapWilayahFilter === "semua"
                              ? "bg-brand-600 text-white shadow"
                              : "text-ink-500 hover:text-cream"
                          }`}
                        >
                          Semua DIY
                        </button>
                        <button
                          onClick={() => setMapWilayahFilter(dinasWilayah)}
                          className={`rounded-lg px-2.5 py-1 font-bold transition-all ${
                            mapWilayahFilter === dinasWilayah
                              ? "bg-brand-600 text-white shadow"
                              : "text-ink-500 hover:text-cream"
                          }`}
                        >
                          {wilayahInfo?.nama}
                        </button>
                      </div>
                    </div>

                    <div className="h-[230px] w-full overflow-hidden rounded-2xl border border-ink-300/40">
                      <AdminMap fill={true} wilayahFilter={mapWilayahFilter} />
                    </div>
                  </div>

                  <div className="mt-4 flex items-center justify-between border-t border-ink-300/30 pt-3">
                    <span className="text-xs font-bold text-cream">
                      {mapWilayahFilter === "semua"
                        ? `${laporanWarga.filter((l) => l.status !== "resolved").length} titik aktif (DIY)`
                        : `${laporanPerluPenanganan.length} titik aktif (${wilayahInfo?.nama})`}
                    </span>
                    <span className="text-xs text-ink-500 font-medium">
                      Peta Wilayah
                    </span>
                  </div>
                </div>
              </div>

              {/* 3. AKTIVITAS TERKINI */}
              <div className="rounded-3xl border border-ink-300/40 bg-surface p-6 shadow-[var(--shadow-card)]">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="font-display text-base font-extrabold text-cream flex items-center gap-2">
                    Aktivitas Terkini
                  </h3>
                  <span className="text-xs font-bold text-ink-500">Hari ini</span>
                </div>

                {logHariIni.length === 0 ? (
                  <div className="py-8 text-center text-ink-500 text-xs">
                    Belum ada aktivitas hari ini.
                  </div>
                ) : (
                  <div className="space-y-4">
                    {logHariIni.slice(0, 5).map((log) => (
                      <div
                        key={log.id}
                        className="flex items-start gap-4 rounded-2xl border border-ink-300/30 bg-ground/50 p-4 transition-all hover:bg-ground/80"
                      >
                        <span className="font-mono text-xs font-bold text-brand-600 shrink-0 mt-0.5">
                          {log.jam}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="font-bold text-cream text-sm">{log.aktor}</p>
                          <p className="mt-0.5 text-xs text-ink-700 font-medium">{log.catatan}</p>
                          <span className="mt-1.5 inline-block font-mono text-[10px] font-bold text-ink-500">
                            ID: {log.laporanId}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </Reveal>
        )}

        {/* ============================================================
            TAB 2: ANALITIK (Grafik Tren, Chart Batang & Pie, SLA, Filter Rentang Waktu)
           ============================================================ */}
        {activeTab === "analitik" && (
          <Reveal>
            <div className="space-y-6">
              {/* FILTER RENTANG WAKTU ANALITIK */}
              <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-ink-300/40 bg-surface p-5 shadow-sm">
                <div>
                  <h3 className="font-display text-sm font-extrabold text-cream flex items-center gap-2">
                    <Filter size={16} className="text-brand-600" /> Rentang Waktu
                  </h3>
                  <p className="text-xs text-ink-500 mt-0.5">
                    Pilih periode untuk melihat data statistik
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5 rounded-2xl bg-ground p-1.5 border border-ink-300/40 text-xs">
                  <button
                    onClick={() => setAnalitikTimeRange("hari_ini")}
                    className={`rounded-xl px-3 py-1.5 font-extrabold transition-all ${
                      analitikTimeRange === "hari_ini"
                        ? "bg-brand-600 text-white shadow"
                        : "text-ink-500 hover:text-cream"
                    }`}
                  >
                    Hari Ini
                  </button>
                  <button
                    onClick={() => setAnalitikTimeRange("minggu_ini")}
                    className={`rounded-xl px-3 py-1.5 font-extrabold transition-all ${
                      analitikTimeRange === "minggu_ini"
                        ? "bg-brand-600 text-white shadow"
                        : "text-ink-500 hover:text-cream"
                    }`}
                  >
                    Minggu Ini
                  </button>
                  <button
                    onClick={() => setAnalitikTimeRange("bulan_ini")}
                    className={`rounded-xl px-3 py-1.5 font-extrabold transition-all ${
                      analitikTimeRange === "bulan_ini"
                        ? "bg-brand-600 text-white shadow"
                        : "text-ink-500 hover:text-cream"
                    }`}
                  >
                    Bulan Ini
                  </button>
                  <button
                    onClick={() => setAnalitikTimeRange("tahun_ini")}
                    className={`rounded-xl px-3 py-1.5 font-extrabold transition-all ${
                      analitikTimeRange === "tahun_ini"
                        ? "bg-brand-600 text-white shadow"
                        : "text-ink-500 hover:text-cream"
                    }`}
                  >
                    Tahun Ini
                  </button>
                  <button
                    onClick={() => setAnalitikTimeRange("all")}
                    className={`rounded-xl px-3 py-1.5 font-extrabold transition-all ${
                      analitikTimeRange === "all"
                        ? "bg-brand-600 text-white shadow"
                        : "text-ink-500 hover:text-cream"
                    }`}
                  >
                    Semua
                  </button>
                </div>
              </div>

              {/* KPIs Summary Terfilter */}
              {(() => {
                const totalA = liveLaporanAnalitik.length;
                const mendesakA = liveLaporanAnalitik.filter((l) => l.ai.priorityScore >= 9 && l.status !== "resolved").length;
                const diprosesA = liveLaporanAnalitik.filter((l) => ["verified", "assigned", "in_progress"].includes(l.status)).length;
                const selesaiA = liveLaporanAnalitik.filter((l) => l.status === "resolved").length;
                return (
                  <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
                    <div className="rounded-2xl border border-ink-300/40 bg-surface p-5 shadow-sm">
                      <p className="text-xs font-semibold text-ink-500">Total Laporan</p>
                      <p className="font-display text-3xl font-extrabold text-cream mt-1">{totalA}</p>
                      <p className="text-[11px] text-brand-600 mt-1 font-medium">Wilayah {wilayahInfo?.nama}</p>
                    </div>
                    <div className="rounded-2xl border border-danger/30 bg-surface p-5 shadow-sm">
                      <p className="text-xs font-semibold text-danger flex items-center gap-1">
                        <Flame size={13} /> Darurat (Skor ≥ 9)
                      </p>
                      <p className="font-display text-3xl font-extrabold text-danger mt-1">{mendesakA}</p>
                      <p className="text-[11px] text-ink-500 mt-1">&lt; 12 jam</p>
                    </div>
                    <div className="rounded-2xl border border-warning/30 bg-surface p-5 shadow-sm">
                      <p className="text-xs font-semibold text-warning">Sedang Diproses</p>
                      <p className="font-display text-3xl font-extrabold text-warning mt-1">{diprosesA}</p>
                      <p className="text-[11px] text-ink-500 mt-1">Dalam pengerjaan</p>
                    </div>
                    <div className="rounded-2xl border border-success/30 bg-surface p-5 shadow-sm">
                      <p className="text-xs font-semibold text-success">Selesai</p>
                      <p className="font-display text-3xl font-extrabold text-success mt-1">{selesaiA}</p>
                      <p className="text-[11px] text-success mt-1 font-bold">
                        {totalA > 0 ? Math.round((selesaiA / totalA) * 100) : 0}% Selesai
                      </p>
                    </div>
                  </div>
                );
              })()}

              {/* BAR CHART & PIE CHART GRID */}
              <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                {/* 📊 CHART BATANG (BAR CHART) */}
                <div className="rounded-3xl border border-ink-300/40 bg-surface p-6 shadow-sm">
                  <h3 className="font-display text-lg font-extrabold text-cream flex items-center gap-2 mb-1">
                    <BarChart3 size={18} className="text-brand-600" /> Prioritas per Kategori
                  </h3>
                  <p className="text-xs text-ink-500 mb-4">Tingkat prioritas laporan di setiap kategori</p>
                  <ChartBox def={{ kind: "barKatPrio" }} height={280} />
                </div>

                {/* 🍕 CHART PIE (PIE/DOUGHNUT CHART) */}
                <div className="rounded-3xl border border-ink-300/40 bg-surface p-6 shadow-sm">
                  <h3 className="font-display text-lg font-extrabold text-cream flex items-center gap-2 mb-1">
                    <Layers size={18} className="text-brand-600" /> Distribusi Kategori
                  </h3>
                  <p className="text-xs text-ink-500 mb-4">Persentase laporan per kategori di {wilayahInfo?.nama}</p>
                  <ChartBox
                    def={{
                      kind: "doughnut",
                      labels: pieLabels,
                      data: pieData,
                      colors: pieColors,
                    }}
                    height={280}
                  />
                </div>
              </div>

              {/* VISUAL PROGRESS BREAKDOWN & TREN BULANAN SVG */}
              <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                {/* Visual Category Breakdown Progress Bars */}
                <div className="rounded-3xl border border-ink-300/40 bg-surface p-6 shadow-sm">
                  <h3 className="font-display text-lg font-extrabold text-cream flex items-center gap-2 mb-1">
                    <Layers size={18} className="text-brand-600" /> Rincian Kategori
                  </h3>
                  <p className="text-xs text-ink-500 mb-6">Jumlah dan persentase per kategori</p>

                  <div className="space-y-4">
                    {KATEGORI.map((kat) => {
                      const count = liveLaporanAnalitik.filter((l) => l.kategori === kat.id).length;
                      const totalA = liveLaporanAnalitik.length;
                      const pct = totalA > 0 ? Math.round((count / totalA) * 100) : 0;
                      return (
                        <div key={kat.id} className="space-y-1.5">
                          <div className="flex justify-between text-xs font-semibold">
                            <span className="flex items-center gap-2 text-cream">
                              <span className="h-2.5 w-2.5 rounded-full" style={{ background: kat.warna }} />
                              {kat.nama}
                            </span>
                            <span className="text-ink-500">{count} laporan ({pct}%)</span>
                          </div>
                          <div className="h-2.5 w-full overflow-hidden rounded-full bg-ground">
                            <div
                              className="h-full rounded-full transition-all duration-500"
                              style={{ width: `${pct}%`, background: kat.warna }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Visual Bar Chart: Tren Bulanan Progress Bars */}
                <div className="rounded-3xl border border-ink-300/40 bg-surface p-6 shadow-sm">
                  <h3 className="font-display text-lg font-extrabold text-cream flex items-center gap-2 mb-1">
                    <TrendingUp size={18} className="text-brand-600" /> Tren Bulanan
                  </h3>
                  <p className="text-xs text-ink-500 mb-6">Data penanganan 6 bulan terakhir</p>

                  <div className="space-y-4">
                    {TREN_BULANAN.labels.map((bulan, idx) => {
                      const masukVal = TREN_BULANAN.masuk[idx];
                      const selesaiVal = TREN_BULANAN.selesai[idx];
                      const maxVal = 100;
                      return (
                        <div key={bulan} className="space-y-1.5">
                          <div className="flex justify-between text-xs font-semibold">
                            <span className="text-cream">{bulan}</span>
                            <span className="text-ink-500">
                              Masuk: <strong className="text-brand-600">{masukVal}</strong> | Selesai: <strong className="text-success">{selesaiVal}</strong>
                            </span>
                          </div>
                          <div className="h-3 w-full overflow-hidden rounded-full bg-ground flex gap-1">
                            <div
                              className="h-full bg-brand-600 rounded-l-full transition-all duration-500"
                              style={{ width: `${(masukVal / maxVal) * 100}%` }}
                            />
                            <div
                              className="h-full bg-success rounded-r-full transition-all duration-500"
                              style={{ width: `${(selesaiVal / maxVal) * 100}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="mt-6 flex items-center justify-center gap-6 border-t border-ink-300/30 pt-4 text-xs font-semibold">
                    <span className="flex items-center gap-2 text-brand-600">
                      <span className="h-3 w-3 rounded bg-brand-600" /> Laporan Masuk
                    </span>
                    <span className="flex items-center gap-2 text-success">
                      <span className="h-3 w-3 rounded bg-success" /> Laporan Selesai
                    </span>
                  </div>
                </div>
              </div>

              {/* TREN BULANAN LINE CHART & RADAR */}
              <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                <div className="rounded-3xl border border-ink-300/40 bg-surface p-6 shadow-sm">
                  <h3 className="font-display text-lg font-extrabold text-cream flex items-center gap-2 mb-1">
                    <TrendingUp size={18} className="text-brand-600" /> Grafik Laporan Masuk vs Selesai
                  </h3>
                  <p className="text-xs text-ink-500 mb-4">Tren penanganan 6 bulan terakhir</p>
                  <ChartBox def={{ kind: "tren" }} height={260} />
                </div>

                <div className="rounded-3xl border border-ink-300/40 bg-surface p-6 shadow-sm">
                  <h3 className="font-display text-lg font-extrabold text-cream flex items-center gap-2 mb-1">
                    <Sparkles size={18} className="text-brand-600" /> Evaluasi Laporan
                  </h3>
                  <p className="text-xs text-ink-500 mb-4">Rata-rata kelengkapan dan akurasi laporan</p>
                  <ChartBox def={{ kind: "radar" }} height={260} />
                </div>
              </div>
            </div>
          </Reveal>
        )}

        {/* ============================================================
            TAB 3: LAPORAN (Full Laporan & Riwayat Selesai + Filter)
           ============================================================ */}
        {activeTab === "laporan" && (
          <Reveal>
            <div className="space-y-6">
              {/* Sub-tab & Search/Filter Controls */}
              <div className="rounded-3xl border border-ink-300/40 bg-surface p-6 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
                  {/* Sub Tab: Semua vs Riwayat */}
                  <div className="flex items-center gap-2 rounded-xl bg-ground p-1 border border-ink-300/40">
                    <button
                      onClick={() => setSubTabLaporan("semua")}
                      className={`rounded-lg px-4 py-2 text-xs font-extrabold transition-all ${
                        subTabLaporan === "semua"
                          ? "bg-brand-600 text-white shadow"
                          : "text-ink-500 hover:text-cream"
                      }`}
                    >
                      Semua ({liveLaporan.length})
                    </button>
                    <button
                      onClick={() => setSubTabLaporan("riwayat")}
                      className={`rounded-lg px-4 py-2 text-xs font-extrabold transition-all ${
                        subTabLaporan === "riwayat"
                          ? "bg-success text-white shadow"
                          : "text-ink-500 hover:text-cream"
                      }`}
                    >
                      Selesai ({selesai})
                    </button>
                  </div>

                  {/* Filters */}
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative">
                      <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-500" />
                      <input
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder="Cari laporan atau lokasi..."
                        className="h-9.5 rounded-xl border border-ink-300/60 bg-ground pl-8 pr-3 text-xs text-cream placeholder-ink-500 focus:border-brand-600 focus:outline-none"
                      />
                    </div>

                    <select
                      value={filterKategori}
                      onChange={(e) => setFilterKategori(e.target.value)}
                      className="h-9.5 rounded-xl border border-ink-300/60 bg-ground px-3 text-xs text-cream focus:border-brand-600 focus:outline-none"
                    >
                      <option value="all">Semua Kategori</option>
                      {KATEGORI.map((k) => (
                        <option key={k.id} value={k.id}>{k.nama}</option>
                      ))}
                    </select>

                    {subTabLaporan === "semua" && (
                      <select
                        value={filterStatus}
                        onChange={(e) => setFilterStatus(e.target.value)}
                        className="h-9.5 rounded-xl border border-ink-300/60 bg-ground px-3 text-xs text-cream focus:border-brand-600 focus:outline-none"
                      >
                        <option value="all">Semua Status</option>
                        <option value="reported">Dilaporkan</option>
                        <option value="verified">Terverifikasi</option>
                        <option value="assigned">Ditugaskan</option>
                        <option value="in_progress">Diproses</option>
                        <option value="resolved">Selesai</option>
                      </select>
                    )}
                  </div>
                </div>

                {/* Tabel Laporan */}
                <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-ink-500 md:hidden" aria-hidden="true">
                  ↔ Geser tabel ke samping untuk melihat semua kolom
                </p>
                <div className="overflow-x-auto rounded-xl border border-ink-300/30 md:border-0">
                  <table className="w-full min-w-[650px] text-sm">
                    <thead>
                      <tr className="border-b border-ink-300/40 text-left text-xs font-bold uppercase tracking-wider text-ink-500">
                        <th className="pb-3 pr-3">Laporan</th>
                        <th className="pb-3 pr-3">Kategori</th>
                        <th className="pb-3 pr-3">Prioritas</th>
                        <th className="pb-3 pr-3">Status</th>
                        <th className="pb-3 text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-ink-300/20">
                      {filteredLaporan.length === 0 && (
                        <tr>
                          <td colSpan={5} className="py-10 text-center text-ink-500">
                            Tidak ada laporan yang sesuai.
                          </td>
                        </tr>
                      )}
                      {filteredLaporan.map((l) => {
                        const kat = getKategori(l.kategori);
                        const isUrgent = l.ai.priorityScore >= 8.5;
                        return (
                          <tr
                            key={l.id}
                            className={`group transition-colors hover:bg-ground/40 ${
                              isUrgent && l.status !== "resolved" ? "bg-danger-bg/10" : ""
                            }`}
                          >
                            <td className="py-4 pr-3">
                              <div className="flex items-center gap-2">
                                <span className="font-mono text-xs font-bold text-brand-600">{l.id}</span>
                                {isUrgent && (
                                  <span className="rounded bg-danger/10 px-1.5 py-0.5 text-[10px] font-extrabold text-danger animate-pulse">
                                    🚨 DARURAT
                                  </span>
                                )}
                              </div>
                              <p className="font-semibold text-cream mt-0.5 group-hover:text-cream-hi">
                                {l.judul}
                              </p>
                              <p className="text-xs text-ink-500 flex items-center gap-1 mt-1">
                                <MapPin size={11} /> {l.lokasi.alamat}
                              </p>
                            </td>
                            <td className="py-4 pr-3">
                              <span
                                className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold"
                                style={{ background: `${kat.warna}1a`, color: kat.warna }}
                              >
                                <span className="h-1.5 w-1.5 rounded-full" style={{ background: kat.warna }} />
                                {kat.nama}
                              </span>
                            </td>
                            <td className="py-4 pr-3">
                              <span
                                className="font-display text-sm font-extrabold block"
                                style={{ color: priorityColor(l.ai.priorityScore) }}
                              >
                                {l.ai.priorityScore} · {priorityLabel(l.ai.priorityScore)}
                              </span>
                              <span className="text-[11px] text-ink-500">SLA: {l.sla}</span>
                            </td>
                            <td className="py-4 pr-3">
                              <Chip tone={statusTone(l.status)}>{STATUS_LABEL[l.status]}</Chip>
                            </td>
                            <td className="py-4 text-right">
                              <button
                                onClick={() => setSelectedLaporan(l)}
                                className="rounded-xl border border-brand-600/40 bg-brand-50 px-3.5 py-1.5 text-xs font-bold text-brand-700 hover:bg-brand-600 hover:text-white transition-all"
                              >
                                Detail
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </Reveal>
        )}

        {/* TAB 4: PROFIL DINAS */}
        {activeTab === "profil" && (
          <Reveal>
            <ProfileClient />
          </Reveal>
        )}

        {/* MODAL DETAIL LAPORAN & UPDATE STATUS */}
        {selectedLaporan && (
          <div className="fixed inset-0 z-[200] flex items-center justify-center p-4">
            <div
              className="absolute inset-0 bg-black/65 backdrop-blur-sm transition-opacity"
              onClick={() => setSelectedLaporan(null)}
            />
            <div className="anim-fade-up relative max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-3xl border border-white/15 bg-surface p-6 shadow-2xl md:p-8">
              {/* Header Modal */}
              <div className="flex items-start justify-between gap-4 border-b border-ink-300/30 pb-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-extrabold text-brand-600">{selectedLaporan.id}</span>
                    <Chip tone={statusTone(selectedLaporan.status)}>{STATUS_LABEL[selectedLaporan.status]}</Chip>
                  </div>
                  <h3 className="mt-2 font-display text-xl font-extrabold text-cream md:text-2xl">{selectedLaporan.judul}</h3>
                </div>
                <button aria-label="Tutup"
                  onClick={() => setSelectedLaporan(null)}
                  className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-ink-300/50 text-ink-500 transition-colors hover:bg-brand-50 hover:text-cream"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Body Modal */}
              <div className="mt-5 space-y-5">
                {/* Informasi Lokasi & Pelapor */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="rounded-2xl border border-ink-300/40 bg-ground/50 p-4">
                    <p className="flex items-center gap-1.5 text-xs font-semibold text-ink-500">
                      <MapPin size={14} className="text-brand-600" /> Lokasi
                    </p>
                    <p className="mt-1 text-sm font-bold text-cream">{selectedLaporan.lokasi.alamat}</p>
                  </div>

                  <div className="rounded-2xl border border-ink-300/40 bg-ground/50 p-4">
                    <p className="flex items-center gap-1.5 text-xs font-semibold text-ink-500">
                      <User size={14} className="text-brand-600" /> Pelapor
                    </p>
                    <p className="mt-1 text-sm font-bold text-cream">{selectedLaporan.pelapor}</p>
                    <p className="mt-0.5 text-xs text-ink-500">Waktu: {new Date(selectedLaporan.waktu).toLocaleString("id-ID")}</p>
                  </div>
                </div>

                {/* Foto Bukti Laporan Warga */}
                <div className="rounded-2xl border border-ink-300/40 bg-ground/50 p-4">
                  <p className="mb-2.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-ink-500">
                    <Camera size={14} className="text-brand-600" /> Foto Laporan Warga
                    <span className="ml-auto font-normal normal-case text-ink-500">
                      {getFotoUrls(selectedLaporan).length} foto
                    </span>
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    {getFotoUrls(selectedLaporan).map((url, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setLightboxFoto(url)}
                        className="group relative h-20 w-28 overflow-hidden rounded-xl border border-ink-300/40 bg-surface transition-all hover:border-brand-600 hover:shadow-md focus:outline-none"
                      >
                        <img
                          src={url}
                          alt={`Foto Bukti ${idx + 1}`}
                          className="h-full w-full object-cover transition-transform group-hover:scale-105"
                        />
                        <div className="absolute inset-0 flex items-center justify-center bg-black/0 transition-colors group-hover:bg-black/35">
                          <Camera size={18} className="text-white opacity-0 transition-opacity group-hover:opacity-100" />
                        </div>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Foto Bukti Hasil Penanganan Petugas Lapangan jika sudah ada */}
                {selectedLaporan.buktiPetugas && selectedLaporan.buktiPetugas.fotoUrls?.length > 0 && (
                  <div className="rounded-2xl border border-brand-600/40 bg-brand-600/10 p-4">
                    <div className="flex items-center justify-between mb-2">
                      <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-brand-500">
                        <CheckCircle2 size={15} /> Foto Bukti Penanganan
                      </p>
                      <span className="text-[11px] font-semibold text-brand-600 bg-brand-50/80 dark:bg-brand-900/40 px-2 py-0.5 rounded-full border border-brand-600/30">
                        Perlu diverifikasi
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 mb-3">
                      {selectedLaporan.buktiPetugas.fotoUrls.map((url, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => setLightboxFoto(url)}
                          className="group relative h-20 w-28 overflow-hidden rounded-xl border border-brand-600/40 bg-surface transition-all hover:border-brand-600 hover:shadow-md focus:outline-none"
                        >
                          <img
                            src={url}
                            alt={`Bukti Petugas ${idx + 1}`}
                            className="h-full w-full object-cover transition-transform group-hover:scale-105"
                          />
                          <div className="absolute inset-0 flex items-center justify-center bg-black/0 transition-colors group-hover:bg-black/35">
                            <Camera size={18} className="text-white opacity-0 transition-opacity group-hover:opacity-100" />
                          </div>
                        </button>
                      ))}
                    </div>

                    {selectedLaporan.buktiPetugas.catatan && (
                      <div className="rounded-xl bg-surface/80 p-3 text-xs border border-brand-600/20">
                        <p className="font-bold text-brand-600">Catatan {selectedLaporan.buktiPetugas.petugas || "Petugas"}:</p>
                        <p className="mt-0.5 text-cream">{selectedLaporan.buktiPetugas.catatan}</p>
                        {selectedLaporan.buktiPetugas.waktu && (
                          <p className="mt-1 text-[10px] text-ink-500">
                            Waktu kirim: {new Date(selectedLaporan.buktiPetugas.waktu).toLocaleString("id-ID")}
                          </p>
                        )}
                      </div>
                    )}
                    <EvidenceVerifyCard
                      judul={selectedLaporan.judul}
                      kategori={selectedLaporan.kategori}
                      deskripsi={selectedLaporan.ai.dampak || selectedLaporan.lokasi.alamat}
                      catatanPetugas={selectedLaporan.buktiPetugas.catatan || ""}
                      beforeImage={getFotoUrls(selectedLaporan)[0]}
                      afterImage={selectedLaporan.buktiPetugas.fotoUrls?.[0]}
                    />
                  </div>
                )}

                {/* Saran Penyelesaian & Panduan Petugas (Referensi AI) */}
                <div className="rounded-2xl border border-ink-300/40 bg-ground/50 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="flex items-center gap-2 font-display text-sm font-extrabold text-cream">
                      <Sparkles size={15} className="text-tan" /> Saran Penyelesaian &amp; Panduan Petugas (Opsional)
                    </h4>
                    <button
                      type="button"
                      onClick={() => handleGenerateDispatch(selectedLaporan)}
                      disabled={dispatchLoading}
                      className="rounded-xl bg-tan-solid px-3 py-1.5 text-xs font-bold text-white hover:bg-brand-700 disabled:opacity-60"
                    >
                      {dispatchLoading ? "Menyusun..." : dispatchPlan ? "Perbarui Saran" : "Lihat Saran Awal"}
                    </button>
                  </div>
                  <p className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-[11px] leading-relaxed text-amber-200">
                    <strong>Catatan:</strong> Saran penyelesaian dari AI bersifat referensi awal dan <strong>bisa saja berbeda dari kenyataan serta kondisi lapangan di daerah yang dilaporkan</strong>. Keputusan penugasan dan langkah teknis tetap mengacu pada asesmen langsung staf dinas dan petugas lapangan.
                  </p>
                  {dispatchPlan && (
                    <div className="rounded-xl border border-ink-300 bg-surface p-3.5 text-xs space-y-2">
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                        <div>
                          <span className="text-sage">Dinas Tujuan:</span>
                          <p className="font-bold text-cream-hi">{dispatchPlan.dinasTujuan}</p>
                        </div>
                        <div>
                          <span className="text-sage">Tim Disarankan:</span>
                          <p className="font-bold text-cream-hi">{dispatchPlan.timDisarankan}</p>
                        </div>
                        <div>
                          <span className="text-sage">Estimasi Durasi:</span>
                          <p className="font-bold text-tan">{dispatchPlan.estimasiDurasi}</p>
                        </div>
                      </div>
                      {dispatchPlan.perlengkapan.length > 0 && (
                        <div>
                          <span className="font-semibold text-sage">Perlengkapan:</span>{" "}
                          <span className="text-cream-hi">{dispatchPlan.perlengkapan.join(", ")}</span>
                        </div>
                      )}
                      {dispatchPlan.langkahKerja.length > 0 && (
                        <ol className="list-decimal pl-4 space-y-1 text-sage-pale">
                          {dispatchPlan.langkahKerja.map((step, i) => (
                            <li key={i}>{step}</li>
                          ))}
                        </ol>
                      )}
                    </div>
                  )}
                </div>

                {/* AI Priority & SLA */}
                <div className="rounded-2xl border border-brand-600/30 bg-gradient-to-br from-brand-600/10 to-transparent p-5">
                  <h4 className="flex items-center gap-2 font-display text-sm font-extrabold text-cream">
                    <Sparkles size={16} className="text-brand-600" /> Prioritas &amp; Target Waktu
                  </h4>
                  <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <p className="text-xs text-ink-500">Skor Prioritas</p>
                      <p className="mt-0.5 font-display text-lg font-extrabold" style={{ color: priorityColor(selectedLaporan.ai.priorityScore) }}>
                        {selectedLaporan.ai.priorityScore} / 10 · {priorityLabel(selectedLaporan.ai.priorityScore)}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-ink-500">Target Penanganan</p>
                      <p className="mt-0.5 font-display text-lg font-extrabold text-cream">{selectedLaporan.sla}</p>
                    </div>
                  </div>
                  <p className="mt-3 border-t border-brand-600/20 pt-2 text-xs font-medium text-cream-hi">
                    {selectedLaporan.ai.dampak}
                  </p>
                </div>

                {/* Tindakan Status Dinas */}
                <div className="rounded-2xl border border-ink-300/40 bg-ground/50 p-5 space-y-3">
                  <h4 className="font-display text-sm font-extrabold text-cream">Tindakan</h4>

                  {["assigned", "in_progress", "resolved"].includes(selectedLaporan.status) && (
                    <p className="flex items-center gap-1.5 text-xs text-ink-500">
                      <User size={14} className="text-brand-600" /> Penanggung jawab:{" "}
                      <span className="font-bold text-cream">
                        {selectedLaporan.petugasNama || (selectedLaporan.assignedTo ? "Petugas" : "Belum ditetapkan")}
                      </span>
                    </p>
                  )}

                  {aksiError && (
                    <div className="rounded-xl border border-danger/40 bg-danger/10 p-2.5 text-xs font-semibold text-danger">
                      {aksiError}
                    </div>
                  )}

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {["reported", "verified"].includes(selectedLaporan.status) && (
                      <>
                        <button
                          onClick={() => bukaModalTugaskan(selectedLaporan)}
                          disabled={aksiBerjalan}
                          className="flex items-center justify-center gap-2 rounded-xl bg-brand-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-brand-700 transition-colors shadow-md disabled:opacity-50"
                        >
                          <CheckSquare size={14} /> Teruskan ke Petugas
                        </button>
                        {selectedLaporan.status === "reported" ? (
                          <button
                            onClick={() => handleUpdateStatus(selectedLaporan.id, "verified")}
                            disabled={aksiBerjalan}
                            className="flex items-center justify-center gap-2 rounded-xl border border-brand-600/50 bg-surface px-4 py-2.5 text-xs font-bold text-cream hover:bg-brand-50 transition-colors disabled:opacity-50"
                          >
                            <CheckCircle2 size={14} /> Verifikasi Laporan
                          </button>
                        ) : (
                          <button
                            onClick={() => { setTutupModalLaporan(selectedLaporan); setCatatanTutup(""); setAksiError(null); }}
                            disabled={aksiBerjalan}
                            className="flex items-center justify-center gap-2 rounded-xl border border-ink-300/50 bg-surface px-4 py-2.5 text-xs font-bold text-ink-500 hover:text-cream transition-colors disabled:opacity-50"
                          >
                            <X size={14} /> Tutup Laporan
                          </button>
                        )}
                      </>
                    )}

                    {selectedLaporan.status === "assigned" && (
                      <>
                        <button
                          onClick={() => bukaModalTugaskan(selectedLaporan)}
                          disabled={aksiBerjalan}
                          className="flex items-center justify-center gap-2 rounded-xl border border-brand-600/50 bg-surface px-4 py-2.5 text-xs font-bold text-cream hover:bg-brand-50 transition-colors disabled:opacity-50"
                        >
                          <User size={14} /> Alihkan Petugas
                        </button>
                        <div className="flex items-center justify-center rounded-xl border border-warning/30 bg-warning/10 p-2 text-center text-xs text-warning">
                          Menunggu petugas memulai penanganan.
                        </div>
                      </>
                    )}

                    {selectedLaporan.status === "in_progress" && (
                      <div className="col-span-2 flex flex-col gap-2.5">
                        {selectedLaporan.perluPerbaikan && (
                          <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-2.5 text-xs text-amber-400">
                            <p className="flex items-center gap-1.5 font-bold"><AlertCircle size={14} /> Menunggu perbaikan dari petugas</p>
                            {selectedLaporan.catatanRevisi && <p className="mt-1 text-cream">“{selectedLaporan.catatanRevisi}”</p>}
                          </div>
                        )}

                        {selectedLaporan.buktiPetugas && !selectedLaporan.perluPerbaikan ? (
                          <>
                            <button
                              onClick={() => handleUpdateStatus(selectedLaporan.id, "resolved")}
                              disabled={aksiBerjalan}
                              className="flex w-full items-center justify-center gap-2 rounded-xl bg-success px-5 py-3 text-sm font-bold text-white hover:bg-success-hi transition-colors shadow-lg disabled:opacity-50"
                            >
                              <CheckCircle2 size={16} /> Setujui &amp; Selesaikan
                            </button>

                            <button
                              onClick={() => { setRevisionModalLaporan(selectedLaporan); setAksiError(null); }}
                              disabled={aksiBerjalan}
                              className="flex w-full items-center justify-center gap-2 rounded-xl border border-amber-500/50 bg-amber-500/15 px-4 py-2.5 text-xs font-bold text-amber-400 hover:bg-amber-500/25 transition-colors disabled:opacity-50"
                            >
                              <AlertCircle size={15} /> Minta Perbaikan ke Petugas
                            </button>
                          </>
                        ) : (
                          <>
                            {!selectedLaporan.perluPerbaikan && (
                              <div className="rounded-xl border border-warning/30 bg-warning/10 p-2 text-center text-xs text-warning">
                                <span>Petugas sedang menangani laporan di lapangan.</span>
                              </div>
                            )}
                            <button
                              onClick={() => { setTutupModalLaporan(selectedLaporan); setCatatanTutup(""); setAksiError(null); }}
                              disabled={aksiBerjalan}
                              className="flex w-full items-center justify-center gap-2 rounded-xl border border-success/50 bg-surface px-5 py-2.5 text-xs font-bold text-success hover:bg-success-bg/20 transition-colors disabled:opacity-50"
                            >
                              <CheckCircle2 size={15} /> Tandai Selesai (dengan catatan)
                            </button>
                          </>
                        )}

                        <button
                          onClick={() => bukaModalTugaskan(selectedLaporan)}
                          disabled={aksiBerjalan}
                          className="flex w-full items-center justify-center gap-2 rounded-xl border border-ink-300/50 bg-surface px-4 py-2 text-xs font-semibold text-ink-500 hover:text-cream transition-colors disabled:opacity-50"
                        >
                          <User size={14} /> {selectedLaporan.assignedTo ? "Alihkan Petugas" : "Tetapkan Penanggung Jawab"}
                        </button>
                      </div>
                    )}

                    {selectedLaporan.status === "resolved" && (
                      <div className="col-span-2 rounded-xl border border-success/30 bg-success-bg/20 p-3 text-center text-xs font-bold text-success flex items-center justify-center gap-1.5">
                        <CheckCircle2 size={16} /> Laporan telah selesai dan terverifikasi
                      </div>
                    )}
                  </div>
                </div>

                <RiwayatAktivitas
                  laporanId={selectedLaporan.id}
                  waktuLapor={selectedLaporan.waktu}
                  versi={`${versiRiwayat}|${selectedLaporan.status}|${selectedLaporan.assignedTo ?? ""}|${selectedLaporan.perluPerbaikan ? 1 : 0}|${selectedLaporan.buktiPetugas?.waktu ?? ""}`}
                />
              </div>

              {/* Footer Modal */}
              <div className="mt-6 text-right border-t border-ink-300/30 pt-4">
                <button
                  onClick={() => setSelectedLaporan(null)}
                  className="rounded-xl border border-ink-300/50 px-5 py-2 text-sm font-semibold text-ink-700 transition-colors hover:border-brand-600 hover:text-cream"
                >
                  Tutup
                </button>
              </div>
            </div>
          </div>
        )}

        {/* MODAL LIGHTBOX OVERLAY PREVIEW FOTO */}
        {lightboxFoto && (
          <div
            className="fixed inset-0 z-[300] flex items-center justify-center bg-black/85 p-4 backdrop-blur-md transition-opacity"
            onClick={() => setLightboxFoto(null)}
          >
            <div className="relative max-h-[90vh] max-w-4xl overflow-hidden rounded-2xl border border-white/20 bg-surface p-2 shadow-2xl">
              <img
                src={lightboxFoto}
                alt="Foto bukti"
                className="max-h-[82vh] w-auto rounded-xl object-contain"
              />
              <button aria-label="Tutup"
                onClick={() => setLightboxFoto(null)}
                className="absolute top-4 right-4 grid h-10 w-10 place-items-center rounded-full bg-black/70 text-white transition-colors hover:bg-black"
              >
                <X size={20} />
              </button>
            </div>
          </div>
        )}
        {/* MODAL REVISI BUKTI OLEH DINAS */}
        {revisionModalLaporan && (
          <div className="fixed inset-0 z-[300] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm animate-fade-in">
            <div className="w-full max-w-md overflow-hidden rounded-2xl border border-amber-500/40 bg-surface p-6 shadow-2xl">
              <h3 className="flex items-center gap-2 font-display text-base font-extrabold text-amber-400">
                <AlertCircle size={18} /> Minta Perbaikan ke Petugas
              </h3>
              <p className="mt-2 text-xs text-ink-500 leading-relaxed">
                Tulis catatan perbaikan untuk petugas terkait laporan <strong>{revisionModalLaporan.id}</strong>.
              </p>

              <textarea
                value={catatanRevisiText}
                onChange={(e) => setCatatanRevisiText(e.target.value)}
                placeholder="Contoh: Foto bukti kurang jelas atau pekerjaan belum tuntas..."
                className="mt-4 h-28 w-full rounded-xl border border-ink-300/40 bg-ground/80 p-3 text-xs text-cream outline-none focus:border-amber-500 focus:ring-1 focus:ring-amber-500"
              />

              <div className="mt-5 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setRevisionModalLaporan(null);
                    setCatatanRevisiText("");
                  }}
                  className="rounded-xl px-4 py-2 text-xs font-semibold text-ink-500 hover:text-cream"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={!catatanRevisiText.trim() || aksiBerjalan}
                  onClick={async () => {
                    if (!catatanRevisiText.trim()) return;
                    const targetId = revisionModalLaporan.id;
                    const catatan = catatanRevisiText.trim();
                    setAksiBerjalan(true);
                    const hasil = await mintaRevisi(targetId, catatan);
                    setAksiBerjalan(false);
                    setVersiRiwayat((v) => v + 1);
                    if (!hasil.ok) {
                      setAksiError(hasil.error ?? "Permintaan perbaikan ditolak server.");
                    } else {
                      tambahNotif({
                        judul: "Permintaan Revisi",
                        pesan: `Catatan untuk ${targetId}: "${catatan}".`,
                        waktu: "Baru saja",
                        tone: "warning",
                      });
                    }
                    setRevisionModalLaporan(null);
                    setCatatanRevisiText("");
                  }}
                  className="rounded-xl bg-amber-600 px-5 py-2.5 text-xs font-bold text-white hover:bg-amber-500 disabled:opacity-50 shadow-md"
                >
                  Kirim Catatan
                </button>
              </div>
            </div>
          </div>
        )}
        {/* MODAL TUGASKAN / ALIHKAN PETUGAS */}
        {assignModalLaporan && (
          <div className="fixed inset-0 z-[300] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm animate-fade-in">
            <div className="w-full max-w-md overflow-hidden rounded-2xl border border-brand-600/40 bg-surface p-6 shadow-2xl">
              <h3 className="flex items-center gap-2 font-display text-base font-extrabold text-cream">
                <CheckSquare size={18} className="text-brand-600" />
                {assignModalLaporan.assignedTo ? "Alihkan Petugas" : "Tugaskan ke Petugas"}
              </h3>
              <p className="mt-2 text-xs text-ink-500 leading-relaxed">
                Pilih petugas penanggung jawab untuk laporan <strong>{assignModalLaporan.id}</strong>.
                {assignModalLaporan.status === "reported" && " Laporan otomatis dianggap terverifikasi."}
              </p>

              <div className="mt-4">
                {memuatPetugas ? (
                  <p className="text-xs text-ink-500">Memuat daftar petugas…</p>
                ) : daftarPetugas.length === 0 ? (
                  <p className="rounded-xl border border-warning/30 bg-warning/10 p-3 text-xs text-warning">
                    Belum ada petugas aktif untuk wilayah ini. Minta admin menambahkan atau mengatur wilayah petugas.
                  </p>
                ) : (
                  <select
                    value={petugasDipilih}
                    onChange={(e) => setPetugasDipilih(e.target.value)}
                    className="w-full rounded-xl border border-ink-300/40 bg-ground/80 p-3 text-xs text-cream outline-none focus:border-brand-600 focus:ring-1 focus:ring-brand-600"
                  >
                    <option value="">— Pilih petugas —</option>
                    {daftarPetugas.map((p) => (
                      <option key={p.id} value={p.id} disabled={p.id === assignModalLaporan.assignedTo}>
                        {p.nama} · {p.tugas_aktif} tugas aktif{p.wilayah ? "" : " · lintas wilayah"}
                        {p.id === assignModalLaporan.assignedTo ? " (saat ini)" : ""}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {aksiError && (
                <p className="mt-3 rounded-xl border border-danger/40 bg-danger/10 p-2.5 text-xs font-semibold text-danger">{aksiError}</p>
              )}

              <div className="mt-5 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => { setAssignModalLaporan(null); setAksiError(null); }}
                  className="rounded-xl px-4 py-2 text-xs font-semibold text-ink-500 hover:text-cream"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={!petugasDipilih || aksiBerjalan}
                  onClick={kirimPenugasan}
                  className="rounded-xl bg-brand-600 px-5 py-2.5 text-xs font-bold text-white hover:bg-brand-700 disabled:opacity-50 shadow-md"
                >
                  {aksiBerjalan ? "Mengirim…" : "Tugaskan"}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* MODAL TUTUP / SELESAIKAN DENGAN CATATAN */}
        {tutupModalLaporan && (
          <div className="fixed inset-0 z-[300] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm animate-fade-in">
            <div className="w-full max-w-md overflow-hidden rounded-2xl border border-success/40 bg-surface p-6 shadow-2xl">
              <h3 className="flex items-center gap-2 font-display text-base font-extrabold text-cream">
                <CheckCircle2 size={18} className="text-success" />
                {tutupModalLaporan.status === "in_progress" ? "Tandai Selesai" : "Tutup Laporan"}
              </h3>
              <p className="mt-2 text-xs text-ink-500 leading-relaxed">
                Laporan <strong>{tutupModalLaporan.id}</strong> belum memiliki bukti penanganan yang disetujui.
                Tulis alasannya (mis. duplikat, bukan kewenangan dinas, sudah ditangani instansi lain). Catatan ini dikirim ke pelapor.
              </p>
              <textarea
                value={catatanTutup}
                onChange={(e) => setCatatanTutup(e.target.value)}
                placeholder="Alasan penyelesaian…"
                className="mt-4 h-28 w-full rounded-xl border border-ink-300/40 bg-ground/80 p-3 text-xs text-cream outline-none focus:border-success focus:ring-1 focus:ring-success"
              />
              {aksiError && (
                <p className="mt-3 rounded-xl border border-danger/40 bg-danger/10 p-2.5 text-xs font-semibold text-danger">{aksiError}</p>
              )}
              <div className="mt-5 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => { setTutupModalLaporan(null); setAksiError(null); }}
                  className="rounded-xl px-4 py-2 text-xs font-semibold text-ink-500 hover:text-cream"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={!catatanTutup.trim() || aksiBerjalan}
                  onClick={async () => {
                    const ok = await handleUpdateStatus(tutupModalLaporan.id, "resolved", catatanTutup.trim());
                    if (ok) setTutupModalLaporan(null);
                  }}
                  className="rounded-xl bg-success px-5 py-2.5 text-xs font-bold text-white hover:bg-success-hi disabled:opacity-50 shadow-md"
                >
                  {aksiBerjalan ? "Mengirim…" : "Selesaikan"}
                </button>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
