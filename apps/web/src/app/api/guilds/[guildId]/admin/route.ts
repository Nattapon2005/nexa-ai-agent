import { NextResponse } from "next/server";
import { auth, memberGuilds, canManageGuild } from "@/lib/auth";
import { db } from "@nexa/database";
import { z } from "zod";
const snowflake = z.string().regex(/^\d{17,20}$/);
const schema = z.object({userId:snowflake,nickname:z.string().trim().max(32).optional()});
async function discord(path:string, init:RequestInit = {}) {
  const res = await fetch(`https://discord.com/api/v10${path}`,{...init,headers:{Authorization:`Bot ${process.env.DISCORD_TOKEN ?? process.env.DISCORD_BOT_TOKEN}`,"Content-Type":"application/json"},cache:"no-store",signal:AbortSignal.timeout(10000)});
  if (!res.ok) throw new Error(res.status === 403 ? "Bot needs permission to view members or manage nicknames. Check role hierarchy." : res.status === 429 ? "Discord rate limit reached. Try again shortly." : "Discord unavailable. Check that Nexa is in this server and member access is enabled.");
  return res.status === 204 ? null : res.json();
}
export async function GET(request:Request,{params}:{params:Promise<{guildId:string}>}) {
 const {guildId} = await params;
 if (!await canManageGuild(guildId)) return NextResponse.json({error:"Forbidden"},{status:403});
 const after = new URL(request.url).searchParams.get("after");
 if (after && !snowflake.safeParse(after).success) return NextResponse.json({error:"Invalid cursor"},{status:400});
 try {
  const since = new Date(); since.setUTCHours(0,0,0,0); since.setUTCDate(since.getUTCDate()-6);
  const [members,guild,history] = await Promise.all([
   discord(`/guilds/${guildId}/members?limit=100${after ? `&after=${after}` : ""}`),
   discord(`/guilds/${guildId}?with_counts=true`),
   db.musicHistory.findMany({where:{guildId,playedAt:{gte:since}},select:{playedAt:true}})
  ]);
  const activity = Array.from({length:7},(_,i)=>{const day = new Date(since);day.setUTCDate(day.getUTCDate()+i);return {date:day.toISOString().slice(0,10),count:0};});
  for (const item of history) {const day=activity.find(d=>d.date===item.playedAt.toISOString().slice(0,10));if(day) day.count++;}
  return NextResponse.json({total:guild.approximate_member_count ?? null,online:guild.approximate_presence_count ?? null,activity,members:members.map((m:{user:{id:string;username:string;global_name?:string;bot?:boolean};nick:string|null;joined_at:string})=>({id:m.user.id,name:m.user.global_name ?? m.user.username,nickname:m.nick,bot:!!m.user.bot,joinedAt:m.joined_at})),next:members.length===100 ? members[members.length-1].user.id : null});
 } catch(error) {return NextResponse.json({error:error instanceof Error?error.message:"Admin data unavailable"},{status:503});}
}
async function mutate(request:Request,guildId:string,remove:boolean) {
 if (!await canManageGuild(guildId)) return NextResponse.json({error:"Forbidden"},{status:403});
 const origin=request.headers.get("origin");
 if(origin && origin!==new URL(request.url).origin) return NextResponse.json({error:"Invalid origin"},{status:403});
 const parsed=schema.safeParse(await request.json().catch(()=>null));
 if(!parsed.success || (!remove && parsed.data.nickname===undefined)) return NextResponse.json({error:"Invalid member details"},{status:400});
 try {
  const {userId,nickname}=parsed.data;
  if(remove) {
   await db.$transaction([
    db.aIConversation.deleteMany({where:{guildId,userId}}),
    db.guildMember.deleteMany({where:{guildId,userId}})
   ]);
  } else {
   const session=await auth() as Awaited<ReturnType<typeof auth>> & {discordUserId?:string};
   const actorGuild=(await memberGuilds()).find(g=>g.id===guildId);
   if(!actorGuild || !session?.discordUserId) return NextResponse.json({error:"Forbidden"},{status:403});
   if(!actorGuild.owner) {
    const permissions=BigInt(actorGuild.permissions);
    if((permissions & 0x8n)===0n && (permissions & 0x8000000n)===0n) return NextResponse.json({error:"You need Manage Nicknames permission."},{status:403});
    const [actor,target,roles,guild]=await Promise.all([discord(`/guilds/${guildId}/members/${session.discordUserId}`),discord(`/guilds/${guildId}/members/${userId}`),discord(`/guilds/${guildId}/roles`),discord(`/guilds/${guildId}`)]);
    const highest=(ids:string[])=>Math.max(0,...roles.filter((r:{id:string;position:number})=>ids.includes(r.id)).map((r:{position:number})=>r.position));
    if(userId===guild.owner_id || (userId!==session.discordUserId && highest(actor.roles)<=highest(target.roles))) return NextResponse.json({error:"You can only edit members below your highest role."},{status:403});
   }
   await discord(`/guilds/${guildId}/members/${userId}`,{method:"PATCH",body:JSON.stringify({nick:nickname || null})});
  }
  return NextResponse.json({ok:true});
 } catch(error) {return NextResponse.json({error:error instanceof Error?error.message:"Update failed"},{status:503});}
}
export async function PATCH(request:Request,{params}:{params:Promise<{guildId:string}>}) {return mutate(request,(await params).guildId,false);}
export async function DELETE(request:Request,{params}:{params:Promise<{guildId:string}>}) {return mutate(request,(await params).guildId,true);}
