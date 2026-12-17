# SIGAP — Smart Community & Public Service Platform

> **Sistem Informasi & Gerak Aktif Pelaporan** — platform pelaporan warga dan tanggap darurat publik berbasis **AI Multi-Agent** untuk mewujudkan layanan publik yang responsif, transparan, dan akuntabel.

Dikembangkan untuk **Web Application Competition — TECHCOMFEST 2027**  
**Sub-Tema 1:** *Smart Governance & Public Service* (**SDG 16 — Peace, Justice, and Strong Institutions**)  
**Tim Segelas Americano** — Universitas Atma Jaya Yogyakarta

---

## Fitur Utama

### 1. Ekosistem AI Multi-Agent
- **AI Asisten Pelaporan & Auto-Fill Foto (`/`, `/warga`, `/lapor`):** Chatbot asisten warga (*Tanya SIGAP AI*) serta pengisian otomatis kategori, judul, dan deskripsi laporan langsung dari foto kejadian (*AI Vision*).
- **AI Deteksi Laporan Duplikat (`/lapor`):** Memeriksa kemiripan semantik dan jarak geospasial (*Haversine*) dengan laporan aktif di sekitar lokasi, sehingga warga dapat langsung **Gabung & Upvote** laporan yang sudah ada.
- **AI Penilai Prioritas & SLA (`/lapor`):** Menghitung *Priority Score* (1–10), *Severity*, analisis dampak sosial, dan target waktu penanganan (**SLA**: `< 12 jam` Darurat, `24 jam`, `48–72 jam`, `5–7 hari`).
- **AI Auto-Routing Dinas & Instruksi Petugas (`/dinas`):** Menentukan dinas berwenang, tim teknis yang disarankan, estimasi durasi, perlengkapan, serta langkah kerja lapangan.
- **AI Verifikator Bukti Penanganan (`/petugas` & `/dinas`):** Membandingkan foto kondisi awal warga dengan foto bukti penyelesaian petugas dan catatan tindakan sebelum status disetujui menjadi `Resolved`.
- **AI Ringkasan Eksekutif & Early Warning Kota (`/dashboard` & `/dampak`):** Menganalisis tren aduan per wilayah/kategori untuk memunculkan peringatan dini (*Kritis / Waspada*) dan rekomendasi kebijakan.

*(Seluruh agen AI menggunakan skema multi-provider fallback: **Google Gemini Vision → OpenAI `gpt-4o-mini` → Local Rule Engine**.)*

### 2. Peta Satelit Interaktif & Street View (`/peta`)
- Base map **Satelit (Esri World Imagery)** secara default dengan opsi **Peta Clean Terang / Gelap** yang sinkron dengan tema aplikasi.
- Klik marker laporan atau sinyal darurat **SOS** untuk langsung zoom ke titik lokasi, memunculkan pop-up detail di kiri atas peta, dan membuka **Google Street View** di koordinat terkait.

### 3. Autentikasi Lengkap & Aman (`/login`, `/auth/callback`)
- **Masuk / Daftar dengan Google** (Supabase OAuth).
- **Registrasi Wajib Verifikasi OTP Gmail** (pop-up 6 kotak OTP, auto-submit, batas waktu 5 menit, dan proteksi token HMAC-SHA256).
- **Lupa Kata Sandi 3 Langkah** (*Email → Verifikasi OTP Gmail → Kata Sandi Baru*).
- Deteksi otomatis email belum terdaftar / sudah terdaftar dengan tombol navigasi cepat.

---

## Peran & Halaman

| Peran | Route | Fungsi Utama |
|---|---|---|
| **Publik / Warga** | `/`, `/peta`, `/dampak` | Landing page, peta sebaran laporan satelit, statistik dampak kota |
| **Warga** | `/warga`, `/lapor` | Buat laporan (foto + GPS + AI), pantau status, upvote laporan, poin kontribusi |
| **Petugas Lapangan** | `/petugas` | Daftar tugas lapangan, kamera bukti perbaikan, cek kelayakan bukti AI |
| **Dinas Wilayah** | `/dinas` | Verifikasi laporan, AI Auto-Routing & instruksi petugas, konfirmasi `Resolved` |
| **Super Admin** | `/dashboard` | Manajemen pengguna & laporan, AI Executive Summary & Early Warning |

---

## Tech Stack

- **Framework:** Next.js 16 (App Router, Turbopack), React 19, TypeScript
- **Styling:** Tailwind CSS v4 (Warm Cream & Terracotta + Dark Mode)
- **Database & Auth:** Supabase (PostgreSQL, Storage, OAuth)
- **AI Vision & LLM:** Google Gemini API & OpenAI API
- **Peta & Visualisasi:** Leaflet (Esri Satellite & Gray Canvas), Chart.js, Lucide Icons
- **Email OTP:** Nodemailer (Gmail SMTP)

---

## Menjalankan Secara Lokal

1. **Install dependensi:**
   ```bash
   npm install
   ```

2. **Konfigurasi Environment Variables:**  
   Buat file `.env.local` di root proyek:
   ```env
   NEXT_PUBLIC_SUPABASE_URL=
   NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=
   NEXT_PUBLIC_SUPABASE_ANON_KEY=
   SUPABASE_SERVICE_ROLE_KEY=

   GEMINI_API_KEY=
   OPENAI_API_KEY=

   GMAIL_USER=
   GMAIL_APP_PASSWORD=
   ```

3. **Jalankan server pengembangan:**
   ```bash
   npm run dev
   ```
   Buka `http://localhost:3000`.

4. **Build produksi:**
   ```bash
   npm run build
   npm start
   ```

---

## Tautan Deploy

- **Live Web (Vercel):** https://sigap-testing.vercel.app/

---

## Tim Segelas Americano — Universitas Atma Jaya Yogyakarta

- **Valent Aditya Hermanus** — 241712920
- **Christian Vieri Santosa** — 241712892
- **Made Kresna Praba Wistara** — 241712921
