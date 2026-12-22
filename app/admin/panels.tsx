import { useState } from "react";
import { ArrowRight, Search } from "lucide-react";
import styles from "./admin.module.css";

type Job = {
  id: string; tool: string | null; engine: string | null; status: string; attempt_count: number;
  worker_lease_expires_at: string | null; created_at: string; expires_at: string;
  cancelled: boolean; retryable: boolean;
};
export type Snapshot = {
  now: string; accounts: number; expired: number; history: number;
  queued: number; processing: number; jobs: Job[];
};

function state(job: Job) { return job.cancelled ? "cancelled" : job.status; }
const statuses = ["uploading", "queued", "processing", "finished", "failed", "cancelled"];

export function Activity({ stats }: { stats: Snapshot }) {
  const end = Date.parse(stats.now);
  const bins = Array.from({ length: 12 }, (_, i) => {
    const start = end - (12 - i) * 300000;
    const count = stats.jobs.filter(job => Date.parse(job.created_at) > start && Date.parse(job.created_at) <= start + 300000).length;
    return { start, count };
  });
  const max = Math.max(1, ...bins.map(bin => bin.count));
  const tools = new Map<string, number>();
  for (const job of stats.jobs) {
    const name = job.tool ?? "Unknown";
    tools.set(name, (tools.get(name) ?? 0) + 1);
  }
  return <section className={styles.panel}>
    <h2>Conversion activity</h2>
    <p>Based on the latest {stats.jobs.length} retained jobs, up to 100.</p>
    <div className={styles.charts}>
      <div>
        <h3>Jobs created in the last hour</h3>
        <div className={styles.bars}>{bins.map(({ start, count }) => {
          const label = new Date(start).toLocaleTimeString() + " · " + count + " jobs";
          return <div key={start} title={label} aria-label={label} role="img">
            <span>{count || ""}</span>
            <svg width="100%" height={Math.max(2, Math.round(count / max * 98))} aria-hidden="true">
              <rect width="100%" height="100%" rx="3" fill={count ? "currentColor" : "var(--border)"} />
            </svg>
          </div>;
        })}</div>
        <div className={styles.axis}><span>60 min ago</span><span>5 min intervals</span><span>Now</span></div>
      </div>
      <div>
        <h3>Jobs by tool</h3>
        {!tools.size && <p>No retained jobs yet.</p>}
        {[...tools].sort((a,b) => b[1]-a[1]).map(([tool, count]) =>
          <div className={styles.tool} key={tool}><span>{tool}</span>
            <progress aria-label={tool} max={stats.jobs.length} value={count} /><strong>{count}</strong>
          </div>)}
      </div>
    </div>
  </section>;
}

export function Workers({ stats }: { stats: Snapshot }) {
  const now = Date.parse(stats.now);
  return <section className={styles.panel}>
    <h2>Worker leases</h2>
    <p>Activity across the latest {stats.jobs.length} retained jobs. A lease shows a claimed job. Worker connectivity is unknown without a heartbeat.</p>
    {["sharp","ffmpeg","libreoffice"].map(engine => {
      const jobs = stats.jobs.filter(job => job.engine === engine && Date.parse(job.expires_at) > now);
      const processing = jobs.filter(job => job.status === "processing");
      const leased = processing.filter(job => job.worker_lease_expires_at);
      const late = leased.filter(job => Date.parse(job.worker_lease_expires_at!) <= now).length;
      const waiting = jobs.filter(job => job.status === "queued").length;
      return <div className={styles.row} key={engine}>
        <div><h3>{({sharp:"Sharp", ffmpeg:"FFmpeg", libreoffice:"LibreOffice"})[engine]}</h3>
          <p>{waiting} queued · {leased.length - late} active leases · {late} overdue · {processing.length-leased.length} unleased</p>
        </div>
        <span className={styles.badge} data-state={late ? "failed" : processing.length ? "processing" : "idle"}>
          {late ? "Overdue" : processing.length ? "Processing" : waiting ? "Waiting" : "No activity"}
        </span>
      </div>;
    })}
  </section>;
}

export function JobList({ stats, compact, busy, retry, expand }: {
  stats: Snapshot; compact: boolean; busy: boolean; retry: (id: string, action?: string) => void; expand: () => void;
}) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("");
  const [limit, setLimit] = useState(15);
  const jobs = stats.jobs.filter(job => (!filter || state(job) === filter) &&
    (job.id + " " + job.tool).toLowerCase().includes(query.trim().toLowerCase()));
  const visible = jobs.slice(0, compact ? 5 : limit);
  return <section className={styles.panel}>
    <div className={styles.top}>
      <h2>{compact ? "Recent jobs" : "Job activity"}</h2>
      {compact && <button className={styles.link} onClick={expand}>View all <ArrowRight size={15}/></button>}
    </div>
    {!compact && <>
      <p>Showing {visible.length} of {jobs.length} matches in the latest 100 retained jobs.</p>
      <div className={styles.filters}>
        <label><Search size={16}/><input aria-label="Search jobs" value={query} placeholder="Search job ID or tool" onChange={event => setQuery(event.target.value)} /></label>
        <select aria-label="Filter by status" value={filter} onChange={event => setFilter(event.target.value)}>
          <option value="">All statuses</option>
          {statuses.map(s => <option key={s} value={s}>{s}</option>)}
        </select>
      </div>
    </>}
    {!visible.length ? <p className={styles.empty}>{stats.jobs.length ? "No matching jobs." : "No jobs to display."}</p> :
      <table className={styles.table}>
        <thead><tr><th>Tool / job ID</th><th>Created</th><th>Status</th><th>Attempts</th><th>Lease ends</th><th>Action</th></tr></thead>
        <tbody>{visible.map(job => <tr key={job.id}>
          <td><strong>{job.tool ?? "Unknown"}</strong><details><summary>{job.id.slice(0,12)}</summary>{job.id}</details></td>
          <td data-label="Created">{new Date(job.created_at).toLocaleString()}</td>
          <td data-label="Status"><span className={styles.badge} data-state={state(job)}>{state(job)}</span></td>
          <td data-label="Attempts">{job.attempt_count}</td>
          <td data-label="Lease ends">{job.worker_lease_expires_at ? new Date(job.worker_lease_expires_at).toLocaleTimeString() : "—"}</td>
          <td data-label="Action">{job.retryable ?
            <button className={styles.link} disabled={busy} onClick={() => retry(job.id)}>Retry</button> :
            ["processing","queued"].includes(job.status) && Date.parse(job.expires_at) > Date.parse(stats.now) ?
              <button disabled={busy} className={styles.link} onClick={() => {
                if (confirm("Cancel this job? A running worker may finish processing, but the result will not be published.")) retry(job.id,"cancel");
              }}>Cancel</button> : "—"}</td>
        </tr>)}</tbody>
      </table>}
    {!compact && visible.length < jobs.length && <button className={styles.link} onClick={() => setLimit(limit + 15)}>Show more</button>}
  </section>;
}
