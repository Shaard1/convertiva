"use client";

import { useEffect, useState } from "react";
import { SitePageShell } from "@/components/SitePageShell";
import { accountRequest } from "@/lib/account-request";

type Key = { id: string; name: string; key_prefix: string; last_used_at: string | null; daily_conversion_limit: number };
type Usage = { created_at: string; conversion_count: number; job_id: string };

export default function Developers() {
  const [keys, setKeys] = useState<Key[]>([]);
  const [events, setEvents] = useState<Usage[]>([]);
  const [secret, setSecret] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  async function refresh(action?: { name: string } | { id: string }) {
    setBusy(true);
    setMessage("");
    try {
      if (action && "name" in action) {
        const created = await accountRequest<{ apiKey: string }>("/api/v1/api-keys", "POST", action);
        setSecret(created.apiKey);
      } else if (action) {
        await accountRequest("/api/v1/api-keys?id=" + encodeURIComponent(action.id), "DELETE");
        setSecret("");
      }
      const data = await accountRequest<{ keys: Key[]; events: Usage[] }>("/api/v1/api-keys");
      setKeys(data.keys);
      setEvents(data.events);
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not load API keys."); }
    finally { setBusy(false); }
  }
  useEffect(() => { void refresh(); }, []);

  return <SitePageShell><section className="mx-auto max-w-3xl space-y-6 px-6 py-16">
    <h1 className="text-4xl font-semibold">Developer console</h1>
    <p>Sign in to create a key. Store it on your server. To rotate, create a replacement, switch clients and revoke the old key.</p>
    <form className="flex flex-wrap gap-3" onSubmit={event => {
      event.preventDefault();
      const name = String(new FormData(event.currentTarget).get("name")).trim();
      if (name) void refresh({ name });
    }}>
      <input name="name" required maxLength={80} placeholder="Key name" className="rounded-lg border p-3"/>
      <button disabled={busy || !!secret} className="button-primary">Create key</button>
      <button type="button" disabled={busy} onClick={() => refresh()}>Refresh</button>
    </form>
    <p role="status">{message}</p>
    {secret && <div className="space-y-3 rounded-xl border p-4">
      <p>Copy this key now. It appears only once.</p>
      <code className="block break-all select-all">{secret}</code>
      <button className="underline" onClick={() => setSecret("")}>Hide permanently</button>
    </div>}
    {keys.map(key => <div className="flex justify-between gap-3 border-b pb-3" key={key.id}>
      <div>{key.name} · {key.key_prefix}…<br/>{key.daily_conversion_limit} files per day · Last used {key.last_used_at ? new Date(key.last_used_at).toLocaleString() : "never"}</div>
      <button disabled={busy} onClick={() => { if (confirm("Revoke this key permanently?")) void refresh({ id: key.id }); }}>Revoke</button>
    </div>)}
    <p>{events.reduce((sum, event) => sum + event.conversion_count, 0)} outputs across the latest {events.length} completion events.</p>
    <h2 className="text-2xl font-semibold">Convert a file</h2>
    <p>POST multipart fields files and job to /api/v1/jobs with your bearer key. For a PNG conversion use this job value.</p>
    <pre className="overflow-auto rounded-lg border p-4">{JSON.stringify({tasks:{convert:{operation:"convert",tool:"image",output_format:"png"}}}, null, 2)}</pre>
    <p>Poll the returned job ID until finished, then fetch downloadUrl with the same credentials.</p>
    <a className="underline" href="/openapi.json">OpenAPI specification</a>
  </section></SitePageShell>;
}
