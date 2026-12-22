"use client";

import Link from "next/link";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ChartNoAxesCombined, Clock3, History, Database, Layers, LockKeyhole, RefreshCw, Server, Users } from "lucide-react";
import { SitePageShell } from "@/components/SitePageShell";
import { ThemeToggle } from "@/components/ThemeToggle";
import { accountRequest } from "@/lib/account-request";
import { getSupabaseBrowserClient } from "@/lib/supabase";
import { JobList, Activity, Workers, type Snapshot } from "./panels";
import { Management } from "./management";
import styles from "./admin.module.css";

const views = [
  ["Overview", ChartNoAxesCombined], ["Jobs", Layers], ["Workers", Server], ["Retention", Database],
  ["Accounts", Users], ["Audit log", History],
] as const;
type View = typeof views[number][0];

export default function AdminPage() {
  const [identity, setIdentity] = useState<string | null>();
  useEffect(() => {
    const client = getSupabaseBrowserClient();
    if (!client) { setIdentity(null); return; }
    const { data } = client.auth.onAuthStateChange((_, session) => setIdentity(session?.user.id ?? null));
    return () => data.subscription.unsubscribe();
  }, []);

  if (identity === undefined) return <p className={styles.loading} role="status">Checking access…</p>;
  if (!identity) return <Access message="Log in with an administrator account to view conversion activity." />;
  return <Dashboard key={identity} />;
}

function Access({ message, retry }: { message: string; retry?: () => void }) {
  return <SitePageShell>
    <section className={styles.gate}>
      <LockKeyhole size={32} />
      <h1>Administrator access</h1>
      <p role="status">{message}</p>
      {retry && <button className="button-secondary" onClick={retry}>Check again</button>}
      <Link href="/" className="underline">Return to Convertiva</Link>
    </section>
  </SitePageShell>;
}

function Dashboard() {
  const [view, setView] = useState<View>("Overview");
  const [stats, setStats] = useState<Snapshot>();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(true);
  const lock = useRef(false);

  async function refresh(id?: string, action = "retry") {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    let notice = "";
    try {
      if (id) {
        try {
          await accountRequest("/api/admin?action=" + action + "&id=" + encodeURIComponent(id), "POST");
          notice = action === "retry" ? "Job returned to the queue." : "Job cancelled.";
        } catch { notice = "Could not update this job. Check its current status."; }
      }
      setStats(await accountRequest<Snapshot>("/api/admin"));
      setMessage(notice);
    } catch (error) {
      setStats(undefined);
      setMessage(error instanceof Error ? error.message : "Could not load operations.");
    } finally {
      setBusy(false);
      lock.current = false;
    }
  }
  useEffect(() => { void refresh(); }, []);
  if (!stats) return busy ? <p role="status" className={styles.loading}>Loading operations…</p>
    : <Access message={message} retry={() => refresh()} />;

  const metrics = [
    ["Accounts", stats.accounts, Users], ["Queued", stats.queued, Clock3],
    ["Processing", stats.processing, Server], ["Awaiting cleanup", stats.expired + stats.history, Database],
  ] as const;
  return <div className={styles.shell}>
    <aside className={styles.sidebar}>
      <Link href="/" className={styles.brand}><Image src="/brand/logo.png" width={37} height={37} alt="" />Convertiva</Link>
      <p>Administration</p>
      <nav aria-label="Admin sections">
        {views.map(([label, Icon]) => <button key={label} aria-current={view === label ? "page" : undefined}
          onClick={() => { setView(label); setMessage(""); }}><Icon size={18} />{label}</button>)}
      </nav>
      <Link href="/" className={styles.back}><ArrowLeft size={17} />Back to site</Link>
    </aside>
    <main className={styles.main}>
      <div className={styles.top}>
        <div><h1>{view}</h1><p>Updated {new Date(stats.now).toLocaleTimeString()}</p></div>
        <div className={styles.controls}>
          <ThemeToggle />
          <button className={styles.refresh} onClick={() => refresh()} disabled={busy}>
            <RefreshCw size={16} />{busy ? "Updating" : "Refresh"}
          </button>
        </div>
      </div>
      {message && <p role="status">{message}</p>}
      {view === "Overview" && <>
        <div className={styles.metrics}>{metrics.map(([label, value, Icon]) =>
          <article key={label}><div><Icon size={17} />{label}</div><strong>{value?.toLocaleString() ?? "—"}</strong></article>
        )}</div>
        <Activity stats={stats} />
      </>}
      {(view === "Overview" || view === "Jobs") &&
        <JobList key={view} stats={stats} compact={view === "Overview"} busy={busy} retry={refresh} expand={() => setView("Jobs")} />}
      {(view === "Accounts" || view === "Audit log") &&
        <Management key={view} audit={view === "Audit log"} refresh={stats.now} />}
      {view === "Workers" && <Workers stats={stats} />}
      {view === "Retention" && <section className={styles.panel}>
        <h2>Expired records awaiting cleanup</h2>
        <div className={styles.row}><span>Conversion jobs · 1 hour</span><strong>{stats.expired}</strong></div>
        <div className={styles.row}><span>Saved images · 24 hours</span><strong>{stats.history}</strong></div>
        <p>The scheduled cleanup runs at 03:00 UTC. Each run handles up to 100 jobs and 500 image history entries. These counts track database records, not storage objects.</p>
      </section>}
    </main>
  </div>;
}
