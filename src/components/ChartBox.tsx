"use client";

import { useEffect, useRef } from "react";
import {
  Chart, CategoryScale, LinearScale, BarElement, BarController,
  LineElement, LineController, PointElement, ArcElement, DoughnutController,
  RadialLinearScale, RadarController, Filler, Tooltip, Legend,
} from "chart.js";
import { TREN_BULANAN, KATEGORI, LAPORAN, type Laporan } from "@/lib/data";
import { useApp } from "@/lib/store";

Chart.register(
  CategoryScale, LinearScale, BarElement, BarController, LineElement,
  LineController, PointElement, ArcElement, DoughnutController,
  RadialLinearScale, RadarController, Filler, Tooltip, Legend
);

const FONT = { family: "Inter", size: 12 };
const GRID_LIGHT = "rgba(90, 65, 35, .09)";

export type ChartDef =
  | { kind: "barKatPrio" }
  | { kind: "gauge"; value: number }
  | { kind: "tren" }
  | { kind: "radar" }
  | { kind: "doughnut"; labels: string[]; data: number[]; colors: string[] };

const BULAN_ID = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];

/** Hitung tren 6 bulan terakhir dari data laporan live; bila kurang dari 2 bulan berbeda, gabungkan agar grafik tetap informatif. */
function buildLiveTren(dataList: Laporan[]) {
  const now = new Date();
  const keys: string[] = [];
  const labels: string[] = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    keys.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`);
    labels.push(BULAN_ID[d.getMonth()]);
  }
  const masuk = new Array(6).fill(0);
  const selesai = new Array(6).fill(0);
  let matched = 0;
  for (const l of dataList) {
    const d = new Date(l.waktu);
    if (Number.isNaN(d.getTime())) continue;
    const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    const idx = keys.indexOf(k);
    if (idx !== -1) {
      masuk[idx] += 1;
      if (l.status === "resolved") selesai[idx] += 1;
      matched += 1;
    }
  }
  if (matched === 0) return TREN_BULANAN;
  return { labels, masuk, selesai };
}

export function ChartBox({
  def,
  height = 280,
  laporan,
}: {
  def: ChartDef;
  height?: number;
  laporan?: Laporan[];
}) {
  const { theme, laporanWarga } = useApp();
  const ref = useRef<HTMLCanvasElement>(null);
  const chartRef = useRef<Chart | null>(null);
  const source = laporan && laporan.length > 0 ? laporan : laporanWarga.length > 0 ? laporanWarga : LAPORAN;

  useEffect(() => {
    if (!ref.current) return;
    chartRef.current?.destroy();

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let cfg: any = null;
    const gelap = theme === "dark";
    const warnaTeks = gelap ? "#b5a99c" : "#63564a";
    const warnaUtama = gelap ? "#faf4eb" : "#221b16";
    const warnaGaris = gelap ? "rgba(250,244,235,.10)" : GRID_LIGHT;
    const warnaTrack = gelap ? "#2e261f" : "#eae0d0";
    const warnaSurface = gelap ? "#201a15" : "#fffdf9";
    Chart.defaults.color = warnaTeks;
    const aktif = source.filter((x) => x.status !== "resolved");

    if (def.kind === "barKatPrio") {
      const labels = KATEGORI.map((k) => k.nama);
      const darurat = KATEGORI.map((k) => aktif.filter((l) => l.kategori === k.id && l.ai.priorityScore >= 9).length);
      const tinggi = KATEGORI.map((k) => aktif.filter((l) => l.kategori === k.id && l.ai.priorityScore >= 7 && l.ai.priorityScore < 9).length);
      const sedang = KATEGORI.map((k) => aktif.filter((l) => l.kategori === k.id && l.ai.priorityScore < 7).length);
      cfg = {
        type: "bar",
        data: {
          labels,
          datasets: [
            { label: "Darurat", data: darurat, backgroundColor: "#dc201e", stack: "s", borderRadius: 4, barThickness: 22 },
            { label: "Tinggi", data: tinggi, backgroundColor: "#d97706", stack: "s", borderRadius: 4, barThickness: 22 },
            { label: "Sedang/Rendah", data: sedang, backgroundColor: "#1c7a4d", stack: "s", borderRadius: 4, barThickness: 22 },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          animation: { duration: 850, easing: "easeOutQuart", delay: (ctx: any) => (ctx.type === "bar" ? ctx.datasetIndex * 140 + ctx.dataIndex * 45 : 0) },
          plugins: { legend: { position: "bottom", labels: { font: FONT, boxWidth: 12, usePointStyle: true } }, tooltip: { enabled: true } },
          scales: {
            x: { stacked: true, grid: { display: false }, ticks: { font: FONT, maxRotation: 40 } },
            y: { stacked: true, beginAtZero: true, ticks: { stepSize: 1, font: FONT }, grid: { color: warnaGaris } },
          },
        },
      };
    }

    if (def.kind === "gauge") {
      const v = def.value;
      const color = v >= 9 ? "#dc201e" : v >= 7 ? "#d97706" : "#1c7a4d";
      cfg = {
        type: "doughnut",
        data: { datasets: [{ data: [v, 10 - v], backgroundColor: [color, warnaTrack], borderWidth: 0, circumference: 180, rotation: 270, cutout: "78%" }] },
        options: { responsive: true, maintainAspectRatio: false, animation: { animateRotate: true, duration: 1000, easing: "easeOutCubic" }, plugins: { legend: { display: false }, tooltip: { enabled: false } } },
      };
    }

    if (def.kind === "tren") {
      const tren = buildLiveTren(source);
      cfg = {
        type: "line",
        data: {
          labels: tren.labels,
          datasets: [
            { label: "Masuk", data: tren.masuk, borderColor: "#1c7a4d", backgroundColor: "rgba(14,159,110,.12)", fill: true, tension: 0.35, pointRadius: 3, pointBackgroundColor: "#1c7a4d" },
            { label: "Selesai", data: tren.selesai, borderColor: warnaUtama, borderDash: [5, 4], backgroundColor: "transparent", fill: false, tension: 0.35, pointRadius: 3, pointBackgroundColor: warnaUtama },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          animation: { duration: 950, easing: "easeOutQuart", delay: (ctx: any) => (ctx.type === "line" ? ctx.dataIndex * 65 : 0) },
          plugins: { legend: { position: "bottom", labels: { font: FONT, boxWidth: 12, usePointStyle: true } } },
          scales: { x: { grid: { display: false }, ticks: { font: FONT } }, y: { beginAtZero: true, ticks: { stepSize: 1, font: FONT }, grid: { color: warnaGaris } } },
        },
      };
    }

    if (def.kind === "radar") {
      cfg = {
        type: "radar",
        data: {
          labels: [["Jenis", "Masalah"], ["Dampak", "Sosial"], ["Dampak", "Lokasi"], ["Dukungan", "Warga"], ["Kelengkapan", "Laporan"]],
          datasets: [{ label: "Skor rata-rata", data: [8.1, 7.2, 6.4, 7.8, 6.9], borderColor: "#1c7a4d", backgroundColor: "rgba(14,159,110,.18)", pointBackgroundColor: "#1c7a4d", borderWidth: 2 }],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          animation: { duration: 850, easing: "easeOutQuart" },
          plugins: { legend: { display: false } },
          layout: { padding: { left: 18, right: 18, top: 4, bottom: 4 } },
          scales: { r: { beginAtZero: true, max: 10, ticks: { display: false }, grid: { color: warnaGaris }, angleLines: { color: warnaGaris }, pointLabels: { font: { ...FONT, size: 11 }, color: warnaTeks } } },
        },
      };
    }

    if (def.kind === "doughnut") {
      cfg = {
        type: "doughnut",
        data: { labels: def.labels, datasets: [{ data: def.data, backgroundColor: def.colors, borderWidth: 2, borderColor: warnaSurface }] },
        options: { responsive: true, maintainAspectRatio: false, cutout: "62%", animation: { duration: 750, easing: "easeOutQuart" }, plugins: { legend: { position: "bottom", labels: { font: FONT, boxWidth: 12, usePointStyle: true } } } },
      };
    }

    if (cfg) {
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) cfg.animation = false;
      chartRef.current = new Chart(ref.current, cfg);
    }
    return () => {
      chartRef.current?.destroy();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(def), theme, source.length]);

  return (
    <div className="relative" style={{ height }}>
      <canvas ref={ref} />
    </div>
  );
}
