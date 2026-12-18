import { NextRequest, NextResponse } from "next/server";
import { callAiJson } from "@/lib/aiAgent";
import { checkSameOrigin } from "@/lib/authz";
import { checkRateLimit } from "@/lib/rateLimit";

export interface CityInsightsResult {
  modelUsed: string;
  ringkasanEksekutif: string;
  earlyWarnings: Array<{
    wilayah: string;
    kategori: string;
    tingkat: "Kritis" | "Waspada";
    pesan: string;
  }>;
  rekomendasiKebijakan: string[];
}

export async function POST(req: NextRequest) {
  const csrf = checkSameOrigin(req);
  if (csrf) return csrf;
  const limited = checkRateLimit(req, "ai:city-insights", 10, 60_000);
  if (limited) return limited;

  try {
    const { total = 0, darurat = 0, selesai = 0, byWilayah = {}, byKategori = {}, sampleTitles = [] } =
      await req.json();

    const prompt = `Anda adalah AI Agent Analis Eksekutif & Early Warning Kota SIGAP (DIY).
Data ringkasan laporan saat ini:
- Total Laporan: ${total}, Darurat: ${darurat}, Selesai: ${selesai}
- Sebaran Wilayah: ${JSON.stringify(byWilayah)}
- Sebaran Kategori: ${JSON.stringify(byKategori)}
- Contoh Laporan Aktif: ${JSON.stringify((sampleTitles as string[]).slice(0, 10))}

Kembalikan JSON valid saja:
{
  "ringkasanEksekutif": (2 kalimat ringkasan kondisi layanan publik & tren risiko kota),
  "earlyWarnings": [
    {
      "wilayah": (nama wilayah),
      "kategori": (nama kategori dominan),
      "tingkat": ("Kritis" atau "Waspada"),
      "pesan": (peringatan dini 1 kalimat untuk pimpinan dinas)
    }
  ],
  "rekomendasiKebijakan": [(3 poin rekomendasi taktis untuk Admin/Dinas)]
}`;

    const ai = await callAiJson<Omit<CityInsightsResult, "modelUsed">>({ prompt });
    if (ai) {
      return NextResponse.json({
        success: true,
        data: {
          modelUsed: ai.modelUsed,
          ringkasanEksekutif: ai.data.ringkasanEksekutif,
          earlyWarnings: Array.isArray(ai.data.earlyWarnings) ? ai.data.earlyWarnings.slice(0, 3) : [],
          rekomendasiKebijakan: Array.isArray(ai.data.rekomendasiKebijakan)
            ? ai.data.rekomendasiKebijakan.slice(0, 3)
            : [],
        } satisfies CityInsightsResult,
      });
    }

    const topWilayah = Object.entries(byWilayah as Record<string, number>).sort((a, b) => b[1] - a[1])[0];
    const topKat = Object.entries(byKategori as Record<string, number>).sort((a, b) => b[1] - a[1])[0];

    return NextResponse.json({
      success: true,
      data: {
        modelUsed: "Local Executive Analytics (Fallback)",
        ringkasanEksekutif: `Tercatat ${total} laporan warga dengan ${darurat} kasus berstatus darurat dan tingkat penyelesaian ${total > 0 ? Math.round((selesai / total) * 100) : 0}%. Konsentrasi aduan tertinggi berada di wilayah ${topWilayah?.[0] || "Sleman"} pada kategori ${topKat?.[0] || "Jalan"}.`,
        earlyWarnings: [
          {
            wilayah: topWilayah?.[0] || "Sleman",
            kategori: topKat?.[0] || "Infrastruktur",
            tingkat: darurat >= 3 ? "Kritis" : "Waspada",
            pesan: `Akumulasi ${topWilayah?.[1] || 0} laporan di wilayah ini memerlukan prioritas patroli dan percepatan SLA.`,
          },
        ],
        rekomendasiKebijakan: [
          "Prioritaskan pengerahan tim lapangan pada laporan dengan skor AI >= 8.5 (< 12 jam SLA).",
          "Lakukan inspeksi preventif di titik rawan berulang pada kategori dominan.",
          "Publikasikan bukti penyelesaian secara real-time untuk meningkatkan transparansi publik.",
        ],
      } satisfies CityInsightsResult,
    });
  } catch (err) {
    console.error("[city-insights]", err);
    return NextResponse.json({ success: false, error: "Gagal membuat ringkasan AI." }, { status: 500 });
  }
}
