import { NextResponse } from "next/server";
import { auth, memberGuilds, isGuildAdmin } from "@/lib/auth";
export async function GET() {
  if (!await auth()) return NextResponse.json({error:"Unauthorized"},{status:401});
  return NextResponse.json({guilds:(await memberGuilds()).map(g => ({id:g.id,name:g.name,icon:g.icon,isAdmin:isGuildAdmin(g)}))});
}
