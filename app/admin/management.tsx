import { useEffect, useState } from "react";
import { Search } from "lucide-react";
import { accountRequest } from "@/lib/account-request";
import styles from "./admin.module.css";

type Account = {
  id: string; email?: string; created_at: string; protected: boolean;
  held: boolean; used: number; testPlan: boolean;
  keys: { id: string; name: string; key_prefix: string }[];
};
type Entry = { id: string; actor_id: string; target: string; action: string; created_at: string };
type Page = { more: boolean; accounts?: Account[]; events?: Entry[] };
const actions = {
  hold: "Pause conversions and API access for",
  resume: "Restore conversions and API access for",
  revoke: "Permanently revoke key",
};

export function Management({ audit, refresh }: { audit: boolean; refresh: string }) {
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<Page>();
  const [revision, setRevision] = useState(0);
  const [filter, setFilter] = useState("");
  const [notice, setNotice] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(false);
  useEffect(() => {
    let current = true;
    setResult(undefined);
    setError(false);
    const section = audit ? "audit" : "accounts";
    accountRequest<Page>("/api/admin?section=" + section + "&page=" + page)
      .then(data => { if (current) setResult(data); })
      .catch(() => { if (current) setError(true); });
    return () => { current = false; };
  }, [audit, page, refresh, revision]);

  async function manage(action: keyof typeof actions, target: string, name: string) {
    if (!confirm(actions[action] + " " + name + "?")) return;
    setPending(true);
    try {
      await accountRequest("/api/admin?action=" + action + "&id=" + encodeURIComponent(target), "POST");
      setNotice(action === "revoke" ? "Key revoked." : "Account updated.");
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Could not perform this action.");
    } finally {
      setPending(false);
      setRevision(n => n+1);
    }
  }

  const accounts = result?.accounts?.filter(row =>
    [row.email, row.id].some(value => value?.toLowerCase().includes(filter.trim().toLowerCase())));
  return <section className={styles.panel}>
    <h2>{audit ? "Administrative actions" : "Account access"}</h2>
    <p>{audit ? "Successful changes, newest first. Actor and target IDs identify the affected records." :
      "A hold blocks new signed-in image and media conversions and API access. Sign-in and guest tools remain available."}</p>
    <div className={styles.filters}>
      {!audit && <label><Search size={16}/><input aria-label="Find account on this page" placeholder="Filter page by email or ID"
        value={filter} onChange={e => setFilter(e.target.value)}/></label>}
      <button className={styles.link} disabled={pending || page === 1} onClick={() => setPage(page-1)}>Previous</button>
      <span className="self-center">Page {page}</span>
      <button className={styles.link} disabled={pending || !result?.more} onClick={() => setPage(page+1)}>Next</button>
    </div>
    <p role="status">{notice}</p>
    {error ? <p role="alert">Could not load this page. Refresh to try again.</p> : !result && <p>Loading…</p>}
    {accounts?.length === 0 && <p className={styles.empty}>No matching accounts on this page.</p>}
    {accounts?.map(row => <article key={row.id} className={styles.record}>
      <div className={styles.top}>
        <div><h3>{row.email || row.id}</h3>
          <p>{row.protected ? "Administrator" : row.held ? "On hold" : "Active"} · {row.testPlan ? "Test subscription" : "Free"} · {row.used} conversions today (UTC)</p>
        </div>
        {(!row.protected || row.held) && <button className={styles.refresh} disabled={pending}
          onClick={() => manage(row.held ? "resume" : "hold",row.id,row.email || row.id)}>
          {row.held ? "Resume access" : "Pause access"}
        </button>}
      </div>
      <details><summary>Account details · {row.keys.length} enabled API keys</summary>
        <p>Joined {new Date(row.created_at).toLocaleDateString()} · {row.id}</p>
        {row.keys.map(key => <div className={styles.top} key={key.id}>
          <span>{key.name} · {key.key_prefix}…</span>
          <button className={styles.link} disabled={pending}
            onClick={() => manage("revoke",key.id,key.key_prefix + "… for " + (row.email || row.id))}>Revoke key</button>
        </div>)}
      </details>
    </article>)}
    {result?.events?.length === 0 && <p className={styles.empty}>No recorded actions yet.</p>}
    {result?.events?.map(entry => <article className={styles.record} key={entry.id}>
      <div className={styles.top}><strong className="capitalize">{entry.action}</strong>
        <time dateTime={entry.created_at}>{new Date(entry.created_at).toLocaleString()}</time></div>
      <p>Actor · {entry.actor_id}</p><p>Target · {entry.target}</p>
    </article>)}
  </section>;
}
