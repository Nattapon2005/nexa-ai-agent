import { NextResponse } from "next/server";
import { canAccessGuild } from "@/lib/auth";
import { redis } from "@/lib/redis";
import { emptyState } from "@nexa/shared";
export const dynamic = "force-dynamic";
export async function GET(_request: Request, {params}:{params:Promise<{guildId:string}>}) {
  const {guildId} = await params;
  if (!await canAccessGuild(guildId)) return NextResponse.json({error:"Forbidden"},{status:403});
  const raw = await redis.get(`nexa:state:${guildId}`);
  const base = emptyState(guildId);
  if (!raw) return NextResponse.json(base);
  try {
    const parsed = JSON.parse(raw);
    return NextResponse.json({
      ...base,
      ...parsed,
      upcoming: Array.isArray(parsed?.upcoming) ? parsed.upcoming : [],
      previous: Array.isArray(parsed?.previous) ? parsed.previous : [],
    });
  } catch {
    return NextResponse.json(base);
  }
}
