// ============================================================
// SIGAP — Validasi input sisi server (dipakai route handler)
// Nilai sah diselaraskan dengan tipe di src/lib/data.ts & src/lib/store.tsx.
// ============================================================

export const ROLE_IDS = ["warga", "dinas", "kepala", "petugas", "admin"] as const;
export const WILAYAH_IDS = ["sleman", "bantul", "kota_yogya", "gunungkidul", "kulonprogo"] as const;
export const KATEGORI_IDS = ["jalan", "sampah", "banjir", "lampu", "keamanan", "fasum"] as const;
export const STATUS_IDS = ["reported", "verified", "assigned", "in_progress", "resolved"] as const;

export type StatusValue = (typeof STATUS_IDS)[number];

export function isOneOf<T extends string>(list: readonly T[], v: unknown): v is T {
  return typeof v === "string" && (list as readonly string[]).includes(v);
}

/** String terpangkas dengan batas panjang; null bila kosong / bukan string. */
export function cleanStr(v: unknown, max: number): string | null {
  if (typeof v !== "string") return null;
  const s = v.trim();
  if (!s) return null;
  return s.length > max ? s.slice(0, max) : s;
}

export function cleanNum(v: unknown, min: number, max: number): number | null {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  if (!Number.isFinite(n)) return null;
  return Math.min(max, Math.max(min, n));
}

/** Daftar URL/foto: maks `maxItems`, tiap item string dengan panjang wajar. */
export function cleanFotoList(v: unknown, maxItems = 10, maxLen = 3_000_000): string[] | null {
  if (!Array.isArray(v)) return null;
  const out: string[] = [];
  for (const item of v) {
    if (typeof item !== "string") continue;
    const s = item.trim();
    if (!s || s.length > maxLen) continue;
    if (!/^(https?:\/\/|data:image\/|blob:)/i.test(s)) continue;
    out.push(s);
    if (out.length >= maxItems) break;
  }
  return out;
}

/** ID laporan buatan klien, mis. "SGP-2026-0112" / "SOS-1700000000000". */
export function isValidLaporanId(v: unknown): v is string {
  return typeof v === "string" && /^[A-Za-z0-9_-]{3,64}$/.test(v);
}

export function isAnonymousName(v: unknown): boolean {
  return typeof v === "string" && /anonim/i.test(v);
}

/** UUID (id pengguna di tabel users). */
export function isUuid(v: unknown): v is string {
  return typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
}
