"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Search, ShieldCheck, ArrowRight } from "lucide-react";

export function QuickTicketTracker({ sampleId }: { sampleId?: string }) {
  const router = useRouter();
  const [tiket, setTiket] = useState("");

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const id = (tiket.trim() || sampleId || "").toUpperCase();
    if (!id) return;
    router.push(`/lacak/${encodeURIComponent(id)}`);
  }

  return (
    <div className="mx-auto mt-6 w-full max-w-[540px] rounded-2xl border border-ink-300 bg-surface/90 p-2.5 shadow-sm backdrop-blur-md">
      <form onSubmit={submit} className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search size={15} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sage" />
          <input
            type="text"
            value={tiket}
            onChange={(e) => setTiket(e.target.value)}
            placeholder={`Lacak & audit tiket publik (cth: ${sampleId || "SGP-2026-0153"})`}
            aria-label="Nomor tiket laporan untuk dilacak"
            className="h-11 w-full rounded-xl bg-ground/70 pl-9 pr-3 font-mono text-xs text-cream-hi outline-none placeholder:font-sans placeholder:text-sage focus:ring-2 focus:ring-tan/30"
          />
        </div>
        <button
          type="submit"
          className="inline-flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-tan-solid px-4 text-xs font-bold text-white transition-colors hover:bg-brand-700"
        >
          <ShieldCheck size={14} />
          <span>Audit Tiket</span>
          <ArrowRight size={13} />
        </button>
      </form>
      {sampleId && (
        <div className="mt-2 flex flex-wrap items-center justify-center gap-2 px-1 text-[11px] text-sage">
          <span>Coba lacak tiket live:</span>
          <button
            type="button"
            onClick={() => router.push(`/lacak/${encodeURIComponent(sampleId)}`)}
            className="rounded-full border border-tan/30 bg-tan/10 px-2.5 py-0.5 font-mono font-bold text-tan hover:bg-tan/20"
          >
            {sampleId}
          </button>
        </div>
      )}
    </div>
  );
}
