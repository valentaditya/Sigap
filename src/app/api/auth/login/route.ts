import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/otp";
import { hashPassword, verifyPassword } from "@/lib/password";
import { rowToDbUser, setSessionCookie, toPublicUser } from "@/lib/authz";

export async function POST(req: NextRequest) {
  try {
    const { email, sandi } = await req.json();
    const cleanEmail = String(email || "").trim().toLowerCase();
    const pass = String(sandi || "");

    if (!cleanEmail || !pass) {
      return NextResponse.json(
        { code: "INVALID_INPUT", error: "Email dan kata sandi wajib diisi." },
        { status: 400 }
      );
    }

    const supabaseAdmin = getSupabaseAdmin();
    const { data: user, error } = await supabaseAdmin
      .from("users")
      .select("*")
      .ilike("email", cleanEmail)
      .maybeSingle();

    if (error) {
      return NextResponse.json({ error: "Gagal memproses login." }, { status: 500 });
    }

    if (!user) {
      return NextResponse.json(
        {
          code: "EMAIL_NOT_FOUND",
          error: "Email belum terdaftar. Ingin mendaftar dengan email ini?",
        },
        { status: 404 }
      );
    }

    if (!user.aktif) {
      return NextResponse.json(
        {
          code: "INACTIVE",
          error: "Akun Anda dinonaktifkan oleh admin.",
        },
        { status: 403 }
      );
    }

    // Verifikasi hash scrypt (atau plaintext lama, constant-time).
    const check = await verifyPassword(pass, user.sandi);
    if (!check.ok) {
      return NextResponse.json(
        {
          code: "WRONG_PASSWORD",
          error: "Kata sandi salah. Silakan periksa kembali.",
        },
        { status: 401 }
      );
    }

    // Lazy migration: password plaintext lama langsung diganti hash.
    if (check.needsRehash) {
      try {
        const hashed = await hashPassword(pass);
        await supabaseAdmin.from("users").update({ sandi: hashed }).eq("id", user.id);
      } catch {
        // Gagal upgrade tidak boleh menggagalkan login; dicoba lagi di login berikutnya.
      }
    }

    // Terbitkan sesi server (cookie HttpOnly bertanda tangan).
    const res = NextResponse.json({ ok: true, user: toPublicUser(user) });
    await setSessionCookie(res, rowToDbUser(user));
    return res;
  } catch {
    return NextResponse.json({ error: "Gagal memproses login." }, { status: 500 });
  }
}
