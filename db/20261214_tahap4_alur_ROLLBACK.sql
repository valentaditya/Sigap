-- ============================================================
-- SIGAP — ROLLBACK untuk 20261214_tahap4_alur.sql
-- ============================================================
-- Mengembalikan skema ke kondisi sebelum Tahap 4A.
--
-- PERHATIAN:
--   - Bila kode Tahap 4B–4E SUDAH di-deploy, rollback ini akan menghapus
--     data penugasan, revisi, log aktivitas, notifikasi, dan dukungan yang
--     tercatat SETELAH migrasi. Kembalikan kode ke versi sebelum Tahap 4
--     lebih dulu, dan ekspor tabel-tabel itu bila datanya ingin disimpan.
--   - Bila dijalankan sebelum kode Tahap 4 di-deploy, tidak ada data yang
--     hilang (kolom & tabel baru masih kosong).
--   - Kolom & data laporan/users yang lama TIDAK disentuh.
-- ============================================================

BEGIN;

DROP TABLE IF EXISTS public.laporan_dukungan;
DROP TABLE IF EXISTS public.notifikasi;
DROP TABLE IF EXISTS public.laporan_aktivitas;

DROP INDEX IF EXISTS public.idx_laporan_assigned_to;

ALTER TABLE public.laporan
  DROP COLUMN IF EXISTS assigned_to,
  DROP COLUMN IF EXISTS assigned_at,
  DROP COLUMN IF EXISTS catatan_revisi,
  DROP COLUMN IF EXISTS revisi_at,
  DROP COLUMN IF EXISTS bukti_at,
  DROP COLUMN IF EXISTS resolved_at;

COMMIT;

-- Verifikasi (harus 0 baris):
-- SELECT column_name FROM information_schema.columns
-- WHERE table_schema = 'public' AND table_name = 'laporan'
--   AND column_name IN ('assigned_to','assigned_at','catatan_revisi','revisi_at','bukti_at','resolved_at');
-- SELECT table_name FROM information_schema.tables
-- WHERE table_schema = 'public' AND table_name IN ('laporan_aktivitas','notifikasi','laporan_dukungan');
