"use client";

import { useMemo } from "react";
import { Award, Download, Printer, AlertTriangle, CheckCircle2, ShieldCheck } from "lucide-react";
import { WILAYAH, getKategori, STATUS_LABEL_ID, type Laporan } from "@/lib/data";
import { evaluateSla } from "@/lib/sla";

function csvCell(val: unknown): string {
  const s = String(val ?? "").replace(/"/g, '""');
  return `"${s}"`;
}

export function RaporDinasBoard({ laporan }: { laporan: Laporan[] }) {
  const rows = useMemo(() => {
    return WILAYAH.map((w) => {
      const items = laporan.filter((l) => l.wilayah === w.id);
      const total = items.length;
      const selesai = items.filter((l) => l.status === "resolved").length;
      let onTime = 0;
      let overdue = 0;
      for (const l of items) {
        const ev = evaluateSla({
          waktu: l.waktu,
          sla: l.sla,
          kategori: l.kategori,
          status: l.status,
          resolvedAt: l.buktiPetugas?.waktu,
        });
        if (ev.state === "overdue" || ev.state === "resolved_late") overdue++;
        else onTime++;
      }
      const slaRate = total > 0 ? Math.round((onTime / total) * 100) : 100;
      const resolveRate = total > 0 ? Math.round((selesai / total) * 100) : 0;
      const avgSkor =
        total > 0
          ? Math.round((items.reduce((acc, cur) => acc + cur.ai.priorityScore, 0) / total) * 10) / 10
          : 0;
      const indeks = total > 0 ? Math.round(slaRate * 0.6 + resolveRate * 0.4) : 0;
      return {
        id: w.id,
        nama: w.nama,
        total,
        selesai,
        overdue,
        slaRate,
        resolveRate,
        avgSkor,
        indeks,
      };
    }).sort((a, b) => b.indeks - a.indeks || b.total - a.total);
  }, [laporan]);

  function handleExportCsv() {
    const header = [
      "ID_Tiket",
      "Waktu_Lapor",
      "Wilayah",
      "Kategori",
      "Judul",
      "Status",
      "Target_SLA",
      "Status_SLA",
      "Priority_Score",
      "Dukungan_Warga",
    ];
    const lines = [
      header.join(","),
      ...laporan.map((l) => {
        const ev = evaluateSla({
          waktu: l.waktu,
          sla: l.sla,
          kategori: l.kategori,
          status: l.status,
          resolvedAt: l.buktiPetugas?.waktu,
        });
        return [
          csvCell(l.id),
          csvCell(l.waktu),
          csvCell(WILAYAH.find((w) => w.id === l.wilayah)?.nama ?? l.wilayah),
          csvCell(getKategori(l.kategori).nama),
          csvCell(l.judul),
          csvCell(STATUS_LABEL_ID[l.status]),
          csvCell(l.sla),
          csvCell(ev.label),
          csvCell(l.ai.priorityScore),
          csvCell(l.dukungan),
        ].join(",");
      }),
    ];
    const blob = new Blob(["\uFEFF" + lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `sigap-open-data-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <section className="rounded-3xl border border-ink-300 bg-surface p-5 sm:p-7 shadow-[var(--shadow-card)] space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-tan">
            <ShieldCheck size={15} />
            <span>Indeks Akuntabilitas Publik · SDG 16</span>
          </div>
          <h2 className="mt-1 font-display text-xl sm:text-2xl font-extrabold text-cream-hi">
            Rapor Kinerja 5 Wilayah DIY
          </h2>
          <p className="mt-1 text-xs sm:text-sm text-sage-pale">
            Pemeringkatan keterbukaan layanan publik berdasarkan kepatuhan SLA, penyelesaian tuntas, dan penanganan kasus terlambat.
          </p>
        </div>

        <div className="flex flex-wrap gap-2 print:hidden">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 rounded-xl border border-ink-300 bg-ground px-3.5 py-2 text-xs font-bold text-cream-hi hover:border-tan"
          >
            <Download size={14} className="text-tan" /> Unduh Open Data (CSV)
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-tan-solid px-3.5 py-2 text-xs font-bold text-white hover:bg-brand-700"
          >
            <Printer size={14} /> Cetak Laporan PDF
          </button>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-left text-xs">
          <thead>
            <tr className="border-b border-ink-300 text-[11px] font-bold uppercase tracking-wider text-sage">
              <th className="py-3 pr-3">#</th>
              <th className="py-3 pr-4">Dinas Wilayah</th>
              <th className="py-3 px-3 text-right">Laporan</th>
              <th className="py-3 px-3 text-right">Tuntas</th>
              <th className="py-3 px-3 text-right">Lewat SLA</th>
              <th className="py-3 px-3">Kepatuhan SLA</th>
              <th className="py-3 pl-3 text-right">Skor Indeks</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-ink-300/60">
            {rows.map((r, idx) => {
              const tone =
                r.slaRate >= 80
                  ? "text-success bg-success-bg"
                  : r.slaRate >= 50
                  ? "text-warning bg-warning-bg"
                  : "text-danger bg-danger-bg";
              const barColor =
                r.slaRate >= 80 ? "bg-emerald-500" : r.slaRate >= 50 ? "bg-amber-500" : "bg-red-500";
              return (
                <tr key={r.id} className="transition-colors hover:bg-ground/50">
                  <td className="py-3.5 pr-3 font-mono font-bold text-sage">
                    {idx === 0 && r.total > 0 ? (
                      <span className="inline-flex items-center gap-1 text-tan">
                        <Award size={14} /> 1
                      </span>
                    ) : (
                      idx + 1
                    )}
                  </td>
                  <td className="py-3.5 pr-4">
                    <p className="font-display text-sm font-bold text-cream-hi">{r.nama}</p>
                    <p className="text-[11px] text-sage">Rata-rata urgensi AI: {r.avgSkor.toFixed(1)}/10</p>
                  </td>
                  <td className="py-3.5 px-3 text-right font-mono font-bold text-cream-hi">{r.total}</td>
                  <td className="py-3.5 px-3 text-right font-mono font-semibold text-success">
                    {r.selesai} ({r.resolveRate}%)
                  </td>
                  <td className="py-3.5 px-3 text-right font-mono font-bold">
                    {r.overdue > 0 ? (
                      <span className="inline-flex items-center gap-1 text-danger">
                        <AlertTriangle size={12} /> {r.overdue}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-success">
                        <CheckCircle2 size={12} /> 0
                      </span>
                    )}
                  </td>
                  <td className="py-3.5 px-3 w-44">
                    <div className="flex items-center gap-2">
                      <div className="h-2 flex-1 overflow-hidden rounded-full bg-ground">
                        <div className={`h-full rounded-full ${barColor}`} style={{ width: `${r.slaRate}%` }} />
                      </div>
                      <span className="w-9 text-right font-mono font-bold text-cream-hi">{r.slaRate}%</span>
                    </div>
                  </td>
                  <td className="py-3.5 pl-3 text-right">
                    <span className={`inline-block rounded-full px-2.5 py-1 font-mono text-[11px] font-extrabold ${tone}`}>
                      {r.total > 0 ? `${r.indeks}/100` : "Belum ada"}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
