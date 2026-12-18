"use client";

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import { useApp, type Role } from "@/lib/store";
import type { WilayahId } from "@/lib/data";

const ROLE_DEFAULT_PATH: Record<Role, string> = {
  warga: "/warga",
  admin: "/dashboard",
  petugas: "/petugas",
  dinas: "/dinas",
  kepala: "/kepala",
};

function GoogleCallbackInner() {
  const router = useRouter();
  const params = useSearchParams();
  const { login } = useApp();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function handleCallback() {
      try {
        // Beri waktu singkat agar supabase client memproses hash/code di URL
        const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
        if (sessionError) throw new Error(sessionError.message);

        const accessToken = sessionData.session?.access_token;
        if (!accessToken) {
          throw new Error("Autentikasi Google dibatalkan atau sesi tidak ditemukan.");
        }

        const res = await fetch("/api/auth/google-sync", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${accessToken}`,
          },
        });
        const payload = await res.json();
        if (!res.ok || !payload.ok || !payload.user) {
          throw new Error(payload.error || "Gagal masuk dengan akun Google.");
        }

        if (!active) return;

        const u = payload.user;
        const role = (u.role as Role) || "warga";
        login(
          u.nama,
          u.email,
          role,
          (u.wilayah as WilayahId) ?? undefined,
          u.telepon ?? undefined,
          u.alamat ?? undefined,
          u.foto ?? undefined
        );

        if (payload.isNew) {
          try {
            sessionStorage.setItem("sigap_baru_daftar", "1");
          } catch {}
        }

        const nextUrl = params.get("next");
        router.replace(nextUrl || ROLE_DEFAULT_PATH[role] || "/warga");
      } catch (err: unknown) {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Terjadi kesalahan saat login Google.");
      }
    }

    void handleCallback();
    return () => {
      active = false;
    };
  }, [login, params, router]);

  return (
    <main className="mx-auto flex min-h-[calc(100dvh-var(--nav-h))] max-w-md items-center justify-center px-6 py-12">
      <div className="w-full rounded-2xl border border-ink-300 bg-surface p-8 text-center shadow-sm">
        {error ? (
          <div className="space-y-4">
            <h1 className="font-display text-xl font-bold text-cream-hi">Login Google Gagal</h1>
            <p className="text-sm text-danger">{error}</p>
            <Link
              href="/login"
              className="inline-block rounded-full bg-tan px-6 py-2.5 text-sm font-semibold text-white no-underline hover:bg-tan-solid"
            >
              Kembali ke Halaman Masuk
            </Link>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-tan border-t-transparent" />
            <h1 className="font-display text-lg font-bold text-cream-hi">Menyambungkan Akun Google...</h1>
            <p className="text-xs text-sage-pale">Mohon tunggu sebentar, Anda akan diarahkan otomatis.</p>
          </div>
        )}
      </div>
    </main>
  );
}

export default function AuthCallbackPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto flex min-h-[calc(100dvh-var(--nav-h))] items-center justify-center p-6 text-sm text-sage-pale">
          Memuat autentikasi Google...
        </main>
      }
    >
      <GoogleCallbackInner />
    </Suspense>
  );
}
