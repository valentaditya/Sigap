import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/otp";
import { requireFreshRole } from "@/lib/authz";
import { catatAktivitas } from "@/lib/alurLaporan";
import { loadLaporan, projectLaporan, wilayahDinas } from "@/lib/laporanServer";
import {
  KATEGORI_IDS,
  WILAYAH_IDS,
  cleanFotoList,
  cleanNum,
  cleanStr,
  isOneOf,
  isValidLaporanId,
} from "@/lib/validation";

type Ctx = { params: Promise<{ id: string }> };

// PATCH /api/laporan/[id] — edit laporan.
//   admin : semua field yang bisa diedit.
//   dinas : hanya SLA & kategori — dan hanya di wilayah kewenangannya.
// Status TIDAK diubah di sini; pakai /status, /tugaskan, /revisi, /bukti
// agar aturan alur (src/lib/alurLaporan.ts) selalu berlaku.
export async function PATCH(req: NextRequest, { params }: Ctx) {
  const gate = await requireFreshRole(req, ["admin", "dinas"]);
  if (!gate.ok) return gate.response;
  const { id } = await params;
  if (!isValidLaporanId(id)) return NextResponse.json({ error: "ID tidak valid." }, { status: 400 });

  const report = await loadLaporan(id);
  if (!report) return NextResponse.json({ error: "Laporan tidak ditemukan." }, { status: 404 });

  const isAdmin = gate.user.role === "admin";
  if (!isAdmin && report.wilayah !== wilayahDinas(gate.user)) {
    return NextResponse.json({ error: "Laporan di luar wilayah kewenangan Anda." }, { status: 403 });
  }

  let b: Record<string, unknown>;
  try {
    b = await req.json();
  } catch {
    return NextResponse.json({ error: "Body tidak valid." }, { status: 400 });
  }

  const p: Record<string, unknown> = {};
  const bad = (msg: string) => NextResponse.json({ error: msg }, { status: 400 });

  if (b.status !== undefined) {
    return NextResponse.json(
      { code: "STATUS_VIA_ENDPOINT", error: "Status diubah lewat /api/laporan/[id]/status. Muat ulang halaman." },
      { status: 400 }
    );
  }
  if (b.sla !== undefined) p.sla = cleanStr(b.sla, 60) ?? report.sla;
  if (b.kategori !== undefined) {
    if (!isOneOf(KATEGORI_IDS, b.kategori)) return bad("Kategori tidak valid.");
    p.kategori = b.kategori;
  }

  if (isAdmin) {
    if (b.judul !== undefined) p.judul = cleanStr(b.judul, 200) ?? report.judul;
    if (b.wilayah !== undefined) {
      if (!isOneOf(WILAYAH_IDS, b.wilayah)) return bad("Wilayah tidak valid.");
      p.wilayah = b.wilayah;
    }
    if (b.alamat !== undefined) p.alamat = cleanStr(b.alamat, 300) ?? report.alamat;
    if (b.lat !== undefined) p.lat = cleanNum(b.lat, -90, 90) ?? report.lat;
    if (b.lng !== undefined) p.lng = cleanNum(b.lng, -180, 180) ?? report.lng;
    if (b.ai_kategori !== undefined) p.ai_kategori = cleanStr(b.ai_kategori, 200);
    if (b.ai_confidence !== undefined) p.ai_confidence = cleanNum(b.ai_confidence, 0, 1);
    if (b.ai_severity !== undefined) p.ai_severity = cleanNum(b.ai_severity, 0, 10);
    if (b.ai_dampak !== undefined) p.ai_dampak = cleanStr(b.ai_dampak, 4000);
    if (b.ai_priority_score !== undefined) p.ai_priority_score = cleanNum(b.ai_priority_score, 0, 10);
    if (b.foto_urls !== undefined) {
      const list = cleanFotoList(b.foto_urls) ?? [];
      p.foto_urls = list;
      p.foto = list.length;
    }
  }

  if (Object.keys(p).length === 0) {
    return NextResponse.json({ ok: true, data: projectLaporan(report, gate.user) });
  }

  const { data, error } = await getSupabaseAdmin().from("laporan").update(p).eq("id", id).select("*").single();
  if (error || !data) return NextResponse.json({ error: "Gagal memperbarui laporan." }, { status: 500 });

  return NextResponse.json({ ok: true, data: projectLaporan(data, gate.user) });
}

// DELETE /api/laporan/[id] — hanya admin.
export async function DELETE(req: NextRequest, { params }: Ctx) {
  const gate = await requireFreshRole(req, ["admin"]);
  if (!gate.ok) return gate.response;
  const { id } = await params;
  if (!isValidLaporanId(id)) return NextResponse.json({ error: "ID tidak valid." }, { status: 400 });

  const report = await loadLaporan(id);
  const { error } = await getSupabaseAdmin().from("laporan").delete().eq("id", id);
  if (error) return NextResponse.json({ error: "Gagal menghapus laporan." }, { status: 500 });
  if (report) {
    await catatAktivitas(id, gate.user, [
      { aksi: "hapus", dari: String(report.status ?? ""), ke: null, catatan: `Judul: ${String(report.judul ?? "").slice(0, 200)}` },
    ]);
  }
  return NextResponse.json({ ok: true });
}
