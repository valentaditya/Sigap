-- ============================================================
-- SIGAP — ROLLBACK untuk 20261213_tahap3_rls_lockdown.sql
-- ============================================================
-- Gunakan HANYA bila lockdown menimbulkan masalah yang tidak bisa diperbaiki
-- di kode. Rollback ini MEMBUKA KEMBALI akses publik (P0-1 & P0-2 aktif lagi).
--
-- Catatan:
--   - Kode baru (branch security/p0-containment) TIDAK butuh rollback ini;
--     ia memakai service role dan berjalan dengan/ tanpa lockdown.
--   - Policy tabel `users` yang lama dibuat manual di dashboard (tidak ada di
--     repo). Pulihkan dari SNAPSHOT BAGIAN 0 yang kamu simpan sebelum lockdown.
--   - Kolom session_version dibiarkan (tidak berbahaya). Hapus hanya bila perlu.
-- ============================================================

BEGIN;

-- Grants default Supabase untuk tabel public.
GRANT ALL ON TABLE public.users TO anon, authenticated;
GRANT ALL ON TABLE public.laporan TO anon, authenticated;

-- Policy lama laporan (dari db/supabase_schema_laporan.sql).
DROP POLICY IF EXISTS "Allow public select on laporan" ON public.laporan;
CREATE POLICY "Allow public select on laporan" ON public.laporan FOR SELECT USING (true);
DROP POLICY IF EXISTS "Allow public insert on laporan" ON public.laporan;
CREATE POLICY "Allow public insert on laporan" ON public.laporan FOR INSERT WITH CHECK (true);
DROP POLICY IF EXISTS "Allow public update on laporan" ON public.laporan;
CREATE POLICY "Allow public update on laporan" ON public.laporan FOR UPDATE USING (true);

-- Policy users: buat ulang SESUAI SNAPSHOT. Contoh bila dulu terbuka penuh:
-- CREATE POLICY "<nama-dari-snapshot>" ON public.users FOR SELECT USING (true);
-- (atau: ALTER TABLE public.users DISABLE ROW LEVEL SECURITY; bila dulu RLS mati)

-- Storage: izin upload publik (perilaku lama).
DROP POLICY IF EXISTS "laporan_foto_upload" ON storage.objects;
CREATE POLICY "laporan_foto_upload" ON storage.objects
  FOR INSERT WITH CHECK (bucket_id = 'laporan-foto');
-- Izin DELETE publik sengaja TIDAK dipulihkan (siapa pun bisa menghapus foto).

COMMIT;

-- Opsional:
-- ALTER TABLE public.users DROP COLUMN IF EXISTS session_version;
