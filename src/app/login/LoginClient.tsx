"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  LogIn, UserRound, ShieldCheck, HardHat, Eye, EyeOff, Loader2,
  AlertCircle, Siren, ArrowLeft, Check, Building2, CheckCircle2, XCircle,
  Phone, MapPin, Sparkles, UserPlus, ArrowRight, ShieldAlert, UserCheck, Mail, X,
} from "lucide-react";
import { useApp, type Role } from "@/lib/store";
import { TREN_BULANAN, WAKTU_RESPONS, WILAYAH, type WilayahId } from "@/lib/data";
import { supabase } from "@/lib/supabase";

const BUKTI = (() => {
  const totalMasuk = TREN_BULANAN.masuk.reduce((a, b) => a + b, 0);
  const totalSelesai = TREN_BULANAN.selesai.reduce((a, b) => a + b, 0);
  const rasio = Math.round((totalSelesai / totalMasuk) * 100);
  const jam = WAKTU_RESPONS.jam;
  return [
    { angka: `${totalMasuk}`, label: "laporan 6 bulan terakhir" },
    { angka: `${rasio}%`, label: "tuntas ditangani" },
    { angka: `${jam.at(-1)} jam`, label: "rata-rata respons" },
    { angka: "5", label: "daerah dalam pantauan" },
  ];
})();

type RoleDef = {
  id: Role;
  label: string;
  singkat: string;
  desc: string;
  icon: typeof UserRound;
  tujuan: string;
  janji: string[];
  demo: { nama: string; email: string };
};

const ROLES: RoleDef[] = [
  {
    id: "warga",
    label: "Warga",
    singkat: "Warga",
    desc: "Lapor & pantau masalah lingkungan",
    icon: UserRound,
    tujuan: "/warga",
    janji: [
      "Kirim laporan dengan foto & lokasi",
      "Pantau status penanganan laporan",
      "Kumpulkan poin dan lencana kontribusi",
    ],
    demo: { nama: "Budi Santoso", email: "budi@gmail.com" },
  },
  {
    id: "admin",
    label: "Admin / Pemerintah",
    singkat: "Admin",
    desc: "Kelola akun & log aktivitas",
    icon: ShieldCheck,
    tujuan: "/dashboard",
    janji: [
      "Kelola akun dinas, petugas, dan warga",
      "Pantau log aktivitas penanganan",
      "Kelola data laporan wilayah",
    ],
    demo: { nama: "Super Admin SIGAP", email: "admin@sigap.go.id" },
  },
  {
    id: "petugas",
    label: "Petugas Lapangan",
    singkat: "Petugas",
    desc: "Tangani laporan di lapangan",
    icon: HardHat,
    tujuan: "/petugas",
    janji: [
      "Lihat daftar tugas penanganan harian",
      "Navigasi ke titik lokasi laporan",
      "Kirim foto bukti hasil penanganan",
    ],
    demo: { nama: "Petugas Surya", email: "surya@petugaslapangan.go.id" },
  },
  {
    id: "dinas",
    label: "Staf Dinas",
    singkat: "Staf Dinas",
    desc: "Terima laporan masuk, verifikasi & tugaskan",
    icon: Building2,
    tujuan: "/dinas",
    janji: [
      "Menerima & memverifikasi laporan masuk wilayah",
      "Menugaskan petugas lapangan & memantau SLA",
      "Memeriksa bukti selesai bersama verifikasi pelapor",
    ],
    demo: { nama: "Staf Rina Kusuma", email: "staf.dinas@slemankab.go.id" },
  },
  {
    id: "kepala",
    label: "Kepala Dinas (Monitoring)",
    singkat: "Kepala",
    desc: "Pantau kinerja & laporan (hanya lihat / read-only)",
    icon: Eye,
    tujuan: "/kepala",
    janji: [
      "Melihat KPI, kepatuhan SLA, dan peta wilayah",
      "Memantau bukti penanganan & riwayat aktivitas",
      "Mode khusus hanya-lihat (tanpa ubah status/CRUD)",
    ],
    demo: { nama: "Pak Hendra Wijaya", email: "kepala.dinas@slemankab.go.id" },
  },
];

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

type Errors = Partial<Record<"nama" | "email" | "sandi" | "reSandi" | "telepon" | "alamat", string>>;

export default function LoginClient() {
  const { login, updateUser, user, hydrated, tambahUser } = useApp();
  const router = useRouter();
  const params = useSearchParams();

  // Mode: "masuk" (Login) atau "daftar" (Register)
  const [mode, setMode] = useState<"masuk" | "daftar">("masuk");

  const roleAwal = (params.get("role") as Role) ?? "warga";
  const [role, setRole] = useState<Role>(
    ROLES.some((r) => r.id === roleAwal) ? roleAwal : "warga",
  );

  // Input state
  const [nama, setNama] = useState("");
  const [email, setEmail] = useState("");
  const [sandi, setSandi] = useState("");
  const [reSandi, setReSandi] = useState("");

  // Input detail kelengkapan
  const [telepon, setTelepon] = useState("");
  const [alamat, setAlamat] = useState("");

  const [lihat, setLihat] = useState(false);
  const [lihatRe, setLihatRe] = useState(false);
  const [ingat, setIngat] = useState(true);
  const [errors, setErrors] = useState<Errors>({});
  const [sentuh, setSentuh] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(false);
  const [capsOn, setCapsOn] = useState(false);
  const [gagal, setGagal] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [emailNotFoundPrompt, setEmailNotFoundPrompt] = useState(false);
  const [emailExistsPrompt, setEmailExistsPrompt] = useState(false);
  const preserveEmailOnSwitchRef = useRef(false);

  // OTP Verifikasi Gmail (khusus mode daftar)
  const [otpStep, setOtpStep] = useState(false);
  const [otpDigits, setOtpDigits] = useState<string[]>(["", "", "", "", "", ""]);
  const [otpCountdown, setOtpCountdown] = useState(0);
  const [confirmCloseOtp, setConfirmCloseOtp] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [demoLoadingRole, setDemoLoadingRole] = useState<Role | null>(null);

  async function handleDemoLogin(targetRole: Role) {
    if (demoLoadingRole || loading || googleLoading) return;
    setDemoLoadingRole(targetRole);
    setLoginError(null);
    setEmailNotFoundPrompt(false);
    try {
      const res = await fetch("/api/auth/demo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role: targetRole }),
      });
      const payload = await res.json();
      if (res.ok && payload.success && payload.user) {
        const d = payload.user;
        login(
          d.nama,
          d.email,
          d.role as Role,
          d.wilayah ?? undefined,
          d.telepon ?? undefined,
          d.alamat ?? undefined,
          d.foto ?? undefined
        );
        router.push(params.get("next") || ROLES.find((r) => r.id === d.role)?.tujuan || "/");
        return;
      }
      setLoginError(payload.error || "Gagal masuk mode demo.");
    } catch {
      setLoginError("Gagal menghubungi server demo.");
    } finally {
      setDemoLoadingRole(null);
    }
  }
  const otpRefs = useRef<(HTMLInputElement | null)[]>([]);

  // Lupa Kata Sandi (Email -> OTP -> Kata Sandi Baru)
  const [forgotOpen, setForgotOpen] = useState(false);
  const [forgotStep, setForgotStep] = useState<"email" | "otp" | "password">("email");
  const [forgotEmail, setForgotEmail] = useState("");
  const [forgotOtpDigits, setForgotOtpDigits] = useState<string[]>(["", "", "", "", "", ""]);
  const [forgotCountdown, setForgotCountdown] = useState(0);
  const [forgotConfirmClose, setForgotConfirmClose] = useState(false);
  const [forgotPass, setForgotPass] = useState("");
  const [forgotRePass, setForgotRePass] = useState("");
  const [forgotShowPass, setForgotShowPass] = useState(false);
  const [forgotError, setForgotError] = useState<string | null>(null);
  const [forgotLoading, setForgotLoading] = useState(false);
  const [resetSuccessMsg, setResetSuccessMsg] = useState<string | null>(null);
  const forgotOtpRefs = useRef<(HTMLInputElement | null)[]>([]);

  // Modal State setelah register
  const [modalNotifLengkap, setModalNotifLengkap] = useState(false);
  const [modalFormLengkap, setModalFormLengkap] = useState(false);

  const aktif = useMemo(() => ROLES.find((r) => r.id === role)!, [role]);

  // Evaluasi Syarat Password Real-Time
  const reqMinLen = sandi.length >= 8;
  const reqUpper = /[A-Z]/.test(sandi);
  const reqLower = /[a-z]/.test(sandi);
  const reqNumber = /[0-9]/.test(sandi);
  const reqMatch = reSandi.length > 0 && sandi === reSandi;
  const passValid = reqMinLen && reqUpper && reqLower && reqNumber;

  useEffect(() => {
    if (mode === "masuk") {
      if (preserveEmailOnSwitchRef.current) {
        preserveEmailOnSwitchRef.current = false;
      } else {
        try {
          const last = localStorage.getItem("sigap_last_email");
          setEmail(last || "");
        } catch {
          setEmail("");
        }
      }
    }
    setSandi("");
    setReSandi("");
    setErrors({});
    setSentuh({});
    setOtpStep(false);
    setOtpDigits(["", "", "", "", "", ""]);
    setOtpCountdown(0);
    setConfirmCloseOtp(false);
    setLoginError(null);
    setEmailNotFoundPrompt(false);
    setEmailExistsPrompt(false);
  }, [mode]);

  useEffect(() => {
    if (otpStep) {
      const t = setTimeout(() => otpRefs.current[0]?.focus(), 80);
      return () => clearTimeout(t);
    }
  }, [otpStep]);

  useEffect(() => {
    if (otpCountdown <= 0) return;
    const t = setTimeout(() => setOtpCountdown((c) => Math.max(0, c - 1)), 1000);
    return () => clearTimeout(t);
  }, [otpCountdown]);

  useEffect(() => {
    if (forgotCountdown <= 0) return;
    const t = setTimeout(() => setForgotCountdown((c) => Math.max(0, c - 1)), 1000);
    return () => clearTimeout(t);
  }, [forgotCountdown]);

  useEffect(() => {
    if (forgotOpen && forgotStep === "otp") {
      const t = setTimeout(() => forgotOtpRefs.current[0]?.focus(), 80);
      return () => clearTimeout(t);
    }
  }, [forgotOpen, forgotStep]);

  /* Jika sudah login dan tidak dalam modal notif kelengkapan, redirect */
  useEffect(() => {
    if (!hydrated || !user || modalNotifLengkap || modalFormLengkap) return;
    const tujuan = ROLES.find((r) => r.id === user.role)?.tujuan ?? "/warga";
    router.replace(params.get("next") || tujuan);
  }, [hydrated, user, router, params, modalNotifLengkap, modalFormLengkap]);

  useEffect(() => {
    try {
      const t = localStorage.getItem("sigap_last_email");
      if (t && mode === "masuk") setEmail(t);
    } catch {}
  }, [mode]);

  function validasi(): Errors {
    const e: Errors = {};
    if (mode === "daftar") {
      if (nama.trim().length < 3) e.nama = "Nama lengkap minimal 3 karakter.";
      if (!/^[^\s@]+@gmail\.com$/i.test(email.trim())) {
        e.email = "Registrasi wajib menggunakan alamat Gmail (@gmail.com).";
      }
      if (!reqMinLen) e.sandi = "Kata sandi minimal 8 karakter.";
      else if (!reqUpper || !reqLower) e.sandi = "Harus mengandung huruf besar (A-Z) dan kecil (a-z).";
      else if (!reqNumber) e.sandi = "Harus mengandung minimal 1 angka (0-9).";
      if (!reqMatch) e.reSandi = "Konfirmasi kata sandi tidak cocok.";
    } else {
      if (!EMAIL_RE.test(email.trim())) e.email = "Format email belum benar.";
      if (sandi.length < 6) e.sandi = "Kata sandi minimal 6 karakter.";
    }
    return e;
  }

  function ubah(field: keyof Errors, nilai: string) {
    if (field === "nama") setNama(nilai);
    if (field === "email") setEmail(nilai);
    if (field === "sandi") setSandi(nilai);
    if (field === "reSandi") setReSandi(nilai);
    if (field === "telepon") setTelepon(nilai);
    if (field === "alamat") setAlamat(nilai);
    if (errors[field]) setErrors((p) => ({ ...p, [field]: undefined }));
    // Hapus error login saat user mulai mengetik ulang
    if (field === "email" || field === "sandi") {
      setLoginError(null);
      setEmailNotFoundPrompt(false);
      setEmailExistsPrompt(false);
    }
  }

  function blur(field: keyof Errors) {
    setSentuh((p) => ({ ...p, [field]: true }));
    const e = validasi();
    setErrors((p) => ({ ...p, [field]: e[field] }));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const err = validasi();
    setErrors(err);
    setSentuh({ nama: true, email: true, sandi: true, reSandi: true });

    if (Object.keys(err).length > 0) {
      setGagal(true);
      setTimeout(() => setGagal(false), 450);
      return;
    }

    setLoading(true);

    if (mode === "masuk") {
      try {
        if (ingat) localStorage.setItem("sigap_last_email", email.trim());
        else localStorage.removeItem("sigap_last_email");
      } catch {}

      try {
        const res = await fetch("/api/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: email.trim(), sandi }),
        });
        const payload = await res.json();

        if (res.ok && payload.ok && payload.user) {
          const data = payload.user;
          setLoginError(null);
          setEmailNotFoundPrompt(false);
          login(
            data.nama,
            data.email,
            data.role as Role,
            data.wilayah ?? undefined,
            data.telepon ?? undefined,
            data.alamat ?? undefined,
            data.foto ?? undefined
          );
          router.push(params.get("next") || ROLES.find((r) => r.id === data.role)?.tujuan || "/");
          return;
        }

        if (payload.code === "EMAIL_NOT_FOUND") {
          setEmailNotFoundPrompt(true);
          setLoginError(payload.error || "Email belum terdaftar. Ingin mendaftar dengan email ini?");
        } else {
          setEmailNotFoundPrompt(false);
          setLoginError(payload.error || "Email atau kata sandi salah. Silakan periksa kembali.");
        }
      } catch {
        setEmailNotFoundPrompt(false);
        setLoginError("Gagal menghubungi server login. Silakan coba lagi.");
      }

      setGagal(true);
      setTimeout(() => setGagal(false), 450);
      setLoading(false);
    } else {
      // PROSES REGISTER — Langkah 1: Kirim OTP ke Gmail
      setLoginError(null);
      try {
        const res = await fetch("/api/auth/send-otp", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            nama: nama.trim(),
            email: email.trim().toLowerCase(),
          }),
        });
        const data = await res.json();
        if (!res.ok || !data.ok) {
          setEmailExistsPrompt(res.status === 409 || data.code === "EMAIL_EXISTS");
          setLoginError(data.error || "Gagal mengirim kode OTP ke Gmail.");
          setGagal(true);
          setTimeout(() => setGagal(false), 450);
          setLoading(false);
          return;
        }
        setEmailExistsPrompt(false);
        setOtpStep(true);
        setConfirmCloseOtp(false);
        setOtpDigits(["", "", "", "", "", ""]);
        setOtpCountdown(0); // Kirim ulang pertama kali tanpa jeda tunggu
      } catch {
        setLoginError("Gagal menghubungi server OTP. Coba lagi.");
        setGagal(true);
        setTimeout(() => setGagal(false), 450);
      } finally {
        setLoading(false);
      }
    }
  }

  async function handleResendOtp() {
    if (otpCountdown > 0 || loading) return;
    setLoading(true);
    setLoginError(null);
    try {
      const res = await fetch("/api/auth/send-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nama: nama.trim(), email: email.trim().toLowerCase() }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setLoginError(data.error || "Gagal mengirim ulang OTP.");
      } else {
        setOtpCountdown(180); // Jeda kirim ulang berikutnya 3 menit
      }
    } catch {
      setLoginError("Gagal mengirim ulang OTP.");
    } finally {
      setLoading(false);
    }
  }

  function handleOtpDigitChange(idx: number, raw: string) {
    const digit = raw.replace(/\D/g, "").slice(-1);
    const next = [...otpDigits];
    next[idx] = digit;
    setOtpDigits(next);
    setLoginError(null);
    if (digit && idx < 5) {
      otpRefs.current[idx + 1]?.focus();
    }
    if (digit && next.every((d) => /^\d$/.test(d))) {
      void submitVerifyOtp(next.join(""));
    }
  }

  function handleOtpDigitKeyDown(idx: number, e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Backspace" && !otpDigits[idx] && idx > 0) {
      const next = [...otpDigits];
      next[idx - 1] = "";
      setOtpDigits(next);
      otpRefs.current[idx - 1]?.focus();
    } else if (e.key === "ArrowLeft" && idx > 0) {
      otpRefs.current[idx - 1]?.focus();
    } else if (e.key === "ArrowRight" && idx < 5) {
      otpRefs.current[idx + 1]?.focus();
    }
  }

  function handleOtpPaste(e: React.ClipboardEvent<HTMLInputElement>) {
    const pasted = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, 6);
    if (!pasted) return;
    e.preventDefault();
    const next = ["", "", "", "", "", ""];
    for (let i = 0; i < pasted.length; i++) next[i] = pasted[i];
    setOtpDigits(next);
    setLoginError(null);
    otpRefs.current[Math.min(pasted.length, 5)]?.focus();
    if (pasted.length === 6) {
      void submitVerifyOtp(pasted);
    }
  }

  async function handleVerifyOtp(e: React.FormEvent) {
    e.preventDefault();
    await submitVerifyOtp(otpDigits.join("").trim());
  }

  async function submitVerifyOtp(cleanOtp: string) {
    if (loading) return;
    if (!/^\d{6}$/.test(cleanOtp)) {
      setLoginError("Masukkan 6 digit kode OTP yang dikirim ke Gmail Anda.");
      setGagal(true);
      setTimeout(() => setGagal(false), 450);
      return;
    }

    setLoading(true);
    setLoginError(null);
    try {
      const res = await fetch("/api/auth/verify-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          otp: cleanOtp,
          nama: nama.trim(),
          email: email.trim().toLowerCase(),
          sandi,
          telepon: telepon.trim() || undefined,
          alamat: alamat.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok || !data.user) {
        setLoginError(data.error || "Verifikasi OTP gagal.");
        setOtpDigits(["", "", "", "", "", ""]);
        setGagal(true);
        setTimeout(() => {
          setGagal(false);
          otpRefs.current[0]?.focus();
        }, 120);
        setLoading(false);
        return;
      }

      const u = data.user;
      void tambahUser({
        nama: u.nama,
        email: u.email,
        role: "warga",
        telepon: u.telepon ?? undefined,
        alamat: u.alamat ?? undefined,
        aktif: true,
      });

      login(u.nama, u.email, "warga", undefined, u.telepon ?? undefined, u.alamat ?? undefined);
      try { sessionStorage.setItem("sigap_baru_daftar", "1"); } catch {}
      router.push(params.get("next") || "/warga");
    } catch {
      setLoginError("Gagal memverifikasi OTP. Coba lagi.");
      setGagal(true);
      setTimeout(() => setGagal(false), 450);
      setLoading(false);
    }
  }

  async function handleGoogleLogin() {
    setGoogleLoading(true);
    setLoginError(null);
    try {
      const nextParam = params.get("next");
      const redirectTo = `${window.location.origin}/auth/callback${
        nextParam ? `?next=${encodeURIComponent(nextParam)}` : ""
      }`;
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo },
      });
      if (error) {
        setLoginError(`Login Google gagal: ${error.message}`);
        setGoogleLoading(false);
      }
    } catch {
      setLoginError("Tidak dapat memulai login Google.");
      setGoogleLoading(false);
    }
  }

  function openForgotModal() {
    setForgotOpen(true);
    setForgotStep("email");
    setForgotEmail(email.trim());
    setForgotOtpDigits(["", "", "", "", "", ""]);
    setForgotCountdown(0);
    setForgotConfirmClose(false);
    setForgotPass("");
    setForgotRePass("");
    setForgotError(null);
    setResetSuccessMsg(null);
  }

  async function handleForgotSendOtp(e?: React.FormEvent, isResend = false) {
    if (e) e.preventDefault();
    if (forgotLoading) return;
    const cleanEmail = forgotEmail.trim().toLowerCase();
    if (!EMAIL_RE.test(cleanEmail)) {
      setForgotError("Masukkan alamat email yang valid.");
      return;
    }

    setForgotLoading(true);
    setForgotError(null);
    try {
      const res = await fetch("/api/auth/forgot-password/send-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: cleanEmail }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setForgotError(data.error || "Gagal mengirim kode OTP.");
        return;
      }
      setForgotStep("otp");
      setForgotOtpDigits(["", "", "", "", "", ""]);
      setForgotCountdown(isResend ? 180 : 0);
    } catch {
      setForgotError("Gagal menghubungi server OTP.");
    } finally {
      setForgotLoading(false);
    }
  }

  function handleForgotOtpDigitChange(idx: number, raw: string) {
    const digit = raw.replace(/\D/g, "").slice(-1);
    const next = [...forgotOtpDigits];
    next[idx] = digit;
    setForgotOtpDigits(next);
    setForgotError(null);
    if (digit && idx < 5) {
      forgotOtpRefs.current[idx + 1]?.focus();
    }
    if (digit && next.every((d) => /^\d$/.test(d))) {
      void submitForgotVerifyOtp(next.join(""));
    }
  }

  function handleForgotOtpKeyDown(idx: number, e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Backspace" && !forgotOtpDigits[idx] && idx > 0) {
      const next = [...forgotOtpDigits];
      next[idx - 1] = "";
      setForgotOtpDigits(next);
      forgotOtpRefs.current[idx - 1]?.focus();
    } else if (e.key === "ArrowLeft" && idx > 0) {
      forgotOtpRefs.current[idx - 1]?.focus();
    } else if (e.key === "ArrowRight" && idx < 5) {
      forgotOtpRefs.current[idx + 1]?.focus();
    }
  }

  function handleForgotOtpPaste(e: React.ClipboardEvent<HTMLInputElement>) {
    const pasted = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, 6);
    if (!pasted) return;
    e.preventDefault();
    const next = ["", "", "", "", "", ""];
    for (let i = 0; i < pasted.length; i++) next[i] = pasted[i];
    setForgotOtpDigits(next);
    setForgotError(null);
    forgotOtpRefs.current[Math.min(pasted.length, 5)]?.focus();
    if (pasted.length === 6) {
      void submitForgotVerifyOtp(pasted);
    }
  }

  async function submitForgotVerifyOtp(cleanOtp: string) {
    if (forgotLoading) return;
    setForgotLoading(true);
    setForgotError(null);
    try {
      const res = await fetch("/api/auth/forgot-password/verify-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: forgotEmail.trim().toLowerCase(),
          otp: cleanOtp,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setForgotError(data.error || "Kode OTP salah.");
        setForgotOtpDigits(["", "", "", "", "", ""]);
        setTimeout(() => forgotOtpRefs.current[0]?.focus(), 100);
        return;
      }
      setForgotStep("password");
    } catch {
      setForgotError("Gagal memverifikasi OTP.");
      setForgotOtpDigits(["", "", "", "", "", ""]);
    } finally {
      setForgotLoading(false);
    }
  }

  async function handleForgotResetPassword(e: React.FormEvent) {
    e.preventDefault();
    if (forgotLoading) return;
    const validLen = forgotPass.length >= 8;
    const validCase = /[A-Z]/.test(forgotPass) && /[a-z]/.test(forgotPass);
    const validNum = /[0-9]/.test(forgotPass);
    if (!validLen || !validCase || !validNum) {
      setForgotError("Kata sandi minimal 8 karakter dengan huruf besar, huruf kecil, dan angka.");
      return;
    }
    if (forgotPass !== forgotRePass) {
      setForgotError("Konfirmasi kata sandi baru tidak cocok.");
      return;
    }

    setForgotLoading(true);
    setForgotError(null);
    try {
      const res = await fetch("/api/auth/forgot-password/reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: forgotEmail.trim().toLowerCase(),
          sandiBaru: forgotPass,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setForgotError(data.error || "Gagal menyimpan kata sandi baru.");
        return;
      }
      setEmail(forgotEmail.trim().toLowerCase());
      setSandi("");
      setForgotOpen(false);
      setResetSuccessMsg("Kata sandi berhasil diperbarui. Silakan masuk dengan kata sandi baru Anda.");
    } catch {
      setForgotError("Gagal menyimpan kata sandi baru.");
    } finally {
      setForgotLoading(false);
    }
  }

  function handleLengkapiSekarang() {
    setModalNotifLengkap(false);
    setModalFormLengkap(true);
  }

  function handleLengkapiNanti() {
    setModalNotifLengkap(false);
    router.push(params.get("next") || "/warga");
  }

  async function handleSimpanKelengkapan(e: React.FormEvent) {
    e.preventDefault();
    try {
      // Lewat server: identitas diambil dari sesi, bukan dari email di browser.
      await fetch("/api/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ telepon: telepon.trim(), alamat: alamat.trim() }),
      });
    } catch {}

    updateUser({
      telepon: telepon.trim(),
      alamat: alamat.trim(),
    });
    setModalFormLengkap(false);
    router.push(params.get("next") || "/warga");
  }

  return (
    <main className="mx-auto grid grid-cols-1 min-h-[calc(100dvh-var(--nav-h))] max-w-[1080px] items-center px-5 py-8 sm:px-6 sm:py-12">
      <div
        className={`grid w-full overflow-hidden border border-ink-300 bg-surface md:grid-cols-[minmax(0,0.85fr)_minmax(0,1fr)] ${
          gagal ? "shake" : "anim-fade-up"
        }`}
      >
        {/* ============ Panel kiri ============ */}
        <aside className="relative hidden flex-col justify-between border-r border-ink-300 bg-ground-2 p-8 md:flex">
          <div className="grid-overlay pointer-events-none absolute inset-0 opacity-40" aria-hidden="true" />

          <Link
            href="/"
            className="group relative -ml-1 flex min-h-[44px] w-fit items-center gap-2 self-start px-1 no-underline"
          >
            <ArrowLeft size={15} className="text-sage transition-transform group-hover:-translate-x-0.5" aria-hidden="true" />
            <span className="micro-label text-sage transition-colors group-hover:text-cream-hi">
              Kembali ke Beranda
            </span>
          </Link>

          <div className="relative">
            <span className="micro-label text-tan">
              {mode === "masuk" ? "Masuk sebagai" : "Pendaftaran Akun"}
            </span>
            <h2 className="font-display mt-3 text-[40px] leading-[0.92] text-cream-hi">
              {mode === "masuk" ? aktif.singkat : "Warga SIGAP"}
            </h2>
            <p className="mt-3 max-w-[34ch] text-sm text-sage-pale">
              {mode === "masuk"
                ? `${aktif.desc}.`
                : "Laporkan dan pantau masalah fasilitas umum di wilayah Anda."}
            </p>

            <ul className="mt-7 space-y-3 border-t border-ink-300 pt-6">
              {(mode === "masuk"
                ? aktif.janji
                : [
                    "Pendaftaran mudah dan cepat",
                    "Pantau status penanganan laporan",
                    "Dapatkan poin dan lencana kontribusi",
                  ]
              ).map((j) => (
                <li key={j} className="flex gap-3 text-sm text-cream">
                  <Check size={16} className="mt-0.5 shrink-0 text-tan" aria-hidden="true" />
                  <span>{j}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="relative">
            <dl className="grid grid-cols-2 gap-x-6 gap-y-5 border-t border-ink-300 pt-6">
              {BUKTI.map((b) => (
                <div key={b.label}>
                  <dt className="sr-only">{b.label}</dt>
                  <dd>
                    <span className="font-display block text-2xl leading-none text-cream-hi">
                      {b.angka}
                    </span>
                    <span className="mt-1.5 block text-xs text-sage">{b.label}</span>
                  </dd>
                </div>
              ))}
            </dl>
            <p className="micro-label mt-7 text-sage">
              Universitas Atma Jaya Yogyakarta · 2026
            </p>
          </div>
        </aside>

        {/* ============ Kolom kanan: Form ============ */}
        <div className="p-6 sm:p-8">
          <div className="mb-4 flex items-center justify-between md:hidden">
            <Link
              href="/"
              className="-ml-1 inline-flex min-h-[44px] items-center gap-2 px-1 no-underline"
            >
              <ArrowLeft size={15} className="text-sage" aria-hidden="true" />
              <span className="micro-label text-sage">Kembali</span>
            </Link>
            <div className="flex items-center gap-2">
              <span className="grid h-7 w-7 place-items-center rounded-lg bg-tan-solid font-display text-xs font-extrabold text-white">
                S
              </span>
              <span className="font-display text-sm font-bold text-cream-hi">SIGAP</span>
            </div>
          </div>

          {/* Toggle Tab Masuk vs Daftar dengan sliding pill */}
          <div className="relative mb-6 grid grid-cols-2 rounded-xl border border-ink-300 bg-ground p-1">
            <div
              aria-hidden="true"
              className={`pointer-events-none absolute inset-y-1 left-1 w-[calc(50%-0.25rem)] rounded-lg bg-tan-solid shadow-md transition-transform duration-300 ease-out ${
                mode === "masuk" ? "translate-x-0" : "translate-x-full"
              }`}
            />
            <button
              type="button"
              onClick={() => { setMode("masuk"); setLoginError(null); }}
              className={`relative z-10 rounded-lg py-2.5 text-center text-sm font-bold transition-colors duration-300 ${
                mode === "masuk" ? "text-white" : "text-sage hover:text-cream"
              }`}
            >
              <LogIn size={15} className="mr-1.5 inline-block" />
              Masuk
            </button>
            <button
              type="button"
              onClick={() => { setMode("daftar"); setLoginError(null); }}
              className={`relative z-10 rounded-lg py-2.5 text-center text-sm font-bold transition-colors duration-300 ${
                mode === "daftar" ? "text-white" : "text-sage hover:text-cream"
              }`}
            >
              <UserPlus size={15} className="mr-1.5 inline-block" />
              Daftar
            </button>
          </div>

          <h1 className="font-display text-[26px] leading-tight text-cream-hi sm:text-[30px]">
            {mode === "masuk" ? "Masuk ke SIGAP" : "Daftar Akun"}
          </h1>
          <p className="mt-1 text-sm text-ink-500">
            {mode === "masuk"
              ? "Masukkan email dan kata sandi akun Anda"
              : "Lengkapi data untuk membuat akun"}
          </p>

          {resetSuccessMsg && (
            <div className="mt-4 flex items-center gap-3 rounded-2xl border border-success/40 bg-success/10 p-4 text-xs font-semibold text-success">
              <CheckCircle2 size={18} className="shrink-0" />
              <span>{resetSuccessMsg}</span>
            </div>
          )}

          {loginError && (
            <div className="mt-4 flex flex-col gap-2.5 rounded-2xl border border-red-500/40 bg-red-500/10 p-4 text-xs font-bold text-red-400 backdrop-blur-sm animate-fade-in">
              <div className="flex items-center gap-3">
                <ShieldAlert size={20} className="shrink-0 text-red-500" />
                <div className="flex-1">
                  <p className="font-extrabold text-red-300">
                    {emailNotFoundPrompt
                      ? "Email Belum Terdaftar"
                      : emailExistsPrompt
                        ? "Email Sudah Terdaftar"
                        : mode === "masuk"
                          ? "Gagal Masuk"
                          : "Gagal Daftar"}
                  </p>
                  <p className="mt-0.5 text-red-400 font-normal">{loginError}</p>
                </div>
              </div>
              {emailNotFoundPrompt && mode === "masuk" && (
                <button
                  type="button"
                  onClick={() => {
                    setMode("daftar");
                    setLoginError(null);
                    setEmailNotFoundPrompt(false);
                  }}
                  className="inline-flex w-fit items-center gap-1.5 rounded-xl bg-tan-solid px-3.5 py-2 text-xs font-bold text-white transition-colors hover:bg-brand-700"
                >
                  <UserPlus size={14} />
                  <span>Daftar dengan email ini</span>
                  <ArrowRight size={14} />
                </button>
              )}
              {emailExistsPrompt && mode === "daftar" && (
                <button
                  type="button"
                  onClick={() => {
                    preserveEmailOnSwitchRef.current = true;
                    setMode("masuk");
                    setLoginError(null);
                    setEmailExistsPrompt(false);
                  }}
                  className="inline-flex w-fit items-center gap-1.5 rounded-xl bg-tan-solid px-3.5 py-2 text-xs font-bold text-white transition-colors hover:bg-brand-700"
                >
                  <LogIn size={14} />
                  <span>Masuk dengan email ini</span>
                  <ArrowRight size={14} />
                </button>
              )}
            </div>
          )}

          <form onSubmit={handleSubmit} noValidate className="mt-6">
            <div className="space-y-3.5">
              {/* Nama Lengkap (Khusus Mode Daftar) */}
              {mode === "daftar" && (
                <Field
                  id="f-nama"
                  label="Nama Lengkap"
                  value={nama}
                  onChange={(v) => ubah("nama", v)}
                  onBlur={() => blur("nama")}
                  error={sentuh.nama ? errors.nama : undefined}
                  autoComplete="name"
                />
              )}

              {/* Email */}
              <Field
                id="f-email"
                label={mode === "daftar" ? "Email Gmail (@gmail.com)" : "Email"}
                type="email"
                value={email}
                onChange={(v) => ubah("email", v)}
                onBlur={() => blur("email")}
                error={sentuh.email ? errors.email : undefined}
                autoComplete="email"
                inputMode="email"
              />

              {/* Kata Sandi */}
              <Field
                id="f-sandi"
                label="Kata Sandi"
                type={lihat ? "text" : "password"}
                value={sandi}
                onChange={(v) => ubah("sandi", v)}
                onBlur={() => blur("sandi")}
                onKeyUp={(e) => setCapsOn(e.getModifierState?.("CapsLock") ?? false)}
                error={sentuh.sandi ? errors.sandi : undefined}
                autoComplete={mode === "masuk" ? "current-password" : "new-password"}
                hint={capsOn ? "Caps Lock sedang aktif." : undefined}
                aksi={
                  <button
                    type="button"
                    onClick={() => setLihat((v) => !v)}
                    aria-label={lihat ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"}
                    className="grid mt-[5px] h-11 w-11 shrink-0 place-items-center text-sage hover:text-cream-hi"
                  >
                    {lihat ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                }
              />

              {mode === "daftar" && (
                <>
                  <Field
                    id="f-reSandi"
                    label="Ulangi Kata Sandi"
                    type={lihatRe ? "text" : "password"}
                    value={reSandi}
                    onChange={(v) => ubah("reSandi", v)}
                    onBlur={() => blur("reSandi")}
                    error={sentuh.reSandi ? errors.reSandi : undefined}
                    autoComplete="new-password"
                    aksi={
                      <button
                        type="button"
                        onClick={() => setLihatRe((v) => !v)}
                        aria-label={lihatRe ? "Sembunyikan" : "Tampilkan"}
                        className="grid mt-[5px] h-11 w-11 shrink-0 place-items-center text-sage hover:text-cream-hi"
                      >
                        {lihatRe ? <EyeOff size={18} /> : <Eye size={18} />}
                      </button>
                    }
                  />

                  {/* Real-time Password Checklist */}
                  <PasswordChecklist password={sandi} confirmPassword={reSandi} />
                </>
              )}
            </div>

            {/* Checkbox Ingat Email & Lupa Password (Hanya pada mode masuk) */}
            {mode === "masuk" && (
              <div className="mt-3 flex items-center justify-between">
                <label className="flex cursor-pointer select-none items-center gap-2 text-sm text-ink-500">
                  <input
                    type="checkbox"
                    checked={ingat}
                    onChange={(e) => setIngat(e.target.checked)}
                    className="h-4 w-4 rounded accent-[var(--color-tan-solid)]"
                  />
                  Ingat email saya
                </label>
                <button
                  type="button"
                  onClick={openForgotModal}
                  className="inline-flex min-h-[44px] items-center text-xs font-semibold text-tan hover:underline"
                >
                  Lupa kata sandi?
                </button>
              </div>
            )}

            {/* Tombol Submit */}
            <button
              type="submit"
              disabled={loading}
              className="btn-anim mt-5 flex min-h-[52px] w-full items-center justify-center gap-2.5 rounded-xl bg-tan-solid px-6 font-bold text-white transition-colors hover:bg-brand-700 disabled:cursor-wait disabled:opacity-70"
            >
              {loading ? (
                <>
                  <Loader2 size={18} className="spin" aria-hidden="true" />
                  {mode === "masuk" ? "Memproses..." : "Mendaftarkan..."}
                </>
              ) : mode === "masuk" ? (
                <>
                  <LogIn size={18} aria-hidden="true" />
                  Masuk
                </>
              ) : (
                <>
                  <Mail size={18} aria-hidden="true" />
                  Kirim OTP ke Gmail
                </>
              )}
            </button>

            {/* Pemisah & Login Google di bawah form */}
            <div className="my-5 flex items-center gap-3">
              <div className="h-px flex-1 bg-ink-300" />
              <span className="text-xs font-medium text-sage">atau</span>
              <div className="h-px flex-1 bg-ink-300" />
            </div>

            <button
              type="button"
              onClick={handleGoogleLogin}
              disabled={googleLoading || loading}
              className="flex min-h-[48px] w-full items-center justify-center gap-2.5 rounded-xl border border-ink-400 bg-bg px-4 text-sm font-semibold text-cream-hi transition-colors hover:bg-ground disabled:opacity-60"
            >
              {googleLoading ? (
                <Loader2 size={18} className="spin" aria-hidden="true" />
              ) : (
                <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
                  <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"/>
                  <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"/>
                  <path fill="#FBBC05" d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"/>
                  <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"/>
                </svg>
              )}
              <span>
                {googleLoading
                  ? "Menghubungkan ke Google..."
                  : mode === "masuk"
                    ? "Masuk dengan Google"
                    : "Daftar dengan Google"}
              </span>
            </button>

            {mode === "masuk" && (
              <div className="mt-6 rounded-2xl border border-tan/30 bg-tan/5 p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-tan">
                    <Sparkles size={13} /> Akses Cepat Demo (5 Peran)
                  </span>
                  <span className="font-mono text-[10px] text-sage">1-Klik</span>
                </div>
                <p className="text-[11px] leading-relaxed text-sage-pale">
                  Uji pemisahan peran lengkap: Warga → Staf Dinas → Petugas → Kepala Dinas (Read-Only) → Admin.
                </p>
                <div className="grid grid-cols-2 gap-2 pt-0.5">
                  {(
                    [
                      { id: "warga", label: "Warga / Pelapor", sub: "Lapor & Verifikasi" },
                      { id: "dinas", label: "Staf Dinas", sub: "Laporan Masuk & Tugas" },
                      { id: "petugas", label: "Petugas Lapangan", sub: "Tangani & Bukti" },
                      { id: "kepala", label: "Kepala Dinas", sub: "Monitoring (Read-Only)" },
                      { id: "admin", label: "Admin Sistem", sub: "Kelola Akun & Audit" },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      disabled={Boolean(demoLoadingRole) || loading || googleLoading}
                      onClick={() => void handleDemoLogin(item.id)}
                      className="flex flex-col items-start rounded-xl border border-ink-300 bg-surface px-3 py-2 text-left transition-all hover:border-tan hover:bg-tan/10 disabled:opacity-50"
                    >
                      <span className="text-xs font-bold text-cream-hi">
                        {demoLoadingRole === item.id ? "Memuat…" : item.label}
                      </span>
                      <span className="text-[10px] text-sage">{item.sub}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </form>
        </div>
      </div>

      {/* =========================================================
          MODAL OTP VERIFIKASI GMAIL (6-DIGIT BOX ALA SUPABASE AUTH)
          ========================================================= */}
      {mode === "daftar" && otpStep && (
        <div className="fixed inset-0 z-[150] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm animate-fade-in">
          <div className="relative w-full max-w-[440px] overflow-hidden rounded-3xl border border-ink-300 bg-surface p-6 sm:p-8 shadow-2xl">
            <button
              type="button"
              onClick={() => setConfirmCloseOtp(true)}
              aria-label="Tutup verifikasi OTP"
              className="absolute right-4 top-4 grid h-11 w-11 place-items-center rounded-full text-sage transition-colors hover:bg-ground hover:text-cream-hi"
            >
              <X size={18} />
            </button>

            {confirmCloseOtp ? (
              <div className="py-2 text-center space-y-4">
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-warning/30 bg-warning/10 text-warning">
                  <AlertCircle size={26} />
                </div>
                <div>
                  <h3 className="font-display text-xl font-extrabold text-cream-hi">
                    Batalkan Verifikasi OTP?
                  </h3>
                  <p className="mt-2 text-xs leading-relaxed text-sage-pale sm:text-sm">
                    Yakin ingin menutup? Akun Anda belum dibuat sampai kode OTP dari Gmail diverifikasi.
                  </p>
                </div>
                <div className="flex flex-col gap-2.5 pt-2 sm:flex-row">
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmCloseOtp(false);
                      setTimeout(() => otpRefs.current[0]?.focus(), 50);
                    }}
                    className="flex-1 rounded-xl border border-ink-300 bg-ground px-4 py-2.5 text-sm font-semibold text-cream-hi hover:bg-ground-2"
                  >
                    Lanjut Verifikasi
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmCloseOtp(false);
                      setOtpStep(false);
                      setOtpDigits(["", "", "", "", "", ""]);
                      setLoginError(null);
                    }}
                    className="flex-1 rounded-xl bg-danger px-4 py-2.5 text-sm font-bold text-white hover:opacity-90"
                  >
                    Ya, Batalkan
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl border border-tan/30 bg-tan/12 text-tan">
                  <Mail size={26} />
                </div>

                <div className="text-center">
                  <span className="micro-label text-tan">Verifikasi 2 Langkah</span>
                  <h3 className="font-display mt-1.5 text-2xl font-extrabold text-cream-hi">
                    Masukkan Kode OTP
                  </h3>
                  <p className="mt-2 text-xs leading-relaxed text-sage-pale sm:text-sm">
                    Kami telah mengirim 6 digit kode verifikasi ke{" "}
                    <strong className="text-cream-hi">{email.trim()}</strong>
                  </p>
                </div>

                {resetSuccessMsg && (
            <div className="mt-4 flex items-center gap-3 rounded-2xl border border-success/40 bg-success/10 p-4 text-xs font-semibold text-success">
              <CheckCircle2 size={18} className="shrink-0" />
              <span>{resetSuccessMsg}</span>
            </div>
          )}

          {loginError && (
                  <div className="mt-4 flex items-center gap-2.5 rounded-xl border border-red-500/40 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-400">
                    <ShieldAlert size={16} className="shrink-0 text-red-500" />
                    <span>{loginError}</span>
                  </div>
                )}

                <form onSubmit={handleVerifyOtp} noValidate className="mt-6 space-y-5">
                  <div className="grid grid-cols-6 gap-2 sm:gap-2.5" aria-label="Input 6 digit OTP">
                    {otpDigits.map((digit, idx) => (
                      <input
                        key={idx}
                        ref={(el) => {
                          otpRefs.current[idx] = el;
                        }}
                        type="text"
                        inputMode="numeric"
                        autoComplete={idx === 0 ? "one-time-code" : "off"}
                        maxLength={1}
                        disabled={loading}
                        value={digit}
                        onChange={(e) => handleOtpDigitChange(idx, e.target.value)}
                        onKeyDown={(e) => handleOtpDigitKeyDown(idx, e)}
                        onPaste={handleOtpPaste}
                        aria-label={`Digit OTP ke-${idx + 1}`}
                        className={`h-13 w-full rounded-xl border bg-bg text-center font-mono text-xl font-bold text-cream-hi outline-none transition-all disabled:opacity-60 sm:h-14 ${
                          digit
                            ? "border-tan ring-2 ring-tan/20"
                            : "border-ink-400 focus:border-tan focus:ring-2 focus:ring-tan/20"
                        }`}
                      />
                    ))}
                  </div>

                  {loading && (
                    <div className="flex items-center justify-center gap-2 text-xs font-semibold text-tan">
                      <Loader2 size={15} className="spin" aria-hidden="true" />
                      <span>Memverifikasi kode OTP...</span>
                    </div>
                  )}

                  <div className="flex items-center justify-between pt-1 text-xs">
                    <span className="text-sage">
                      {otpCountdown > 0
                        ? `Kirim ulang dalam ${Math.floor(otpCountdown / 60)}:${String(otpCountdown % 60).padStart(2, "0")}`
                        : "Belum menerima kode?"}
                    </span>
                    <button
                      type="button"
                      disabled={otpCountdown > 0 || loading}
                      onClick={handleResendOtp}
                      className="font-semibold text-tan hover:underline disabled:opacity-50 disabled:no-underline"
                    >
                      Kirim ulang OTP
                    </button>
                  </div>
                </form>
              </>
            )}
          </div>
        </div>
      )}

      {/* =========================================================
          MODAL LUPA KATA SANDI (EMAIL -> OTP 6 BOX -> SANDI BARU)
          ========================================================= */}
      {forgotOpen && (
        <div className="fixed inset-0 z-[150] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm animate-fade-in">
          <div className="relative w-full max-w-[440px] overflow-hidden rounded-3xl border border-ink-300 bg-surface p-6 sm:p-8 shadow-2xl">
            <button
              type="button"
              onClick={() => {
                if (forgotStep === "otp" || forgotStep === "password") {
                  setForgotConfirmClose(true);
                } else {
                  setForgotOpen(false);
                }
              }}
              aria-label="Tutup lupa kata sandi"
              className="absolute right-4 top-4 grid h-11 w-11 place-items-center rounded-full text-sage transition-colors hover:bg-ground hover:text-cream-hi"
            >
              <X size={18} />
            </button>

            {forgotConfirmClose ? (
              <div className="py-2 text-center space-y-4">
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-warning/30 bg-warning/10 text-warning">
                  <AlertCircle size={26} />
                </div>
                <div>
                  <h3 className="font-display text-xl font-extrabold text-cream-hi">
                    Batalkan Reset Kata Sandi?
                  </h3>
                  <p className="mt-2 text-xs leading-relaxed text-sage-pale sm:text-sm">
                    Yakin ingin keluar? Perubahan kata sandi belum disimpan.
                  </p>
                </div>
                <div className="flex flex-col gap-2.5 pt-2 sm:flex-row">
                  <button
                    type="button"
                    onClick={() => setForgotConfirmClose(false)}
                    className="flex-1 rounded-xl border border-ink-300 bg-ground px-4 py-2.5 text-sm font-semibold text-cream-hi hover:bg-ground-2"
                  >
                    Lanjutkan
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setForgotConfirmClose(false);
                      setForgotOpen(false);
                    }}
                    className="flex-1 rounded-xl bg-danger px-4 py-2.5 text-sm font-bold text-white hover:opacity-90"
                  >
                    Ya, Batalkan
                  </button>
                </div>
              </div>
            ) : forgotStep === "email" ? (
              <>
                <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl border border-tan/30 bg-tan/12 text-tan">
                  <Mail size={26} />
                </div>
                <div className="text-center">
                  <span className="micro-label text-tan">Langkah 1 dari 3</span>
                  <h3 className="font-display mt-1.5 text-2xl font-extrabold text-cream-hi">
                    Lupa Kata Sandi
                  </h3>
                  <p className="mt-2 text-xs leading-relaxed text-sage-pale sm:text-sm">
                    Masukkan email akun SIGAP Anda untuk menerima kode OTP verifikasi.
                  </p>
                </div>
                {forgotError && (
                  <div className="mt-4 flex items-center gap-2.5 rounded-xl border border-red-500/40 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-400">
                    <ShieldAlert size={16} className="shrink-0 text-red-500" />
                    <span>{forgotError}</span>
                  </div>
                )}
                <form onSubmit={(e) => handleForgotSendOtp(e, false)} className="mt-6 space-y-4">
                  <Field
                    id="f-forgot-email"
                    label="Email Terdaftar"
                    type="email"
                    value={forgotEmail}
                    onChange={(v) => {
                      setForgotEmail(v);
                      setForgotError(null);
                    }}
                    autoComplete="email"
                    inputMode="email"
                  />
                  <button
                    type="submit"
                    disabled={forgotLoading}
                    className="btn-anim flex min-h-[50px] w-full items-center justify-center gap-2 rounded-xl bg-tan-solid px-6 font-bold text-white transition-colors hover:bg-brand-700 disabled:opacity-60"
                  >
                    {forgotLoading ? (
                      <>
                        <Loader2 size={18} className="spin" />
                        Mengirim OTP...
                      </>
                    ) : (
                      <>
                        <Mail size={18} />
                        Kirim Kode OTP
                      </>
                    )}
                  </button>
                </form>
              </>
            ) : forgotStep === "otp" ? (
              <>
                <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl border border-tan/30 bg-tan/12 text-tan">
                  <Mail size={26} />
                </div>
                <div className="text-center">
                  <span className="micro-label text-tan">Langkah 2 dari 3</span>
                  <h3 className="font-display mt-1.5 text-2xl font-extrabold text-cream-hi">
                    Verifikasi OTP
                  </h3>
                  <p className="mt-2 text-xs leading-relaxed text-sage-pale sm:text-sm">
                    Masukkan 6 digit kode OTP yang dikirim ke{" "}
                    <strong className="text-cream-hi">{forgotEmail.trim()}</strong>
                  </p>
                </div>
                {forgotError && (
                  <div className="mt-4 flex items-center gap-2.5 rounded-xl border border-red-500/40 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-400">
                    <ShieldAlert size={16} className="shrink-0 text-red-500" />
                    <span>{forgotError}</span>
                  </div>
                )}
                <div className="mt-6 space-y-5">
                  <div className="grid grid-cols-6 gap-2 sm:gap-2.5">
                    {forgotOtpDigits.map((digit, idx) => (
                      <input
                        key={idx}
                        ref={(el) => {
                          forgotOtpRefs.current[idx] = el;
                        }}
                        type="text"
                        inputMode="numeric"
                        maxLength={1}
                        disabled={forgotLoading}
                        value={digit}
                        onChange={(e) => handleForgotOtpDigitChange(idx, e.target.value)}
                        onKeyDown={(e) => handleForgotOtpKeyDown(idx, e)}
                        onPaste={handleForgotOtpPaste}
                        aria-label={`Digit OTP reset ke-${idx + 1}`}
                        className={`h-13 w-full rounded-xl border bg-bg text-center font-mono text-xl font-bold text-cream-hi outline-none transition-all disabled:opacity-60 sm:h-14 ${
                          digit
                            ? "border-tan ring-2 ring-tan/20"
                            : "border-ink-400 focus:border-tan focus:ring-2 focus:ring-tan/20"
                        }`}
                      />
                    ))}
                  </div>
                  {forgotLoading && (
                    <div className="flex items-center justify-center gap-2 text-xs font-semibold text-tan">
                      <Loader2 size={15} className="spin" />
                      <span>Memverifikasi kode OTP...</span>
                    </div>
                  )}
                  <div className="flex items-center justify-between pt-1 text-xs">
                    <span className="text-sage">
                      {forgotCountdown > 0
                        ? `Kirim ulang dalam ${Math.floor(forgotCountdown / 60)}:${String(forgotCountdown % 60).padStart(2, "0")}`
                        : "Belum menerima kode?"}
                    </span>
                    <button
                      type="button"
                      disabled={forgotCountdown > 0 || forgotLoading}
                      onClick={() => handleForgotSendOtp(undefined, true)}
                      className="font-semibold text-tan hover:underline disabled:opacity-50 disabled:no-underline"
                    >
                      Kirim ulang OTP
                    </button>
                  </div>
                </div>
              </>
            ) : (
              <>
                <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl border border-tan/30 bg-tan/12 text-tan">
                  <ShieldCheck size={26} />
                </div>
                <div className="text-center">
                  <span className="micro-label text-tan">Langkah 3 dari 3</span>
                  <h3 className="font-display mt-1.5 text-2xl font-extrabold text-cream-hi">
                    Kata Sandi Baru
                  </h3>
                  <p className="mt-2 text-xs leading-relaxed text-sage-pale sm:text-sm">
                    Buat kata sandi baru untuk <strong className="text-cream-hi">{forgotEmail.trim()}</strong>
                  </p>
                </div>
                {forgotError && (
                  <div className="mt-4 flex items-center gap-2.5 rounded-xl border border-red-500/40 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-400">
                    <ShieldAlert size={16} className="shrink-0 text-red-500" />
                    <span>{forgotError}</span>
                  </div>
                )}
                <form onSubmit={handleForgotResetPassword} className="mt-6 space-y-4">
                  <Field
                    id="f-forgot-pass"
                    label="Kata Sandi Baru"
                    type={forgotShowPass ? "text" : "password"}
                    value={forgotPass}
                    onChange={(v) => {
                      setForgotPass(v);
                      setForgotError(null);
                    }}
                    autoComplete="new-password"
                    aksi={
                      <button
                        type="button"
                        onClick={() => setForgotShowPass((v) => !v)}
                        aria-label="Tampilkan kata sandi"
                        className="grid mt-[5px] h-11 w-11 shrink-0 place-items-center text-sage hover:text-cream-hi"
                      >
                        {forgotShowPass ? <EyeOff size={18} /> : <Eye size={18} />}
                      </button>
                    }
                  />
                  <Field
                    id="f-forgot-repass"
                    label="Ulangi Kata Sandi Baru"
                    type={forgotShowPass ? "text" : "password"}
                    value={forgotRePass}
                    onChange={(v) => {
                      setForgotRePass(v);
                      setForgotError(null);
                    }}
                    autoComplete="new-password"
                  />
                  <PasswordChecklist password={forgotPass} confirmPassword={forgotRePass} />
                  <button
                    type="submit"
                    disabled={forgotLoading}
                    className="btn-anim flex min-h-[50px] w-full items-center justify-center gap-2 rounded-xl bg-tan-solid px-6 font-bold text-white transition-colors hover:bg-brand-700 disabled:opacity-60"
                  >
                    {forgotLoading ? (
                      <>
                        <Loader2 size={18} className="spin" />
                        Menyimpan...
                      </>
                    ) : (
                      <>
                        <CheckCircle2 size={18} />
                        Simpan Kata Sandi Baru
                      </>
                    )}
                  </button>
                </form>
              </>
            )}
          </div>
        </div>
      )}

      {/* =========================================================
          MODAL 1: NOTIFIKASI LENGKAPI PROFIL
          ========================================================= */}
      {modalNotifLengkap && (
        <div className="fixed inset-0 z-[150] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm animate-fade-in">
          <div className="relative w-full max-w-[480px] overflow-hidden rounded-3xl border border-ink-300 bg-surface p-6 sm:p-8 shadow-2xl">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-tan/15 text-tan border border-tan/30 mb-5">
              <Sparkles size={32} className="animate-pulse" />
            </div>

            <div className="text-center">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-tan/10 px-3 py-1 text-xs font-bold uppercase tracking-wider text-tan border border-tan/20 mb-2">
                Pendaftaran Berhasil
              </span>
              <h3 className="font-display text-2xl font-extrabold text-cream-hi sm:text-3xl">
                Lengkapi Profil Anda
              </h3>
              <p className="mt-3 text-sm leading-relaxed text-sage-pale">
                Akun Anda berhasil dibuat. Lengkapi nomor telepon dan alamat agar penanganan laporan lebih cepat.
              </p>
            </div>

            <div className="mt-7 flex flex-col gap-3">
              <button
                type="button"
                onClick={handleLengkapiSekarang}
                className="btn-anim flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-tan-solid font-bold text-white shadow-lg hover:bg-brand-700"
              >
                Lengkapi Sekarang <ArrowRight size={16} />
              </button>
              <button
                type="button"
                onClick={handleLengkapiNanti}
                className="flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-ink-300 bg-ground/50 font-semibold text-sage transition-colors hover:text-cream hover:bg-ground"
              >
                Nanti
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================
          MODAL 2: FORMULIR KELENGKAPAN DATA (Telepon & Alamat)
          ========================================================= */}
      {modalFormLengkap && (
        <div className="fixed inset-0 z-[150] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm animate-fade-in">
          <div className="relative w-full max-w-[500px] overflow-hidden rounded-3xl border border-ink-300 bg-surface p-6 sm:p-8 shadow-2xl">
            <div className="flex items-center gap-3 border-b border-ink-300 pb-4 mb-6">
              <div className="grid h-10 w-10 place-items-center rounded-xl bg-tan/20 text-tan">
                <UserCheck size={20} />
              </div>
              <div>
                <h3 className="font-display text-xl font-bold text-cream-hi">
                  Lengkapi Profil
                </h3>
                <p className="text-xs text-sage">Nomor telepon dan alamat domisili</p>
              </div>
            </div>

            <form onSubmit={handleSimpanKelengkapan} className="space-y-4">
              <Field
                id="f-telepon"
                label="Nomor Telepon"
                type="text"
                value={telepon}
                onChange={(v) => ubah("telepon", v)}
                autoComplete="tel"
                inputMode="tel"
                hint="Untuk konfirmasi lokasi laporan"
              />

              <div>
                <div className="field flex items-stretch border border-ink-400 focus-within:border-tan">
                  <div className="field relative min-w-0 flex-1">
                    <input
                      id="f-alamat"
                      name="alamat"
                      type="text"
                      value={alamat}
                      onChange={(e) => ubah("alamat", e.target.value)}
                      placeholder=" "
                      className="field-input border-0"
                    />
                    <label htmlFor="f-alamat" className="field-label">Alamat</label>
                  </div>
                </div>
                <p className="mt-1.5 text-xs text-sage">Contoh: Jl. Babarsari No. 44, Depok, Sleman</p>
              </div>

              <div className="mt-6 flex items-center justify-end gap-3 pt-4 border-t border-ink-300">
                <button
                  type="button"
                  onClick={handleLengkapiNanti}
                  className="px-4 py-2.5 text-sm font-semibold text-sage hover:text-cream"
                >
                  Lewati
                </button>
                <button
                  type="submit"
                  className="btn-anim flex h-11 items-center justify-center gap-2 rounded-xl bg-tan-solid px-6 font-bold text-white shadow-md hover:bg-brand-700"
                >
                  Simpan <Check size={16} />
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </main>
  );
}

function PasswordChecklist({
  password,
  confirmPassword,
}: {
  password: string;
  confirmPassword: string;
}) {
  const minLen = password.length >= 8;
  const upperLower = /[A-Z]/.test(password) && /[a-z]/.test(password);
  const hasNum = /[0-9]/.test(password);
  const match = confirmPassword.length > 0 && password === confirmPassword;

  return (
    <div className="rounded-xl border border-ink-300 bg-ground/60 p-3.5 space-y-1.5 text-xs">
      <p className="font-semibold text-sage mb-2">Ketentuan Kata Sandi:</p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
        <div className={`flex items-center gap-1.5 ${minLen ? "text-success font-medium" : "text-ink-500"}`}>
          {minLen ? <CheckCircle2 size={13} /> : <XCircle size={13} />}
          <span>Minimal 8 karakter</span>
        </div>
        <div className={`flex items-center gap-1.5 ${upperLower ? "text-success font-medium" : "text-ink-500"}`}>
          {upperLower ? <CheckCircle2 size={13} /> : <XCircle size={13} />}
          <span>Huruf besar &amp; kecil</span>
        </div>
        <div className={`flex items-center gap-1.5 ${hasNum ? "text-success font-medium" : "text-ink-500"}`}>
          {hasNum ? <CheckCircle2 size={13} /> : <XCircle size={13} />}
          <span>Minimal 1 angka</span>
        </div>
        <div className={`flex items-center gap-1.5 ${match ? "text-success font-medium" : "text-ink-500"}`}>
          {match ? <CheckCircle2 size={13} /> : <XCircle size={13} />}
          <span>Kata sandi cocok</span>
        </div>
      </div>
    </div>
  );
}

function Field({
  id, label, value, onChange, onBlur, onKeyUp, error, hint,
  type = "text", autoComplete, inputMode, aksi, inputRef,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  onBlur?: () => void;
  onKeyUp?: (e: React.KeyboardEvent<HTMLInputElement>) => void;
  error?: string;
  hint?: string;
  type?: string;
  autoComplete?: string;
  inputMode?: "email" | "text" | "numeric" | "tel";
  aksi?: React.ReactNode;
  inputRef?: React.Ref<HTMLInputElement>;
}) {
  const pesan = error || hint;
  const pesanId = pesan ? `${id}-msg` : undefined;

  return (
    <div>
      <div className="field flex items-stretch border border-ink-400 transition-colors focus-within:border-tan"
           style={{ borderColor: error ? "var(--color-danger)" : undefined }}>
        <div className="field relative min-w-0 flex-1">
          <input
            id={id}
            ref={inputRef}
            name={id.replace("f-", "")}
            type={type}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onBlur={onBlur}
            onKeyUp={onKeyUp}
            autoComplete={autoComplete}
            inputMode={inputMode}
            placeholder=" "
            aria-invalid={!!error}
            aria-describedby={pesanId}
            className="field-input border-0"
          />
          <label htmlFor={id} className="field-label">{label}</label>
        </div>
        {aksi}
      </div>
      {pesan && (
        <p
          id={pesanId}
          className={`mt-1.5 flex items-center gap-1.5 text-xs ${
            error ? "text-danger" : "text-sage"
          }`}
        >
          <AlertCircle size={13} aria-hidden="true" /> {pesan}
        </p>
      )}
    </div>
  );
}
