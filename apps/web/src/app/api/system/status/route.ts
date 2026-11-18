import { NextResponse } from "next/server";
import { redis } from "@/lib/redis";
import { db } from "@nexa/database";
import { getYtCookiesPath } from "@nexa/music";

export const dynamic = "force-dynamic";

export async function GET() {
  const checks: Array<{
    id: string;
    name: string;
    status: "operational" | "degraded" | "issue";
    detail: string;
  }> = [];

  // 1. Redis Pub/Sub & Real-Time Sync
  try {
    const pong = await Promise.race([
      redis.ping(),
      new Promise<string>((_, rej) => setTimeout(() => rej(new Error("timeout")), 1500)),
    ]);
    checks.push({
      id: "redis",
      name: "Redis Real-Time Sync & Volume Control",
      status: pong === "PONG" ? "operational" : "degraded",
      detail: pong === "PONG" ? "เชื่อมต่อพร้อมใช้งาน ซิงค์ปุ่มควบคุมและระดับเสียงแบบเรียลไทม์ทั้งเซิร์ฟเวอร์" : "ตอบสนองช้ากว่าปกติ",
    });
  } catch {
    checks.push({
      id: "redis",
      name: "Redis Real-Time Sync & Volume Control",
      status: "issue",
      detail: "ไม่สามารถเชื่อมต่อ Redis ได้ในขณะนี้ คำสั่งควบคุมอาจดีเลย์",
    });
  }

  // 2. Database (MySQL / Prisma)
  try {
    await Promise.race([
      db.$queryRawUnsafe("SELECT 1"),
      new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), 1500)),
    ]);
    checks.push({
      id: "database",
      name: "MySQL Database & History",
      status: "operational",
      detail: "เชื่อมต่อฐานข้อมูล MySQL สำเร็จ บันทึกประวัติและข้อมูล AI Brain ได้ปกติ",
    });
  } catch {
    checks.push({
      id: "database",
      name: "MySQL Database & History",
      status: "degraded",
      detail: "ยังไม่ได้เชื่อมต่อ Cloud MySQL (ระบบใช้หน่วยความจำชั่วคราวแทน ประวัติอาจรีเซ็ตเมื่อรีสตาร์ต)",
    });
  }

  // 3. YouTube Direct Audio Engine
  const cookiePath = getYtCookiesPath();
  const hasYtCookies = Boolean(cookiePath);
  checks.push({
    id: "audio",
    name: "Discord High-Fidelity Audio Engine (48kHz Opus)",
    status: hasYtCookies ? "operational" : "degraded",
    detail: hasYtCookies
      ? `เชื่อมต่อ YouTube Cookies (${cookiePath?.includes("secrets") ? "Render Secret File" : "YT_COOKIES"}) + FFmpeg OggOpus ดึงเสียงตรงจากลิงก์ YouTube 100%`
      : "กำลังทำงานในโหมดสำรอง (ยังไม่ได้ตั้งค่า YouTube Cookies อาจทำให้บางลิงก์ YouTube ดึงเวอร์ชันสำรองแทน)",
  });

  // 4. AI Assistant Brain
  const hasAiKey = Boolean(process.env.AI_API_KEY?.trim());
  checks.push({
    id: "ai",
    name: "NEXA AI Assistant & Voice Commands",
    status: "operational",
    detail: hasAiKey
      ? `เชื่อมต่อโมเดล ${process.env.AI_MODEL || "LLM"} พร้อมระบบ RAG และคำสั่งเสียงเต็มรูปแบบ`
      : "ทำงานด้วยระบบสั่งการอัจฉริยะภายในเครื่อง (ตั้งค่า AI_API_KEY เพิ่มเติมเพื่อเปิดใช้งาน LLM เต็มรูปแบบ)",
  });

  return NextResponse.json({
    updatedAt: new Date().toISOString(),
    overall: checks.some(c => c.status === "issue")
      ? "issue"
      : checks.some(c => c.status === "degraded")
        ? "degraded"
        : "operational",
    checks,
    capabilities: [
      {
        title: "J.A.R.V.I.S. Discord AI Butler & สนทนาอัจฉริยะ",
        desc: "พูดคุยใน Discord เหมือน ChatGPT (@แท็กบอท, Reply ข้อความ หรือใช้ /jarvis, /ai) เช็ควันเวลา ข้อมูลสด และสั่งงานครบวงจร",
      },
      {
        title: "ระบบรับยศอัตโนมัติ & ดูแลสมาชิก (/role & /jarvis)",
        desc: "สมาชิกกดปุ่มรับยศ DJ / Music Lover ใน Discord หรือสั่งด้วยคำพูด พร้อมระบบซ่อมแซมเสียงอัตโนมัติ (Auto-Heal)",
      },
      {
        title: "เช็คคนออนไลน์และกำลังใช้งานเว็บแบบ Real-Time",
        desc: "แสดงรายชื่อผู้ที่กำลังเปิดใช้งานหน้าเว็บและควบคุมบอทสดๆ ทั้งบนหน้า Dashboard และผ่านคำสั่ง /online ใน Discord",
      },
      {
        title: "ควบคุมเพลง Multi-Server & ปรับเสียง Real-Time",
        desc: "สตรีมเพลงจาก YouTube ตรง 100% ปรับลด-เพิ่มเสียงซิงค์ตรงกันทั้งเซิร์ฟเวอร์ทันที พร้อมสั่งงานด้วยเสียง",
      },
    ],
    inDevelopment: [
      {
        title: "บันทึกเพลย์ลิสต์ส่วนตัวถาวรบน Cloud Database",
        progress: "กำลังพัฒนา (75%)",
      },
      {
        title: "เชื่อมต่อ Spotify Direct Audio Sync",
        progress: "กำลังวางโครงสร้าง (40%)",
      },
      {
        title: "ระบบ AI Summary รายงานสรุปกิจกรรมห้อง Discord รายวัน",
        progress: "กำลังทดสอบ (60%)",
      },
    ],
  });
}

