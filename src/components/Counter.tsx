"use client";

import { useEffect, useRef, useState } from "react";

// Angka berjalan naik saat terlihat (animated counter)
// `delay` = mundur mulai (ms); hormati prefers-reduced-motion.
export function Counter({
  to, dur = 1400, suffix = "", className = "", decimals = 0, delay = 0,
}: {
  to: number; dur?: number; suffix?: string; className?: string; decimals?: number; delay?: number;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const [val, setVal] = useState(0);
  const started = useRef(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let cancelled = false;
    let rafId = 0;

    if (started.current) {
      rafId = requestAnimationFrame(() => {
        if (!cancelled) setVal(to);
      });
      return () => {
        cancelled = true;
        cancelAnimationFrame(rafId);
      };
    }

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => {
          if (e.isIntersecting && !started.current) {
            started.current = true;
            io.unobserve(e.target);
            if (reduceMotion) {
              if (!cancelled) setVal(to);
              return;
            }
            const t0 = performance.now() + delay;
            const tick = (t: number) => {
              if (cancelled) return;
              const p = Math.min((t - t0) / dur, 1);
              if (p <= 0) {
                rafId = requestAnimationFrame(tick);
                return;
              }
              const eased = 1 - Math.pow(1 - p, 3);
              setVal(Math.round(to * eased * Math.pow(10, decimals)) / Math.pow(10, decimals));
              if (p < 1) rafId = requestAnimationFrame(tick);
            };
            rafId = requestAnimationFrame(tick);
          }
        });
      },
      { threshold: 0.4 }
    );
    io.observe(el);
    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      io.disconnect();
    };
  }, [to, dur, delay, decimals]);

  return (
    <span ref={ref} className={className}>
      {val.toLocaleString("id-ID", { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}{suffix}
    </span>
  );
}
