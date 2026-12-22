import { useEffect, useState } from "react";
import Link from "next/link";
import type { Route } from "next";
import { Star } from "lucide-react";
import { accountRequest } from "@/lib/account-request";
import { converterTools } from "@/lib/tools/converterTools";
import { getSupabaseBrowserClient } from "@/lib/supabase";
import styles from "./account.module.css";

type ActivityData = {
  days:{date:string; count:number}[];
  jobs:{id:string; tool:string; format:string; status:string; expires_at:string;
    files:{id:string;file_name:string}[]}[];
};

export function Activity({ overview }: {overview:boolean}) {
  const [data,setData] = useState<ActivityData>();
  const [message,setMessage] = useState("");
  const [version,setVersion] = useState(0);
  useEffect(()=>{
    let current = true;
    setMessage("");
    accountRequest<ActivityData>("/api/account/activity").then(result=>{
      if (current) setData(result);
    }).catch(()=>{ if (current) setMessage("Could not load your activity. Please refresh."); });
    return ()=>{current=false;};
  },[version]);
  async function download(file:string) {
    try {
      const {url} = await accountRequest<{url:string}>("/api/account/activity?file="+encodeURIComponent(file));
      window.location.assign(url);
    } catch { setMessage("This file is no longer available. Refresh your activity."); }
  }
  const max = Math.max(1,...(data?.days.map(day=>day.count) ?? []));
  return <section className={styles.panel}>
    <div className={styles.row}><h2>{overview ? "Weekly usage" : "Conversion jobs"}</h2>
      <button onClick={()=>setVersion(v=>v+1)}>Refresh</button></div>
    {message && <p role="alert">{message}</p>}
    {!data && !message && <p role="status">Loading activity…</p>}
    {overview && data && <>
      <div className={styles.week}>{data.days.map(({date,count})=><div key={date} title={date}>
        <strong>{count}</strong>
        <svg width="100%" height={Math.max(2,Math.round(count/max*88))} aria-hidden="true">
          <rect width="100%" height="100%" rx="4" fill={count?"var(--primary)":"var(--border)"}/>
        </svg>
        <span>{new Date(date).toLocaleDateString(undefined,{weekday:"short",timeZone:"UTC"})}</span>
      </div>)}</div>
      <p>Signed-in conversions over the last seven days, in UTC. Developer API usage is counted separately.</p>
    </>}
    {!overview && data && <>
      <p>Latest 30 unexpired jobs. Results expire one hour after submission.</p>
      {!data.jobs.length && <p>No active jobs. <Link href="/batch">Start a batch</Link></p>}
      {data.jobs.map(job=><article key={job.id} className={styles.record}>
        <div className={styles.row}><strong>{job.tool} → {job.format?.toUpperCase()}</strong><span>{job.status}</span></div>
        <p>Expires {new Date(job.expires_at).toLocaleTimeString()}</p>
        {job.files.map(file=><button key={file.id} onClick={()=>download(file.id)}>Download {file.file_name}</button>)}
      </article>)}
    </>}
  </section>;
}

export function Favorites({ initial }: {initial:string[]}) {
  const [ids,setIds] = useState(initial);
  const [message,setMessage] = useState("");
  const [saving,setSaving] = useState(false);
  async function toggle(id:string) {
    const next = ids.includes(id) ? ids.filter(item=>item!==id) : [...ids,id];
    setSaving(true);
    try {
      const response = await getSupabaseBrowserClient()?.auth.updateUser({ data:{ favorite_tools:next } });
      if (!response || response.error) throw Error();
      setIds(next);
      setMessage("Favorites saved.");
    } catch { setMessage("Could not save favorites."); }
    finally { setSaving(false); }
  }
  return <section className={styles.panel}><h2>Favorite tools</h2>
    <div className={styles.shortcuts}>
      {converterTools.filter(tool=>ids.includes(tool.id)).map(tool=><Link key={tool.id} href={tool.route as Route}>{tool.name}</Link>)}
    </div>
    {!ids.length && <p>Choose your most used tools for quick access.</p>}
    <details><summary>Manage favorites</summary>
      {converterTools.map(tool=><button className={styles.favorite} key={tool.id} aria-pressed={ids.includes(tool.id)} disabled={saving} onClick={()=>toggle(tool.id)}>
        <Star size={16} fill={ids.includes(tool.id) ? "currentColor" : "none"}/>{tool.name}</button>)}
    </details><p role="status">{message}</p></section>;
}
