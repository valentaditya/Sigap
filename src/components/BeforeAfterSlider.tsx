"use client";

import { useState } from "react";
import { MoveHorizontal } from "lucide-react";

export function BeforeAfterSlider({
  beforeSrc,
  afterSrc,
  beforeLabel = "Sebelum (Laporan Warga)",
  afterLabel = "Sesudah (Bukti Petugas)",
  alt = "Perbandingan kondisi sebelum dan sesudah penanganan",
}: {
  beforeSrc: string;
  afterSrc: string;
  beforeLabel?: string;
  afterLabel?: string;
  alt?: string;
}) {
  const [pos, setPos] = useState(50);

  return (
    <div className="space-y-2">
      <div className="relative aspect-[16/10] w-full overflow-hidden rounded-2xl border border-ink-300 bg-ground select-none">
        {/* Layer belakang: Sesudah (kanan) */}
        <img
          src={afterSrc}
          alt={`${alt} — sesudah`}
          className="absolute inset-0 h-full w-full object-cover"
          draggable={false}
        />

        {/* Layer depan: Sebelum (kiri), dipotong sesuai posisi slider */}
        <div
          className="absolute inset-0 overflow-hidden"
          style={{ clipPath: `inset(0 ${100 - pos}% 0 0)` }}
        >
          <img
            src={beforeSrc}
            alt={`${alt} — sebelum`}
            className="h-full w-full object-cover"
            draggable={false}
          />
        </div>

        {/* Badge label */}
        <span className="pointer-events-none absolute left-3 top-3 rounded-full bg-black/70 px-3 py-1 text-[11px] font-bold text-white backdrop-blur-md">
          {beforeLabel}
        </span>
        <span className="pointer-events-none absolute right-3 top-3 rounded-full bg-emerald-600/90 px-3 py-1 text-[11px] font-bold text-white backdrop-blur-md">
          {afterLabel}
        </span>

        {/* Garis & handle */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 w-0.5 bg-white shadow-[0_0_12px_rgba(0,0,0,0.6)]"
          style={{ left: `${pos}%` }}
        >
          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 grid h-10 w-10 place-items-center rounded-full border-2 border-white bg-tan-solid text-white shadow-lg">
            <MoveHorizontal size={18} />
          </div>
        </div>

        {/* Input range penuh agar aksesibel via sentuhan, mouse, dan keyboard */}
        <input
          type="range"
          min={5}
          max={95}
          value={pos}
          onChange={(e) => setPos(Number(e.target.value))}
          aria-label="Geser perbandingan foto sebelum dan sesudah penanganan"
          className="absolute inset-0 h-full w-full cursor-ew-resize opacity-0"
        />
      </div>
      <p className="text-center text-[11px] text-sage">
        Geser handle ke kiri/kanan untuk membandingkan kondisi awal dan hasil perbaikan di lapangan.
      </p>
    </div>
  );
}
