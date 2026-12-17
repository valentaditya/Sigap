import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  getSupabaseAdmin,
  OTP_TTL_MS,
  RESET_OTP_COOKIE_NAME,
  sendGmailOtpEmail,
  signOtpToken,
} from "@/lib/otp";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(req: NextRequest) {
  try {
    const { email } = await req.json();
    const cleanEmail = String(email || "").trim().toLowerCase();

    if (!EMAIL_RE.test(cleanEmail)) {
      return NextResponse.json({ error: "Format email tidak valid." }, { status: 400 });
    }

    const supabaseAdmin = getSupabaseAdmin();
    const { data: user } = await supabaseAdmin
      .from("users")
      .select("id, nama, aktif")
      .eq("email", cleanEmail)
      .maybeSingle();

    if (!user) {
      return NextResponse.json(
        { error: "Email tersebut belum terdaftar di SIGAP." },
        { status: 404 }
      );
    }

    if (!user.aktif) {
      return NextResponse.json(
        { error: "Akun Anda sedang dinonaktifkan. Hubungi admin SIGAP." },
        { status: 403 }
      );
    }

    const otp = String(crypto.randomInt(100000, 1000000));
    const token = signOtpToken(cleanEmail, otp);

    await sendGmailOtpEmail({
      to: cleanEmail,
      nama: user.nama || "Pengguna SIGAP",
      otp,
      subject: `${otp} — Kode OTP Reset Kata Sandi SIGAP`,
      eyebrow: "SIGAP — Lupa Kata Sandi",
      description: "Gunakan kode OTP berikut untuk memverifikasi permintaan atur ulang kata sandi akun SIGAP Anda:",
    });

    const res = NextResponse.json({ ok: true, expiresIn: Math.floor(OTP_TTL_MS / 1000) });
    res.cookies.set(RESET_OTP_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: Math.floor(OTP_TTL_MS / 1000),
      path: "/",
    });
    return res;
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Gagal mengirim kode OTP reset kata sandi.";
    const status = message.includes("GMAIL_USER") ? 503 : 500;
    console.error("[forgot-password/send-otp]", err);
    return NextResponse.json({ error: message }, { status });
  }
}
