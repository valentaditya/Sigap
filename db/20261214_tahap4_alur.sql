-- ============================================================
-- SIGAP — Tahap 4A: kolom & tabel alur bisnis
-- (penugasan petugas, revisi, jejak aktivitas, notifikasi, dukungan unik)
-- ============================================================
-- SIFAT: ADITIF SAJA.
--   - Tidak ada kolom/tabel yang dihapus, tidak ada nilai status baru.
--   - Tidak ada baris users/laporan yang diubah (kolom baru = NULL).
--   - Kode yang sedang berjalan TIDAK terpengaruh: ia tidak membaca kolom
--     baru, dan tabel baru tidak dipakai sampai Tahap 4B–4E di-deploy.
--     Jadi migration ini boleh dijalankan SEBELUM deploy kode baru.
--
-- URUTAN:
--   1. Backup database (Dashboard > Database > Backups).
--   2. Jalankan BAGIAN 0 (cek awal, read-only).
--   3. Jalankan BAGIAN 1 (satu transaksi; gagal sebagian = batal semua).
--   4. Jalankan BAGIAN 2 (verifikasi, read-only).
--
-- Akses tabel baru mengikuti Tahap 3: RLS aktif, anon/authenticated dicabut,
-- hanya service role (API server SIGAP) yang membaca/menulis.
-- ============================================================


-- ============================================================
-- BAGIAN 0 — CEK AWAL (read-only)
-- ============================================================
-- Harus 0 baris (belum ada kolom/tabel Tahap 4 sebelumnya):
-- SELECT column_name FROM information_schema.columns
-- WHERE table_schema = 'public' AND table_name = 'laporan'
--   AND column_name IN ('assigned_to','assigned_at','catatan_revisi','revisi_at','bukti_at','resolved_at');
--
-- SELECT table_name FROM information_schema.tables
-- WHERE table_schema = 'public'
--   AND table_name IN ('laporan_aktivitas','notifikasi','laporan_dukungan');


-- ============================================================
-- BAGIAN 1 — MIGRASI (transaksi)
-- ============================================================
BEGIN;

-- 1a. Kolom alur pada laporan (semua nullable, tanpa default → baris lama tidak berubah)
ALTER TABLE public.laporan
  ADD COLUMN IF NOT EXISTS assigned_to    uuid REFERENCES public.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS assigned_at    timestamptz,
  ADD COLUMN IF NOT EXISTS catatan_revisi text,
  ADD COLUMN IF NOT EXISTS revisi_at      timestamptz,
  ADD COLUMN IF NOT EXISTS bukti_at       timestamptz,
  ADD COLUMN IF NOT EXISTS resolved_at    timestamptz;

CREATE INDEX IF NOT EXISTS idx_laporan_assigned_to ON public.laporan(assigned_to);

-- 1b. Jejak aktivitas (audit + sumber timeline).
--     Sengaja TANPA foreign key ke laporan: log tetap ada walau laporan
--     dihapus admin (aksi 'hapus' juga dicatat).
CREATE TABLE IF NOT EXISTS public.laporan_aktivitas (
  id          bigserial PRIMARY KEY,
  laporan_id  text NOT NULL,
  aktor_id    uuid REFERENCES public.users(id) ON DELETE SET NULL,
  aktor_role  text NOT NULL,
  aksi        text NOT NULL
              CHECK (aksi IN ('lapor','verifikasi','tugaskan','alihkan','mulai','bukti',
                              'revisi','selesai','tutup','buka_ulang','hapus')),
  dari_status text,
  ke_status   text,
  catatan     text CHECK (catatan IS NULL OR char_length(catatan) <= 2000),
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_aktivitas_laporan ON public.laporan_aktivitas(laporan_id, created_at);

-- 1c. Notifikasi per pengguna
CREATE TABLE IF NOT EXISTS public.notifikasi (
  id          bigserial PRIMARY KEY,
  user_id     uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  judul       text NOT NULL CHECK (char_length(judul) <= 200),
  pesan       text NOT NULL CHECK (char_length(pesan) <= 1000),
  tone        text NOT NULL DEFAULT 'info'
              CHECK (tone IN ('info','success','warning','danger')),
  link        text CHECK (link IS NULL OR link LIKE '/%'),
  laporan_id  text REFERENCES public.laporan(id) ON DELETE CASCADE,
  dibaca_at   timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_notif_user ON public.notifikasi(user_id, created_at DESC);

-- 1d. Dukungan unik per pengguna (1 akun = 1 dukungan per laporan)
CREATE TABLE IF NOT EXISTS public.laporan_dukungan (
  laporan_id text NOT NULL REFERENCES public.laporan(id) ON DELETE CASCADE,
  user_id    uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (laporan_id, user_id)
);

-- 1e. Kunci akses: RLS aktif TANPA policy + cabut grant anon/authenticated.
--     Supabase memberi grant default ke anon/authenticated untuk tabel baru
--     di schema public, jadi REVOKE ini wajib.
ALTER TABLE public.laporan_aktivitas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifikasi        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.laporan_dukungan  ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.laporan_aktivitas, public.notifikasi, public.laporan_dukungan
  FROM anon, authenticated;
REVOKE ALL ON SEQUENCE public.laporan_aktivitas_id_seq, public.notifikasi_id_seq
  FROM anon, authenticated;

-- Pastikan service role (dipakai API server) tetap punya akses.
GRANT ALL ON TABLE public.laporan_aktivitas, public.notifikasi, public.laporan_dukungan
  TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.laporan_aktivitas_id_seq, public.notifikasi_id_seq
  TO service_role;

COMMIT;


-- ============================================================
-- BAGIAN 2 — VERIFIKASI (read-only)
-- ============================================================
-- (a) Harus 6 baris:
-- SELECT column_name, data_type FROM information_schema.columns
-- WHERE table_schema = 'public' AND table_name = 'laporan'
--   AND column_name IN ('assigned_to','assigned_at','catatan_revisi','revisi_at','bukti_at','resolved_at')
-- ORDER BY column_name;
--
-- (b) Harus 3 baris, semua relrowsecurity = true:
-- SELECT relname, relrowsecurity FROM pg_class
-- WHERE relnamespace = 'public'::regnamespace
--   AND relname IN ('laporan_aktivitas','notifikasi','laporan_dukungan');
--
-- (c) Harus 0 baris (anon/authenticated tidak punya hak apa pun):
-- SELECT grantee, table_name, privilege_type
-- FROM information_schema.role_table_grants
-- WHERE table_schema = 'public'
--   AND table_name IN ('laporan_aktivitas','notifikasi','laporan_dukungan')
--   AND grantee IN ('anon','authenticated');
--
-- (d) Harus 0 baris (tidak ada policy yang membuka akses):
-- SELECT tablename, policyname FROM pg_policies
-- WHERE schemaname = 'public'
--   AND tablename IN ('laporan_aktivitas','notifikasi','laporan_dukungan');
--
-- (e) Data lama tidak berubah — jumlah harus sama dengan sebelum migrasi
--     (per 2026-12-13: total 39; reported 17, verified 1, in_progress 8, resolved 13):
-- SELECT status, count(*) FROM public.laporan GROUP BY status ORDER BY status;
-- SELECT count(*) AS terisi FROM public.laporan
-- WHERE assigned_to IS NOT NULL OR catatan_revisi IS NOT NULL OR resolved_at IS NOT NULL;  -- harus 0
