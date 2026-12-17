import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin, OTP_COOKIE_NAME, verifyOtpToken } from "@/lib/otp";
import { hashPassword } from "@/lib/password";
import { rowToDbUser, setSessionCookie, toPublicUser } from "@/lib/authz";

export async function POST(req: NextRequest) {
  try {
    const { otp, nama, email, sandi, telepon, alamat } = await req.json();
    const cleanEmail = String(email || "").trim().toLowerCase();
    const cleanNama = String(nama || "").trim();
    const cleanOtp = String(otp || "").trim();

    if (!cleanNama || !cleanEmail || !sandi || !cleanOtp) {
      return NextResponse.json(
        { error: "Nama, email, kata sandi, dan kode OTP wajib diisi." },
        { status: 400 }
      );
    }

    const token = req.cookies.get(OTP_COOKIE_NAME)?.value;
    const check = verifyOtpToken(token, cleanEmail, cleanOtp);
    if (!check.valid) {
      return NextResponse.json({ error: check.reason }, { status: 400 });
    }

    const supabaseAdmin = getSupabaseAdmin();
    const { data: existing } = await supabaseAdmin
      .from("users")
      .select("id")
      .eq("email", cleanEmail)
      .maybeSingle();

    if (existing) {
      return NextResponse.json(
        { error: "Email ini sudah terdaftar." },
        { status: 409 }
      );
    }

    // Password langsung disimpan sebagai hash scrypt (bukan plaintext).
    const hashed = await hashPassword(String(sandi));

    const { data: created, error: insertError } = await supabaseAdmin
      .from("users")
      .insert([
        {
          nama: cleanNama,
          email: cleanEmail,
          sandi: hashed,
          role: "warga",
          telepon: telepon ? String(telepon).trim() : null,
          alamat: alamat ? String(alamat).trim() : null,
          aktif: true,
        },
      ])
      .select("*")
      .single();

    if (insertError || !created) {
      console.error("[verify-otp] insert failed:", insertError?.code);
      return NextResponse.json(
        { error: "Gagal menyimpan akun baru." },
        { status: 500 }
      );
    }

    const res = NextResponse.json({ ok: true, user: toPublicUser(created) });
    res.cookies.delete(OTP_COOKIE_NAME);

    // Auto-login: terbitkan sesi server untuk akun baru.
    await setSessionCookie(res, rowToDbUser(created));
    return res;
  } catch (err: unknown) {
    console.error("[verify-otp]", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "Gagal memverifikasi OTP." }, { status: 500 });
  }
}
