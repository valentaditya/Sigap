// Shared multi-provider AI Agent helper (Google Gemini primary -> OpenAI gpt-4o-mini fallback)

const GEMINI_MODELS = [
  "gemini-2.5-flash",
  "gemini-2.0-flash",
  "gemini-flash-latest",
  "gemini-2.5-flash-lite",
];

// Batas waktu: tiap percobaan maksimal 8 detik dan seluruh panggilan
// maksimal 15 detik, agar fitur AI tidak membuat pengguna menunggu tanpa akhir.
const BATAS_PANGGILAN_MS = 15_000;
const BATAS_PERCOBAAN_MS = 8_000;
const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const habis = (batas: number) => Date.now() > batas - 500;
const sinyal = (batas: number) =>
  AbortSignal.timeout(Math.max(500, Math.min(BATAS_PERCOBAAN_MS, batas - Date.now())));

function extractBase64(input: string): { mimeType: string; data: string } | null {
  const m = input.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (m) return { mimeType: m[1], data: m[2] };
  return null;
}

/** Hanya izinkan fetch gambar dari host Supabase Storage proyek ini (anti-SSRF). */
function isAllowedImageUrl(input: string): boolean {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!supabaseUrl) return false;
  try {
    const target = new URL(input);
    const allowed = new URL(supabaseUrl);
    return (
      target.protocol === "https:" &&
      target.host === allowed.host &&
      target.pathname.startsWith("/storage/v1/object/")
    );
  } catch {
    return false;
  }
}

/** Konversi data-URI atau URL Supabase Storage menjadi inline base64 untuk Gemini Vision. */
async function resolveImageForGemini(
  input: string,
  batas: number
): Promise<{ mimeType: string; data: string } | null> {
  const direct = extractBase64(input);
  if (direct) return direct;
  if (!isAllowedImageUrl(input) || habis(batas)) return null;
  try {
    const res = await fetch(input, {
      signal: AbortSignal.timeout(Math.min(4_000, Math.max(500, batas - Date.now()))),
    });
    if (!res.ok) return null;
    const contentType = res.headers.get("content-type")?.split(";")[0].trim() || "image/jpeg";
    if (!contentType.startsWith("image/")) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.byteLength === 0 || buf.byteLength > MAX_IMAGE_BYTES) return null;
    return { mimeType: contentType, data: buf.toString("base64") };
  } catch {
    return null;
  }
}

export async function callAiJson<T>(opts: {
  prompt: string;
  images?: string[];
  temperature?: number;
}): Promise<{ data: T; modelUsed: string } | null> {
  const batas = Date.now() + BATAS_PANGGILAN_MS;
  const geminiKey = process.env.GEMINI_API_KEY || process.env.NEXT_PUBLIC_GEMINI_API_KEY;
  const openaiKey = process.env.OPENAI_API_KEY || process.env.NEXT_PUBLIC_OPENAI_API_KEY;
  const temp = opts.temperature ?? 0.2;

  // 1. Primary: Google Gemini
  if (geminiKey) {
    const parts: Array<{ text?: string; inline_data?: { mime_type: string; data: string } }> = [
      { text: opts.prompt },
    ];
    const resolvedImages = await Promise.all(
      (opts.images || []).slice(0, 3).map((img) => resolveImageForGemini(img, batas))
    );
    for (const parsed of resolvedImages) {
      if (parsed) {
        parts.push({ inline_data: { mime_type: parsed.mimeType, data: parsed.data } });
      }
    }

    for (const model of GEMINI_MODELS) {
      if (habis(batas)) break;
      try {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${geminiKey}`,
          {
            signal: sinyal(batas),
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              contents: [{ parts }],
              generationConfig: { response_mime_type: "application/json", temperature: temp },
            }),
          }
        );
        if (res.ok) {
          const json = await res.json();
          const text = json.candidates?.[0]?.content?.parts?.[0]?.text;
          if (text) {
            return { data: JSON.parse(text) as T, modelUsed: `Google Gemini (${model})` };
          }
        }
      } catch {}
    }
  }

  // 2. Fallback: OpenAI gpt-4o-mini
  if (openaiKey) {
    try {
      const content: Array<{ type: string; text?: string; image_url?: { url: string } }> = [
        { type: "text", text: opts.prompt },
      ];
      for (const img of (opts.images || []).slice(0, 3)) {
        if (img.startsWith("data:") || isAllowedImageUrl(img)) {
          content.push({ type: "image_url", image_url: { url: img } });
        }
      }

      const res = await fetch("https://api.openai.com/v1/chat/completions", {
        signal: sinyal(batas),
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${openaiKey}`,
        },
        body: JSON.stringify({
          model: "gpt-4o-mini",
          response_format: { type: "json_object" },
          messages: [{ role: "user", content }],
          temperature: temp,
        }),
      });
      if (res.ok) {
        const json = await res.json();
        const text = json.choices?.[0]?.message?.content;
        if (text) {
          return { data: JSON.parse(text) as T, modelUsed: "OpenAI GPT-4o-mini" };
        }
      }
    } catch {}
  }

  return null;
}

export async function callAiText(opts: {
  systemPrompt: string;
  userPrompt: string;
  temperature?: number;
}): Promise<{ text: string; modelUsed: string } | null> {
  const batas = Date.now() + BATAS_PANGGILAN_MS;
  const geminiKey = process.env.GEMINI_API_KEY || process.env.NEXT_PUBLIC_GEMINI_API_KEY;
  const openaiKey = process.env.OPENAI_API_KEY || process.env.NEXT_PUBLIC_OPENAI_API_KEY;
  const temp = opts.temperature ?? 0.4;

  if (geminiKey) {
    for (const model of GEMINI_MODELS) {
      if (habis(batas)) break;
      try {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${geminiKey}`,
          {
            signal: sinyal(batas),
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              contents: [{ parts: [{ text: `${opts.systemPrompt}\n\nPertanyaan/Permintaan Warga:\n${opts.userPrompt}` }] }],
              generationConfig: { temperature: temp },
            }),
          }
        );
        if (res.ok) {
          const json = await res.json();
          const text = json.candidates?.[0]?.content?.parts?.[0]?.text;
          if (text) return { text: text.trim(), modelUsed: `Google Gemini (${model})` };
        }
      } catch {}
    }
  }

  if (openaiKey) {
    try {
      const res = await fetch("https://api.openai.com/v1/chat/completions", {
        signal: sinyal(batas),
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${openaiKey}`,
        },
        body: JSON.stringify({
          model: "gpt-4o-mini",
          messages: [
            { role: "system", content: opts.systemPrompt },
            { role: "user", content: opts.userPrompt },
          ],
          temperature: temp,
        }),
      });
      if (res.ok) {
        const json = await res.json();
        const text = json.choices?.[0]?.message?.content;
        if (text) return { text: text.trim(), modelUsed: "OpenAI GPT-4o-mini" };
      }
    } catch {}
  }

  return null;
}
