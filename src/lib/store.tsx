"use client";

import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { LAPORAN, WILAYAH, type Laporan, type WilayahId, type StatusId } from "@/lib/data";
import { supabase } from "@/lib/supabase";

export type Role = "warga" | "admin" | "petugas" | "dinas" | "kepala";

export interface User {
  nama: string;
  email: string;
  role: Role;
  poin: number;
  level: number;
  lencana: string[];
  wilayah?: WilayahId; // hanya relevan untuk role "dinas"
  telepon?: string;
  alamat?: string;
  foto?: string;
}

export interface UserRecord {
  id: string;
  nama: string;
  email: string;
  role: Role;
  wilayah?: WilayahId;
  telepon?: string;
  alamat?: string;
  foto?: string;
  aktif: boolean;
  bergabung: string;
}

export interface Notif {
  id: number;
  judul: string;
  pesan: string;
  waktu: string;
  baca: boolean;
  tone: "info" | "success" | "warning" | "danger";
  link?: string; // URL tujuan saat notif diklik (opsional)
  /** Diisi untuk notifikasi dari server (tabel notifikasi); lokal = undefined. */
  serverId?: number;
  /** Waktu dibuat (ms) untuk pengurutan. */
  dibuat?: number;
}

function waktuRelatif(ms: number): string {
  const d = Date.now() - ms;
  if (d < 60_000) return "Baru saja";
  if (d < 3_600_000) return `${Math.floor(d / 60_000)} menit lalu`;
  if (d < 86_400_000) return `${Math.floor(d / 3_600_000)} jam lalu`;
  return new Date(ms).toLocaleString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

export interface SinyalDarurat {
  id: string;
  jenisLabel: string; // "Keamanan / Kriminal" | "Kebakaran" | "Medis / Kecelakaan"
  lat: number;
  lng: number;
  pelapor: string;
  wilayah: WilayahId;
  waktu: string; // ISO string
}

interface AppState {
  user: User | null;
  hydrated: boolean;
  login: (nama: string, email: string, role: Role, wilayah?: WilayahId, telepon?: string, alamat?: string, foto?: string) => void;
  updateUser: (u: Partial<User>) => void;
  logout: () => void;
  notifs: Notif[];
  tandaiBaca: (id: number) => void;
  tandaiSemuaBaca: () => void;
  tambahNotif: (n: Omit<Notif, "id" | "baca">) => void;
  laporanWarga: Laporan[];
  /** Simpan laporan. Server menentukan nomor laporan; `id` di hasil adalah nomor resminya. */
  tambahLaporan: (l: Laporan) => Promise<HasilAksi & { id?: string; wilayah?: WilayahId }>;
  /** `catatan` wajib untuk menutup laporan tanpa bukti (aturan server). */
  updateLaporanStatus: (id: string, newStatus: StatusId, catatan?: string) => Promise<HasilAksi>;
  kirimBuktiPetugas: (id: string, bukti: import("@/lib/data").BuktiPetugas, targetStatus?: StatusId) => Promise<HasilAksi>;
  tugaskanPetugas: (id: string, petugasId: string, catatan?: string) => Promise<HasilAksi>;
  mintaRevisi: (id: string, catatan: string) => Promise<HasilAksi>;
  upvoted: Set<string>;
  /** Dukung laporan (1x per akun, ditegakkan server). */
  upvote: (id: string) => Promise<HasilAksi>;
  tambahPoin: (n: number) => void;
  theme: "light" | "dark";
  toggleTheme: () => void;
  // User management (admin-only)
  daftarUser: UserRecord[];
  tambahUser: (u: Omit<UserRecord, "id" | "bergabung">) => Promise<{ error?: string }>;
  updateUserRecord: (id: string, u: Partial<UserRecord>) => Promise<void>;
  hapusUser: (id: string) => void;
  ubahStatusUser: (id: string, aktif: boolean) => void;
  // Laporan management (admin & dinas)
  updateLaporan: (id: string, updatedData: Partial<Laporan>) => Promise<void>;
  hapusLaporan: (id: string) => Promise<void>;
  // Sinyal darurat dari tombol SOS warga
  sinyalDarurat: SinyalDarurat[];
  tambahSinyalDarurat: (s: SinyalDarurat) => void;
  hapusSinyalDarurat: (id: string) => void;
}

/** Hasil aksi alur laporan; `error` berisi pesan dari server bila ditolak. */
export interface HasilAksi {
  ok: boolean;
  error?: string;
}

const Ctx = createContext<AppState | null>(null);

// Semua penulisan data laporan lewat API server (otorisasi dicek di server).
async function apiSend(url: string, method: string, body?: unknown): Promise<Response | null> {
  try {
    const res = await fetch(url, {
      method,
      headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    if (!res.ok) {
      let msg = "";
      try {
        msg = (await res.json())?.error ?? "";
      } catch {}
      console.warn(`[${method} ${url}] ${res.status} ${msg}`);
    }
    return res;
  } catch (err) {
    console.warn(`[${method} ${url}] gagal:`, err);
    return null;
  }
}

async function apiAksi(url: string, method: string, body?: unknown): Promise<HasilAksi> {
  try {
    const res = await fetch(url, {
      method,
      headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    if (res.ok) return { ok: true };
    let error = `Gagal (${res.status}).`;
    try {
      error = (await res.json())?.error || error;
    } catch {}
    return { ok: false, error };
  } catch {
    return { ok: false, error: "Tidak dapat terhubung ke server." };
  }
}

const LEVEL_THRESH = [0, 100, 250, 500, 900];

export function AppProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  // Notifikasi lokal (konfirmasi aksi sendiri di tab ini) + dari server
  // (kiriman untuk akun ini oleh pengguna lain; lihat /api/notifikasi).
  const [notifLokal, setNotifs] = useState<Notif[]>([]);
  const [notifServer, setNotifServer] = useState<Notif[]>([]);
  const notifs = useMemo(
    () => [...notifServer, ...notifLokal].sort((a, b) => (b.dibuat ?? b.id) - (a.dibuat ?? a.id)),
    [notifServer, notifLokal]
  );
  const [laporanWarga, setLaporanWarga] = useState<Laporan[]>(LAPORAN);
  const [upvoted, setUpvoted] = useState<Set<string>>(new Set());
  const [hydrated, setHydrated] = useState(false);
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [daftarUser, setDaftarUser] = useState<UserRecord[]>([]);
  const [sinyalDarurat, setSinyalDarurat] = useState<SinyalDarurat[]>([]);

  // Hydrate dari localStorage & Supabase DB
  useEffect(() => {
    let u: User | null = null;
    let th: "light" | "dark" = "light";
    try {
      const rawU = localStorage.getItem("sigap_user");
      if (rawU) u = JSON.parse(rawU) as User;
      // "sigap_upvoted" lama tidak dipakai lagi: status dukungan kini per akun dari server.
      localStorage.removeItem("sigap_upvoted");
      const rawTh = localStorage.getItem("sigap_theme");
      if (rawTh === "dark" || rawTh === "light") th = rawTh;
      else if (window.matchMedia("(prefers-color-scheme: dark)").matches) th = "dark";
    } catch {}

    if (u) setUser(u);
    setTheme(th);
    setHydrated(true);

    // Rekonsiliasi identitas dengan SERVER (sumber kebenaran). localStorage
    // hanya untuk render awal cepat; peran & identitas yang dipercaya berasal
    // dari cookie sesi HttpOnly bertanda tangan, BUKAN dari localStorage.
    (async () => {
      try {
        const res = await fetch("/api/auth/me", { cache: "no-store" });
        if (res.ok) {
          const d = await res.json();
          const su = d?.user;
          if (su) {
            setUser((prev) => ({
              nama: su.nama ?? prev?.nama ?? "",
              email: su.email ?? prev?.email ?? "",
              role: (su.role as Role) ?? prev?.role ?? "warga",
              poin: prev?.poin ?? 40,
              level: prev?.level ?? 1,
              lencana: prev?.lencana ?? ["Pelapor Pertama"],
              wilayah: (su.wilayah as WilayahId) ?? prev?.wilayah,
              telepon: su.telepon ?? prev?.telepon,
              alamat: su.alamat ?? prev?.alamat,
              foto: su.foto ?? prev?.foto,
            }));
          }
        } else if (res.status === 401) {
          // Tidak ada sesi server yang sah → jangan percayai localStorage.
          setUser(null);
          try {
            localStorage.removeItem("sigap_user");
          } catch {}
        }
      } catch {
        // Jaringan gagal: biarkan render awal; proxy tetap menjaga akses.
      }
    })();
  }, []);

  // Dipanggil setelah aksi alur agar state klien kembali sama dengan server
  // (mis. aksi ditolak → pembaruan optimistis dibatalkan).
  const muatUlangLaporan = useRef<() => void>(() => {});
  // Dukungan yang sedang dikirim ke server (agar polling tidak menghapus tanda optimistis).
  const dukunganTertunda = useRef<Set<string>>(new Set());

  // Sync laporan table from Supabase DB on load
  useEffect(() => {
    if (!hydrated) return;
    async function fetchSupabaseLaporan() {
      try {
        let fotoCache: Record<string, string[]> = {};
        let buktiCache: Record<string, import("@/lib/data").BuktiPetugas> = {};
        try {
          const raw = localStorage.getItem("sigap_foto_cache");
          if (raw) fotoCache = JSON.parse(raw);
          const rawBukti = localStorage.getItem("sigap_bukti_cache");
          if (rawBukti) buktiCache = JSON.parse(rawBukti);
        } catch {}

        // Dibaca lewat server (bukan anon key langsung ke tabel) — user_id
        // tidak pernah dikirim ke browser. Lihat /api/laporan.
        const res = await fetch("/api/laporan", { cache: "no-store" });
        const json = res.ok ? await res.json() : null;
        const data = json?.data as unknown[] | undefined;
        const error = !res.ok;

        if (!error && data && data.length > 0) {
          const mapped: Laporan[] = data.map((row: any) => {
            const defaultLaporan = LAPORAN.find((x) => x.id === row.id);
            let parsedBukti: import("@/lib/data").BuktiPetugas | undefined =
              row.bukti_petugas || buktiCache[row.id] || defaultLaporan?.buktiPetugas || undefined;
            let displayDampak = row.ai_dampak || "Dianalisis AI";

            if (row.ai_dampak && typeof row.ai_dampak === "string" && row.ai_dampak.includes("[BUKTI_PETUGAS]:")) {
              try {
                const match = row.ai_dampak.match(/\[BUKTI_PETUGAS\]:(.+?)\[\/BUKTI_PETUGAS\]/);
                if (match && match[1]) {
                  parsedBukti = JSON.parse(match[1]);
                  displayDampak = row.ai_dampak.replace(/\[BUKTI_PETUGAS\]:.+?\[\/BUKTI_PETUGAS\]/, "").trim();
                }
              } catch (e) {
                console.warn("Failed to parse buktiPetugas tag:", e);
              }
            }

            return {
              id: row.id,
              judul: row.judul,
              kategori: row.kategori,
              lokasi: { lat: row.lat, lng: row.lng, alamat: row.alamat },
              pelapor: row.pelapor,
              waktu: row.waktu,
              status: row.status,
              foto: row.foto || 1,
              fotoUrls: (row.foto_urls && row.foto_urls.length > 0) ? row.foto_urls : (fotoCache[row.id] || (defaultLaporan?.fotoUrls || [])),
              dukungan: row.dukungan || 0,
              buktiPetugas: parsedBukti,
              ai: {
                kategori: row.ai_kategori || row.kategori,
                confidence: row.ai_confidence || 0.9,
                severity: row.ai_severity || 7.0,
                dampak: displayDampak,
                priorityScore: row.ai_priority_score || 7.0,
                modelUsed: row.ai_model_used || undefined,
              },
              sla: row.sla || "48 jam",
              wilayah: row.wilayah,
              catatanRevisi: row.catatan_revisi || undefined,
              milikSaya: row.milik_saya === true,
              assignedTo: row.assigned_to ?? null,
              petugasNama: row.petugas_nama ?? null,
              perluPerbaikan: row.perlu_perbaikan === true,
              ditugaskanKeSaya: row.ditugaskan_ke_saya === true,
              ditangani: row.ditangani === true || !!row.assigned_to,
              didukungSaya: row.didukung_saya === true,
            };
          });
          setLaporanWarga(mapped);
          // Status "sudah didukung" milik akun ini, dari server (+ yang sedang dikirim).
          setUpvoted(new Set([...mapped.filter((l) => l.didukungSaya).map((l) => l.id), ...dukunganTertunda.current]));
        }
      } catch (err) {
        console.warn("Supabase fetch laporan error:", err);
      }
    }
    fetchSupabaseLaporan();
    muatUlangLaporan.current = fetchSupabaseLaporan;

    // Polling pengganti realtime: 5 detik untuk dinas/petugas/admin (agar sinyal
    // SOS cepat terlihat), 15 detik untuk warga & tamu.
    const isStaff = user?.role === "dinas" || user?.role === "kepala" || user?.role === "petugas" || user?.role === "admin";
    const interval = setInterval(fetchSupabaseLaporan, isStaff ? 5_000 : 15_000);
    return () => clearInterval(interval);
  }, [hydrated, user?.role]);

  // Notifikasi dari server untuk akun yang login (polling, sama dengan laporan).
  useEffect(() => {
    if (!hydrated || !user) return;
    let batal = false;
    async function muatNotifikasi() {
      try {
        const res = await fetch("/api/notifikasi", { cache: "no-store" });
        if (!res.ok || batal) return;
        const json = await res.json();
        const rows = Array.isArray(json?.data) ? json.data : [];
        const mapped: Notif[] = rows.map((r: Record<string, unknown>) => {
          const dibuat = Date.parse(String(r.created_at)) || Date.now();
          const tone = ["info", "success", "warning", "danger"].includes(String(r.tone)) ? (r.tone as Notif["tone"]) : "info";
          const link = typeof r.link === "string" && r.link.startsWith("/") ? r.link : undefined;
          return {
            id: Number(r.id),
            serverId: Number(r.id),
            judul: String(r.judul ?? ""),
            pesan: String(r.pesan ?? ""),
            waktu: waktuRelatif(dibuat),
            baca: !!r.dibaca_at,
            tone,
            link,
            dibuat,
          };
        });
        if (!batal) setNotifServer(mapped);
      } catch {}
    }
    void muatNotifikasi();
    const isStaff = user.role === "dinas" || user.role === "kepala" || user.role === "petugas" || user.role === "admin";
    const t = setInterval(muatNotifikasi, isStaff ? 5_000 : 15_000);
    return () => {
      batal = true;
      clearInterval(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated, user?.email, user?.role]);

  // Daftar pengguna (khusus admin) — lewat server, tanpa kolom sandi.
  // Data profil user yang sedang login disinkronkan oleh /api/auth/me.
  useEffect(() => {
    if (!hydrated || user?.role !== "admin") return;
    async function fetchSupabaseUsers() {
      try {
        const res = await fetch("/api/admin/users", { cache: "no-store" });
        const json = res.ok ? await res.json() : null;
        const data = json?.data as unknown[] | undefined;
        if (res.ok && data) {
          const mapped: UserRecord[] = data.map((u: any) => ({
            id: u.id,
            nama: u.nama,
            email: u.email,
            role: u.role || "warga",
            wilayah: u.wilayah || undefined,
            telepon: u.telepon || undefined,
            alamat: u.alamat || undefined,
            foto: u.foto || undefined,
            aktif: u.aktif !== undefined ? u.aktif : true,
            bergabung: u.created_at ? u.created_at.slice(0, 10) : new Date().toISOString().slice(0, 10),
          }));
          setDaftarUser(mapped);
        }
      } catch (err) {
        console.warn("Fetch users error:", err);
      }
    }
    fetchSupabaseUsers();
  }, [hydrated, user?.role]);

  // (Realtime Supabase via anon key dihapus: payload-nya mengirim baris penuh
  //  termasuk user_id ke setiap browser, dan tidak berfungsi setelah RLS dikunci.
  //  Pembaruan kini lewat polling /api/laporan — lihat efek sinkronisasi di atas.)

  // Sync sinyalDarurat secara otomatis dari laporanWarga (yang dipersist ke DB Supabase)
  useEffect(() => {
    const activeSosLaporan = laporanWarga.filter(
      (l) => (l.id.startsWith("SOS-") || l.judul.includes("SOS DARURAT")) && l.status !== "resolved"
    );

    const derived: SinyalDarurat[] = activeSosLaporan.map((l) => {
      let jenisLabel = "SOS Darurat";
      if (l.judul.includes("—")) {
        jenisLabel = l.judul.split("—")[1]?.trim() || "SOS Darurat";
      }
      return {
        id: l.id,
        jenisLabel,
        lat: l.lokasi.lat,
        lng: l.lokasi.lng,
        pelapor: l.pelapor,
        wilayah: l.wilayah,
        waktu: l.waktu,
      };
    });

    setSinyalDarurat((prev) => {
      const map = new Map<string, SinyalDarurat>();
      derived.forEach((item) => map.set(item.id, item));
      prev.forEach((item) => {
        if (!map.has(item.id)) map.set(item.id, item);
      });
      return Array.from(map.values());
    });
  }, [laporanWarga]);

  useEffect(() => {
    if (!hydrated) return;
    try {
      if (user) localStorage.setItem("sigap_user", JSON.stringify(user));
      else localStorage.removeItem("sigap_user");
    } catch {}
  }, [user, hydrated]);



  useEffect(() => {
    if (!hydrated) return;
    try { localStorage.setItem("sigap_theme", theme); } catch {}
    document.documentElement.classList.toggle("dark", theme === "dark");
  }, [theme, hydrated]);

  const toggleTheme = () => setTheme((t) => (t === "dark" ? "light" : "dark"));

  function levelDariPoin(p: number) {
    let lv = 1;
    LEVEL_THRESH.forEach((t, i) => { if (p >= t) lv = i + 1; });
    return lv;
  }

  function lencanaDari(p: number, jmlLapor: number): string[] {
    const b: string[] = [];
    if (jmlLapor >= 1) b.push("Pelapor Pertama");
    if (p >= 100) b.push("Warga Aktif");
    if (p >= 250) b.push("Pahlawan Lingkungan");
    if (p >= 500) b.push("Guardian Kota");
    return b;
  }

  const login = (nama: string, email: string, role: Role, wilayah?: WilayahId, telepon?: string, alamat?: string, foto?: string) => {
    setUser({ nama, email, role, poin: 40, level: 1, lencana: ["Pelapor Pertama"], wilayah, telepon, alamat, foto });
  };

  const updateUser = (data: Partial<User>) => {
    setUser((u) => (u ? { ...u, ...data } : null));
  };

  const logout = () => {
    try {
      sessionStorage.setItem("sigap_logging_out", "1");
    } catch {}
    setUser(null);
    setNotifServer([]);
    setNotifs([]);
    setUpvoted(new Set());
    try {
      localStorage.removeItem("sigap_user");
    } catch {}
    // Hapus cookie sesi server (HttpOnly) + sesi Supabase (Google OAuth).
    void fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
    void supabase.auth.signOut().catch(() => {});
  };

  const tandaiBaca = (id: number) => {
    const n = notifs.find((x) => x.id === id);
    if (n?.serverId !== undefined) {
      if (!n.baca) {
        setNotifServer((ns) => ns.map((x) => (x.serverId === n.serverId ? { ...x, baca: true } : x)));
        void apiSend("/api/notifikasi/baca", "POST", { id: n.serverId });
      }
      return;
    }
    setNotifs((ns) => ns.map((x) => (x.id === id ? { ...x, baca: true } : x)));
  };
  const tandaiSemuaBaca = () => {
    setNotifs((ns) => ns.map((n) => ({ ...n, baca: true })));
    if (notifServer.some((n) => !n.baca)) {
      setNotifServer((ns) => ns.map((n) => ({ ...n, baca: true })));
      void apiSend("/api/notifikasi/baca", "POST", { semua: true });
    }
  };

  // Konfirmasi aksi sendiri di tab ini: tampil di daftar, tetapi langsung
  // dianggap dibaca sehingga angka di lonceng hanya menghitung kabar dari
  // pengguna lain (notifikasi server).
  const tambahNotif = (n: Omit<Notif, "id" | "baca">) => {
    const now = Date.now();
    setNotifs((ns) => [{ ...n, id: now, dibuat: now, baca: true }, ...ns]);
  };

  const updateLaporanStatus = async (id: string, newStatus: StatusId, catatan?: string): Promise<HasilAksi> => {
    // Optimistis; aturan transisi ditegakkan server (src/lib/alurLaporan.ts).
    setLaporanWarga((prev) => prev.map((l) => (l.id === id ? { ...l, status: newStatus } : l)));
    const hasil = await apiAksi(`/api/laporan/${encodeURIComponent(id)}/status`, "PATCH", {
      status: newStatus,
      ...(catatan ? { catatan } : {}),
    });
    muatUlangLaporan.current();
    return hasil;
  };

  const kirimBuktiPetugas = async (
    id: string,
    bukti: import("@/lib/data").BuktiPetugas,
    targetStatus: StatusId = "in_progress"
  ): Promise<HasilAksi> => {
    setLaporanWarga((prev) =>
      prev.map((l) => (l.id === id ? { ...l, status: targetStatus, buktiPetugas: bukti, perluPerbaikan: false } : l))
    );

    // Server menggabungkan foto & tag bukti dari data DB terbaru; nama petugas dari sesi.
    const hasil = await apiAksi(`/api/laporan/${encodeURIComponent(id)}/bukti`, "POST", { bukti, targetStatus });
    if (hasil.ok) {
      try {
        const rawBukti = localStorage.getItem("sigap_bukti_cache");
        const buktiCache = rawBukti ? JSON.parse(rawBukti) : {};
        buktiCache[id] = bukti;
        localStorage.setItem("sigap_bukti_cache", JSON.stringify(buktiCache));
      } catch {}
    }
    muatUlangLaporan.current();
    return hasil;
  };

  const tugaskanPetugas = async (id: string, petugasId: string, catatan?: string): Promise<HasilAksi> => {
    const hasil = await apiAksi(`/api/laporan/${encodeURIComponent(id)}/tugaskan`, "POST", {
      petugasId,
      ...(catatan ? { catatan } : {}),
    });
    muatUlangLaporan.current();
    return hasil;
  };

  const mintaRevisi = async (id: string, catatan: string): Promise<HasilAksi> => {
    const hasil = await apiAksi(`/api/laporan/${encodeURIComponent(id)}/revisi`, "POST", { catatan });
    muatUlangLaporan.current();
    return hasil;
  };

  const tambahLaporan = async (l: Laporan): Promise<HasilAksi & { id?: string; wilayah?: WilayahId }> => {
    // Tampil dulu dengan nomor sementara; diganti nomor resmi dari server.
    setLaporanWarga((ls) => [l, ...ls]);

    // user_id & nomor laporan ditentukan SERVER (tidak dari browser).
    const insertPayload: Record<string, unknown> = {
      id: l.id,
      pelapor: l.pelapor,
      judul: l.judul,
      kategori: l.kategori,
      status: l.status,
      waktu: l.waktu,
      lat: l.lokasi.lat,
      lng: l.lokasi.lng,
      alamat: l.lokasi.alamat,
      wilayah: l.wilayah,
      foto: l.foto,
      dukungan: l.dukungan,
      sla: l.sla,
      ai_kategori: l.ai.kategori,
      ai_confidence: l.ai.confidence,
      ai_severity: l.ai.severity,
      ai_dampak: l.ai.dampak,
      ai_priority_score: l.ai.priorityScore,
      ai_model_used: l.ai.modelUsed || "Local Intelligent Rules",
    };

    if (l.fotoUrls && l.fotoUrls.length > 0) {
      insertPayload.foto_urls = l.fotoUrls;
    }

    let hasil: HasilAksi & { id?: string; wilayah?: WilayahId };
    try {
      const res = await fetch("/api/laporan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(insertPayload),
      });
      const json = await res.json().catch(() => null);
      hasil = res.ok && json?.data?.id
        ? { ok: true, id: String(json.data.id), wilayah: json.data.wilayah as WilayahId }
        : { ok: false, error: json?.error || `Laporan gagal disimpan (${res.status}).` };
    } catch {
      hasil = { ok: false, error: "Tidak dapat terhubung ke server. Periksa koneksi lalu coba lagi." };
    }

    if (!hasil.ok || !hasil.id) {
      // Batalkan tampilan sementara: laporan TIDAK tersimpan.
      setLaporanWarga((ls) => ls.filter((x) => x !== l));
      return hasil;
    }

    const idResmi = hasil.id;
    setLaporanWarga((ls) =>
      ls.map((x) => (x === l ? { ...l, id: idResmi, wilayah: hasil.wilayah ?? l.wilayah, milikSaya: !!user } : x))
    );
    if (l.fotoUrls && l.fotoUrls.length > 0) {
      try {
        const raw = localStorage.getItem("sigap_foto_cache");
        const cache = raw ? JSON.parse(raw) : {};
        cache[idResmi] = l.fotoUrls;
        localStorage.setItem("sigap_foto_cache", JSON.stringify(cache));
      } catch {}
    }

    if (l.ai.priorityScore >= 9) {
      const wilayahData = WILAYAH.find((w) => w.id === (hasil.wilayah ?? l.wilayah));
      const namaWilayah = wilayahData?.nama ?? "wilayah terkait";
      setNotifs((ns) => [
        {
          id: Date.now(),
          // Dinas wilayah diberi tahu lewat notifikasi server; di sini hanya konfirmasi.
          judul: "🚨 Laporan darurat terkirim",
          pesan: `${idResmi} diteruskan ke dinas ${namaWilayah} sebagai laporan darurat.`,
          waktu: "Baru saja",
          baca: true,
          tone: "danger" as const,
          link: "/peta",
        },
        ...ns,
      ]);
    }
    muatUlangLaporan.current();
    return hasil;
  };

  const tambahPoin = (n: number) =>
    setUser((u) => {
      if (!u) return u;
      const poin = u.poin + n;
      return { ...u, poin, level: levelDariPoin(poin), lencana: lencanaDari(poin, laporanWarga.length) };
    });

  const tambahSinyalDarurat = (s: SinyalDarurat) => {
    setSinyalDarurat((prev) => [s, ...prev.filter((x) => x.id !== s.id)]);

    // Map jenis SOS ke kategori laporan (semua sinyal darurat masuk kategori "keamanan")
    let kat: import("@/lib/data").KategoriId = "keamanan";

    const wilayahData = WILAYAH.find((w) => w.id === s.wilayah);
    const namaWilayah = wilayahData?.nama ?? "Wilayah Terkait";

    // Buat objek Laporan darurat dengan priorityScore = 10 agar langsung naik ke prioritas tertinggi Dinas
    const sosLaporan: Laporan = {
      id: s.id,
      judul: `🚨 SOS Darurat — ${s.jenisLabel}`,
      kategori: kat,
      status: "reported",
      lokasi: { lat: s.lat, lng: s.lng, alamat: `GPS ${s.lat.toFixed(5)}, ${s.lng.toFixed(5)}` },
      pelapor: s.pelapor,
      waktu: s.waktu || new Date().toISOString(),
      foto: 0,
      dukungan: 0,
      sla: "15 menit",
      wilayah: s.wilayah,
      ai: {
        kategori: s.jenisLabel,
        confidence: 1.0,
        severity: 10,
        dampak: `Sinyal Darurat SOS ${s.pelapor} di ${namaWilayah}`,
        priorityScore: 10,
        modelUsed: "Emergency SOS",
      },
    };

    // Simpan ke state laporan & DB Supabase
    void tambahLaporan(sosLaporan);

    // Konfirmasi untuk pengirim. Dinas wilayah & admin diberi tahu lewat
    // notifikasi server (src/lib/notifikasi.ts).
    setNotifs((ns) => [
      {
        id: Date.now(),
        judul: `🚨 Sinyal SOS terkirim — ${s.jenisLabel}`,
        pesan: `Sinyal darurat dikirim ke dinas ${namaWilayah}.`,
        waktu: "Baru saja",
        baca: true,
        tone: "danger" as const,
        link: "/peta",
      },
      ...ns,
    ]);
  };

  const hapusSinyalDarurat = (id: string) => {
    setSinyalDarurat((prev) => prev.filter((s) => s.id !== id));
    // Set status laporan SOS ke resolved di state & Supabase DB
    void updateLaporanStatus(id, "resolved");
  };

  const upvote = async (id: string): Promise<HasilAksi> => {
    if (upvoted.has(id) || dukunganTertunda.current.has(id)) return { ok: true };
    dukunganTertunda.current.add(id);
    setUpvoted((s) => new Set(s).add(id));
    setLaporanWarga((ls) => ls.map((l) => (l.id === id ? { ...l, dukungan: l.dukungan + 1 } : l)));

    let hasil: HasilAksi = { ok: false, error: "Tidak dapat terhubung ke server." };
    try {
      const res = await fetch(`/api/laporan/${encodeURIComponent(id)}/upvote`, { method: "POST" });
      const json = await res.json().catch(() => null);
      if (res.ok && typeof json?.dukungan === "number") {
        // Angka resmi dari server; poin hanya untuk dukungan baru (bukan ulangan).
        setLaporanWarga((ls) => ls.map((l) => (l.id === id ? { ...l, dukungan: json.dukungan, didukungSaya: true } : l)));
        if (!json.sudah) tambahPoin(5);
        hasil = { ok: true };
      } else {
        hasil = { ok: false, error: json?.error || (res.status === 401 ? "Masuk dulu untuk mendukung laporan." : `Gagal (${res.status}).`) };
      }
    } catch {}
    dukunganTertunda.current.delete(id);

    if (!hasil.ok) {
      setUpvoted((s) => { const n = new Set(s); n.delete(id); return n; });
      setLaporanWarga((ls) => ls.map((l) => (l.id === id ? { ...l, dukungan: Math.max(0, l.dukungan - 1) } : l)));
    }
    return hasil;
  };

  // User management functions (via /api/admin-user — uses Service Role Key, bypass RLS)
  const tambahUser = async (u: Omit<UserRecord, "id" | "bergabung">): Promise<{ error?: string }> => {
    const tempId = `u${Date.now()}`;
    const newUser: UserRecord = {
      ...u,
      id: tempId,
      bergabung: new Date().toISOString().slice(0, 10),
    };
    // Optimistic update dulu
    setDaftarUser((prev) => [...prev, newUser]);

    try {
      const res = await fetch("/api/admin-user", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nama: u.nama,
          email: u.email,
          role: u.role,
          wilayah: u.wilayah || null,
          telepon: u.telepon || null,
          alamat: u.alamat || null,
          aktif: u.aktif !== undefined ? u.aktif : true,
        }),
      });
      const result = await res.json();

      if (!res.ok || result.error) {
        // Rollback optimistic update jika gagal
        setDaftarUser((prev) => prev.filter((x) => x.id !== tempId));
        console.error("[tambahUser] API error:", result.error);
        return { error: result.error || "Gagal menyimpan user ke database" };
      }

      // Update id dengan id asli dari DB
      if (result.data?.id) {
        setDaftarUser((prev) =>
          prev.map((x) => (x.id === tempId ? { ...x, id: result.data.id } : x))
        );
      }
      return {};
    } catch (e: any) {
      setDaftarUser((prev) => prev.filter((x) => x.id !== tempId));
      console.error("[tambahUser] Fetch error:", e);
      return { error: e.message || "Network error" };
    }
  };

  const hapusUser = async (id: string) => {
    // Optimistic update
    const snapshot = daftarUser;
    setDaftarUser((prev) => prev.filter((u) => u.id !== id));
    try {
      const res = await fetch(`/api/admin-user?id=${encodeURIComponent(id)}`, { method: "DELETE" });
      if (!res.ok) {
        const result = await res.json();
        console.error("[hapusUser] API error:", result.error);
        setDaftarUser(snapshot); // rollback
      }
    } catch (e) {
      console.error("[hapusUser] Fetch error:", e);
      setDaftarUser(snapshot);
    }
  };

  const ubahStatusUser = async (id: string, aktif: boolean) => {
    // Optimistic update
    setDaftarUser((prev) => prev.map((u) => (u.id === id ? { ...u, aktif } : u)));
    try {
      const res = await fetch("/api/admin-user", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, aktif }),
      });
      if (!res.ok) {
        const result = await res.json();
        console.error("[ubahStatusUser] API error:", result.error);
        // Rollback
        setDaftarUser((prev) => prev.map((u) => (u.id === id ? { ...u, aktif: !aktif } : u)));
      }
    } catch (e) {
      console.error("[ubahStatusUser] Fetch error:", e);
      setDaftarUser((prev) => prev.map((u) => (u.id === id ? { ...u, aktif: !aktif } : u)));
    }
  };

  const updateUserRecord = async (id: string, u: Partial<UserRecord>) => {
    // Optimistic update
    setDaftarUser((prev) => prev.map((item) => (item.id === id ? { ...item, ...u } : item)));
    try {
      const res = await fetch("/api/admin-user", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, ...u }),
      });
      if (!res.ok) {
        const result = await res.json();
        console.error("[updateUserRecord] API error:", result.error);
      }
    } catch (e) {
      console.error("[updateUserRecord] Fetch error:", e);
    }
  };

  const updateLaporan = async (id: string, updatedData: Partial<Laporan>) => {
    setLaporanWarga((prev) =>
      prev.map((l) => {
        if (l.id !== id) return l;
        return {
          ...l,
          ...updatedData,
          lokasi: updatedData.lokasi ? { ...l.lokasi, ...updatedData.lokasi } : l.lokasi,
          ai: updatedData.ai ? { ...l.ai, ...updatedData.ai } : l.ai,
        };
      })
    );

    try {
      const dbPayload: Record<string, unknown> = {};
      if (updatedData.judul !== undefined) dbPayload.judul = updatedData.judul;
      if (updatedData.kategori !== undefined) dbPayload.kategori = updatedData.kategori;
      // Status TIDAK dikirim lewat PATCH umum; perubahan status memakai
      // endpoint alur agar aturan transisi & log aktivitas berlaku.
      const statusLama = laporanWarga.find((l) => l.id === id)?.status;
      const statusBaru = updatedData.status;
      if (updatedData.wilayah !== undefined) dbPayload.wilayah = updatedData.wilayah;
      if (updatedData.sla !== undefined) dbPayload.sla = updatedData.sla;

      if (updatedData.lokasi) {
        if (updatedData.lokasi.alamat !== undefined) dbPayload.alamat = updatedData.lokasi.alamat;
        if (updatedData.lokasi.lat !== undefined) dbPayload.lat = updatedData.lokasi.lat;
        if (updatedData.lokasi.lng !== undefined) dbPayload.lng = updatedData.lokasi.lng;
      }

      if (updatedData.ai) {
        if (updatedData.ai.kategori !== undefined) dbPayload.ai_kategori = updatedData.ai.kategori;
        if (updatedData.ai.confidence !== undefined) dbPayload.ai_confidence = updatedData.ai.confidence;
        if (updatedData.ai.severity !== undefined) dbPayload.ai_severity = updatedData.ai.severity;
        if (updatedData.ai.dampak !== undefined) dbPayload.ai_dampak = updatedData.ai.dampak;
        if (updatedData.ai.priorityScore !== undefined) dbPayload.ai_priority_score = updatedData.ai.priorityScore;
      }

      if (updatedData.fotoUrls !== undefined) {
        dbPayload.foto_urls = updatedData.fotoUrls;
        dbPayload.foto = updatedData.fotoUrls.length;
      }

      if (Object.keys(dbPayload).length > 0) {
        // Server membatasi field per peran (dinas: SLA/kategori di wilayahnya).
        await apiSend(`/api/laporan/${encodeURIComponent(id)}`, "PATCH", dbPayload);
      }
      if (statusBaru !== undefined && statusBaru !== statusLama) {
        await apiSend(`/api/laporan/${encodeURIComponent(id)}/status`, "PATCH", { status: statusBaru });
      }
      muatUlangLaporan.current();
    } catch (e) {
      console.warn("Update laporan failed:", e);
    }
  };

  const hapusLaporan = async (id: string) => {
    setLaporanWarga((prev) => prev.filter((l) => l.id !== id));
    await apiSend(`/api/laporan/${encodeURIComponent(id)}`, "DELETE");
  };

  const value: AppState = {
    user, hydrated, login, updateUser, logout,
    notifs, tandaiBaca, tandaiSemuaBaca, tambahNotif,
    laporanWarga, tambahLaporan, updateLaporanStatus, kirimBuktiPetugas, tugaskanPetugas, mintaRevisi, updateLaporan, hapusLaporan, upvoted, upvote, tambahPoin,
    theme, toggleTheme,
    daftarUser, tambahUser, updateUserRecord, hapusUser, ubahStatusUser,
    sinyalDarurat, tambahSinyalDarurat, hapusSinyalDarurat,
  };

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useApp harus dipakai di dalam AppProvider");
  return ctx;
}

