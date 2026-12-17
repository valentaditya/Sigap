import { NextRequest, NextResponse } from "next/server";
import {
  getSupabaseAdmin,
  RESET_VERIFIED_COOKIE_NAME,
  verifyResetVerifiedToken,
} from "@/lib/otp";
import { hashPassword } from "@/lib/password";
import { bumpSessionVersion } from "@/lib/authz";

export async function POST(req: NextRequest) {
  try {
    const { email, sandiBaru } = await req.json();
    const cleanEmail = String(email || "").trim().toLowerCase();
    const newPass = String(sandiBaru || "");

    if (!cleanEmail || newPass.length < 8) {
      return NextResponse.json(
        { error: "Kata sandi baru minimal 8 karakter." },
        { status: 400 }
      );
    }

    const verifiedToken = req.cookies.get(RESET_VERIFIED_COOKIE_NAME)?.value;
    const check = verifyResetVerifiedToken(verifiedToken, cleanEmail);
    if (!check.valid) {
      return NextResponse.json({ error: check.reason }, { status: 401 });
    }

    const supabaseAdmin = getSupabaseAdmin();
    const hashed = await hashPassword(newPass);
    const { data: updated, error } = await supabaseAdmin
      .from("users")
      .update({ sandi: hashed })
      .eq("email", cleanEmail)
      .select("id")
      .maybeSingle();

    if (error) {
      return NextResponse.json({ error: "Gagal mengubah kata sandi." }, { status: 500 });
    }

    // Password diganti → batalkan semua sesi lama akun ini.
    if (updated?.id) await bumpSessionVersion(updated.id);

    const res = NextResponse.json({ ok: true });
    res.cookies.delete(RESET_VERIFIED_COOKIE_NAME);
    return res;
  } catch (err: unknown) {
    console.error("[forgot-password/reset]", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "Gagal mengubah kata sandi." }, { status: 500 });
  }
}
