import { NextResponse } from "next/server";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

function splitTextChunks(text: string, maxLen = 170): string[] {
  const cleaned = text.replace(/\s+/g, " ").trim();
  if (!cleaned) return [];
  if (cleaned.length <= maxLen) return [cleaned];

  const chunks: string[] = [];
  let remaining = cleaned;
  while (remaining.length > maxLen) {
    let splitIdx = remaining.lastIndexOf(" ", maxLen);
    if (splitIdx < maxLen * 0.4) {
      splitIdx = maxLen;
    }
    chunks.push(remaining.slice(0, splitIdx).trim());
    remaining = remaining.slice(splitIdx).trim();
  }
  if (remaining) chunks.push(remaining);
  return chunks;
}

export async function GET(request: Request) {
  const clientIp = getClientIp(request);
  const rateLimit = await checkRateLimit(clientIp, {
    limit: 45,
    windowSec: 60,
    prefix: "tts",
  });
  if (!rateLimit.success) {
    return NextResponse.json(
      { error: "Too Many Requests", message: "TTS rate limit exceeded." },
      { status: 429, headers: { "Retry-After": String(rateLimit.resetSec) } },
    );
  }

  const { searchParams } = new URL(request.url);
  const rawText = (searchParams.get("text") ?? "").trim().slice(0, 600);
  if (!rawText) {
    return NextResponse.json({ error: "Missing text" }, { status: 400 });
  }

  const isThai = /[\u0E00-\u0E7F]/.test(rawText);
  const lang = searchParams.get("lang") ?? (isThai ? "th" : "en");
  const chunks = splitTextChunks(rawText);

  try {
    const buffers = await Promise.all(
      chunks.map(async chunk => {
        const url = `https://translate.googleapis.com/translate_tts?ie=UTF-8&client=gtx&tl=${encodeURIComponent(lang)}&q=${encodeURIComponent(chunk)}`;
        const res = await fetch(url, {
          headers: {
            "User-Agent":
              "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
          },
          signal: AbortSignal.timeout(8000),
        });
        if (!res.ok) throw new Error(`TTS upstream ${res.status}`);
        return Buffer.from(await res.arrayBuffer());
      }),
    );

    const combined = Buffer.concat(buffers);
    return new Response(combined, {
      status: 200,
      headers: {
        "Content-Type": "audio/mpeg",
        "Cache-Control": "public, max-age=3600",
      },
    });
  } catch {
    return NextResponse.json({ error: "TTS unavailable" }, { status: 502 });
  }
}

