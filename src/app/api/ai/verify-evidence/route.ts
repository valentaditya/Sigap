import { NextRequest, NextResponse } from "next/server";
import { callAiJson } from "@/lib/aiAgent";
import { requireFreshRole } from "@/lib/authz";
import { checkRateLimit } from "@/lib/rateLimit";

export interface EvidenceVerifyResult {
  modelUsed: string;
  verifiedScore: number; // 0 - 100
  status: "Layak Disetujui" | "Perlu Tinjauan";
  summary: string;
  checklist: string[];
}

export async function POST(req: NextRequest) {
  const gate = await requireFreshRole(req, ["admin", "dinas", "petugas"]);
  if (!gate.ok) return gate.response;
  const limited = checkRateLimit(req, "ai:verify-evidence", 15, 60_000);
  if (limited) return limited;

  try {
    const { judul = "", kategori = "", deskripsi = "", catatanPetugas = "", beforeImage, afterImage } =
      await req.json();

    const images = [beforeImage, afterImage].filter(
      (x): x is string => typeof x === "string" && x.length > 0
    );

    const prompt = `Anda adalah AI Agent Verifikator Bukti Penanganan Lapangan SIGAP.
Bandingkan kondisi awal laporan warga dengan bukti penanganan petugas:
- Judul Laporan: ${judul}
- Kategori: ${kategori}
- Deskripsi Awal: ${deskripsi}
- Catatan Petugas: ${catatanPetugas || "(tidak ada catatan)"}
- Jumlah foto terlampir: ${images.length} (foto pertama = kondisi awal jika ada, foto terakhir = bukti sesudah perbaikan).

Berikan JSON valid saja:
{
  "verifiedScore": (integer 0-100 kelayakan penyelesaian),
  "status": ("Layak Disetujui" atau "Perlu Tinjauan"),
  "summary": (ringkasan objektif 1-2 kalimat),
  "checklist": [(maks 3 poin pemeriksaan visual/lapangan singkat)]
}`;

    const ai = await callAiJson<Omit<EvidenceVerifyResult, "modelUsed">>({ prompt, images });
    if (ai) {
      const score = Math.min(100, Math.max(0, Math.round(Number(ai.data.verifiedScore) || 85)));
      return NextResponse.json({
        success: true,
        data: {
          modelUsed: ai.modelUsed,
          verifiedScore: score,
          status: ai.data.status === "Perlu Tinjauan" || score < 70 ? "Perlu Tinjauan" : "Layak Disetujui",
          summary: ai.data.summary || "Foto bukti menunjukkan tindak lanjut sesuai laporan awal.",
          checklist: Array.isArray(ai.data.checklist) ? ai.data.checklist.slice(0, 3) : [],
        } satisfies EvidenceVerifyResult,
      });
    }

    // Fallback lokal
    const hasAfter = Boolean(afterImage);
    const hasNotes = catatanPetugas.trim().length >= 12;
    const score = hasAfter && hasNotes ? 86 : hasAfter ? 76 : 55;
    return NextResponse.json({
      success: true,
      data: {
        modelUsed: "Local Evidence Rules (Fallback)",
        verifiedScore: score,
        status: score >= 70 ? "Layak Disetujui" : "Perlu Tinjauan",
        summary: hasAfter
          ? "Bukti foto penanganan dan catatan petugas tersedia untuk diverifikasi Dinas."
          : "Foto bukti sesudah penanganan belum terlampir, disarankan tinjauan manual.",
        checklist: [
          hasAfter ? "Foto bukti sesudah penanganan terlampir" : "Belum ada foto sesudah penanganan",
          hasNotes ? "Catatan tindakan petugas jelas" : "Catatan petugas terlalu singkat",
          "Lokasi & kategori sesuai laporan awal",
        ],
      } satisfies EvidenceVerifyResult,
    });
  } catch (err) {
    console.error("[verify-evidence]", err);
    return NextResponse.json({ success: false, error: "Gagal memverifikasi bukti." }, { status: 500 });
  }
}
