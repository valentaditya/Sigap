import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/otp";
import { requireFreshRole, toPublicUser } from "@/lib/authz";
import { WILAYAH_IDS, isOneOf } from "@/lib/validation";

// Client service role dibuat saat request (bukan saat modul dimuat), agar
// build tidak gagal di environment yang belum punya env Supabase.

const BUCKET = "laporan-foto";

// Helper upload base64 ke Supabase Storage jika formatnya data URL
async function uploadBase64ToStorage(base64Data: string, email: string): Promise<string> {
  const supabaseAdmin = getSupabaseAdmin();
  try {
    const match = base64Data.match(/^data:image\/([a-zA-Z0-9]+);base64,(.+)$/);
    if (!match) return base64Data; // Bukan data URL base64, return as is (misal URL http)

    const ext = match[1] === "jpeg" ? "jpg" : match[1];
    const base64String = match[2];
    const buffer = Buffer.from(base64String, "base64");

    const cleanEmail = email.replace(/[^a-zA-Z0-9]/g, "_");
    const fileName = `avatars/avatar_${cleanEmail}_${Date.now()}.${ext}`;

    const { error } = await supabaseAdmin.storage
      .from(BUCKET)
      .upload(fileName, buffer, {
        contentType: `image/${match[1]}`,
        upsert: true,
      });

    if (error) {
      console.warn("Storage upload avatar failed, fallback to base64 string:", error.message);
      return base64Data;
    }

    const { data: urlData } = supabaseAdmin.storage.from(BUCKET).getPublicUrl(fileName);
    return urlData?.publicUrl || base64Data;
  } catch (err) {
    console.warn("Exception uploading avatar to storage:", err);
    return base64Data;
  }
}

// POST /api/profile — Update data profile user (termasuk foto)
export async function POST(req: NextRequest) {
  const gate = await requireFreshRole(req);
  if (!gate.ok) return gate.response;
  try {
    const supabaseAdmin = getSupabaseAdmin();
    const body = await req.json();
    const { nama, telepon, alamat, wilayah, foto } = body;

    // Identitas diambil dari SESI yang diverifikasi ke DB, bukan dari body
    // (cegah IDOR — ubah profil orang lain). `email`/`id` dari klien diabaikan.
    const { id: userId, email, role } = gate.user;

    let finalFoto = foto;
    if (foto && typeof foto === "string" && foto.startsWith("data:image/")) {
      finalFoto = await uploadBase64ToStorage(foto, email);
    }

    const payload: Record<string, unknown> = {};
    if (typeof nama === "string" && nama.trim()) payload.nama = nama.trim().slice(0, 120);
    if (typeof telepon === "string") payload.telepon = telepon.trim().slice(0, 40);
    if (typeof alamat === "string") payload.alamat = alamat.trim().slice(0, 300);
    // `wilayah` adalah batas kewenangan dinas/petugas → hanya admin yang boleh
    // mengubahnya (via /api/admin-user). Warga boleh mengisi wilayah domisilinya.
    if (wilayah !== undefined && role === "warga") {
      if (wilayah && !isOneOf(WILAYAH_IDS, wilayah)) {
        return NextResponse.json({ error: "wilayah tidak valid" }, { status: 400 });
      }
      payload.wilayah = wilayah || null;
    }
    if (finalFoto !== undefined) payload.foto = finalFoto;

    if (Object.keys(payload).length === 0) {
      return NextResponse.json({ success: true, data: toPublicUser({ ...gate.user }) });
    }

    // Update ke Supabase DB dengan Service Role
    const { data, error } = await supabaseAdmin
      .from("users")
      .update(payload)
      .eq("id", userId)
      .select("*")
      .single();

    if (error) {
      console.error("[POST /api/profile] Supabase error:", error.code);
      // Jika kolom foto belum ada di DB, coba update tanpa foto
      if (error.message.includes("foto") || error.code === "42703") {
        delete payload.foto;
        const { data: retryData, error: retryError } = await supabaseAdmin
          .from("users")
          .update(payload)
          .eq("id", userId)
          .select("*")
          .single();

        if (retryError || !retryData) {
          return NextResponse.json({ error: "Gagal menyimpan profil." }, { status: 500 });
        }
        return NextResponse.json({ success: true, data: { ...toPublicUser(retryData), foto: finalFoto } });
      }
      return NextResponse.json({ error: "Gagal menyimpan profil." }, { status: 500 });
    }

    return NextResponse.json({ success: true, data: data ? toPublicUser(data) : { email, ...payload } });
  } catch (e: unknown) {
    console.error("[POST /api/profile] Exception:", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
