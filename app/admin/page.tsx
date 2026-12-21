"use client";

import { useEffect, useState } from "react";
import { SitePageShell } from "@/components/SitePageShell";
import { accountRequest } from "@/lib/account-request";

type Snapshot = {
  accounts: number; expired: number; history: number;
  jobs: { id: string; tool: string; status: string; attempt_count: number; worker_lease_expires_at: string | null; created_at: string }[];
};

export default function Admin() {
  const [stats, setStats] = useState<Snapshot>();
  const [message, setMessage] = useState("");
  async function refresh(id?: string) {
    try {
      if (id) await accountRequest("/api/admin?id=" + encodeURIComponent(id), "POST");
      setStats(await accountRequest<Snapshot>("/api/admin"));
      setMessage(id ? "Job requeued." : "");
    } catch (err) {
      setStats(undefined);
      setMessage(err instanceof Error ? err.message : "Could not load dashboard.");
    }
  }
  useEffect(() => { void refresh(); }, []);
  return <SitePageShell><section className="mx-auto max-w-5xl space-y-5 px-6 py-14">
    <h1 className="text-4xl font-semibold">Conversion operations</h1>
    <button className="button-secondary" onClick={() => refresh()}>Refresh</button>
    <p role="status">{message}</p>
    {stats && <>
      <p>{stats.accounts} accounts · {stats.expired} expired jobs · {stats.history} expired history entries</p>
      <p>Latest {stats.jobs.length} jobs · {stats.jobs.filter(job => job.status === "queued").length} waiting · {stats.jobs.filter(job => job.status === "failed").length} failed</p>
      <div className="overflow-auto"><table className="w-full text-left [&_td]:py-3 [&_tr]:border-b">
        <thead><tr><th>Created</th><th>Tool</th><th>Status</th><th>Attempts</th><th>Lease ends</th><th>Action</th></tr></thead>
        <tbody>{stats.jobs.map(job => <tr key={job.id}>
          <td>{new Date(job.created_at).toLocaleString()}<br/><small>{job.id.slice(0,12)}</small></td>
          <td>{job.tool}</td><td>{job.status}</td><td>{job.attempt_count}</td>
          <td>{job.worker_lease_expires_at ? new Date(job.worker_lease_expires_at).toLocaleTimeString() : "—"}</td>
          <td>{job.status === "failed" && job.attempt_count < 3 && <button className="underline" onClick={() => refresh(job.id)}>Retry</button>}</td>
        </tr>)}</tbody>
      </table></div>
    </>}
  </section></SitePageShell>;
}
