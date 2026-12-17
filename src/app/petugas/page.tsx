"use client";

import { useEffect, useState, useMemo, useRef } from "react";
import dynamic from "next/dynamic";
import { RequireAuth } from "@/components/RequireAuth";
import { useApp } from "@/lib/store";
import { Chip } from "@/components/Chip";
import { EvidenceVerifyCard } from "@/components/EvidenceVerifyCard";
import {
  STATUS_LABEL_ID as STATUS_LABEL,
  statusTone,
  priorityColor,
  getKategori,
  KATEGORI,
  getFotoUrls,
  type StatusId,
  type Laporan,
} from "@/lib/data";
import {
  ClipboardList,
  MapPin,
  Navigation,
  Camera,
  CheckCircle2,
  Upload,
  PlayCircle,
  Search,
  Filter,
  ChevronLeft,
  ChevronRight,
  X,
  Map as MapIcon,
  Sparkles,
  User,
  Clock,
  Loader2,
  FileCheck,
  Eye,
  AlertCircle,
} from "lucide-react";
import ProfileClient from "../profil/ProfileClient";
import { CameraCaptureModal } from "@/components/CameraCaptureModal";
import { useKunciGulir } from "@/lib/useKunciGulir";

const AdminMap = dynamic(() => import("@/components/AdminMap").then((m) => m.AdminMap), {
  ssr: false,
  loading: () => (
    <div className="grid h-[320px] place-items-center rounded-2xl bg-surface text-sm text-ink-500 shadow-[var(--shadow-card)]">
      Memuat peta lokasi tugas…
    </div>
  ),
});

const PAGE_SIZE = 4;

export default function PetugasDashboard() {
  const { user, laporanWarga, updateLaporanStatus, kirimBuktiPetugas, tambahNotif } = useApp();

  const [view, setView] = useState<"tugas" | "profil">("tugas");

  // Lightbox
  const [lightboxFoto, setLightboxFoto] = useState<string | null>(null);

  // Navigation & Search/Filter states
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [kategoriFilter, setKategoriFilter] = useState<string>("all");
  const [currentPage, setCurrentPage] = useState(1);
  const [showMap, setShowMap] = useState(true);
  const [highlightedTaskId, setHighlightedTaskId] = useState<string | null>(null);

  // Modal Upload Proof Form state
  const [modalTask, setModalTask] = useState<Laporan | null>(null);
  useKunciGulir(!!modalTask || !!lightboxFoto);
  // Lightbox foto bisa ditutup dengan tombol Escape.
  useEffect(() => {
    if (!lightboxFoto) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setLightboxFoto(null); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [lightboxFoto]);
  const [modalFiles, setModalFiles] = useState<File[]>([]);
  const [modalPreviews, setModalPreviews] = useState<string[]>([]);
  const [modalCatatan, setModalCatatan] = useState("");
  const [isSubmittingBukti, setIsSubmittingBukti] = useState(false);
  const [isCameraOpen, setIsCameraOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  function handleCameraCapture(file: File, previewUrl: string) {
    if (modalPreviews.length >= 5) return;
    setModalFiles((prev) => [...prev, file]);
    setModalPreviews((prev) => [...prev, previewUrl]);
  }

  // Pesan penolakan dari server (mis. tugas sudah dialihkan ke petugas lain)
  const [aksiError, setAksiError] = useState<string | null>(null);

  async function handleStartHandling(task: Laporan) {
    setAksiError(null);
    const hasil = await updateLaporanStatus(task.id, "in_progress");
    if (!hasil.ok) {
      setAksiError(hasil.error ?? "Gagal memulai penanganan.");
      return;
    }
    tambahNotif({
      judul: "Penanganan Dimulai",
      pesan: `Anda telah memulai penanganan lapangan untuk: ${task.id} (${task.judul})`,
      waktu: "Baru saja",
      tone: "warning",
    });
  }

  // Filtered task list
  const allPetugasTasks = useMemo(() => {
    // Tahap 4: hanya tugas yang ditugaskan ke saya, ditambah laporan lama
    // tanpa penanggung jawab (siapa pun yang mulai/mengirim bukti menjadi PJ).
    return laporanWarga
      .filter((l) => l.ditugaskanKeSaya || !l.assignedTo)
      .map((l) => ({
        ...l,
        effectiveStatus: l.status,
      }));
  }, [laporanWarga]);

  const filteredTasks = useMemo(() => {
    return allPetugasTasks.filter((t) => {
      // Must be assigned, in_progress, or resolved
      const isOfficerTask = ["assigned", "in_progress", "resolved"].includes(t.effectiveStatus);
      if (!isOfficerTask) return false;

      // Status filter
      if (statusFilter !== "all" && t.effectiveStatus !== statusFilter) return false;

      // Category filter
      if (kategoriFilter !== "all" && t.kategori !== kategoriFilter) return false;

      // Search query
      if (search.trim()) {
        const q = search.toLowerCase();
        const matchTitle = t.judul.toLowerCase().includes(q);
        const matchId = t.id.toLowerCase().includes(q);
        const matchAddress = t.lokasi.alamat.toLowerCase().includes(q);
        if (!matchTitle && !matchId && !matchAddress) return false;
      }

      return true;
    });
  }, [allPetugasTasks, statusFilter, kategoriFilter, search]);

  // Pagination calculation
  const totalPages = Math.max(1, Math.ceil(filteredTasks.length / PAGE_SIZE));
  const currentTasks = useMemo(() => {
    const start = (currentPage - 1) * PAGE_SIZE;
    return filteredTasks.slice(start, start + PAGE_SIZE);
  }, [filteredTasks, currentPage]);

  // "Tugas Baru" = sudah ditugaskan tetapi belum dimulai — sama dengan filter "Tugas Baru".
  const activeCount = allPetugasTasks.filter((t) => t.effectiveStatus === "assigned").length;
  const inProgressCount = allPetugasTasks.filter((t) => t.effectiveStatus === "in_progress").length;
  const resolvedCount = allPetugasTasks.filter((t) => t.effectiveStatus === "resolved").length;

  function handleOpenUploadModal(task: Laporan) {
    setModalTask(task);
    setModalFiles([]);
    setModalCatatan(task.buktiPetugas?.catatan || (task.status === "resolved" ? "Penanganan lapangan telah diverifikasi tuntas oleh dinas terkait." : ""));
    const photos = (task.buktiPetugas?.fotoUrls && task.buktiPetugas.fotoUrls.length > 0)
      ? task.buktiPetugas.fotoUrls
      : (task.status === "resolved" ? getFotoUrls(task) : []);
    setModalPreviews(photos);
  }

  function handleSelectTaskFromMap(task: Laporan) {
    setHighlightedTaskId(task.id);
    if (statusFilter !== "all" && task.status !== statusFilter) setStatusFilter("all");
    if (kategoriFilter !== "all" && task.kategori !== kategoriFilter) setKategoriFilter("all");
    setSearch("");

    const idx = allPetugasTasks.findIndex((t) => t.id === task.id);
    if (idx !== -1) {
      setCurrentPage(Math.floor(idx / PAGE_SIZE) + 1);
    }

    setTimeout(() => {
      const el = document.getElementById(`task-card-${task.id}`);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    }, 150);

    // Langsung buka modal informasi & tindakan agar petugas tidak perlu mencari lagi
    handleOpenUploadModal(task);
  }

  function handleFilesSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    const fileList = Array.from(files);
    const remainingSlots = 5 - modalPreviews.length;
    const toAdd = fileList.slice(0, remainingSlots);

    toAdd.forEach((file) => {
      setModalFiles((prev) => [...prev, file]);
      const reader = new FileReader();
      reader.onload = (ev) => {
        if (ev.target?.result) {
          setModalPreviews((prev) => [...prev, ev.target!.result as string]);
        }
      };
      reader.readAsDataURL(file);
    });
  }

  function removeModalPhoto(index: number) {
    setModalPreviews((prev) => prev.filter((_, i) => i !== index));
    setModalFiles((prev) => prev.filter((_, i) => i !== index));
  }

  async function handleSaveBuktiAndSubmit() {
    if (!modalTask) return;
    setIsSubmittingBukti(true);

    let uploadedStorageUrls: string[] = [];

    // Jika ada file fisik yang dipilih, upload ke Supabase Storage via endpoint
    if (modalFiles.length > 0) {
      try {
        const fd = new FormData();
        fd.append("laporanId", modalTask.id);
        modalFiles.forEach((f) => fd.append("files", f));

        const uploadRes = await fetch("/api/upload-foto", { method: "POST", body: fd });
        const uploadData = await uploadRes.json();
        if (uploadData.success && uploadData.urls?.length > 0) {
          uploadedStorageUrls = uploadData.urls;
        }
      } catch (e) {
        console.warn("Upload bukti penanganan ke storage error:", e);
      }
    }

    // Gabungkan URL permanen yang sudah ada / baru diupload
    const existingHttpUrls = modalPreviews.filter((u) => u.startsWith("http"));
    const finalProofUrls = Array.from(
      new Set([
        ...existingHttpUrls,
        ...uploadedStorageUrls,
        // Fallback simpan preview jika upload offline / gagal
        ...(uploadedStorageUrls.length === 0 ? modalPreviews : []),
      ])
    );

    const proofData = {
      fotoUrls: finalProofUrls,
      catatan: modalCatatan.trim() || "Penanganan lapangan telah diselesaikan oleh petugas. Menunggu verifikasi dinas.",
      waktu: new Date().toISOString(),
      petugas: user?.nama || "Petugas Lapangan",
    };

    // Kirim bukti ke dinas terkait (Status tetap in_progress dengan bukti siap ditinjau dinas)
    const hasil = await kirimBuktiPetugas(modalTask.id, proofData, "in_progress");
    if (!hasil.ok) {
      setAksiError(hasil.error ?? "Bukti gagal dikirim.");
      setIsSubmittingBukti(false);
      setModalTask(null);
      return;
    }
    setAksiError(null);

    tambahNotif({
      judul: "Bukti Penanganan Terkirim ke Dinas",
      pesan: `Laporan ${modalTask.id} telah dikirimkan foto bukti & catatan. Menunggu konfirmasi verifikasi dari dinas.`,
      waktu: "Baru saja",
      tone: "info",
    });

    setIsSubmittingBukti(false);
    setModalTask(null);
  }

  function handleNavigateMaps(lat: number, lng: number) {
    const url = `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
    window.open(url, "_blank");
  }

  return (
    <RequireAuth role="petugas">
      <main className="mx-auto max-w-[1060px] px-3.5 sm:px-6 py-6 sm:py-10">
        {aksiError && (
          <div role="alert" className="mb-4 flex items-start justify-between gap-3 rounded-xl border border-danger/40 bg-danger/10 p-3 text-sm font-semibold text-danger">
            <span>{aksiError}</span>
            <button type="button" onClick={() => setAksiError(null)} className="text-xs underline">Tutup</button>
          </div>
        )}
        {/* Header Dashboard */}
        <div className="anim-fade-up mb-6 sm:mb-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-xl sm:text-2xl md:text-3xl font-extrabold">
              Tugas <span className="text-brand-600">Petugas Lapangan</span>
            </h1>
            <p className="mt-1 text-xs sm:text-sm text-ink-500">
              Lihat daftar tugas, buka lokasi di peta, dan kirim foto bukti perbaikan ke dinas.
            </p>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar rounded-2xl border border-ink-300 bg-surface p-1.5 shadow-sm w-full sm:w-auto">
            <button
              onClick={() => setView("tugas")}
              className={`flex shrink-0 items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-extrabold transition-all ${
                view === "tugas"
                  ? "bg-brand-600 text-white shadow-md"
                  : "text-ink-500 hover:text-cream hover:bg-ground/50"
              }`}
            >
              <ClipboardList size={15} /> Tugas Lapangan
            </button>
            <button
              onClick={() => setView("profil")}
              className={`flex shrink-0 items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-extrabold transition-all ${
                view === "profil"
                  ? "bg-brand-600 text-white shadow-md"
                  : "text-ink-500 hover:text-cream hover:bg-ground/50"
              }`}
            >
              <User size={15} /> Profil
            </button>
          </div>
        </div>

        {view === "profil" ? (
          <ProfileClient />
        ) : (
          <>
            {/* Toggle Show Map Button */}
            <div className="mb-4 text-right">
              <button
                onClick={() => setShowMap((v) => !v)}
                className="btn-anim inline-flex items-center gap-2 rounded-xl border border-ink-300 bg-surface px-4 py-2 text-xs font-semibold text-ink-700 shadow-sm transition-colors hover:border-brand-600 hover:text-cream"
              >
                <MapIcon size={14} /> {showMap ? "Sembunyikan Peta" : "Tampilkan Peta"}
              </button>
            </div>

            {/* Ringkasan Statistik */}
            <div className="anim-fade-up mb-6 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 sm:gap-4">
              <div className="rounded-2xl bg-surface p-4 sm:p-5 shadow-[var(--shadow-card)] border border-white/5">
                <p className="text-xs font-semibold uppercase tracking-wide text-ink-500">Tugas Baru</p>
                <p className="mt-1 font-display text-2xl sm:text-3xl font-extrabold text-cream">{activeCount}</p>
              </div>
              <div className="rounded-2xl bg-surface p-4 sm:p-5 shadow-[var(--shadow-card)] border border-white/5">
                <p className="text-xs font-semibold uppercase tracking-wide text-ink-500">Sedang Dikerjakan</p>
                <p className="mt-1 font-display text-2xl sm:text-3xl font-extrabold text-amber-600">{inProgressCount}</p>
              </div>
              <div className="rounded-2xl bg-surface p-4 sm:p-5 shadow-[var(--shadow-card)] border border-white/5 sm:col-span-2 md:col-span-1">
                <p className="text-xs font-semibold uppercase tracking-wide text-ink-500">Selesai</p>
                <p className="mt-1 font-display text-2xl sm:text-3xl font-extrabold text-success">{resolvedCount}</p>
              </div>
            </div>

            {/* Peta Interaktif Lokasi Tugas */}
            {showMap && (
              <section className="anim-fade-up mb-8">
                <div className="mb-3 flex items-center justify-between">
                  <div>
                    <h2 className="flex items-center gap-2 font-display text-lg font-bold">
                      <MapIcon size={18} className="text-brand-600" /> Peta Lokasi Tugas
                    </h2>
                    <p className="text-xs text-ink-500">
                      Pilih pin lokasi pada peta untuk melihat detail dan menindaklanjuti tugas.
                    </p>
                  </div>
                </div>
                <div className="overflow-hidden rounded-2xl border border-white/10 shadow-[var(--shadow-card)]">
                  <AdminMap
                    height={340}
                    statusFilter={(l) =>
                      ["assigned", "in_progress", "resolved"].includes(l.status) && (!!l.ditugaskanKeSaya || !l.assignedTo)
                    }
                    onSelectLaporan={handleSelectTaskFromMap}
                  />
                </div>
              </section>
            )}

            {/* Bagian Filter & Daftar Tugas */}
            <section className="anim-fade-up space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="flex items-center gap-2 font-display text-xl font-extrabold">
                  <ClipboardList size={20} className="text-brand-600" /> Daftar Tugas
                </h2>
                <span className="text-xs text-ink-500 font-medium">
                  {filteredTasks.length} tugas ditemukan
                </span>
              </div>

              {/* Search & Filter Bar */}
              <div className="grid grid-cols-1 gap-3 rounded-2xl bg-surface p-4 shadow-[var(--shadow-card)] sm:grid-cols-[1fr_auto_auto]">
                {/* Search Input */}
                <div className="relative">
                  <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-500" />
                  <input
                    type="text"
                    placeholder="Cari nomor tiket, judul, atau alamat..."
                    value={search}
                    onChange={(e) => {
                      setSearch(e.target.value);
                      setCurrentPage(1);
                    }}
                    className="w-full rounded-xl border border-ink-300/60 bg-ground/50 py-2.5 pl-10 pr-4 text-sm text-cream outline-none transition-colors focus:border-brand-600 focus:ring-1 focus:ring-brand-600"
                  />
                </div>

                {/* Filter Status */}
                <select
                  value={statusFilter}
                  onChange={(e) => {
                    setStatusFilter(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="rounded-xl border border-ink-300/60 bg-ground/50 px-3 py-2.5 text-sm font-medium text-cream outline-none focus:border-brand-600"
                >
                  <option value="all">Semua Status</option>
                  <option value="assigned">Tugas Baru</option>
                  <option value="in_progress">Sedang Dikerjakan</option>
                  <option value="resolved">Selesai</option>
                </select>

                {/* Filter Kategori */}
                <select
                  value={kategoriFilter}
                  onChange={(e) => {
                    setKategoriFilter(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="rounded-xl border border-ink-300/60 bg-ground/50 px-3 py-2.5 text-sm font-medium text-cream outline-none focus:border-brand-600"
                >
                  <option value="all">Semua Kategori</option>
                  {KATEGORI.map((k) => (
                    <option key={k.id} value={k.id}>
                      {k.nama}
                    </option>
                  ))}
                </select>
              </div>

              {/* Empty state */}
              {filteredTasks.length === 0 && (
                <div className="rounded-2xl bg-surface p-10 text-center shadow-[var(--shadow-card)]">
                  <CheckCircle2 size={40} className="mx-auto text-ink-500" />
                  <p className="mt-3 font-semibold text-ink-700">Tidak ada tugas</p>
                  <p className="mt-1 text-xs text-ink-500">Coba ubah kata kunci pencarian atau filter status.</p>
                </div>
              )}

              {/* Scroll Area Khusus Daftar Tugas */}
              {filteredTasks.length > 0 && (
                <div className="space-y-4">
                  {currentTasks.map((l) => {
                    const k = getKategori(l.kategori);
                    const st = l.effectiveStatus;
                    const fotoUrls = getFotoUrls(l);
                    const bukti = l.buktiPetugas;
                    const proofPhotos = (bukti?.fotoUrls && bukti.fotoUrls.length > 0)
                      ? bukti.fotoUrls
                      : (st === "resolved" ? (l.fotoUrls && l.fotoUrls.length > 0 ? l.fotoUrls : fotoUrls) : []);
                    const hasBukti = proofPhotos.length > 0;
                    const isHighlighted = highlightedTaskId === l.id;

                    return (
                      <div
                        id={`task-card-${l.id}`}
                        key={l.id}
                        className={`card-hover rounded-2xl bg-surface p-5 shadow-[var(--shadow-card)] border transition-all ${
                          isHighlighted
                            ? "border-brand-600 ring-2 ring-brand-600/60"
                            : "border-white/5"
                        }`}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <div className="flex items-center gap-2">
                              <p className="font-mono text-xs font-bold text-brand-600">{l.id}</p>
                              {!l.assignedTo && st !== "resolved" && (
                                <span className="rounded-full bg-ink-300/15 px-2.5 py-0.5 text-[10px] font-bold text-ink-500 border border-ink-300/30">
                                  Belum ada penanggung jawab
                                </span>
                              )}
                              {l.perluPerbaikan && st === "in_progress" ? (
                                <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-bold text-amber-500 border border-amber-500/30">
                                  Perlu Perbaikan
                                </span>
                              ) : hasBukti && st !== "resolved" && (
                                <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-bold text-amber-500 border border-amber-500/30">
                                  Menunggu Verifikasi Dinas
                                </span>
                              )}
                              {st === "resolved" && (
                                <span className="rounded-full bg-success-bg px-2.5 py-0.5 text-[10px] font-bold text-success border border-success/30">
                                  Selesai Diverifikasi
                                </span>
                              )}
                            </div>
                            <h3 className="mt-1 font-display text-lg font-bold text-cream">{l.judul}</h3>
                            <p className="mt-1 flex items-center gap-1.5 text-xs text-ink-500">
                              <MapPin size={12} /> {l.lokasi.alamat}
                            </p>
                          </div>
                          <Chip tone={statusTone(st)}>{STATUS_LABEL[st]}</Chip>
                        </div>

                        {/* Foto Bukti Pelapor (Warga) */}
                        <div className="mt-3.5 rounded-xl border border-ink-300/30 bg-ground/40 p-3">
                          <p className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-ink-500">
                            <Camera size={13} className="text-brand-600" /> Foto Laporan Warga
                            <span className="ml-auto font-normal normal-case text-ink-500">
                              {fotoUrls.length} foto
                            </span>
                          </p>
                          <div className="flex flex-wrap items-center gap-2">
                            {fotoUrls.map((url, idx) => (
                              <button
                                key={idx}
                                type="button"
                                onClick={() => setLightboxFoto(url)}
                                className="group relative h-20 w-24 shrink-0 overflow-hidden rounded-xl border border-ink-300/40 bg-surface transition-all hover:border-brand-600 hover:shadow-md focus:outline-none"
                              >
                                <img
                                  src={url}
                                  alt={`Foto Laporan ${idx + 1}`}
                                  className="h-full w-full object-cover transition-transform group-hover:scale-105"
                                />
                                <div className="absolute inset-0 flex items-center justify-center bg-black/0 transition-colors group-hover:bg-black/35">
                                  <Camera size={16} className="text-white opacity-0 transition-opacity group-hover:opacity-100" />
                                </div>
                              </button>
                            ))}
                          </div>
                        </div>

                        {/* Foto Bukti Penanganan Petugas jika sudah diupload atau selesai */}
                        {hasBukti && (
                          <div className="mt-3 rounded-xl border border-brand-600/30 bg-brand-600/10 p-3">
                            <p className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-brand-500">
                              <CheckCircle2 size={13} /> {st === "resolved" ? "Foto Penanganan Selesai" : "Foto Penanganan Petugas"}
                              <span className="ml-auto font-normal normal-case text-ink-500">
                                {proofPhotos.length} foto terlampir
                              </span>
                            </p>
                            <div className="flex flex-wrap items-center gap-2">
                              {proofPhotos.map((url, idx) => (
                                <button
                                  key={idx}
                                  type="button"
                                  onClick={() => setLightboxFoto(url)}
                                  className="group relative h-20 w-24 shrink-0 overflow-hidden rounded-xl border border-brand-600/40 bg-surface transition-all hover:border-brand-600 hover:shadow-md focus:outline-none"
                                >
                                  <img
                                    src={url}
                                    alt={`Bukti Penanganan ${idx + 1}`}
                                    className="h-full w-full object-cover transition-transform group-hover:scale-105"
                                  />
                                </button>
                              ))}
                            </div>
                            {(bukti?.catatan || st === "resolved") && (
                              <p className="mt-2 text-xs text-cream-hi">
                                <span className="font-bold text-brand-500">Catatan Tindakan:</span> {bukti?.catatan || "Penanganan lapangan telah diselesaikan."}
                              </p>
                            )}
                          </div>
                        )}

                        {/* Catatan Revisi dari Dinas jika ada */}
                        {l.catatanRevisi && l.perluPerbaikan && st === "in_progress" && (
                          <div className="mt-3 rounded-xl border border-amber-500/40 bg-amber-500/15 p-3 text-xs text-amber-400">
                            <div className="flex items-center gap-1.5 font-bold">
                              <AlertCircle size={15} /> Catatan Revisi Dinas:
                            </div>
                            <p className="mt-1 text-cream font-medium">{l.catatanRevisi}</p>
                            <p className="mt-1 text-[11px] text-amber-300">
                              Lakukan perbaikan di lokasi dan kirim ulang foto bukti penanganan.
                            </p>
                          </div>
                        )}

                        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
                          <div className="rounded-xl bg-brand-50/70 dark:bg-ground/60 p-3 border border-ink-300/20">
                            <p className="text-[11px] font-bold uppercase text-ink-500">Kategori</p>
                            <p className="mt-0.5 flex items-center gap-1.5 text-sm font-semibold" style={{ color: k.warna }}>
                              <span className="h-2 w-2 rounded-full" style={{ background: k.warna }} /> {k.nama}
                            </p>
                          </div>
                          <div className="rounded-xl bg-brand-50/70 dark:bg-ground/60 p-3 border border-ink-300/20">
                            <p className="text-[11px] font-bold uppercase text-ink-500">Prioritas</p>
                            <p className="mt-0.5 text-sm font-extrabold" style={{ color: priorityColor(l.ai.priorityScore) }}>
                              {l.ai.priorityScore} / 10
                            </p>
                          </div>
                          <div className="rounded-xl bg-brand-50/70 dark:bg-ground/60 p-3 border border-ink-300/20">
                            <p className="text-[11px] font-bold uppercase text-ink-500">Target Waktu</p>
                            <p className="mt-0.5 text-sm font-extrabold text-cream">{l.sla}</p>
                          </div>
                        </div>

                        {/* Tombol Aksi Lapangan */}
                        <div className="mt-4 flex flex-wrap items-center gap-2 pt-2 border-t border-ink-300/30">
                          <button
                            onClick={() => handleNavigateMaps(l.lokasi.lat, l.lokasi.lng)}
                            className="btn-anim inline-flex items-center gap-1.5 rounded-xl border border-ink-300 px-4 py-2.5 text-sm font-semibold text-ink-700 transition-colors hover:border-brand-600 hover:text-cream"
                          >
                            <Navigation size={16} /> Buka di Maps
                          </button>

                          {st === "assigned" && (
                            <button
                              onClick={() => handleStartHandling(l)}
                              className="btn-anim inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2.5 text-sm font-semibold text-white hover:bg-amber-600 shadow-md"
                            >
                              <PlayCircle size={16} /> Mulai Penanganan
                            </button>
                          )}

                          {st === "in_progress" && (
                            <button
                              onClick={() => handleOpenUploadModal(l)}
                              className="btn-anim inline-flex items-center gap-1.5 rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-brand-700 shadow-md"
                            >
                              <Camera size={16} /> {hasBukti ? "Edit Bukti Penanganan" : "Kirim Bukti Penanganan"}
                            </button>
                          )}

                          {st === "resolved" && (
                            <div className="flex items-center gap-2">
                              <span className="inline-flex items-center gap-1.5 rounded-xl bg-success-bg px-4 py-2 text-xs font-bold text-success border border-success/30">
                                <CheckCircle2 size={15} /> Selesai Diverifikasi
                              </span>
                              <button
                                onClick={() => handleOpenUploadModal(l)}
                                className="inline-flex items-center gap-1 text-xs text-ink-500 hover:text-brand-600 underline ml-2"
                              >
                                Lihat Bukti
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Pagination Controls */}
              {filteredTasks.length > 0 && (
                <div className="flex items-center justify-between border-t border-ink-300/40 pt-4 text-xs font-semibold">
                  <span className="text-ink-500">
                    Halaman <span className="font-bold text-cream">{currentPage}</span> dari{" "}
                    <span className="font-bold text-cream">{totalPages}</span>
                  </span>

                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => setCurrentPage((p) => Math.max(p - 1, 1))}
                      disabled={currentPage === 1}
                      className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-ink-300/60 px-3.5 py-2 text-ink-700 transition-colors hover:border-brand-600 hover:text-cream disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <ChevronLeft size={16} /> Sebelumnya
                    </button>
                    <button
                      onClick={() => setCurrentPage((p) => Math.min(p + 1, totalPages))}
                      disabled={currentPage === totalPages}
                      className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-ink-300/60 px-3.5 py-2 text-ink-700 transition-colors hover:border-brand-600 hover:text-cream disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      Selanjutnya <ChevronRight size={16} />
                    </button>
                  </div>
                </div>
              )}
            </section>
            {/* MODAL FORM UPLOAD BUKTI / LIHAT BUKTI PENANGANAN */}
            {modalTask && (() => {
              const isResolved = modalTask.status === "resolved";
              const taskProofPhotos = modalPreviews.length > 0 
                ? modalPreviews 
                : (modalTask.buktiPetugas?.fotoUrls || (isResolved ? getFotoUrls(modalTask) : []));

              return (
                <div className="fixed inset-0 z-[200] flex items-center justify-center p-4">
                  <div
                    className="absolute inset-0 bg-black/75 backdrop-blur-sm transition-opacity"
                    onClick={() => !isSubmittingBukti && setModalTask(null)}
                  />
                  <div className="anim-fade-up relative w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-3xl border border-white/15 bg-surface p-6 shadow-2xl md:p-8">
                    {/* Header Modal */}
                    <div className="flex items-start justify-between gap-4 border-b border-ink-300/30 pb-4">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-extrabold text-brand-600">{modalTask.id}</span>
                          {isResolved ? (
                            <span className="rounded-full bg-success-bg px-2.5 py-0.5 text-[10px] font-bold text-success border border-success/30">
                              Selesai Diverifikasi
                            </span>
                          ) : (
                            <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-bold text-amber-500 border border-amber-500/30">
                              Sedang Dikerjakan
                            </span>
                          )}
                        </div>
                        <h3 className="mt-1 font-display text-xl font-extrabold text-cream">
                          {isResolved ? "Detail Penanganan" : "Bukti Penanganan"}
                        </h3>
                        <p className="mt-0.5 text-xs text-ink-500">{modalTask.judul}</p>
                      </div>
                      <button aria-label="Tutup"
                        onClick={() => !isSubmittingBukti && setModalTask(null)}
                        disabled={isSubmittingBukti}
                        className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-ink-300/50 text-ink-500 transition-colors hover:bg-brand-50 hover:text-cream disabled:opacity-40"
                      >
                        <X size={18} />
                      </button>
                    </div>

                    {/* Form Body */}
                    <div className="mt-5 space-y-5">
                      {/* Foto Laporan Warga untuk Acuan Petugas */}
                      <div className="rounded-2xl border border-ink-300/40 bg-ground/50 p-3.5">
                        <label className="mb-2 flex items-center gap-1.5 text-xs font-bold text-ink-500 uppercase tracking-wider">
                          <Camera size={14} className="text-brand-600" /> Foto Laporan Warga
                        </label>
                        <div className="flex flex-wrap gap-2">
                          {getFotoUrls(modalTask).map((url, i) => (
                            <img
                              key={i}
                              src={url}
                              onClick={() => setLightboxFoto(url)}
                              alt={`Foto laporan ${i + 1}`}
                              className="h-20 w-28 rounded-xl object-cover border border-ink-300/40 cursor-pointer transition-transform hover:scale-105"
                            />
                          ))}
                        </div>
                      </div>

                      {/* TAMPILAN BUKTI PENANGANAN */}
                      {isResolved ? (
                        /* READ-ONLY VIEW UNTUK TUGAS YANG SUDAH SELESAI */
                        <div className="space-y-4">
                          <div className="rounded-2xl border border-success/30 bg-success/10 p-4">
                            <div className="flex items-center gap-2 text-sm font-bold text-success mb-3">
                              <CheckCircle2 size={18} />
                              <span>Foto Penanganan Petugas</span>
                            </div>

                            {taskProofPhotos.length > 0 ? (
                              <div className="flex flex-wrap gap-2.5">
                                {taskProofPhotos.map((url, idx) => (
                                  <button
                                    key={idx}
                                    type="button"
                                    onClick={() => setLightboxFoto(url)}
                                    className="group relative h-24 w-32 rounded-xl overflow-hidden border border-success/40 shadow-md focus:outline-none transition-transform hover:scale-105"
                                  >
                                    <img src={url} alt={`Bukti selesai ${idx + 1}`} className="h-full w-full object-cover" />
                                    <div className="absolute inset-0 flex items-center justify-center bg-black/0 transition-colors group-hover:bg-black/30">
                                      <Eye size={18} className="text-white opacity-0 group-hover:opacity-100 transition-opacity" />
                                    </div>
                                  </button>
                                ))}
                              </div>
                            ) : (
                              <p className="text-xs text-ink-500 italic">Foto bukti penanganan telah diverifikasi.</p>
                            )}
                          </div>

                          <div className="rounded-2xl border border-ink-300/40 bg-ground/60 p-4">
                            <p className="text-xs font-bold text-ink-500 uppercase tracking-wider mb-1">Catatan Tindakan Petugas</p>
                            <p className="text-sm text-cream font-medium">
                              {modalTask.buktiPetugas?.catatan || modalCatatan || "Penanganan lapangan telah selesai."}
                            </p>
                            <div className="mt-3 flex flex-wrap items-center gap-4 text-xs text-ink-500 border-t border-ink-300/30 pt-2">
                              <span>Petugas: <strong className="text-cream">{modalTask.buktiPetugas?.petugas || "Petugas Lapangan"}</strong></span>
                              {modalTask.buktiPetugas?.waktu && (
                                <span>Waktu: <strong className="text-cream">{new Date(modalTask.buktiPetugas.waktu).toLocaleString("id-ID")}</strong></span>
                              )}
                            </div>
                          </div>
                        </div>
                      ) : (
                        /* UPLOAD FORM UNTUK TUGAS YANG SEDANG DIKERJAKAN */
                        <div className="space-y-4">
                          <div>
                            <div className="mb-2 flex items-center justify-between">
                              <label className="flex items-center gap-1.5 text-sm font-semibold text-cream">
                                <Camera size={16} className="text-brand-600" /> Foto Bukti Penanganan
                              </label>
                              <span className="text-xs text-ink-500">{modalPreviews.length} / 5 foto</span>
                            </div>

                            {/* Primary Live Camera Button */}
                            {modalPreviews.length < 5 && (
                              <div className="mb-3">
                                <button
                                  type="button"
                                  onClick={() => setIsCameraOpen(true)}
                                  className="group relative flex w-full items-center justify-center gap-3 overflow-hidden rounded-2xl border-2 border-brand-500/50 bg-gradient-to-r from-brand-600/20 via-brand-600/10 to-brand-500/20 p-4 text-center transition-all hover:border-brand-500 hover:bg-brand-600/30 hover:shadow-lg hover:shadow-brand-500/10 active:scale-[0.99]"
                                >
                                  <div className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-600 text-white shadow-md group-hover:scale-105 transition-transform">
                                    <Camera size={20} />
                                  </div>
                                  <div className="text-left">
                                    <p className="font-display text-sm font-bold text-cream group-hover:text-brand-400 transition-colors">
                                      Ambil Foto
                                    </p>
                                    <p className="text-[11px] text-ink-500">
                                      Ambil foto hasil perbaikan di lokasi.
                                    </p>
                                  </div>
                                </button>
                              </div>
                            )}

                            {/* Preview Thumbnails */}
                            {modalPreviews.length > 0 && (
                              <div className="mt-3 flex flex-wrap gap-2.5">
                                {modalPreviews.map((url, idx) => (
                                  <div key={idx} className="relative group h-20 w-24 rounded-xl overflow-hidden border border-brand-600/40 shadow-sm">
                                    <img src={url} alt={`Bukti ${idx + 1}`} className="h-full w-full object-cover" />
                                    <button aria-label="Hapus foto"
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        removeModalPhoto(idx);
                                      }}
                                      className="absolute top-1 right-1 grid h-8 w-8 place-items-center rounded-full bg-danger text-white shadow hover:scale-110 transition-transform"
                                    >
                                      <X size={12} />
                                    </button>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>

                          {/* Catatan Penanganan */}
                          <div>
                            <label className="mb-2 block text-sm font-semibold text-cream">
                              Catatan Penanganan
                            </label>
                            <textarea
                              className="w-full min-h-[100px] rounded-xl border border-ink-300 bg-surface px-4 py-3 text-sm text-cream outline-none transition-colors placeholder:text-ink-500 focus:border-brand-600 focus:ring-1 focus:ring-brand-600"
                              placeholder="Jelaskan tindakan perbaikan yang telah dilakukan di lokasi..."
                              value={modalCatatan}
                              onChange={(e) => setModalCatatan(e.target.value)}
                            />
                          </div>

                          <EvidenceVerifyCard
                            judul={modalTask.judul}
                            kategori={modalTask.kategori}
                            deskripsi={modalTask.ai.dampak || modalTask.lokasi.alamat}
                            catatanPetugas={modalCatatan}
                            beforeImage={getFotoUrls(modalTask)[0]}
                            afterImage={modalPreviews[0]}
                          />
                        </div>
                      )}
                    </div>

                    {/* Modal Actions */}
                    <div className="mt-6 flex items-center justify-end gap-3 border-t border-ink-300/30 pt-4">
                      {isResolved ? (
                        <button
                          type="button"
                          onClick={() => setModalTask(null)}
                          className="btn-anim rounded-xl bg-brand-600 px-6 py-2.5 text-sm font-bold text-white transition-colors hover:bg-brand-500 shadow-md"
                        >
                          Tutup
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            disabled={isSubmittingBukti}
                            onClick={() => setModalTask(null)}
                            className="rounded-xl border border-ink-300/60 px-4 py-2.5 text-sm font-semibold text-ink-700 transition-colors hover:border-brand-600 hover:text-cream disabled:opacity-40"
                          >
                            Batal
                          </button>
                          <button
                            type="button"
                            disabled={isSubmittingBukti}
                            onClick={handleSaveBuktiAndSubmit}
                            className="btn-anim inline-flex items-center gap-2 rounded-xl bg-success px-5 py-2.5 text-sm font-bold text-white transition-colors hover:bg-brand-700 shadow-md disabled:opacity-50"
                          >
                            {isSubmittingBukti ? (
                              <>
                                <Loader2 size={16} className="animate-spin" /> Mengirim ke Dinas…
                              </>
                            ) : (
                              <>
                                <Upload size={16} /> Kirim ke Dinas
                              </>
                            )}
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            })()}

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

            {/* CAMERA CAPTURE MODAL */}
            <CameraCaptureModal
              isOpen={isCameraOpen}
              onClose={() => setIsCameraOpen(false)}
              onCapture={handleCameraCapture}
              title="Ambil Foto Bukti"
            />
          </>
        )}
      </main>
    </RequireAuth>
  );
}

