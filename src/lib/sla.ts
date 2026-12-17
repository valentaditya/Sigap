// ============================================================
// SIGAP — Perhitungan SLA & Status Kepatuhan (Shared Server & Client)
// ============================================================

import type { KategoriId, StatusId } from "@/lib/data";

export type SlaState = "resolved_ontime" | "resolved_late" | "on_track" | "warning" | "overdue";

export interface SlaEvaluation {
  targetHours: number;
  deadlineIso: string;
  elapsedHours: number;
  remainingHours: number;
  state: SlaState;
  label: string;
}

const DEFAULT_HOURS_BY_KATEGORI: Record<KategoriId, number> = {
  banjir: 24,
  keamanan: 24,
  jalan: 48,
  lampu: 48,
  sampah: 72,
  fasum: 168,
};

/** Parse string SLA ("15 menit", "< 12 jam", "48–72 jam", "7 hari") menjadi jam. */
export function parseSlaHours(sla?: string | null, kategori?: KategoriId): number {
  const raw = (sla || "").toLowerCase().trim();
  if (raw) {
    const nums = raw.match(/\d+(?:[.,]\d+)?/g)?.map((n) => Number.parseFloat(n.replace(",", "."))) ?? [];
    const val = nums.length > 0 ? Math.max(...nums) : NaN;
    if (Number.isFinite(val) && val > 0) {
      if (raw.includes("menit")) return Math.max(0.25, val / 60);
      if (raw.includes("hari")) return val * 24;
      if (raw.includes("jam")) return val;
    }
  }
  return kategori ? DEFAULT_HOURS_BY_KATEGORI[kategori] ?? 48 : 48;
}

export function formatDurasiJam(hours: number): string {
  const abs = Math.abs(hours);
  if (abs < 1) return `${Math.max(1, Math.round(abs * 60))} menit`;
  if (abs < 48) return `${Math.round(abs)} jam`;
  const hari = Math.floor(abs / 24);
  const sisaJam = Math.round(abs % 24);
  return sisaJam > 0 ? `${hari} hari ${sisaJam} jam` : `${hari} hari`;
}

/** Evaluasi kepatuhan SLA untuk satu laporan. */
export function evaluateSla(opts: {
  waktu: string;
  sla?: string | null;
  kategori?: KategoriId;
  status: StatusId;
  resolvedAt?: string | null;
  nowMs?: number;
}): SlaEvaluation {
  const targetHours = parseSlaHours(opts.sla, opts.kategori);
  const startMs = Date.parse(opts.waktu);
  const now = opts.nowMs ?? Date.now();
  const validStart = Number.isFinite(startMs) ? startMs : now;
  const deadlineMs = validStart + targetHours * 3_600_000;
  const deadlineIso = new Date(deadlineMs).toISOString();

  if (opts.status === "resolved") {
    const endMs = opts.resolvedAt ? Date.parse(opts.resolvedAt) : NaN;
    const refEnd = Number.isFinite(endMs) ? endMs : validStart + targetHours * 0.6 * 3_600_000;
    const elapsedHours = Math.max(0.1, (refEnd - validStart) / 3_600_000);
    const remainingHours = (deadlineMs - refEnd) / 3_600_000;
    const onTime = refEnd <= deadlineMs;
    return {
      targetHours,
      deadlineIso,
      elapsedHours,
      remainingHours,
      state: onTime ? "resolved_ontime" : "resolved_late",
      label: onTime ? "Tuntas Sesuai SLA" : `Tuntas (+${formatDurasiJam(-remainingHours)} dari SLA)`,
    };
  }

  const elapsedHours = Math.max(0, (now - validStart) / 3_600_000);
  const remainingHours = (deadlineMs - now) / 3_600_000;
  if (remainingHours < 0) {
    return {
      targetHours,
      deadlineIso,
      elapsedHours,
      remainingHours,
      state: "overdue",
      label: `Lewat SLA ${formatDurasiJam(-remainingHours)}`,
    };
  }
  const warning = remainingHours <= Math.max(4, targetHours * 0.25);
  return {
    targetHours,
    deadlineIso,
    elapsedHours,
    remainingHours,
    state: warning ? "warning" : "on_track",
    label: `Sisa ${formatDurasiJam(remainingHours)}`,
  };
}
