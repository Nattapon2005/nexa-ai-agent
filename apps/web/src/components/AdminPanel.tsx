"use client";
import { useCallback, useEffect, useState } from "react";
type Member={id:string;name:string;nickname:string|null;bot:boolean;joinedAt:string};
type Overview={members:Member[];total:number|null;online:number|null;activity:{date:string;count:number}[];next:string|null};
export default function AdminPanel({guildId,view="overview"}:{guildId:string;view?:"overview"|"users"|"activity"}) {
 const [data,setData]=useState<Overview|null>(null),[error,setError]=useState(""),[busy,setBusy]=useState(false),[filter,setFilter]=useState("");
 const [edit,setEdit]=useState<Member|null>(null),[nickname,setNickname]=useState(""),[remove,setRemove]=useState<Member|null>(null);
 const load=useCallback(async(after?:string,signal?:AbortSignal)=>{
  setBusy(true);setError("");
  try {const r=await fetch(`/api/guilds/${guildId}/admin${after?`?after=${after}`:""}`,{signal});const d=await r.json();if(!r.ok)throw Error(d.error);if(!signal?.aborted)setData(old=>({...d,members:after?[...(old?.members??[]),...d.members]:d.members}));}
  catch(e){if(!signal?.aborted)setError(e instanceof Error?e.message:"Could not load members");}
  finally{if(!signal?.aborted)setBusy(false);}
 },[guildId]);
 useEffect(()=>{const c=new AbortController();setData(null);void load(undefined,c.signal);return()=>c.abort();},[load]);
 async function save(method:"PATCH"|"DELETE",member:Member){
  setBusy(true);setError("");
  try{const r=await fetch(`/api/guilds/${guildId}/admin`,{method,headers:{"Content-Type":"application/json"},body:JSON.stringify({userId:member.id,nickname})});const d=await r.json();if(!r.ok)throw Error(d.error);setEdit(null);setRemove(null);if(method==="PATCH")setData(old=>old?{...old,members:old.members.map(m=>m.id===member.id?{...m,nickname}:m)}:old);else setError("Saved app profile and AI conversations in this server deleted.");}
  catch(e){setError(e instanceof Error?e.message:"Update failed");}finally{setBusy(false);}
 }
 const max=Math.max(1,...(data?.activity.map(d=>d.count)??[]));
 return <section className={"admin-panel admin-view-"+view}>
  <div className="section-head"><div><span className="section-kicker">SERVER ADMINISTRATION</span><h2>Your community, at a glance.</h2></div><button className="text-button" disabled={busy} onClick={()=>load()}>Refresh</button></div>
  {error&&<div role="status" className="notice">{error}</div>}
  {view!=="users"&&<><div className="stats"><div className="stat"><span>MEMBERS</span><strong>{data?.total??"--"}</strong><small>Discord server members</small></div><div className="stat"><span>ONLINE</span><strong>{data?.online??"--"}</strong><small>Approximate Discord presence</small></div><div className="stat"><span>TRACKS THIS WEEK</span><strong>{data?.activity.reduce((s,d)=>s+d.count,0)??"--"}</strong><small>Last 7 days (UTC)</small></div></div>
  <div className="analytics-card"><h3>Music activity</h3><p className="muted">Actual tracks played per day / UTC</p><div className="activity-chart" role="img" aria-label={data?.activity.map(d=>`${d.date}: ${d.count} tracks`).join(", ")??"Loading activity"}>{data?.activity.map(d=><div className="chart-column" key={d.date}><strong>{d.count}</strong><div className="chart-track"><span style={{height:`${d.count/max*100}%`}}/></div><small>{d.date.slice(5)}</small></div>)}</div></div>
  </>}
  {view==="users"&&<><div className="section-head"><h2>Server members</h2><input className="member-search" aria-label="Filter loaded members" placeholder="Filter loaded members..." value={filter} onChange={e=>setFilter(e.target.value)}/></div>
  <p className="muted">Edit Discord nicknames. Delete app data removes this server's saved profile and AI conversations; the Discord account and membership stay intact.</p>
  <div className="members-table"><table><thead><tr><th>Member</th><th>Joined</th><th>Actions</th></tr></thead><tbody>{data?.members.filter(m=>`${m.name} ${m.nickname??""} ${m.id}`.toLowerCase().includes(filter.toLowerCase())).map(m=><tr key={m.id}><td><strong>{m.nickname||m.name}</strong>{m.bot&&<span className="role-badge">BOT</span>}<small>{m.name} / {m.id}</small></td><td>{new Date(m.joinedAt).toLocaleDateString()}</td><td><button className="text-button" disabled={busy} onClick={()=>{setEdit(m);setNickname(m.nickname??"");}}>Edit</button><button className="danger-button" disabled={busy} onClick={()=>setRemove(m)}>Delete app data</button></td></tr>)}</tbody></table>{busy&&<p role="status" className="muted">Loading...</p>}{data&&!data.members.length&&<p className="muted">No members available.</p>}</div>
  {data?.next&&<button className="primary" disabled={busy} onClick={()=>load(data.next!)}>Load more members</button>}
  {(edit||remove)&&<div className="dialog-backdrop"><section className="member-dialog" role="dialog" aria-modal="true" aria-labelledby="member-dialog-title"><h2 id="member-dialog-title">{edit?`Edit ${edit.name}`:`Delete app data for ${remove?.name}?`}</h2>{edit?<label>Server nickname<input autoFocus maxLength={32} value={nickname} onChange={e=>setNickname(e.target.value)}/></label>:<p>This permanently deletes saved profile and AI conversations in this server. It does not kick the member or delete data in other servers.</p>}<div className="dialog-actions"><button className="text-button" disabled={busy} onClick={()=>{setEdit(null);setRemove(null);}}>Cancel</button><button className="primary" disabled={busy} onClick={()=>save(edit?"PATCH":"DELETE",(edit??remove)!)}>{busy?"Saving...":edit?"Save nickname":"Delete app data"}</button></div></section></div>}
 </>}
 </section>;
}
