import { existsSync, mkdirSync, chmodSync, createWriteStream } from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

async function main() {
  if (process.platform !== "linux") {
    return;
  }

  const toolsDir = path.resolve(process.cwd(), ".tools");
  const target = path.join(toolsDir, "yt-dlp");

  if (existsSync(target)) {
    return;
  }

  try {
    mkdirSync(toolsDir, { recursive: true });
    console.log("[ensure-ytdlp] Downloading Linux yt-dlp binary for cloud deployment...");
    const res = await fetch("https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_linux");
    if (!res.ok || !res.body) {
      throw new Error(`HTTP ${res.status}`);
    }
    await pipeline(Readable.fromWeb(res.body), createWriteStream(target));
    chmodSync(target, 0o755);
    console.log("[ensure-ytdlp] Successfully installed .tools/yt-dlp");
  } catch (err) {
    console.warn("[ensure-ytdlp] Could not download yt-dlp binary (fallback search will still work):", err instanceof Error ? err.message : err);
  }
}

void main();

