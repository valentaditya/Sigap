-- ============================================================
-- SIGAP — Pemisahan Role Staf Dinas (operasional) vs Kepala Dinas (read-only)
-- ============================================================

-- 1. Jika ada CHECK constraint lama pada users.role, perbarui agar menerima 'kepala'
DO $$
DECLARE
  c_name text;
BEGIN
  SELECT conname INTO c_name
  FROM pg_constraint
  WHERE conrelid = 'public.users'::regclass
    AND contype = 'c'
    AND pg_get_constraintdef(oid) ILIKE '%role%';
  IF c_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.users DROP CONSTRAINT %I', c_name);
    ALTER TABLE public.users
      ADD CONSTRAINT users_role_check CHECK (role IN ('warga', 'dinas', 'kepala', 'petugas', 'admin'));
  END IF;
END $$;

-- 2. Jadikan kepala.dinas@slemankab.go.id sebagai role 'kepala' (Read-Only Monitoring)
UPDATE public.users
SET role = 'kepala'
WHERE lower(email) = 'kepala.dinas@slemankab.go.id';

-- 3. Pastikan akun operasional Staf Dinas Sleman tersedia (role = 'dinas')
INSERT INTO public.users (nama, email, sandi, role, wilayah, aktif)
SELECT 'Staf Rina Kusuma', 'staf.dinas@slemankab.go.id', sandi, 'dinas', 'sleman', true
FROM public.users
WHERE lower(email) = 'kepala.dinas@slemankab.go.id'
  AND NOT EXISTS (SELECT 1 FROM public.users WHERE lower(email) = 'staf.dinas@slemankab.go.id')
LIMIT 1;
