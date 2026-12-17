import { NextRequest, NextResponse } from "next/server";
import { callAiJson, callAiText } from "@/lib/aiAgent";
import { checkSameOrigin } from "@/lib/authz";
import { checkRateLimit } from "@/lib/rateLimit";

export async function POST(req: NextRequest) {
  const csrf = checkSameOrigin(req);
  if (csrf) return csrf;
  const limited = checkRateLimit(req, "ai:assistant", 20, 60_000);
  if (limited) return limited;

  try {
    const body = await req.json();
    const { mode = "chat", message = "", imageBase64, contextReports = [] } = body;

    // Mode 1: Auto-fill form /lapor dari foto kejadian
    if (mode === "autofill") {
      const prompt = `Anda adalah AI Asisten Pelaporan Warga SIGAP.
Amati foto kejadian yang diunggah warga dan buatkan draf laporan yang jelas dan ringkas.
Pilihan kategori wajib salah satu dari: "jalan", "sampah", "banjir", "lampu", "keamanan", "fasum".

Kembalikan JSON valid saja:
{
  "kategori": ("jalan" | "sampah" | "banjir" | "lampu" | "keamanan" | "fasum"),
  "judul": (judul singkat maks 7 kata),
  "deskripsi": (deskripsi kondisi di foto 2-3 kalimat yang informatif untuk petugas dinas)
}`;

      const ai = await callAiJson<{ kategori: string; judul: string; deskripsi: string }>({
        prompt,
        images: imageBase64 ? [imageBase64] : [],
      });

      if (ai) {
        return NextResponse.json({ success: true, modelUsed: ai.modelUsed, data: ai.data });
      }

      return NextResponse.json({
        success: true,
        modelUsed: "Local Draft Helper (Fallback)",
        data: {
          kategori: "jalan",
          judul: "Kerusakan Fasilitas Publik di Lokasi",
          deskripsi: "Ditemukan kerusakan fasilitas umum berdasarkan foto yang dilampirkan. Mohon tindak lanjut petugas dinas terkait untuk pemeriksaan dan perbaikan.",
        },
      });
    }

    // Mode 2: Chat Asisten Warga (tanya SLA, cara lapor, status laporan)
    const reportSummary = (contextReports as Array<{ id: string; judul: string; status: string }>)
      .slice(0, 8)
      .map((r) => `- ${r.id}: "${r.judul}" (status: ${r.status})`)
      .join("\n");

    const systemPrompt = `Anda adalah SIGAP AI, asisten resmi platform pelaporan warga Yogyakarta.
Jawab singkat, ramah, dan akurat dalam Bahasa Indonesia (maksimal 3-4 kalimat).
Info standar SLA SIGAP:
- Banjir & Drainase: 24 jam
- Keamanan & Ketertiban: 24 jam
- Jalan & Infrastruktur: 48 jam
- Lampu Jalan (PJU): 48 jam
- Sampah & Kebersihan: 72 jam
- Fasilitas Umum: 7 hari
- Darurat (skor AI >= 9 atau SOS): < 12 jam
Alur SIGAP: Warga kirim laporan di /lapor -> AI Multi-Agent menghitung skor urgensi & SLA -> Dinas verifikasi & tugaskan Petugas -> Petugas unggah bukti -> Dinas konfirmasi Resolved.
${reportSummary ? `\nRingkasan laporan terkait:\n${reportSummary}` : ""}`;

    const ai = await callAiText({ systemPrompt, userPrompt: String(message || "") });
    if (ai) {
      return NextResponse.json({ success: true, reply: ai.text, modelUsed: ai.modelUsed });
    }

    return NextResponse.json({
      success: true,
      modelUsed: "Local FAQ Assistant (Fallback)",
      reply:
        "Halo! Anda dapat mengirim laporan lewat menu Lapor (/lapor) dengan foto dan titik peta. Laporan otomatis dinilai AI (SLA 12 jam untuk darurat, 24–72 jam untuk reguler) dan statusnya bisa dipantau langsung di Peta Laporan atau Dashboard Warga.",
    });
  } catch (err) {
    console.error("[ai/assistant]", err);
    return NextResponse.json({ success: false, error: "Asisten AI sedang sibuk." }, { status: 500 });
  }
}
