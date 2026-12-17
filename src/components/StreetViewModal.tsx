"use client";

import { Compass, ExternalLink, MapPin, X } from "lucide-react";
import { useKunciGulir } from "@/lib/useKunciGulir";

export interface StreetViewTarget {
  title: string;
  subtitle: string;
  lat: number;
  lng: number;
  badge?: string;
}

export function StreetViewModal({
  target,
  onClose,
}: {
  target: StreetViewTarget | null;
  onClose: () => void;
}) {
  useKunciGulir(!!target);
  if (!target) return null;

  const { lat, lng, title, subtitle, badge } = target;
  const gmapsApiKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;
  const embedUrl = gmapsApiKey
    ? `https://www.google.com/maps/embed/v1/streetview?key=${gmapsApiKey}&location=${lat},${lng}&heading=0&pitch=0&fov=85`
    : null;
  const externalUrl = `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${lat},${lng}`;

  return (
    <div
      className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label={`Street View: ${title}`}
    >
      <div className="flex w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-ink-300 bg-surface shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ink-300 bg-ground px-4 py-3 sm:px-6">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className="rounded-full bg-tan/15 px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-tan">
                Mode Street View
              </span>
              {badge && (
                <span className="rounded-full border border-ink-300 bg-surface px-2.5 py-0.5 text-[11px] font-semibold text-cream-hi">
                  {badge}
                </span>
              )}
            </div>
            <h2 className="font-display mt-1 truncate text-base font-extrabold text-cream-hi sm:text-lg">
              {title}
            </h2>
            <p className="flex items-center gap-1.5 truncate text-xs text-sage-pale">
              <MapPin size={12} className="shrink-0 text-tan" />
              <span className="truncate">{subtitle}</span>
              <span className="hidden font-mono text-[11px] text-sage sm:inline">
                ({lat.toFixed(5)}, {lng.toFixed(5)})
              </span>
            </p>
          </div>

          <div className="flex items-center gap-2">
            <a
              href={externalUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl bg-tan-solid px-3.5 py-2 text-xs font-bold text-white no-underline transition-colors hover:bg-brand-700"
            >
              <span>Buka Street View 360°</span>
              <ExternalLink size={13} />
            </a>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup Street View"
              className="grid h-11 w-11 place-items-center rounded-xl border border-ink-300 bg-surface text-sage transition-colors hover:text-cream-hi"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Body */}
        {embedUrl ? (
          <div className="relative h-[68vh] bg-black">
            <iframe
              key={`${lat},${lng}`}
              src={embedUrl}
              title={`Street View ${title}`}
              className="h-full w-full border-0"
              allow="accelerometer; gyroscope; fullscreen"
              allowFullScreen
              loading="lazy"
              referrerPolicy="no-referrer-when-downgrade"
            />
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center gap-4 bg-bg px-6 py-12 text-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-tan/30 bg-tan/12 text-tan">
              <Compass size={32} />
            </div>
            <div className="max-w-md space-y-1.5">
              <h3 className="font-display text-lg font-bold text-cream-hi">
                Lihat Panorama 360° di Lokasi Laporan
              </h3>
              <p className="text-xs leading-relaxed text-sage-pale sm:text-sm">
                Peta satelit di belakang sudah diarahkan tepat ke koordinat{" "}
                <span className="font-mono text-cream-hi">{lat.toFixed(5)}, {lng.toFixed(5)}</span>.
                Klik tombol di bawah untuk membuka Google Street View 360° langsung di titik ini.
              </p>
            </div>
            <a
              href={externalUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-anim inline-flex items-center gap-2 rounded-full bg-tan-solid px-6 py-3 text-sm font-bold text-white no-underline shadow-lg hover:bg-brand-700"
            >
              <Compass size={16} />
              <span>Buka Street View 360° di Google Maps</span>
              <ExternalLink size={14} />
            </a>
          </div>
        )}
      </div>
    </div>
  );
}
