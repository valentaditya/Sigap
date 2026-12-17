import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/otp";
import { hashPassword, verifyPassword } from "@/lib/password";
import { bumpSessionVersion, requireFreshRole, setSessionCookie } from "@/lib/authz";

// POST /api/change-password
// Body: { sandiLama, sandiBaru }  (identitas diambil dari sesi, bukan body)
export async function POST(req: NextRequest) {
  const gate = await requireFreshRole(req);
  if (!gate.ok) return gate.response;
  try {
    const { sandiLama, sandiBaru } = await req.json();

    if (!sandiLama || !sandiBaru) {
      return NextResponse.json({ error: "sandiLama dan sandiBaru wajib diisi" }, { status: 400 });
    }

    if (String(sandiBaru).length < 6) {
      return NextResponse.json({ error: "Password baru minimal 6 karakter" }, { status: 400 });
    }

    const db = getSupabaseAdmin();
    const { data: row, error } = await db
      .from("users")
      .select("sandi")
      .eq("id", gate.user.id)
      .maybeSingle();

    if (error || !row) {
      return NextResponse.json({ error: "Gagal memverifikasi akun." }, { status: 500 });
    }

    const check = await verifyPassword(String(sandiLama), row.sandi);
    if (!check.ok) {
      return NextResponse.json({ error: "Password lama salah" }, { status: 401 });
    }

    const hashed = await hashPassword(String(sandiBaru));
    const { error: updateError } = await db
      .from("users")
      .update({ sandi: hashed })
      .eq("id", gate.user.id);

    if (updateError) {
      return NextResponse.json({ error: "Gagal menyimpan password baru." }, { status: 500 });
    }

    // Batalkan sesi lain (perangkat lain), lalu terbitkan ulang sesi untuk perangkat ini.
    const nextVersion = await bumpSessionVersion(gate.user.id);
    const res = NextResponse.json({ success: true });
    await setSessionCookie(res, {
      ...gate.user,
      session_version: nextVersion ?? gate.user.session_version,
    });
    return res;
  } catch {
    return NextResponse.json({ error: "Gagal mengubah password." }, { status: 500 });
  }
}
