"use client";

import { useState } from "react";
import { AlertTriangle, Loader2, Sparkles, TrendingUp } from "lucide-react";
import type { Laporan } from "@/lib/data";
import type { CityInsightsResult } from "@/app/api/ai/city-insights/route";

export function CityInsightsAI({ laporan }: { laporan: Laporan[] }) {
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<CityInsightsResult | null>(null);

  async function handleAnalyze() {
    if (loading) return;
    setLoading(true);
    try {
      const byWilayah: Record<string, number> = {};
      const byKategori: Record<string, number> = {};
      let darurat = 0;
      let selesai = 0;

      for (const l of laporan) {
        byWilayah[l.wilayah] = (byWilayah[l.wilayah] || 0) + 1;
        byKategori[l.kategori] = (byKategori[l.kategori] || 0) + 1;
        if (l.ai.priorityScore >= 8.5) darurat++;
        if (l.status === "resolved") selesai++;
      }

      const res = await fetch("/api/ai/city-insights", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          total: laporan.length,
          darurat,
          selesai,
          byWilayah,
          byKategori,
          sampleTitles: laporan.slice(0, 10).map((l) => `${l.judul} (${l.wilayah})`),
        }),
      });
      const json = await res.json();
      if (json.success && json.data) {
        setData(json.data);
      }
    } catch {}
    setLoading(false);
  }

  return (
    <div className="rounded-3xl border border-tan/30 bg-surface p-5 sm:p-6 shadow-[var(--shadow-card)] space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-tan">
            <Sparkles size={15} />
            <span>AI Executive Summary &amp; Early Warning</span>
          </div>
          <p className="mt-1 text-xs text-sage-pale">
            Analisis otomatis pola laporan warga, titik rawan wilayah, dan rekomendasi kebijakan kota.
          </p>
        </div>
        <button
          type="button"
          onClick={handleAnalyze}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-xl bg-tan-solid px-4 py-2 text-xs font-bold text-white hover:bg-brand-700 disabled:opacity-60"
        >
          {loading ? <Loader2 size={14} className="animate-spin" /> : <TrendingUp size={14} />}
          <span>{loading ? "Menganalisis Tren..." : data ? "Perbarui Analisis AI" : "Buat Ringkasan AI"}</span>
        </button>
      </div>

      {data && (
        <div className="space-y-4 border-t border-ink-300/40 pt-4 text-xs">
          <div className="rounded-2xl border border-ink-300 bg-ground/60 p-4 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-cream-hi">Ringkasan Eksekutif</span>
              <span className="font-mono text-[10px] text-sage">{data.modelUsed}</span>
            </div>
            <p className="leading-relaxed text-sage-pale">{data.ringkasanEksekutif}</p>
          </div>

          {data.earlyWarnings.length > 0 && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {data.earlyWarnings.map((w, i) => (
                <div
                  key={i}
                  className={`rounded-2xl border p-3.5 space-y-1 ${
                    w.tingkat === "Kritis"
                      ? "border-danger/40 bg-danger/10"
                      : "border-warning/40 bg-warning/10"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 font-bold">
                    <span className={w.tingkat === "Kritis" ? "text-danger" : "text-warning"}>
                      <AlertTriangle size={13} className="mr-1 inline" />
                      {w.tingkat}: {w.wilayah}
                    </span>
                    <span className="text-[10px] uppercase text-sage">{w.kategori}</span>
                  </div>
                  <p className="text-cream-hi leading-relaxed">{w.pesan}</p>
                </div>
              ))}
            </div>
          )}

          {data.rekomendasiKebijakan.length > 0 && (
            <div className="rounded-2xl border border-ink-300 bg-bg p-4">
              <p className="font-bold text-cream-hi mb-2">Rekomendasi Tindak Lanjut (Referensi Awal):</p>
              <ul className="space-y-1 text-sage-pale">
                {data.rekomendasiKebijakan.map((r, i) => (
                  <li key={i}>• {r}</li>
                ))}
              </ul>
              <p className="mt-3 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-[11px] leading-relaxed text-amber-200">
                <strong>Catatan:</strong> Saran penyelesaian dan rekomendasi ini dihasilkan AI sebagai referensi awal dan <strong>bisa saja berbeda dari kenyataan serta kondisi lapangan di daerah yang dilaporkan</strong>.
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
