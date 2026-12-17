import { NextRequest, NextResponse } from "next/server";
import { callAiJson } from "@/lib/aiAgent";
import { requireFreshRole } from "@/lib/authz";
import { checkRateLimit } from "@/lib/rateLimit";

export interface DispatchPlanResult {
  modelUsed: string;
  dinasTujuan: string;
  timDisarankan: string;
  estimasiDurasi: string;
  perlengkapan: string[];
  langkahKerja: string[];
}

const DEFAULT_DINAS: Record<string, { dinas: string; tim: string; alat: string[] }> = {
  jalan: { dinas: "Dinas Pekerjaan Umum (PUPR)", tim: "Tim Reaksi Cepat Jalan & Jembatan", alat: ["Aspal dingin/patch", "Rambu pengaman", "Peralatan cor ringan"] },
  sampah: { dinas: "Dinas Lingkungan Hidup (DLH)", tim: "Satgas Kebersihan & Angkut", alat: ["Truk pengangkut", "Sarung tangan APD", "Karung & sekop"] },
  banjir: { dinas: "Dinas PUPR & BPBD", tim: "Tim Drainase & Pompa Air", alat: ["Pompa portable", "Alat pengeruk sedimen", "Karung pasir"] },
  lampu: { dinas: "Dinas Perhubungan (Dishub)", tim: "Teknisi PJU & Kelistrikan", alat: ["Mobil tangga (skylift)", "Lampu LED & kabel", "Multitester & APD isolasi"] },
  keamanan: { dinas: "Satpol PP & Kepolisian Sektor", tim: "Tim Patroli Ketertiban Umum", alat: ["Radio komunikasi HT", "Rompi pengamanan", "Kamera dokumentasi"] },
  fasum: { dinas: "Dinas Pertamanan & Fasilitas Umum", tim: "Tim Pemeliharaan Fasum", alat: ["Perkakas pertukangan", "Cat & material perbaikan", "Garis pembatas"] },
};

export async function POST(req: NextRequest) {
  const gate = await requireFreshRole(req, ["admin", "dinas", "petugas"]);
  if (!gate.ok) return gate.response;
  const limited = checkRateLimit(req, "ai:dispatch-plan", 20, 60_000);
  if (limited) return limited;

  try {
    const { judul = "", kategori = "jalan", deskripsi = "", alamat = "", priorityScore = 7 } =
      await req.json();

    const prompt = `Anda adalah AI Agent Auto-Routing & Instruksi Lapangan SIGAP (Yogyakarta).
Berdasarkan laporan warga berikut, tentukan dinas berwenang dan draf instruksi kerja singkat untuk petugas lapangan:
- Judul: ${judul}
- Kategori: ${kategori}
- Deskripsi: ${deskripsi}
- Alamat: ${alamat}
- Priority Score: ${priorityScore}/10

Kembalikan JSON valid saja:
{
  "dinasTujuan": (nama dinas resmi di Pemda/Pemkab),
  "timDisarankan": (nama regu/tim teknis),
  "estimasiDurasi": (mis. "2-3 jam"),
  "perlengkapan": [(3 item alat/APD yang perlu dibawa)],
  "langkahKerja": [(3 langkah teknis singkat untuk petugas di lokasi)]
}`;

    const ai = await callAiJson<Omit<DispatchPlanResult, "modelUsed">>({ prompt });
    if (ai) {
      return NextResponse.json({
        success: true,
        data: {
          modelUsed: ai.modelUsed,
          dinasTujuan: ai.data.dinasTujuan || "Dinas Terkait",
          timDisarankan: ai.data.timDisarankan || "Tim Teknis Lapangan",
          estimasiDurasi: ai.data.estimasiDurasi || "2–4 jam",
          perlengkapan: Array.isArray(ai.data.perlengkapan) ? ai.data.perlengkapan.slice(0, 4) : [],
          langkahKerja: Array.isArray(ai.data.langkahKerja) ? ai.data.langkahKerja.slice(0, 4) : [],
        } satisfies DispatchPlanResult,
      });
    }

    const fb = DEFAULT_DINAS[String(kategori).toLowerCase()] || DEFAULT_DINAS.jalan;
    return NextResponse.json({
      success: true,
      data: {
        modelUsed: "Local Routing Rules (Fallback)",
        dinasTujuan: fb.dinas,
        timDisarankan: fb.tim,
        estimasiDurasi: Number(priorityScore) >= 8.5 ? "1–2 jam (Segera)" : "3–4 jam",
        perlengkapan: fb.alat,
        langkahKerja: [
          "Tinjau titik lokasi sesuai koordinat dan amankan area sekitar.",
          "Lakukan penanganan teknis sesuai kategori permasalahan dan foto kondisi sebelum/sesudah.",
          "Unggah foto bukti penyelesaian dan catatan tindakan di portal Petugas.",
        ],
      } satisfies DispatchPlanResult,
    });
  } catch (err) {
    console.error("[dispatch-plan]", err);
    return NextResponse.json({ success: false, error: "Gagal menyusun instruksi petugas." }, { status: 500 });
  }
}
