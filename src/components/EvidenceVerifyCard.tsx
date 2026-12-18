"use client";

import { useState } from "react";
import { CheckCircle2, AlertTriangle, Loader2, Sparkles } from "lucide-react";
import type { EvidenceVerifyResult } from "@/app/api/ai/verify-evidence/route";
import { BeforeAfterSlider } from "@/components/BeforeAfterSlider";

export function EvidenceVerifyCard({
  judul,
  kategori,
  deskripsi,
  catatanPetugas,
  beforeImage,
  afterImage,
}: {
  judul: string;
  kategori: string;
  deskripsi: string;
  catatanPetugas: string;
  beforeImage?: string;
  afterImage?: string;
}) {
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<EvidenceVerifyResult | null>(null);

  async function handleVerify() {
    if (loading) return;
    setLoading(true);
    try {
      const res = await fetch("/api/ai/verify-evidence", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          judul,
          kategori,
          deskripsi,
          catatanPetugas,
          beforeImage,
          afterImage,
        }),
      });
      const json = await res.json();
      if (json.success && json.data) {
        setResult(json.data);
      }
    } catch {}
    setLoading(false);
  }

  return (
    <div className="rounded-2xl border border-tan/30 bg-tan/10 p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-bold text-tan">
          <Sparkles size={15} />
          <span>Bantu Cek Bukti Penanganan (Referensi AI)</span>
        </div>
        <button
          type="button"
          onClick={handleVerify}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-xl bg-tan-solid px-3 py-1.5 text-xs font-bold text-white hover:bg-brand-700 disabled:opacity-60"
        >
          {loading ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />}
          <span>{loading ? "Menganalisis..." : result ? "Analisis Ulang" : "Verifikasi Bukti AI"}</span>
        </button>
      </div>

      {beforeImage && afterImage && (
        <BeforeAfterSlider
          beforeSrc={beforeImage}
          afterSrc={afterImage}
          alt={judul}
        />
      )}

      {result && (
        <div className="rounded-xl border border-ink-300 bg-surface p-3.5 text-xs space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span
              className={`inline-flex items-center gap-1.5 font-bold ${
                result.status === "Layak Disetujui" ? "text-success" : "text-warning"
              }`}
            >
              {result.status === "Layak Disetujui" ? (
                <CheckCircle2 size={14} />
              ) : (
                <AlertTriangle size={14} />
              )}
              {result.status} ({result.verifiedScore}/100)
            </span>
            <span className="font-mono text-[10px] text-sage">{result.modelUsed}</span>
          </div>
          <p className="text-cream-hi leading-relaxed">{result.summary}</p>
          {result.checklist.length > 0 && (
            <ul className="space-y-1 text-sage-pale pt-1">
              {result.checklist.map((item, i) => (
                <li key={i}>• {item}</li>
              ))}
            </ul>
          )}
          <p className="mt-2 rounded-lg border border-amber-500/35 bg-amber-500/10 px-2.5 py-2 text-[11px] leading-relaxed text-amber-200">
            <strong>Catatan:</strong> Penilaian dan saran penyelesaian dari AI bersifat referensi awal dan <strong>bisa saja berbeda dari kenyataan di daerah yang dilaporkan</strong>. Verifikasi akhir tetap ditentukan oleh staf dinas dan pelapor.
          </p>
        </div>
      )}
    </div>
  );
}
