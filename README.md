<div align="center">

# 🛡️ SIGAP — Sistem Informasi & Gerak Aktif Pelaporan

**Smart Community & Public Service Platform Berbasis 6 AI Multi-Agent, Peta Satelit Zona Rawan, dan Audit Transparansi Publik SHA-256**

[![Live App](https://img.shields.io/badge/Live_Demo-sigap--navy.vercel.app-D94E28?style=for-the-badge&logo=vercel&logoColor=white)](https://sigap-navy.vercel.app/)
[![Techcomfest 2027](https://img.shields.io/badge/TECHCOMFEST_2027-Smart_Governance_%26_SDG_16-1E824C?style=for-the-badge)](https://techcomfest.ukmpcc.org)
[![Next.js 16](https://img.shields.io/badge/Next.js-16.3-000000?style=for-the-badge&logo=nextdotjs&logoColor=white)](https://nextjs.org/)
[![React 19](https://img.shields.io/badge/React-19.2-20232A?style=for-the-badge&logo=react&logoColor=61DAFB)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Supabase](https://img.shields.io/badge/Supabase-PostgreSQL_%2B_RLS-3ECF8E?style=for-the-badge&logo=supabase&logoColor=white)](https://supabase.com/)

[🚀 Buka Website Live](https://sigap-navy.vercel.app/) · [🔍 Contoh Resi Audit Publik (`/lacak`)](https://sigap-navy.vercel.app/lacak/SGP-2026-0129) · [📊 Rapor Kinerja Dinas (`/dampak`)](https://sigap-navy.vercel.app/dampak) · [🗺️ Peta Zona Rawan (`/peta`)](https://sigap-navy.vercel.app/peta)

</div>

---

Dikembangkan untuk **Web Application Competition — TECHCOMFEST 2027** (*"Dive into the Ultimate Tech Core of Digital Innovation"*)  
**Sub-Tema 1:** *Smart Governance & Public Service — Web Innovation for Efficient and Transparent Public Services*  
**Keterkaitan SDGs:** **SDG 16 — Peace, Justice, and Strong Institutions**  
**Tim Segelas Americano** — Universitas Atma Jaya Yogyakarta

---

## 🎯 Mengapa SIGAP? (Relevansi Sub-Tema 1 & SDG 16)

Pelayanan pengaduan publik konvensional sering tersendat oleh antrean tanpa prioritas, laporan ganda di titik yang sama, minimnya transparansi batas waktu penanganan (*SLA*), hingga sulitnya memverifikasi bukti "selesai" di lapangan. **SIGAP** mengubah laporan warga D.I. Yogyakarta (5 wilayah: Kota Yogyakarta, Sleman, Bantul, Gunungkidul, Kulon Progo) menjadi alur kerja cerdas yang **cepat, transparan, dan dapat diaudit secara terbuka**:

| Permasalahan Publik | Inovasi Solusi di SIGAP | Dampak SDG 16 |
| :--- | :--- | :--- |
| Antrean tanpa prioritas objektif | **AI Priority Score (1–10) & SLA Otomatis** (`< 12 jam` Darurat hingga `7 hari`) | Efisiensi respons tanggap darurat |
| Laporan duplikat di lokasi berdekatan | **AI Cek Duplikat Geo-Semantik (Haversine)** + tombol **Gabung & Upvote** | Menghilangkan tiket ganda & antrean semu |
| Status tidak transparan & rawan manipulasi | **Resi Audit Publik (`/lacak/[id]`)** + **SLA Countdown** + **Sidik Integritas SHA-256** | Akuntabilitas publik tanpa perlu login |
| Klaim "Selesai" sulit dibuktikan | **Before/After Photo Slider** + **AI Vision Verifikator Bukti** (skor 0–100) | Verifikasi berbasis bukti visual objektif |
| Evaluasi kinerja dinas tertutup | **Rapor Kinerja 5 Dinas DIY (`/dampak`)** + **Unduh Open Data (CSV)** & PDF | Keterbukaan data & pengawasan sipil |

---

## ⚡ Panduan Uji Cepat Dewan Juri (< 2 Menit)

Dewan juri dapat langsung menguji seluruh alur *end-to-end* **tanpa perlu mendaftar OTP Gmail**:

1. **Audit Transparansi Publik:** Buka [Beranda](https://sigap-navy.vercel.app/) → klik tombol tiket live di kotak **Audit Tiket** (atau buka `/lacak/SGP-2026-0129`) untuk melihat *SLA Countdown/Overdue*, jejak audit kronologis, *Before/After Slider*, dan **SHA-256 Digest**.
2. **Peta Satelit & Zona Rawan:** Buka [`/peta`](https://sigap-navy.vercel.app/peta) → coba toggle **Zona Rawan (*Risk Hotspot*)**, filter **Aktif / Lewat SLA / Selesai**, lalu klik marker untuk membuka **Street View 360°** atau **Audit Tiket**.
3. **Rapor Dinas & Open Data:** Buka [`/dampak`](https://sigap-navy.vercel.app/dampak) → lihat KPI live DB, peringkat **Rapor Kinerja 5 Dinas DIY**, klik **Buat Ringkasan AI**, dan coba **Unduh Open Data (CSV)**.
4. **Uji 4 Peran Sekaligus (1-Klik):** Buka [`/login`](https://sigap-navy.vercel.app/login) → gunakan panel **"Akses Cepat Demo Juri (4 Peran)"**:
   - **Warga (`/warga` & `/lapor`)**: Unggah foto → **AI Asisten Foto (Auto-Fill)** → **Cek Duplikat AI** → kirim laporan & coba **Tombol SOS**.
   - **Dinas Sleman (`/dinas`)**: Jalankan **AI Auto-Routing & SOP** → tugaskan ke Petugas → periksa bukti lewat **Before/After Slider + AI Vision Verifikator** → konfirmasi `Resolved` atau **Minta Revisi**.
   - **Petugas (`/petugas`)**: Mulai penanganan → ambil foto bukti ber-watermark **WIB** → cek kelayakan bukti AI.
   - **Super Admin (`/dashboard`)**: CRUD Pengguna & Laporan, `AdminMap`, dan **AI Executive Summary & Early Warning**.

*(Mode Demo Juri dapat dinonaktifkan kapan saja pasca-lomba dengan mengatur env `ENABLE_JUDGE_DEMO=false`.)*

---

## 🏗️ Arsitektur Sistem

```mermaid
flowchart TB
    subgraph Client["Lapisan Klien — Next.js 16 · React 19 · Tailwind CSS v4"]
        Pub["Publik / Tamu\n/ · /peta · /dampak · /lacak/[id]"]
        Warga["Portal Warga\n/warga · /lapor · SOS · SIGAP AI Chat"]
        Staf["Portal Operasional\n/petugas · /dinas · /dashboard · /profil"]
    end

    subgraph Security["Gerbang Otorisasi & Keamanan Server"]
        Proxy["Next.js 16 Proxy (src/proxy.ts)\nVerifikasi Cookie HttpOnly HS256"]
        DAL["Data Access Layer (src/lib/authz.ts)\nrequireFreshRole · session_version · CSRF · Rate Limit"]
    end

    subgraph Engine["Workflow Engine & 6 AI Multi-Agent"]
        Flow["State Machine & Audit\nalurLaporan.ts · sla.ts · SHA-256 Digest"]
        AI["6 AI Multi-Agent (src/lib/aiAgent.ts)\nGemini Vision → OpenAI GPT-4o-mini → Local Rules"]
        Auth["Auth & OTP Service\nscrypt · HMAC-SHA256 OTP · Gmail SMTP"]
    end

    subgraph Infra["Penyimpanan & Layanan Geospasial"]
        DB[("Supabase PostgreSQL\n5 Tabel + RLS Lockdown")]
        Storage[("Supabase Storage\nFoto Bukti Warga & Petugas")]
        Geo["Leaflet · Esri Satellite · Nominatim · Street View"]
    end

    Pub & Warga & Staf --> Proxy --> DAL
    DAL --> Flow & AI & Auth
    Flow --> DB & Storage
    AI -.->|"Anti-SSRF Allowlist Fetch"| Storage
    Client --> Geo
```

---

## 🤖 Ekosistem 6 AI Multi-Agent

Seluruh agen AI berjalan dengan arsitektur **Multi-Provider Fallback** (*Google Gemini Vision `gemini-2.5-flash` / `gemini-2.0-flash` → OpenAI `gpt-4o-mini` → Local Intelligent Rules*) serta batas waktu maksimum 15 detik agar aplikasi selalu responsif.

| # | Agen AI | Endpoint | Fungsi Utama | Proteksi Server |
| :-: | :--- | :--- | :--- | :--- |
| **01** | **Agent Vision & Asisten Warga** | `POST /api/ai/assistant` | Auto-fill kategori, judul & deskripsi dari foto (`/lapor`) + Chatbot *Tanya SIGAP AI* | CSRF + Rate Limit (20/mnt) |
| **02** | **Agent Deteksi Duplikat** | `POST /api/ai/check-duplicate` | Filter radius spasial (*Haversine* ≤ 600 m) + kemiripan semantik → *Gabung & Upvote* | CSRF + Rate Limit (20/mnt) |
| **03** | **Agent Penilai Prioritas & SLA** | `POST /api/analyze-priority` | Menghitung *Priority Score* (1–10), *Severity*, analisis dampak, & batas SLA resmi | CSRF + Rate Limit (20/mnt) |
| **04** | **Agent Auto-Routing Dinas** | `POST /api/ai/dispatch-plan` | Menentukan dinas berwenang, tim teknis, estimasi durasi, perlengkapan APD, & SOP | Role Staf + CSRF + Rate Limit |
| **05** | **Agent Verifikator Bukti** | `POST /api/ai/verify-evidence` | Membandingkan foto *before* warga & *after* petugas via **Gemini Vision** (skor 0–100) | Role Staf + Anti-SSRF + Rate Limit |
| **06** | **Agent Executive & Early Warning** | `POST /api/ai/city-insights` | Menganalisis tren live wilayah/kategori → peringatan *Kritis/Waspada* & rekomendasi kebijakan | CSRF + Rate Limit (10/mnt) |

---

## 🔒 Keamanan Data & Tata Kelola AI

Menjawab ketentuan keamanan data & tanggung jawab penggunaan AI (**Rulebook Bagian G.6**):
- **Supabase RLS Lockdown (5 Tabel):** `users`, `laporan`, `laporan_aktivitas`, `notifikasi`, dan `laporan_dukungan` mengaktifkan *Row Level Security* dengan akses publik langsung dicabut — seluruh operasi melewati server Data Access Layer (`src/lib/authz.ts` & `src/lib/laporanServer.ts`).
- **Otorisasi Sisi Server (`src/proxy.ts` + `requireFreshRole`):** Cookie sesi `HttpOnly` bertanda tangan **HS256** (`sigap_session`) diverifikasi bersama status `aktif` dan `session_version` di DB. Role di `localStorage` tidak pernah dipercaya.
- **Proteksi Serangan Umum:** Hashing sandi `crypto.scrypt` dengan salt acak 16-byte, OTP Gmail 6-digit bertanda tangan **HMAC-SHA256** (TTL 5 menit), proteksi **CSRF** (`checkSameOrigin`), **Rate Limiter** pada seluruh endpoint AI (`src/lib/rateLimit.ts`), sanitasi HTML/XSS (`escapeHtml.ts`), dan **Anti-SSRF allowlist** (hanya host `NEXT_PUBLIC_SUPABASE_URL` maks 4 MB) pada unduhan gambar *AI Vision*.
- **Privasi Warga & Audit Anti-Manipulasi:** Laporan anonim tidak membocorkan `user_id`; koordinat publik sinyal **SOS** dibulatkan (~100 m) dan identitas pelapor disamarkan; setiap transisi status tercatat di `laporan_aktivitas` dan terverifikasi lewat **SHA-256 Digest** di `/lacak/[id]`.

---

## 🗺️ Peran & Peta Rute

| Peran | Rute | Kemampuan Utama |
| :--- | :--- | :--- |
| **Publik / Tamu** | `/`, `/peta`, `/dampak`, `/lacak/[id]` | Landing page live, peta satelit zona rawan, rapor 5 dinas & Open Data CSV/PDF, resi audit SHA-256 |
| **Warga** | `/warga`, `/lapor`, `/profil` | Lapor 3 langkah (foto watermark WIB + GPS + AI), pantau 5 tahap, upvote unik, gamifikasi (poin & 4 lencana), tombol SOS |
| **Petugas Lapangan** | `/petugas`, `/profil` | Daftar tugas prioritas, mulai penanganan, kamera bukti perbaikan WIB, *Before/After Slider* & uji bukti AI |
| **Dinas Wilayah** | `/dinas`, `/profil` | Verifikasi aduan wilayah, AI Auto-Routing & SOP, disposisi/alihkan petugas, minta revisi, konfirmasi `Resolved` |
| **Super Admin** | `/dashboard`, `/profil` | Manajemen pengguna & laporan (CRUD), peta kendali `AdminMap`, log dinas, AI Executive Summary & Early Warning |

---

## 🧰 Tech Stack

- **Framework & Bahasa:** Next.js `16.3.1` (App Router, Turbopack), React `19.2.8`, TypeScript `5`
- **Antarmuka & Tema:** Tailwind CSS `v4` (*Warm Cream & Terracotta* Light Mode + Dark Mode), Lucide Icons `1.31.0`
- **Basis Data & Penyimpanan:** Supabase PostgreSQL (`@supabase/supabase-js` `2.109.0`, RLS Lockdown) & Supabase Storage
- **AI Vision & LLM:** Google Gemini API (`gemini-2.5-flash`, `gemini-2.0-flash`) & OpenAI API (`gpt-4o-mini`)
- **Pemetaan & Grafik:** Leaflet `1.9.4`, React-Leaflet `5.0.0`, Esri World Imagery & Gray Canvas, OSM Nominatim, Google Street View 360°, Chart.js `4.5.1`
- **Autentikasi & Email:** Supabase OAuth (Google), Nodemailer `10.6.6` (Gmail SMTP), Node `crypto` (`scrypt`, `HMAC-SHA256`, `SHA-256`)
- **Deployment & Keep-Alive:** Vercel (region `sin1`), Vercel Cron (`/api/ping`), & GitHub Actions Keep-Alive

---

## 💻 Menjalankan Secara Lokal

1. **Clone & install dependensi:**
   ```bash
   git clone https://github.com/valentaditya/Sigap.git
   cd Sigap
   npm install
   ```

2. **Konfigurasi Environment Variables:**  
   Buat file `.env.local` di root proyek (otomatis diabaikan oleh `.gitignore`):
   ```env
   NEXT_PUBLIC_SUPABASE_URL=
   NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=
   NEXT_PUBLIC_SUPABASE_ANON_KEY=
   SUPABASE_SERVICE_ROLE_KEY=

   GEMINI_API_KEY=
   OPENAI_API_KEY=

   GMAIL_USER=
   GMAIL_APP_PASSWORD=
   SESSION_SECRET=

   # Opsional: set "false" untuk mematikan panel Demo Juri 1-Klik di /login
   ENABLE_JUDGE_DEMO=true
   ```

3. **Jalankan server pengembangan:**
   ```bash
   npm run dev
   ```
   Akses aplikasi di `http://localhost:3000`.

4. **Verifikasi & build produksi:**
   ```bash
   node scripts/test-core.mjs
   npm run build
   npm start
   ```

---

## 🔗 Tautan Resmi

- **Live Web (Vercel):** https://sigap-navy.vercel.app/
- **Repository GitHub:** https://github.com/valentaditya/Sigap
- **Video Demo (Google Drive):** *Segera diperbarui menjelang batas pengumpulan karya*

---

## 👥 Tim Segelas Americano — Universitas Atma Jaya Yogyakarta

Fakultas Teknologi Industri · Program Studi Sistem Informasi

| Nama Anggota | NIM |
| :--- | :--- |
| **Valent Aditya Hermanus** | `241712920` |
| **Christian Vieri Santosa** | `241712892` |
| **Afreeza Prananta** | `241712884` |
