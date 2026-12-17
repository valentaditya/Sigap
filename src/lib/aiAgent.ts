// Shared multi-provider AI Agent helper (Google Gemini primary -> OpenAI gpt-4o-mini fallback)

const GEMINI_MODELS = [
  "gemini-flash-latest",
  "gemini-3.5-flash",
  "gemini-flash-lite-latest",
  "gemini-3.1-flash-lite",
];

// Batas waktu: tiap percobaan maksimal 8 detik dan seluruh panggilan
// maksimal 15 detik, agar fitur AI tidak membuat pengguna menunggu tanpa akhir.
const BATAS_PANGGILAN_MS = 15_000;
const BATAS_PERCOBAAN_MS = 8_000;
const habis = (batas: number) => Date.now() > batas - 500;
const sinyal = (batas: number) =>
  AbortSignal.timeout(Math.max(500, Math.min(BATAS_PERCOBAAN_MS, batas - Date.now())));

function extractBase64(input: string): { mimeType: string; data: string } | null {
  const m = input.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (m) return { mimeType: m[1], data: m[2] };
  return null;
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
    for (const img of opts.images || []) {
      const parsed = extractBase64(img);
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
      for (const img of opts.images || []) {
        if (img.startsWith("data:") || img.startsWith("http")) {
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
