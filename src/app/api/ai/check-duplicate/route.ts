import { NextRequest, NextResponse } from "next/server";
import { callAiJson } from "@/lib/aiAgent";
import { checkSameOrigin } from "@/lib/authz";
import { checkRateLimit } from "@/lib/rateLimit";

interface CandidateReport {
  id: string;
  judul: string;
  deskripsi: string;
  kategori: string;
  alamat: string;
  lat: number;
  lng: number;
  dukungan: number;
}

export interface DuplicateCheckResult {
  modelUsed: string;
  hasDuplicate: boolean;
  matchedId?: string;
  matchedJudul?: string;
  similarity?: number;
  reason?: string;
}

function haversineMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export async function POST(req: NextRequest) {
  const csrf = checkSameOrigin(req);
  if (csrf) return csrf;
  const limited = checkRateLimit(req, "ai:check-duplicate", 20, 60_000);
  if (limited) return limited;

  try {
    const { judul = "", deskripsi = "", kategori = "", lat, lng, candidates = [] } = await req.json();

    const nearby = (candidates as CandidateReport[])
      .map((c) => ({
        ...c,
        dist:
          typeof lat === "number" && typeof lng === "number"
            ? Math.round(haversineMeters(lat, lng, c.lat, c.lng))
            : 9999,
      }))
      .filter((c) => c.kategori === kategori || c.dist <= 600)
      .sort((a, b) => a.dist - b.dist)
      .slice(0, 6);

    if (nearby.length === 0) {
      return NextResponse.json({
        success: true,
        data: { modelUsed: "Spatial Filter", hasDuplicate: false } satisfies DuplicateCheckResult,
      });
    }

    const prompt = `Anda adalah AI Agent Deteksi Laporan Duplikat SIGAP.
Laporan baru dari warga:
- Kategori: ${kategori}
- Judul: ${judul}
- Deskripsi: ${deskripsi}

Daftar laporan aktif di sekitar lokasi:
${nearby.map((c) => `- ID: ${c.id} | Jarak: ${c.dist}m | Kategori: ${c.kategori} | Judul: "${c.judul}" | Alamat: "${c.alamat}"`).join("\n")}

Tentukan apakah laporan baru ini merujuk ke kejadian/masalah yang sama dengan salah satu laporan di atas.
Kembalikan JSON valid saja:
{
  "hasDuplicate": (boolean),
  "matchedId": (string ID laporan yang paling mirip jika hasDuplicate true, atau null),
  "similarity": (integer 0-100),
  "reason": (alasan singkat 1 kalimat dalam Bahasa Indonesia)
}`;

    const ai = await callAiJson<{
      hasDuplicate: boolean;
      matchedId?: string | null;
      similarity?: number;
      reason?: string;
    }>({ prompt });

    if (ai) {
      const matched = nearby.find((c) => c.id === ai.data.matchedId);
      const isDup = Boolean(ai.data.hasDuplicate && matched);
      return NextResponse.json({
        success: true,
        data: {
          modelUsed: ai.modelUsed,
          hasDuplicate: isDup,
          matchedId: matched?.id,
          matchedJudul: matched?.judul,
          similarity: ai.data.similarity,
          reason: ai.data.reason,
        } satisfies DuplicateCheckResult,
      });
    }

    // Fallback pencocokan kata + jarak
    const words = `${judul} ${deskripsi}`.toLowerCase().split(/\s+/).filter((w) => w.length > 3);
    const hit = nearby.find(
      (c) =>
        c.dist <= 350 &&
        c.kategori === kategori &&
        words.some((w) => `${c.judul} ${c.deskripsi}`.toLowerCase().includes(w))
    );

    return NextResponse.json({
      success: true,
      data: {
        modelUsed: "Local Geo-Text Matcher (Fallback)",
        hasDuplicate: Boolean(hit),
        matchedId: hit?.id,
        matchedJudul: hit?.judul,
        similarity: hit ? 82 : 15,
        reason: hit
          ? `Laporan serupa berada sekitar ${hit.dist}m dari titik ini (${hit.alamat}).`
          : undefined,
      } satisfies DuplicateCheckResult,
    });
  } catch (err) {
    console.error("[check-duplicate]", err);
    return NextResponse.json({
      success: true,
      data: { modelUsed: "Fallback", hasDuplicate: false } satisfies DuplicateCheckResult,
    });
  }
}
