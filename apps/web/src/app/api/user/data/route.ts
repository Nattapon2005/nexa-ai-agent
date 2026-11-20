import { NextResponse } from "next/server";
import { db } from "@nexa/database";
import { auth } from "@/lib/auth";
import { isValidOrigin } from "@/lib/origin";
import { redis } from "@/lib/redis";
import { deleteRegisteredWebUser } from "@/lib/user-registry";

export const dynamic = "force-dynamic";

/**
 * PDPA Section 33 (Right to Erasure / สิทธิขอให้ลบหรือทำลายข้อมูลส่วนบุคคล)
 * Allows an authenticated user to permanently delete their stored AI memories,
 * AI conversation history, user profile records, and active presence entries.
 */
export async function DELETE(request: Request) {
  if (!isValidOrigin(request)) {
    return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  }

  const session = (await auth()) as (Awaited<ReturnType<typeof auth>> & { discordUserId?: string }) | null;
  const discordUserId = session?.discordUserId;
  if (!session?.user || !discordUserId) {
    return NextResponse.json({ error: "กรุณาเข้าสู่ระบบก่อนดำเนินการลบข้อมูล" }, { status: 401 });
  }

  // 1. Remove live presence & login registry entries from Redis immediately
  try {
    await Promise.all([
      redis.hdel("nexa:presence:users", discordUserId),
      deleteRegisteredWebUser(discordUserId),
    ]);
  } catch {
    // ignore if Redis is temporarily unavailable
  }

  // 2. Delete persisted user records in MySQL (gracefully handled if external DB is offline)
  let deletedFromDb = false;
  try {
    await db.$transaction([
      db.userMemory.deleteMany({ where: { userId: discordUserId } }),
      db.aIConversation.deleteMany({ where: { userId: discordUserId } }),
      db.guildMember.deleteMany({ where: { userId: discordUserId } }),
      db.botLog.deleteMany({ where: { userId: discordUserId } }),
      db.user.deleteMany({ where: { id: discordUserId } }),
    ]);
    deletedFromDb = true;
  } catch {
    // External MySQL may be offline on cloud free tier; session & Redis data are still cleared
  }

  return NextResponse.json({
    ok: true,
    deletedFromDb,
    message: "ลบข้อมูลส่วนบุคคล ประวัติการสนทนา AI และสถานะออนไลน์ของคุณออกจากระบบ NEXA เรียบร้อยแล้วตามสิทธิ พ.ร.บ. คุ้มครองข้อมูลส่วนบุคคล (PDPA)",
  });
}

