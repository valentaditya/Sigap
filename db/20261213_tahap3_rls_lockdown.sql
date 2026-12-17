-- ============================================================
-- SIGAP — Tahap 3: RLS & GRANT lockdown (users, laporan, storage)
-- ============================================================
-- URUTAN WAJIB:
--   1. Backup database (Dashboard > Database > Backups, atau pg_dump).
--   2. DEPLOY kode branch `security/p0-containment` lebih dulu.
--      (Kode lama membaca/menulis tabel langsung dari browser via anon key;
--       bila migration ini dijalankan sebelum deploy, aplikasi lama rusak.)
--   3. Jalankan BAGIAN 0 (snapshot) dan SIMPAN hasilnya — dipakai untuk rollback.
--   4. Jalankan BAGIAN 1 (transaksi).
--   5. Jalankan BAGIAN 2 (verifikasi).
--
-- Setelah ini, anon key (yang memang publik) TIDAK bisa lagi membaca/menulis
-- tabel `users` & `laporan`. Semua akses data lewat API server SIGAP yang
-- memakai service role + pemeriksaan otorisasi per peran.
-- Tidak ada data yang dihapus atau diubah.
-- ============================================================


-- ============================================================
-- BAGIAN 0 — SNAPSHOT (read-only). Simpan output sebelum lanjut.
-- ============================================================
-- SELECT schemaname, tablename, policyname, cmd, roles, qual, with_check
-- FROM pg_policies
-- WHERE (schemaname = 'public' AND tablename IN ('users', 'laporan'))
--    OR (schemaname = 'storage' AND tablename = 'objects')
-- ORDER BY schemaname, tablename, policyname;
--
-- SELECT grantee, table_name, privilege_type
-- FROM information_schema.role_table_grants
-- WHERE table_schema = 'public' AND table_name IN ('users', 'laporan')
-- ORDER BY table_name, grantee, privilege_type;
--
-- SELECT id, public FROM storage.buckets WHERE id = 'laporan-foto';


-- ============================================================
-- BAGIAN 1 — LOCKDOWN (transaksi; gagal sebagian = batal semua)
-- ============================================================
BEGIN;

-- 1a. Invalidasi sesi: kolom session_version (dipakai kode untuk logout
--     sungguhan, perubahan role/aktif/password yang langsung berlaku).
ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS session_version integer NOT NULL DEFAULT 0;

-- 1b. users: RLS aktif, hapus SEMUA policy lama, cabut akses anon/authenticated.
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
DO $$
DECLARE p record;
BEGIN
  FOR p IN SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = 'users' LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.users', p.policyname);
  END LOOP;
END $$;
REVOKE ALL ON TABLE public.users FROM anon, authenticated;

-- 1c. laporan: sama. Baca publik (peta/statistik) kini lewat GET /api/laporan
--     yang tidak pernah mengirim user_id.
ALTER TABLE public.laporan ENABLE ROW LEVEL SECURITY;
DO $$
DECLARE p record;
BEGIN
  FOR p IN SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = 'laporan' LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.laporan', p.policyname);
  END LOOP;
END $$;
REVOKE ALL ON TABLE public.laporan FROM anon, authenticated;

-- 1d. Storage bucket laporan-foto:
--     - upload kini selalu lewat /api/upload-foto (service role) → hapus izin
--       upload publik;
--     - hapus izin DELETE publik (menggantikan db/20261213_p1_tighten_storage_delete.sql).
DROP POLICY IF EXISTS "laporan_foto_upload" ON storage.objects;
DROP POLICY IF EXISTS "laporan_foto_delete" ON storage.objects;

-- 1e. (OPSIONAL) Cegah anon me-list SEMUA file foto lewat API storage.
--     Tampilan foto TIDAK terpengaruh selama bucket berstatus public (URL
--     /object/public/... tidak melewati RLS). Aktifkan HANYA bila snapshot
--     BAGIAN 0 menunjukkan storage.buckets.public = true untuk 'laporan-foto'.
-- DROP POLICY IF EXISTS "laporan_foto_read" ON storage.objects;

COMMIT;


-- ============================================================
-- BAGIAN 2 — VERIFIKASI (read-only)
-- ============================================================
-- Harus 0 baris untuk anon/authenticated:
-- SELECT grantee, table_name, privilege_type
-- FROM information_schema.role_table_grants
-- WHERE table_schema = 'public' AND table_name IN ('users', 'laporan')
--   AND grantee IN ('anon', 'authenticated');
--
-- RLS harus aktif (relrowsecurity = true):
-- SELECT relname, relrowsecurity FROM pg_class
-- WHERE relname IN ('users', 'laporan') AND relnamespace = 'public'::regnamespace;
--
-- Uji dari luar (black-box) — anon key harus DITOLAK:
--   GET https://<project>.supabase.co/rest/v1/users?select=id      -> 401/403/empty
--   GET https://<project>.supabase.co/rest/v1/laporan?select=id    -> 401/403/empty
-- Lalu uji aplikasi: peta publik, lapor (login & tanpa akun), dashboard
-- warga/dinas/petugas/admin, upload foto.
