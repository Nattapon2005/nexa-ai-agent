import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { searchTracks } from "@nexa/music";
const cache = new Map<string,{expires:number;tracks:Awaited<ReturnType<typeof searchTracks>>}>();
const inFlight = new Map<string,Promise<Awaited<ReturnType<typeof searchTracks>>>>();
async function cachedSearch(query:string) {
 const key=query.trim();const hit=cache.get(key);
 if(hit && hit.expires>Date.now())return hit.tracks;
 const running=inFlight.get(key);if(running)return running;
 const job=searchTracks(key).then(tracks=>{if(cache.size>=100)cache.delete(cache.keys().next().value!);cache.set(key,{expires:Date.now()+60000,tracks});return tracks;}).finally(()=>inFlight.delete(key));
 inFlight.set(key,job);return job;
}
export async function GET(request: Request) {
  const query = new URL(request.url).searchParams.get("q") ?? "";
  if (query.length < 2 || query.length > 500) return NextResponse.json({tracks:[]});
  try { return NextResponse.json({tracks:await cachedSearch(query)}); }
  catch { return NextResponse.json({error:"Search unavailable"},{status:503}); }
}
