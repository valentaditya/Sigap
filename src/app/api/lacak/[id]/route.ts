import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/otp";
import { loadLaporan, projectLaporan } from "@/lib/laporanServer";
import { evaluateSla } from "@/lib/sla";
import { isValidLaporanId } from "@/lib/validation";
import type { BuktiPetugas, KategoriId, StatusId } from "@/lib/data";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

const CATATAN_PUBLIK = new Set(["selesai", "tutup"]);

function extractBuktiAndDampak(rawDampak: unknown, rawBukti: unknown): {
  dampak: string;
  bukti: BuktiPetugas | null;
} {
  let dampak = typeof rawDampak === "string" ? rawDampak : "Dianalisis AI";
  let bukti: BuktiPetugas | null =
    rawBukti && typeof rawBukti === "object" ? (rawBukti as BuktiPetugas) : null;

  if (dampak.includes("[BUKTI_PETUGAS]:")) {
    const match = dampak.match(/\[BUKTI_PETUGAS\]:(.+?)\[\/BUKTI_PETUGAS\]/);
    if (match?.[1]) {
      try {
        const parsed = JSON.parse(match[1]) as BuktiPetugas;
        bukti = {
          fotoUrls: Array.isArray(parsed.fotoUrls) ? parsed.fotoUrls : [],
          catatan: String(parsed.catatan ?? ""),
          waktu: String(parsed.waktu ?? ""),
        };
      } catch {}
      dampak = dampak.replace(/\[BUKTI_PETUGAS\]:.+?\[\/BUKTI_PETUGAS\]/, "").trim();
    }
  }
  return { dampak: dampak || "Dianalisis AI", bukti };
}

/**
 * GET /api/lacak/[id] — Bukti transparansi & audit publik satu laporan (tanpa login).
 * Memakai proyeksi publik (tanpa user_id, tanpa nama petugas, lokasi SOS disamarkan)
 * dan menyertakan evaluasi SLA + sidik integritas SHA-256 atas rantai status/aktivitas.
 */
export async function GET(_req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  if (!isValidLaporanId(id)) {
    return NextResponse.json({ error: "Format nomor tiket tidak valid." }, { status: 400 });
  }

  const row = await loadLaporan(id);
  if (!row) {
    return NextResponse.json({ error: "Laporan dengan nomor tiket tersebut tidak ditemukan." }, { status: 404 });
  }

  const safe = projectLaporan(row, null);
  const { dampak, bukti } = extractBuktiAndDampak(safe.ai_dampak, safe.bukti_petugas);
  const fotoUrls = Array.isArray(safe.foto_urls)
    ? safe.foto_urls.filter((x): x is string => typeof x === "string" && x.length > 0)
    : [];

  const { data: actRows } = await getSupabaseAdmin()
    .from("laporan_aktivitas")
    .select("id,aksi,ke_status,aktor_role,catatan,created_at")
    .eq("laporan_id", id)
    .order("id", { ascending: true })
    .limit(100);

  const aktivitas = (actRows ?? [])
    .filter((r) => r.aksi !== "hapus")
    .map((r) => ({
      id: r.id,
      aksi: String(r.aksi),
      ke_status: r.ke_status ? String(r.ke_status) : null,
      aktor_role: r.aktor_role ? String(r.aktor_role) : null,
      catatan: CATATAN_PUBLIK.has(String(r.aksi)) && r.catatan ? String(r.catatan) : null,
      created_at: String(r.created_at),
    }));

  const resolvedAt =
    typeof row.resolved_at === "string"
      ? row.resolved_at
      : aktivitas.find((a) => a.aksi === "selesai" || a.aksi === "tutup")?.created_at ?? null;

  const slaEval = evaluateSla({
    waktu: String(safe.waktu ?? ""),
    sla: typeof safe.sla === "string" ? safe.sla : undefined,
    kategori: safe.kategori as KategoriId,
    status: safe.status as StatusId,
    resolvedAt,
  });

  // Sidik integritas kriptografis (tamper-evident audit fingerprint)
  const canonicalPayload = JSON.stringify({
    id: safe.id,
    waktu: safe.waktu,
    kategori: safe.kategori,
    wilayah: safe.wilayah,
    status: safe.status,
    resolvedAt,
    fotoUrls,
    buktiFotoUrls: bukti?.fotoUrls ?? [],
    aktivitas: aktivitas.map((a) => `${a.id}:${a.aksi}:${a.ke_status ?? ""}:${a.created_at}`),
  });
  const sha256 = crypto.createHash("sha256").update(canonicalPayload).digest("hex");

  return NextResponse.json(
    {
      data: {
        id: String(safe.id),
        judul: String(safe.judul ?? ""),
        pelapor: String(safe.pelapor ?? "Warga"),
        kategori: safe.kategori,
        wilayah: safe.wilayah,
        status: safe.status,
        waktu: String(safe.waktu ?? ""),
        resolvedAt,
        lokasi: {
          lat: Number(safe.lat ?? 0),
          lng: Number(safe.lng ?? 0),
          alamat: String(safe.alamat ?? ""),
        },
        dukungan: Number(safe.dukungan ?? 0),
        sla: String(safe.sla ?? ""),
        slaEval,
        ditangani: Boolean(safe.ditangani),
        fotoUrls,
        buktiPetugas: bukti,
        ai: {
          kategori: String(safe.ai_kategori ?? ""),
          confidence: Number(safe.ai_confidence ?? 0.85),
          severity: Number(safe.ai_severity ?? 5),
          priorityScore: Number(safe.ai_priority_score ?? 5),
          dampak,
          modelUsed: typeof safe.ai_model_used === "string" ? safe.ai_model_used : "SIGAP AI",
        },
        aktivitas,
        integritas: {
          algoritma: "SHA-256",
          hash: sha256,
          shortId: `SIGAP-${sha256.slice(0, 12).toUpperCase()}`,
          jumlahJejak: aktivitas.length,
        },
      },
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
