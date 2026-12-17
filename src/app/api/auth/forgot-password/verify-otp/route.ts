import { NextRequest, NextResponse } from "next/server";
import {
  OTP_TTL_MS,
  RESET_OTP_COOKIE_NAME,
  RESET_VERIFIED_COOKIE_NAME,
  signResetVerifiedToken,
  verifyOtpToken,
} from "@/lib/otp";

export async function POST(req: NextRequest) {
  try {
    const { email, otp } = await req.json();
    const cleanEmail = String(email || "").trim().toLowerCase();
    const cleanOtp = String(otp || "").trim();

    if (!cleanEmail || !cleanOtp) {
      return NextResponse.json({ error: "Email dan kode OTP wajib diisi." }, { status: 400 });
    }

    const token = req.cookies.get(RESET_OTP_COOKIE_NAME)?.value;
    const check = verifyOtpToken(token, cleanEmail, cleanOtp);
    if (!check.valid) {
      return NextResponse.json({ error: check.reason }, { status: 400 });
    }

    const verifiedToken = signResetVerifiedToken(cleanEmail);
    const res = NextResponse.json({ ok: true });
    res.cookies.delete(RESET_OTP_COOKIE_NAME);
    res.cookies.set(RESET_VERIFIED_COOKIE_NAME, verifiedToken, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: Math.floor(OTP_TTL_MS / 1000),
      path: "/",
    });
    return res;
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Gagal memverifikasi OTP.";
    console.error("[forgot-password/verify-otp]", err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
