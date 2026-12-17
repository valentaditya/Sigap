import crypto from "crypto";
import nodemailer from "nodemailer";
import { createClient } from "@supabase/supabase-js";

export const OTP_COOKIE_NAME = "sigap_otp_token";
export const RESET_OTP_COOKIE_NAME = "sigap_reset_otp_token";
export const RESET_VERIFIED_COOKIE_NAME = "sigap_reset_verified_token";
export const OTP_TTL_MS = 5 * 60 * 1000; // 5 menit

/** Mengembalikan Supabase client dengan Service Role Key (khusus server-side). */
export function getSupabaseAdmin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error("NEXT_PUBLIC_SUPABASE_URL atau SUPABASE_SERVICE_ROLE_KEY belum dikonfigurasi.");
  }
  return createClient(url, key);
}

function getHmacSecret(): string {
  const secret = process.env.OTP_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secret) {
    throw new Error("OTP_SECRET atau SUPABASE_SERVICE_ROLE_KEY belum dikonfigurasi.");
  }
  return secret;
}

function signPayload(payload: object): string {
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto.createHmac("sha256", getHmacSecret()).update(encoded).digest("base64url");
  return `${encoded}.${sig}`;
}

function verifyPayload<T>(token: string | undefined): { valid: true; payload: T } | { valid: false; reason: string } {
  if (!token) return { valid: false, reason: "Sesi verifikasi tidak ditemukan. Silakan kirim ulang kode OTP." };
  const parts = token.split(".");
  if (parts.length !== 2) return { valid: false, reason: "Token verifikasi tidak valid." };

  const [encoded, sig] = parts;
  const expectedSig = crypto.createHmac("sha256", getHmacSecret()).update(encoded).digest("base64url");

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return { valid: false, reason: "Tanda tangan token tidak valid." };
  }

  try {
    const payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as T;
    return { valid: true, payload };
  } catch {
    return { valid: false, reason: "Format token rusak." };
  }
}

function hashOtp(email: string, otp: string): string {
  return crypto
    .createHmac("sha256", getHmacSecret())
    .update(`${email.toLowerCase().trim()}:${otp.trim()}`)
    .digest("hex");
}

/** Membuat token OTP bertanda tangan HMAC-SHA256 untuk disimpan di HTTP-only cookie. */
export function signOtpToken(email: string, otp: string): string {
  return signPayload({
    email: email.toLowerCase().trim(),
    otpHash: hashOtp(email, otp),
    exp: Date.now() + OTP_TTL_MS,
  });
}

/** Memverifikasi token OTP dari cookie terhadap email dan kode OTP input user. */
export function verifyOtpToken(
  token: string | undefined,
  email: string,
  otp: string
): { valid: boolean; reason?: string } {
  const checked = verifyPayload<{ email: string; otpHash: string; exp: number }>(token);
  if (!checked.valid) return checked;

  const { payload } = checked;
  if (Date.now() > payload.exp) {
    return { valid: false, reason: "Kode OTP sudah kedaluwarsa (lebih dari 5 menit). Silakan kirim ulang." };
  }
  if (payload.email !== email.toLowerCase().trim()) {
    return { valid: false, reason: "Email tidak sesuai dengan permintaan OTP." };
  }

  const candidateHash = Buffer.from(hashOtp(email, otp));
  const storedHash = Buffer.from(payload.otpHash);
  if (candidateHash.length !== storedHash.length || !crypto.timingSafeEqual(candidateHash, storedHash)) {
    return { valid: false, reason: "Kode OTP salah. Periksa kembali Gmail Anda." };
  }

  return { valid: true };
}

/** Membuat token sementara setelah OTP reset password berhasil diverifikasi. */
export function signResetVerifiedToken(email: string): string {
  return signPayload({
    email: email.toLowerCase().trim(),
    purpose: "reset-password",
    exp: Date.now() + OTP_TTL_MS,
  });
}

/** Memverifikasi token sesi reset password sebelum mengubah kata sandi. */
export function verifyResetVerifiedToken(
  token: string | undefined,
  email: string
): { valid: boolean; reason?: string } {
  const checked = verifyPayload<{ email: string; purpose: string; exp: number }>(token);
  if (!checked.valid) return checked;

  const { payload } = checked;
  if (payload.purpose !== "reset-password") {
    return { valid: false, reason: "Token reset kata sandi tidak valid." };
  }
  if (Date.now() > payload.exp) {
    return { valid: false, reason: "Sesi ubah kata sandi sudah kedaluwarsa. Ulangi dari awal." };
  }
  if (payload.email !== email.toLowerCase().trim()) {
    return { valid: false, reason: "Email tidak sesuai dengan sesi verifikasi." };
  }

  return { valid: true };
}

/** Mengirim email OTP 6-digit via Gmail SMTP (Nodemailer). */
export async function sendGmailOtpEmail(opts: {
  to: string;
  nama: string;
  otp: string;
  subject: string;
  eyebrow: string;
  description: string;
}) {
  const gmailUser = process.env.GMAIL_USER;
  const gmailPass = process.env.GMAIL_APP_PASSWORD;
  if (!gmailUser || !gmailPass) {
    throw new Error("Konfigurasi Gmail SMTP (GMAIL_USER / GMAIL_APP_PASSWORD) belum diisi di .env.local.");
  }

  const transporter = nodemailer.createTransport({
    service: "gmail",
    auth: { user: gmailUser, pass: gmailPass },
  });

  await transporter.sendMail({
    from: `"SIGAP Yogyakarta" <${gmailUser}>`,
    to: opts.to,
    subject: opts.subject,
    html: `
      <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px; background: #faf6ee; border: 1px solid #e5dac8; border-radius: 16px; color: #221b16;">
        <div style="font-size: 12px; font-weight: 700; letter-spacing: 0.08em; color: #d94e28; text-transform: uppercase;">${opts.eyebrow}</div>
        <h2 style="margin: 8px 0 12px; font-size: 20px; color: #14100c;">Halo, ${opts.nama}</h2>
        <p style="margin: 0 0 18px; font-size: 14px; line-height: 1.6; color: #54483c;">
          ${opts.description}
        </p>
        <div style="background: #fffdf9; border: 1px solid #d94e28; border-radius: 12px; padding: 16px; text-align: center; margin-bottom: 18px;">
          <span style="font-family: monospace; font-size: 32px; font-weight: 800; letter-spacing: 8px; color: #d94e28;">${opts.otp}</span>
        </div>
        <p style="margin: 0; font-size: 12px; color: #75685b;">
          Kode ini berlaku selama <strong>5 menit</strong>. Jangan bagikan kode ini kepada siapa pun.
        </p>
      </div>
    `,
  });
}
