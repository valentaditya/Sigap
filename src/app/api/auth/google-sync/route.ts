import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/otp";
import { hashPassword } from "@/lib/password";
import { rowToDbUser, setSessionCookie, toPublicUser } from "@/lib/authz";

async function withSessionCookie(
  body: Record<string, unknown>,
  row: Record<string, unknown>
): Promise<NextResponse> {
  const res = NextResponse.json(body);
  await setSessionCookie(res, rowToDbUser(row));
  return res;
}

export async function POST(req: NextRequest) {
  try {
    const authHeader = req.headers.get("authorization") || "";
    const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";

    if (!token) {
      return NextResponse.json({ error: "Token autentikasi Google tidak ditemukan." }, { status: 401 });
    }

    const supabaseAdmin = getSupabaseAdmin();
    const { data: authData, error: authError } = await supabaseAdmin.auth.getUser(token);

    if (authError || !authData.user || !authData.user.email) {
      return NextResponse.json(
        { error: "Sesi Google tidak valid atau sudah kedaluwarsa." },
        { status: 401 }
      );
    }

    const cleanEmail = authData.user.email.trim().toLowerCase();
    const meta = authData.user.user_metadata || {};
    const fullName = String(meta.full_name || meta.name || cleanEmail.split("@")[0]).trim();
    const avatarUrl = typeof meta.avatar_url === "string" ? meta.avatar_url : null;

    const { data: existing, error: fetchError } = await supabaseAdmin
      .from("users")
      .select("*")
      .eq("email", cleanEmail)
      .maybeSingle();

    if (fetchError) {
      return NextResponse.json({ error: "Gagal sinkronisasi akun Google." }, { status: 500 });
    }

    if (existing) {
      if (!existing.aktif) {
        return NextResponse.json(
          { error: "Akun Anda dinonaktifkan. Hubungi admin SIGAP." },
          { status: 403 }
        );
      }
      return withSessionCookie({ ok: true, isNew: false, user: toPublicUser(existing) }, existing);
    }

    // Akun Google tidak memakai password; isi dengan nilai acak yang di-hash.
    const placeholder = await hashPassword(`GOOGLE_OAUTH_${crypto.randomBytes(32).toString("hex")}`);

    const { data: created, error: insertError } = await supabaseAdmin
      .from("users")
      .insert([
        {
          nama: fullName,
          email: cleanEmail,
          sandi: placeholder,
          role: "warga",
          foto: avatarUrl,
          aktif: true,
        },
      ])
      .select("*")
      .single();

    if (insertError || !created) {
      console.error("[google-sync] insert failed:", insertError?.code);
      return NextResponse.json(
        { error: "Gagal mendaftarkan akun Google." },
        { status: 500 }
      );
    }

    return withSessionCookie({ ok: true, isNew: true, user: toPublicUser(created) }, created);
  } catch (err: unknown) {
    console.error("[google-sync]", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "Gagal sinkronisasi akun Google." }, { status: 500 });
  }
}
