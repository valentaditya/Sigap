import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/otp";
import { checkSameOrigin } from "@/lib/authz";

// Upload foto laporan / bukti ke Storage lewat server (service role).
// Sengaja tetap bisa dipakai TAMU karena SIGAP mendukung lapor tanpa akun.
// Pengaman: cek asal request (CSRF), hanya gambar, maks 5 file × 5 MB,
// nama folder dibersihkan (tanpa path traversal), dan tidak menimpa file lama.

const BUCKET = "laporan-foto";
const MAX_FILES = 5;
const MAX_BYTES = 5 * 1024 * 1024;
const ALLOWED: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/heic": "heic",
};

export async function POST(req: NextRequest) {
  const csrf = checkSameOrigin(req);
  if (csrf) return csrf;

  try {
    const formData = await req.formData();
    const files = formData.getAll("files").filter((f): f is File => f instanceof File);
    const rawId = String(formData.get("laporanId") || "");
    const laporanId = /^[A-Za-z0-9_-]{3,64}$/.test(rawId) ? rawId : `sgp-${Date.now()}`;

    if (files.length === 0) {
      return NextResponse.json({ success: false, error: "Tidak ada file yang dikirim." }, { status: 400 });
    }
    if (files.length > MAX_FILES) {
      return NextResponse.json(
        { success: false, error: `Maksimal ${MAX_FILES} foto per unggahan.` },
        { status: 400 }
      );
    }

    const supabaseAdmin = getSupabaseAdmin();
    const uploadedUrls: string[] = [];

    for (const file of files) {
      const ext = ALLOWED[file.type];
      if (!ext || file.size === 0 || file.size > MAX_BYTES) continue;

      const fileName = `${laporanId}/${Date.now()}-${crypto.randomUUID()}.${ext}`;
      const buffer = new Uint8Array(await file.arrayBuffer());

      const { error } = await supabaseAdmin.storage.from(BUCKET).upload(fileName, buffer, {
        contentType: file.type,
        upsert: false,
      });

      if (error) {
        console.warn("Upload gagal:", error.message);
        continue;
      }

      const { data: urlData } = supabaseAdmin.storage.from(BUCKET).getPublicUrl(fileName);
      if (urlData?.publicUrl) uploadedUrls.push(urlData.publicUrl);
    }

    return NextResponse.json({
      success: true,
      urls: uploadedUrls,
      count: uploadedUrls.length,
    });
  } catch (error) {
    console.error("Upload error:", error instanceof Error ? error.message : error);
    return NextResponse.json(
      { success: false, error: "Gagal mengunggah foto.", urls: [] },
      { status: 500 }
    );
  }
}
