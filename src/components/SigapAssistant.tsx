"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import { Bot, Loader2, Send, Sparkles, X } from "lucide-react";
import { useApp } from "@/lib/store";

interface ChatMsg {
  role: "user" | "ai";
  text: string;
}

const QUICK_PROMPTS = [
  "Berapa lama SLA penanganan banjir?",
  "Bagaimana alur laporan di SIGAP?",
  "Apakah bisa lapor secara anonim?",
];

export function SigapAssistant() {
  const pathname = usePathname();
  const { laporanWarga } = useApp();
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<ChatMsg[]>([
    {
      role: "ai",
      text: "Halo! Saya SIGAP AI. Ada yang bisa dibantu soal cara melapor, cek status laporan, atau standar SLA dinas?",
    },
  ]);

  // Tampilkan di landing page, warga, dampak, lapor (sembunyikan di /login & /peta agar tidak padat)
  if (
    pathname?.startsWith("/login") ||
    pathname?.startsWith("/peta") ||
    // /lapor & /dampak sudah punya fitur AI sendiri; tombol melayang menutupi tombol di halaman itu.
    pathname?.startsWith("/lapor") ||
    pathname?.startsWith("/dampak") ||
    pathname?.startsWith("/auth")
  ) {
    return null;
  }

  async function sendMessage(text: string) {
    const clean = text.trim();
    if (!clean || loading) return;
    setInput("");
    setMessages((prev) => [...prev, { role: "user", text: clean }]);
    setLoading(true);

    try {
      const res = await fetch("/api/ai/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "chat",
          message: clean,
          contextReports: laporanWarga.slice(0, 8).map((l) => ({
            id: l.id,
            judul: l.judul,
            status: l.status,
          })),
        }),
      });
      const json = await res.json();
      setMessages((prev) => [
        ...prev,
        {
          role: "ai",
          text: json.reply || "Maaf, saya belum bisa memproses pertanyaan tersebut.",
        },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        { role: "ai", text: "Koneksi ke SIGAP AI terganggu. Silakan coba lagi." },
      ]);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fixed bottom-5 left-5 z-[110]">
      {open ? (
        <div className="flex h-[430px] w-[340px] max-w-[calc(100vw-2.5rem)] flex-col overflow-hidden rounded-2xl border border-ink-300 bg-surface shadow-2xl">
          {/* Header */}
          <div className="flex items-center justify-between border-b border-ink-300 bg-ground px-4 py-3">
            <div className="flex items-center gap-2">
              <span className="grid h-8 w-8 place-items-center rounded-xl bg-tan-solid text-white">
                <Bot size={16} />
              </span>
              <div>
                <p className="font-display text-xs font-extrabold text-cream-hi">SIGAP AI Asisten</p>
                <p className="text-[10px] text-success font-semibold">● Online · Multi-Agent</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Tutup asisten AI"
              className="grid h-10 w-10 place-items-center rounded-lg text-sage hover:bg-surface hover:text-cream-hi"
            >
              <X size={15} />
            </button>
          </div>

          {/* Messages */}
          <div className="flex-1 space-y-2.5 overflow-y-auto p-3.5 text-xs">
            {messages.map((m, i) => (
              <div
                key={i}
                className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 leading-relaxed ${
                  m.role === "user"
                    ? "ml-auto bg-tan-solid text-white"
                    : "border border-ink-300 bg-bg text-cream-hi"
                }`}
              >
                {m.text}
              </div>
            ))}
            {loading && (
              <div className="inline-flex items-center gap-1.5 rounded-2xl border border-ink-300 bg-bg px-3 py-2 text-sage">
                <Loader2 size={13} className="animate-spin" />
                <span>Mengetik...</span>
              </div>
            )}
          </div>

          {/* Quick prompts */}
          <div className="flex flex-wrap gap-1.5 border-t border-ink-300/60 px-3 py-2">
            {QUICK_PROMPTS.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => sendMessage(q)}
                className="shrink-0 rounded-full border border-ink-300 bg-ground px-2.5 py-1 text-[10px] font-semibold text-sage-pale hover:border-tan hover:text-cream-hi"
              >
                {q}
              </button>
            ))}
          </div>

          {/* Input */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage(input);
            }}
            className="flex items-center gap-2 border-t border-ink-300 bg-ground p-2.5"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Tanya SLA, cara lapor, status..."
              className="h-9 flex-1 rounded-xl border border-ink-400 bg-bg px-3 text-xs text-cream-hi outline-none focus:border-tan"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              aria-label="Kirim pesan"
              className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-tan-solid text-white hover:bg-brand-700 disabled:opacity-50"
            >
              <Send size={14} />
            </button>
          </form>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Tanya SIGAP AI"
          className="inline-flex h-12 min-w-12 items-center justify-center gap-2 rounded-full border border-tan/40 bg-surface/95 px-3.5 text-xs font-bold text-cream-hi shadow-lg backdrop-blur-md transition-transform hover:scale-105 sm:h-auto sm:px-4 sm:py-2.5"
        >
          <Sparkles size={17} className="text-tan" />
          {/* Di HP cukup ikon agar tidak menutupi tombol halaman. */}
          <span className="hidden sm:inline">Tanya SIGAP AI</span>
        </button>
      )}
    </div>
  );
}
