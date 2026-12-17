-- ============================================================
-- SIGAP — Containment P1: Perketat DELETE pada bucket 'laporan-foto'
-- Jalankan di Supabase Dashboard > SQL Editor SETELAH backup.
-- ============================================================
--
-- MASALAH (db/supabase-storage-setup.sql):
--   Policy "laporan_foto_delete" memakai USING (bucket_id = 'laporan-foto')
--   TANPA cek pemilik, sehingga SIAPA PUN (anon) dapat menghapus objek
--   (foto bukti) milik siapa pun di bucket ini.
--
-- PERUBAHAN:
--   Hapus policy DELETE publik tersebut. Tanpa policy DELETE, role publik
--   (anon & authenticated) TIDAK dapat menghapus objek. Penghapusan hanya
--   dapat dilakukan lewat Service Role (server-side) yang bypass RLS.
--
-- TIDAK DIUBAH (agar fitur tetap jalan):
--   - "laporan_foto_upload" (INSERT)  -> upload foto tetap berfungsi.
--   - "laporan_foto_read"   (SELECT)  -> tampil/preview foto tetap berfungsi.
--   - Bucket tetap public-read.
-- ============================================================

-- UP
DROP POLICY IF EXISTS "laporan_foto_delete" ON storage.objects;

-- (Opsional, untuk tahap berikutnya — JANGAN diaktifkan sekarang)
-- Izinkan HANYA pemilik untuk menghapus miliknya (butuh sesi auth saat upload):
-- CREATE POLICY "laporan_foto_delete_owner"
--   ON storage.objects FOR DELETE
--   USING (bucket_id = 'laporan-foto' AND owner = auth.uid());

-- Verifikasi (opsional):
-- SELECT policyname, cmd FROM pg_policies
-- WHERE schemaname = 'storage' AND tablename = 'objects'
--   AND policyname LIKE 'laporan_foto%';

-- ============================================================
-- ROLLBACK (DOWN) — kembalikan perilaku lama bila diperlukan:
-- CREATE POLICY IF NOT EXISTS "laporan_foto_delete"
--   ON storage.objects FOR DELETE
--   USING (bucket_id = 'laporan-foto');
-- ============================================================
