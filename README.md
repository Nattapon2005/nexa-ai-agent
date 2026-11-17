# 🌌 NEXA — Autonomous Personal AI Agent & Multi-Guild Discord Companion

[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-blue.svg)](https://www.typescriptlang.org/)
[![Next.js](https://img.shields.io/badge/Next.js-16.x-black.svg)](https://nextjs.org/)
[![Discord.js](https://img.shields.io/badge/Discord.js-14.x-5865F2.svg)](https://discord.js.org/)
[![Docker](https://img.shields.io/badge/Docker-Ready-2496ED.svg)](https://www.docker.com/)
[![Prisma](https://img.shields.io/badge/Prisma-MySQL-2D3748.svg)](https://www.prisma.io/)
[![Redis](https://img.shields.io/badge/Redis-Pub%2FSub-DC382D.svg)](https://redis.io/)
[![Roadmap](https://img.shields.io/badge/AI%20Roadmap-Stages%201--5%20Completed-success.svg)](#️-สถานะการพัฒนาตาม-ai-roadmap)

**NEXA** คือระบบผู้ช่วยอัจฉริยะแบบบูรณาการ (Autonomous Personal AI Agent & Digital Secretary) ทำงานร่วมกับระบบบอทเพลงและคอมมูนิตี้ Discord ระดับองค์กร (Multi-Guild Music Bot) พร้อมเว็บแดชบอร์ดล้ำสมัยแบบเรียลไทม์ (Next.js 16 + Tailwind CSS) รองรับการสั่งงานด้วยเสียง ภาษาธรรมชาติ ควบคุมระบบคอมพิวเตอร์ Desktop และสถาปัตยกรรมความจำระยะยาว RAG ขั้นสูง

---

## 🌟 ฟีเจอร์เด่น (Key Features)

### 1. 🤖 Autonomous Personal AI Agent & Desktop Automation
- **เลขา AI ประจำตัว (Digital Secretary):** สนทนาภาษาไทยเป็นธรรมชาติ ตรวจสอบความพร้อมของระบบ แจ้งเตือน และคอยดูแลชีวิตประจำวัน
- **Desktop PC Automation:** สั่งเปิดโปรแกรมหรือเว็บไซต์ผ่านคำสั่งเสียงหรือแชท เช่น:
  - *"เปิด Google"*, *"เปิด VS Code"*, *"เปิด Gmail"*, *"เปิด YouTube"*
  - ตรวจสอบความปลอดภัยด้วย Zero-Trust Whitelist ป้องกันคำสั่งอันตราย
- **System Health Diagnostics:** ตรวจสอบความพร้อมของ MySQL, Redis, AI Provider และรายงานสถานะระบบแบบ 100%

### 2. 🎵 Multi-Guild High-Fidelity Music Engine & Web Dashboard
- **แยกคิวอิสระตามเซิร์ฟเวอร์ (Guild Isolated Queues):** บอทหนึ่งตัวสามารถให้บริการได้หลาย Discord Server พร้อมกันโดยคิวเพลงไม่ปนกัน
- **Live Voice Channel Selector:** ตรวจสอบและเลือกห้องเสียง (Voice Channel) จากหน้าเว็บ เพื่อส่งบอทเข้าไปเล่นเพลงในห้องที่ต้องการได้ทันที
- **Persistent Player View:** ข้อมูลเพลงปัจจุบันจะยังคงอยู่บนหน้าจอเมื่อกด Stop พร้อมให้เลือกเล่นต่อหรือสลับเพลงได้ตลอดเวลา
- **Real-Time Web Synchronisation:** เชื่อมโยงสถานะระหว่าง Discord Voice และ Web Dashboard ด้วย Redis Pub/Sub และ Server-Sent Events (SSE)

### 3. 🧠 Advanced Long-Term Memory (Roadmap Stage 2)
- **Semantic Fact Filtering:** กลั่นกรองเฉพาะข้อเท็จจริงสำคัญ (User Preferences, ข้อมูลงาน, บุคลิก) ก่อนบันทึกลงความจำ ไม่บันทึกคำทักทายทั่วไป
- **Temporal Memory & TTL:** รองรับระบบวันหมดอายุของความจำชั่วคราว เช่น นัดหมาย การแจ้งเตือน และภารกิจประจำวัน
- **Conflict Resolution:** ตรวจสอบและอัปเดตข้อมูลอัตโนมัติเมื่อผู้ใช้มีการเปลี่ยนความชอบหรือข้อมูลส่วนตัว

### 4. 📚 Knowledge Base & Semantic Document RAG (Roadmap Stage 3)
- **Document Chunking & Storage:** รองรับการจัดเก็บเอกสาร กฎระเบียบเซิร์ฟเวอร์ และคู่มือการทำงาน
- **Strict Anti-Hallucination:** กำหนด Similarity Threshold และปฏิเสธการมั่วข้อมูลอย่างเด็ดขาดหากค้นไม่พบในคลังความรู้
- **Citation Generation:** อ้างอิงแหล่งที่มาของเอกสารอย่างแม่นยำทุกครั้งที่มีการตอบคำถาม

### 5. 🛡️ Deep Web Research & Prompt Injection Defense (Roadmap Stage 4)
- **Multi-Query Web Synthesis:** สังเคราะห์และค้นหาข้อมูลเชิงลึกจากหลายมุมมองก่อนสรุปผล
- **Multi-Layer Defense:** ป้องกันการโจมตี Jailbreak, System Prompt Leakage และ Role Manipulation ทุกรูปแบบ

### 6. 📈 Feedback Learning & Automated Benchmark (Roadmap Stage 5)
- **Correction Memory:** จดจำเมื่อผู้ใช้แก้ไขหรือตักเตือน (เช่น "ไม่ใช่", "ต้องทำแบบนี้...") และปรับปรุงคำตอบในอนาคต
- **Automated Benchmark Suite:** ชุดทดสอบประเมินผล AI เชิงปริมาณ (Math, Logic, System Diagnostics, RAG Precision) ผ่านมาตรฐาน 100%

---

## 🏗️ โครงสร้างสถาปัตยกรรม (Monorepo Architecture)

```
project_bot_discord/
├── apps/
│   ├── web/               # Next.js 16 Web Dashboard, Discord OAuth & SSE API
│   └── bot/               # Discord.js 14 Bot, Voice Gateway & Audio Player
├── packages/
│   ├── ai/                # NEXA Brain: Memory, RAG, Web Research, Feedback & Benchmarks
│   ├── music/             # Multi-Guild Music Manager, Search & yt-dlp Integrations
│   ├── database/          # Prisma ORM & MySQL Schema Definitions
│   ├── shared/            # Shared Types, Contracts & State Definitions
│   └── voice/             # Speech-to-Text & Voice Control Processing
├── infrastructure/        # Docker Compose (MySQL 8.0, Redis 7.0)
└── scripts/               # Test suites, OAuth verification & CLI tools
```

---

## ⚡ เริ่มต้นใช้งานอย่างรวดเร็ว (Quick Start Guide)

### 1. ความต้องการของระบบ (Prerequisites)
- **Node.js:** v22.x ขึ้นไป และ npm v10.x
- **Docker Desktop:** สำหรับรัน MySQL และ Redis
- **FFmpeg:** ติดตั้งและเซ็ตใน System PATH
- **yt-dlp:** วาง `yt-dlp.exe` ไว้ในโฟลเดอร์ `.tools/` หรือระบุพาธใน `YT_DLP_PATH`

### 2. ติดตั้ง Dependencies และคัดลอกไฟล์ Environment

```powershell
# ติดตั้งแพ็กเกจทั้งหมดใน Monorepo
npm install

# สร้างไฟล์ .env.local จากตัวอย่าง
if (!(Test-Path -LiteralPath .env.local)) { Copy-Item -LiteralPath .env.example -Destination .env.local }
```

### 3. ตั้งค่าไฟล์ `.env.local`

กรอกค่าตัวแปรสำคัญใน `.env.local`:

| ตัวแปร | คำอธิบาย |
| --- | --- |
| `DISCORD_TOKEN` | Bot Token จาก Discord Developer Portal |
| `DISCORD_CLIENT_ID` | Application ID ของบอท |
| `DISCORD_CLIENT_SECRET` | OAuth2 Client Secret |
| `NEXTAUTH_SECRET` | คีย์สุ่มความปลอดภัยสำหรับ Auth Session |
| `NEXTAUTH_URL` | `http://localhost:3000` |
| `DATABASE_URL` | `mysql://nexa:nexa_dev_password@localhost:3306/nexa` |
| `REDIS_URL` | `redis://localhost:6379` |
| `WEB_BASE_URL` | `http://localhost:3000` |
| `AI_BASE_URL` | URL ของ AI Provider (เช่น OpenAI, OpenRouter หรือ Gemini) |
| `AI_API_KEY` | API Key สำหรับระบบ AI Assistant |
| `AI_MODEL` | ชื่อโมเดลที่ต้องการใช้งาน |

> **สร้าง Secret แบบสุ่ม:**
> ```powershell
> node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
> ```

### 4. เปิดฐานข้อมูลและ Sync Schema

```powershell
# 1. เปิด MySQL และ Redis ผ่าน Docker
docker compose -f infrastructure/docker-compose.yml up -d mysql redis

# 2. ตรวจสอบสถานะว่า healthy
docker compose -f infrastructure/docker-compose.yml ps

# 3. เตรียมฐานข้อมูล Prisma
node --env-file=.env.local node_modules/prisma/build/index.js generate --schema packages/database/prisma/schema.prisma
node --env-file=.env.local node_modules/prisma/build/index.js db push --schema packages/database/prisma/schema.prisma

# 4. ลงทะเบียน Slash Commands บน Discord
npm run commands
```

### 5. เปิดระบบ (Development Mode)

```powershell
npm run dev
```
เปิดบราวเซอร์ไปที่ [http://localhost:3000](http://localhost:3000) เพื่อเริ่มใช้งาน Web Dashboard

---

## 🎮 การสั่งงานและคำสั่ง (Commands & Usage)

### 💬 คำสั่งภาษาธรรมชาติของเลขา AI (NEXA Secretary)
สามารถพิมพ์คุยบนเว็บ หรือสั่งงานผ่านคำสั่งเสียง:
- *"สวัสดี มีอะไรให้ช่วยไหม"* — พูดคุยทั่วไปกับเลขา AI
- *"เช็กระบบให้หน่อย"* — รันการตรวจสอบความพร้อมของระบบทั้งหมด (MySQL, Redis, AI)
- *"เปิด Google"*, *"เปิด YouTube"*, *"เปิด VS Code"* — สั่งเปิดโปรแกรมบนเครื่อง Desktop อัตโนมัติ
- *"จำไว้ว่าผมชอบฟังเพลงแนว Jazz"* — บันทึกลง Memory Store อัตโนมัติ
- *"มีประชุมอะไรวันนี้บ้าง"* — ตรวจสอบบันทึกและตารางนัดหมาย

### 🎵 Discord Slash Commands
| คำสั่ง | คำอธิบาย |
| --- | --- |
| `/play <query>` | ค้นหาและเล่นเพลงจาก YouTube หรือวางลิงก์ |
| `/pause` / `/resume` | พักเพลง หรือเล่นเพลงต่อ |
| `/skip` / `/previous` | ข้ามไปเพลงถัดไป หรือย้อนกลับ |
| `/stop` | หยุดเล่นเพลง (สถานะเพลงยังคงแสดงบนหน้าเว็บ) |
| `/queue` | แสดงรายการคิวเพลงปัจจุบัน |
| `/join` / `/leave` | สั่งให้บอทเข้าหรือออกจากห้องเสียง |
| `/ai <question>` | ถามคำถามกับ NEXA AI ผ่าน Discord |
| `/status` | ตรวจสอบสถานะการเชื่อมต่อของบอท |

---

## 🧪 การทดสอบระบบ (Testing & Verification)

โปรเจกต์มีชุดทดสอบครอบคลุมทุกโมดูล AI และความปลอดภัย:

```powershell
# รันการทดสอบ Unit & Integration Test ทั้งหมด (22/22 passing)
npm test

# ตรวจสอบความถูกต้องของ Type ทั่วทั้งโปรเจกต์
npm run typecheck

# ตรวจสอบการตั้งค่า Discord OAuth
npm run verify:oauth
```

---

## 🗺️ สถานะการพัฒนาตาม AI Roadmap

ระบบได้รับการพัฒนาตามแนวทาง AI-Only Development Roadmap ดังนี้:

- [x] **Stage 1: System Baseline & Architecture** — Monorepo setup, Discord Gateway, Redis Pub/Sub, Web Dashboard
- [x] **Stage 2: Advanced Long-Term Memory** — Semantic Fact Filtering, Dynamic TTL, Conflict Handling
- [x] **Stage 3: Knowledge Base RAG** — In-Memory Vector Store, Strict Anti-Hallucination, Citation Tagging
- [x] **Stage 4: Deep Research & Security** — Multi-Query Search Synthesis, Prompt Injection Defense
- [x] **Stage 5: Feedback Learning & Benchmark** — Correction Storage, Autonomous Evaluation Suite

---

## 📜 ลิขสิทธิ์ (License)

This project is licensed under the MIT License — see the [LICENSE](LICENSE) file for details.
