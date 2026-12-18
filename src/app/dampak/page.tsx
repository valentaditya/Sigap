"use client";

import { useMemo } from "react";
import { ChartBox } from "@/components/ChartBox";
import { Counter } from "@/components/Counter";
import { Reveal } from "@/components/Reveal";
import { CityInsightsAI } from "@/components/CityInsightsAI";
import { RaporDinasBoard } from "@/components/RaporDinasBoard";
import { KATEGORI, LAPORAN } from "@/lib/data";
import { useApp } from "@/lib/store";
import { evaluateSla } from "@/lib/sla";
import { TrendingUp, PieChart, Activity, ShieldCheck } from "lucide-react";

export default function DampakPage() {
  const { laporanWarga } = useApp();
  const dataList = laporanWarga.length > 0 ? laporanWarga : LAPORAN;

  const { total, tingkatSelesai, slaCompliance, avgSkor, perKat } = useMemo(() => {
    const t = dataList.length;
    const selesai = dataList.filter((l) => l.status === "resolved").length;
    const pctSelesai = t > 0 ? Math.round((selesai / t) * 100) : 0;
    const onTime = dataList.filter((l) => {
      const ev = evaluateSla({
        waktu: l.waktu,
        sla: l.sla,
        kategori: l.kategori,
        status: l.status,
        resolvedAt: l.buktiPetugas?.waktu,
      });
      return ev.state !== "overdue" && ev.state !== "resolved_late";
    }).length;
    const slaPct = t > 0 ? Math.round((onTime / t) * 100) : 100;
    const avg = t > 0 ? Math.round((dataList.reduce((a, b) => a + b.ai.priorityScore, 0) / t) * 10) / 10 : 0;
    const kat = KATEGORI.map((k) => ({
      nama: k.nama,
      warna: k.warna,
      jumlah: dataList.filter((l) => l.kategori === k.id).length,
    })).filter((x) => x.jumlah > 0);
    return { total: t, tingkatSelesai: pctSelesai, slaCompliance: slaPct, avgSkor: avg, perKat: kat };
  }, [dataList]);

  const stats = [
    { icon: Activity, lbl: "Total Laporan Live", val: total, suffix: "" },
    { icon: TrendingUp, lbl: "Tingkat Penyelesaian", val: tingkatSelesai, suffix: "%" },
    { icon: ShieldCheck, lbl: "Kepatuhan SLA", val: slaCompliance, suffix: "%" },
    { icon: PieChart, lbl: "Rata-rata Skor Prioritas", val: avgSkor, suffix: "" },
  ];

  return (
    <main className="mx-auto max-w-[1160px] px-3.5 sm:px-6 py-6 sm:py-12">
      <Reveal className="mb-6 sm:mb-10 text-center">
        <p className="text-xs font-bold uppercase tracking-[.12em] text-brand-600">
          Dampak Publik &amp; Open Data · SDG 16
        </p>
        <h1 className="mt-2 font-display text-2xl sm:text-3xl md:text-4xl font-extrabold">
          Dampak Penanganan SIGAP
        </h1>
        <p className="mx-auto mt-2 sm:mt-3 max-w-[600px] text-xs sm:text-sm text-ink-500">
          Statistik langsung dari basis data laporan warga DIY, rapor kepatuhan SLA per dinas wilayah, serta analisis Early Warning berbasis AI.
        </p>
      </Reveal>

      {/* Stat cards */}
      <div className="mb-8 grid grid-cols-2 gap-4 lg:grid-cols-4">
        {stats.map((s, i) => {
          const Ic = s.icon;
          return (
            <Reveal key={s.lbl} delay={i * 70} className="card-hover rounded-2xl bg-surface p-5 shadow-[var(--shadow-card)]">
              <span className="mb-3 grid h-11 w-11 place-items-center rounded-xl bg-brand-100 text-brand-600">
                <Ic size={20} />
              </span>
              <p className="font-display text-3xl font-extrabold text-brand-600">
                <Counter to={s.val} suffix={s.suffix} decimals={s.lbl.includes("Prioritas") ? 1 : 0} />
              </p>
              <p className="mt-1 text-sm text-ink-500">{s.lbl}</p>
            </Reveal>
          );
        })}
      </div>

      {/* Rapor Kinerja 5 Dinas + Open Data Export */}
      <div className="mb-8">
        <RaporDinasBoard laporan={dataList} />
      </div>

      {/* AI Executive Summary & Early Warning (Live DB) */}
      <div className="mb-8">
        <CityInsightsAI laporan={dataList} />
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Reveal className="card-hover rounded-2xl bg-surface p-6 shadow-[var(--shadow-card)]">
          <h3 className="font-display font-bold">Distribusi Kategori</h3>
          <p className="mb-3 text-sm text-ink-500">Jumlah laporan live per kategori masalah</p>
          <ChartBox
            laporan={dataList}
            def={{
              kind: "doughnut",
              labels: perKat.map((x) => x.nama),
              data: perKat.map((x) => x.jumlah),
              colors: perKat.map((x) => x.warna),
            }}
            height={260}
          />
        </Reveal>
        <Reveal delay={90} className="card-hover rounded-2xl bg-surface p-6 shadow-[var(--shadow-card)]">
          <h3 className="font-display font-bold">Tren 6 Bulan Terakhir</h3>
          <p className="mb-3 text-sm text-ink-500">Laporan masuk vs diselesaikan</p>
          <ChartBox laporan={dataList} def={{ kind: "tren" }} height={260} />
        </Reveal>
      </div>
    </main>
  );
}
