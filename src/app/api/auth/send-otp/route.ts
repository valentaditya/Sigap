import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin, OTP_COOKIE_NAME, OTP_TTL_MS, sendGmailOtpEmail, signOtpToken } from "@/lib/otp";

const GMAIL_RE = /^[^\s@]+@gmail\.com$/i;

export async function POST(req: NextRequest) {
  try {
    const { email, nama } = await req.json();
    const cleanEmail = String(email || "").trim().toLowerCase();
    const cleanNama = String(nama || "Warga").trim();

    if (!GMAIL_RE.test(cleanEmail)) {
      return NextResponse.json(
        { error: "Registrasi wajib menggunakan alamat Gmail aktif (@gmail.com)." },
        { status: 400 }
      );
    }

    const supabaseAdmin = getSupabaseAdmin();
    const { data: existing } = await supabaseAdmin
      .from("users")
      .select("id")
      .eq("email", cleanEmail)
      .maybeSingle();

    if (existing) {
      return NextResponse.json(
        {
          code: "EMAIL_EXISTS",
          error: "Email Gmail ini sudah terdaftar. Silakan masuk menggunakan akun Anda.",
        },
        { status: 409 }
      );
    }

    const otp = String(crypto.randomInt(100000, 1000000));
    const token = signOtpToken(cleanEmail, otp);

    await sendGmailOtpEmail({
      to: cleanEmail,
      nama: cleanNama,
      otp,
      subject: `${otp} — Kode Verifikasi OTP Pendaftaran SIGAP`,
      eyebrow: "SIGAP — Verifikasi Akun",
      description: "Gunakan kode OTP berikut untuk menyelesaikan pendaftaran akun Warga Anda di SIGAP:",
    });

    const res = NextResponse.json({ ok: true, expiresIn: Math.floor(OTP_TTL_MS / 1000) });
    res.cookies.set(OTP_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: Math.floor(OTP_TTL_MS / 1000),
      path: "/",
    });
    return res;
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Gagal mengirim kode OTP.";
    const status = message.includes("GMAIL_USER") ? 503 : 500;
    console.error("[send-otp]", err);
    return NextResponse.json({ error: message }, { status });
  }
}
