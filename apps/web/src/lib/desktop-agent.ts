import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import type { AIActionIntent } from "@nexa/ai";
import type { BrainProfileRecord } from "./brain-profile";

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

// Desktop automation and process spawning are permanently disabled for system security and user privacy.
export function openUrlOnDesktop(_rawUrl: string): boolean {
  return false;
}

export async function executeDesktopIntent(
  _intent: Extract<AIActionIntent, { type: "desktop" }>,
): Promise<{ ok: boolean; detail: string }> {
  return {
    ok: false,
    detail: "Desktop automation has been removed for user security and privacy.",
  };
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
  _timeframe: "today" | "yesterday" | "recent",
  _mode: "list" | "summarize",
  callerTitle = "บอส",
  _isOwner = true,
): Promise<string> {
  return `ระบบผู้ช่วย NEXA ได้ปิดฟังก์ชันการเข้าถึงกล่องจดหมายอีเมลเรียบร้อยแล้วค่ะ เพื่อความปลอดภัยและความเป็นส่วนตัวสูงสุดของ${callerTitle}`;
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

