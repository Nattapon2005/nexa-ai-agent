import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import type { AIActionIntent } from "@nexa/ai";
import type { BrainProfileRecord } from "../app/api/ai/brain/route";

export function resolveWorkspaceRoot(): string {
  const defaultPath = "d:\\All_BOT\\project_bot_discord";
  if (fs.existsSync(defaultPath)) {
    return defaultPath;
  }
  const cwd = process.cwd();
  const parent2 = path.resolve(cwd, "../..");
  if (fs.existsSync(path.join(parent2, "package.json"))) {
    return parent2;
  }
  return cwd;
}

export function openUrlOnDesktop(rawUrl: string): boolean {
  try {
    const clean = rawUrl.trim();
    // Disallow control characters, newlines, null bytes, and shell escapes
    if (/[\r\n\0\t\x00-\x1f"'<>]/.test(clean)) {
      return false;
    }
    const parsed = new URL(clean);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return false;
    }

    if (process.platform === "win32") {
      // Open default browser directly through Windows ShellExecute without passing through cmd.exe
      const child = spawn("rundll32.exe", ["url.dll,FileProtocolHandler", parsed.href], {
        detached: true,
        stdio: "ignore",
        windowsHide: true,
      });
      child.unref();
      return true;
    }
  } catch {}
  return false;
}

export async function executeDesktopIntent(
  intent: Extract<AIActionIntent, { type: "desktop" }>,
): Promise<{ ok: boolean; detail: string }> {
  const rootDir = resolveWorkspaceRoot();

  if (intent.action === "open_url") {
    const ok = openUrlOnDesktop(intent.url);
    return {
      ok,
      detail: ok ? `Opened ${intent.targetName} (${intent.url})` : `Queued ${intent.targetName}`,
    };
  }

  if (intent.action === "open_vscode") {
    const targetDir = intent.projectPath && fs.existsSync(intent.projectPath) ? intent.projectPath : rootDir;
    try {
      const child = spawn("cmd.exe", ["/c", "code", targetDir], {
        detached: true,
        stdio: "ignore",
        windowsHide: true,
      });
      child.unref();
      return { ok: true, detail: `Launched VS Code at ${targetDir}` };
    } catch {
      return { ok: false, detail: `Failed to launch VS Code at ${targetDir}` };
    }
  }

  if (intent.action === "open_app") {
    try {
      if (intent.appId === "explorer") {
        const child = spawn("explorer.exe", [rootDir], {
          detached: true,
          stdio: "ignore",
        });
        child.unref();
      } else if (intent.appId === "terminal") {
        const child = spawn(
          "cmd.exe",
          ["/c", "start", "powershell.exe", "-NoExit", "-Command", `Set-Location '${rootDir}'`],
          {
            detached: true,
            stdio: "ignore",
            windowsHide: true,
          },
        );
        child.unref();
      } else if (intent.appId === "calculator") {
        const child = spawn("calc.exe", [], { detached: true, stdio: "ignore" });
        child.unref();
      } else if (intent.appId === "notepad") {
        const child = spawn("notepad.exe", [], { detached: true, stdio: "ignore" });
        child.unref();
      } else if (intent.appId === "taskmgr") {
        const child = spawn("taskmgr.exe", [], { detached: true, stdio: "ignore" });
        child.unref();
      } else if (intent.appId === "settings") {
        const child = spawn("cmd.exe", ["/c", "start", "ms-settings:"], {
          detached: true,
          stdio: "ignore",
          windowsHide: true,
        });
        child.unref();
      }
      return { ok: true, detail: `Launched ${intent.appName}` };
    } catch {
      return { ok: false, detail: `Failed to launch ${intent.appName}` };
    }
  }

  return { ok: false, detail: "Unknown desktop action" };
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

export async function checkAndSummarizeEmails(
  timeframe: "today" | "yesterday" | "recent",
  mode: "list" | "summarize",
  callerTitle = "บอส",
  isOwner = true,
): Promise<string> {
  const gmailUser = process.env.GMAIL_USER?.trim();
  const gmailAppPassword = process.env.GMAIL_APP_PASSWORD?.trim();

  // 1. If Gmail Atom Feed credentials are configured, fetch live unread emails directly
  if (gmailUser && gmailAppPassword) {
    try {
      const authHeader = Buffer.from(`${gmailUser}:${gmailAppPassword}`).toString("base64");
      const res = await fetch("https://mail.google.com/mail/feed/atom", {
        headers: { Authorization: `Basic ${authHeader}` },
        signal: AbortSignal.timeout(4500),
      });
      if (res.ok) {
        const xml = await res.text();
        const fullCountMatch = xml.match(/<fullcount>(\d+)<\/fullcount>/i);
        const unreadCount = fullCountMatch ? Number(fullCountMatch[1]) : 0;
        const entries = Array.from(
          xml.matchAll(
            /<entry>[\s\S]*?<title>([\s\S]*?)<\/title>[\s\S]*?<summary>([\s\S]*?)<\/summary>[\s\S]*?<author>[\s\S]*?<name>([\s\S]*?)<\/name>[\s\S]*?<\/author>[\s\S]*?<\/entry>/gi,
          ),
        ).slice(0, 3);

        if (entries.length === 0) {
          return `ตรวจสอบกล่องจดหมาย Gmail ของ${callerTitle}แล้ว ตอนนี้ไม่มีอีเมลใหม่ที่ยังไม่ได้อ่านค่ะ`;
        }

        const summaries = entries.map((e, idx) => {
          const title = decodeXmlEntities(e[1] ?? "ไม่มีหัวข้อ").trim();
          const snippet = decodeXmlEntities(e[2] ?? "").trim().slice(0, 90);
          const sender = decodeXmlEntities(e[3] ?? "ผู้ส่งไม่ระบุ").trim();
          return mode === "summarize"
            ? `ฉบับที่ ${idx + 1} จาก ${sender} เรื่อง "${title}" สรุปเนื้อหาคือ ${snippet}`
            : `ฉบับที่ ${idx + 1} จาก ${sender} หัวข้อ "${title}"`;
        });

        return `ตรวจสอบ Gmail พบอีเมลยังไม่ได้อ่าน ${unreadCount} ฉบับค่ะ${callerTitle}: ${summaries.join(" · ")} ค่ะ`;
      }
    } catch {}
  }

  // 2. Open Gmail directly on the Boss's desktop filtered to the exact timeframe
  if (isOwner) {
    const targetGmailUrl =
      timeframe === "yesterday"
        ? "https://mail.google.com/mail/u/0/#search/newer_than:2d"
        : "https://mail.google.com/mail/u/0/#inbox";
    openUrlOnDesktop(targetGmailUrl);
  }

  if (timeframe === "yesterday") {
    return `เน็กซ่าเปิดหน้ากล่องจดหมาย Gmail คัดกรองอีเมลของเมื่อวานขึ้นมาบนหน้าจอให้${callerTitle}เรียบร้อยแล้วค่ะ หาก${callerTitle}ต้องการให้เน็กซ่าอ่านเนื้อหาอีเมลอัตโนมัติในครั้งถัดไป สามารถใส่ GMAIL_USER และ GMAIL_APP_PASSWORD ในไฟล์ .env.local ได้เลยนะคะ`;
  }

  return `เน็กซ่าเปิดหน้า Inbox ของ Gmail วันนี้ขึ้นมาบนหน้าจอคอมพิวเตอร์ให้${callerTitle}ตรวจสอบเรียบร้อยแล้วค่ะ หากต้องการเชื่อมต่อให้อ่านสรุปข้อความในเมลโดยตรง สามารถตั้งค่า GMAIL_APP_PASSWORD ในระบบเพิ่มเติมได้เลยนะคะ`;
}

export function buildDailyAgendaSummary(
  callerTitle: string,
  profile: BrainProfileRecord,
  contextStr = "",
): string {
  const notes = Array.isArray(profile.notes)
    ? (profile.notes as Array<{ text?: string; createdAt?: string }>)
    : [];
  const facts = Array.isArray(profile.facts) ? profile.facts : [];

  const timeStr = new Intl.DateTimeFormat("th-TH", {
    timeZone: "Asia/Bangkok",
    dateStyle: "long",
    timeStyle: "short",
  }).format(new Date());

  const hasActiveTimers =
    contextStr.includes("Active timers:") && !contextStr.includes("Active timers: None");

  if (notes.length === 0) {
    return `ตรวจสอบตารางงานประจำวันที่ ${timeStr} ค่ะ${callerTitle} วันนี้ยังไม่มีรายการงานด่วนหรือโน้ตที่ค้างอยู่ในฐานข้อมูลค่ะ ${hasActiveTimers ? "แต่มีรายการตั้งเวลาแจ้งเตือนที่กำลังนับถอยหลังอยู่ค่ะ" : `หาก${callerTitle}มีเรื่องสำคัญที่ต้องจัดการ สามารถพูดว่า จดงานว่า ตามด้วยสิ่งที่ต้องทำได้เลยนะคะ`}`;
  }

  const topNotes = notes
    .slice(0, 5)
    .map((n, idx) => `เรื่องที่ ${idx + 1} ${n.text ?? ""}`)
    .join(" · ");

  const extraFact = facts.length > 0 ? ` และข้อมูลสำคัญที่บันทึกไว้คือ ${facts[0]}` : "";

  return `สรุปสิ่งที่${callerTitle}ต้องจัดการในวันนี้ มีทั้งหมด ${notes.length} รายการค่ะ ได้แก่ ${topNotes}${extraFact} ขอให้วันนี้เป็นวันที่ราบรื่นนะคะ${callerTitle}`;
}

