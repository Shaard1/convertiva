"use client";

import { useEffect, useRef, useState } from "react";
import { SitePageShell } from "@/components/SitePageShell";
import { CONVERSION_OPERATIONS } from "@/lib/conversion-operations";
import { runBrowserJob } from "@/lib/run-browser-job";
import { getSupabaseBrowserClient } from "@/lib/supabase";

const operations = Object.values(CONVERSION_OPERATIONS).filter(item => item.tool !== "archive");
type Item = { id: string; file: File; format: string; status: string; url?: string; formats: readonly string[]; tool: string };

async function convert(item: Item, signal: AbortSignal, report: (message: string) => void) {
  const body = new FormData();
  body.set("outputFormat", item.format);
  body.set(item.tool === "image" ? "files" : "file", item.file);
  if (item.tool !== "image") return runBrowserJob(item.tool, body, report, signal);
  const session = (await getSupabaseBrowserClient()?.auth.getSession())?.data.session;
  const result = await fetch("/api/convert", {
    method: "POST", body, signal, headers: session ? { Authorization: "Bearer " + session.access_token } : {},
  });
  if (!result.ok) throw Error((await result.json()).error || "Image conversion failed.");
  return result.blob();
}

export default function BatchPage() {
  const [items, setItems] = useState<Item[]>([]);
  const [busy, setBusy] = useState(false);
  const active = useRef<AbortController | null>(null);
  const urls = useRef(new Set<string>());
  useEffect(() => {
    const downloads = urls.current;
    function paste(event: ClipboardEvent) { if (event.clipboardData) add(event.clipboardData.files); }
    window.addEventListener("paste", paste);
    return () => {
      window.removeEventListener("paste", paste);
      active.current?.abort();
      downloads.forEach(url => URL.revokeObjectURL(url));
    };
  }, []);

  function add(files: FileList) {
    const next = Array.from(files).map(file => {
      const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
      const op = operations.find(item => (item.input.extensions as readonly string[]).includes(ext));
      const formats = op?.outputFormats ?? [];
      return { id: crypto.randomUUID(), file, tool: op?.tool ?? "", formats,
        format: formats.find(value => value !== ext) ?? "", status: op ? "Ready" : "Unsupported file" };
    });
    setItems(current => [...current, ...next]);
  }

  function patch(id: string, changes: Partial<Item>) {
    setItems(current => current.map(row => row.id === id ? { ...row, ...changes } : row));
  }

  async function start(queue: Item[]) {
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    try {
      for (const row of queue) {
        if (controller.signal.aborted) break;
        if (!row.format || row.url) continue;
        const report = (status: string) => patch(row.id, { status });
        report("Uploading…");
        try {
          const blob = await convert(row, controller.signal, report);
          controller.signal.throwIfAborted();
          const url = URL.createObjectURL(blob);
          urls.current.add(url);
          patch(row.id, { status: "Finished", url });
        } catch (error) {
          report(controller.signal.aborted ? "Cancelled" : error instanceof Error ? error.message : "Conversion failed.");
        }
      }
    } finally { active.current = null; setBusy(false); }
  }

  return <SitePageShell><section className="mx-auto max-w-4xl px-5 py-16">
    <h1 className="text-4xl font-semibold">Batch converter</h1>
    <p className="my-4">Mix images, audio, videos and documents. Keep this tab open until you download your files.</p>
    <label className="block cursor-pointer rounded-2xl border border-dashed p-10 text-center" onDragOver={e => e.preventDefault()}
      onDrop={e => { e.preventDefault(); add(e.dataTransfer.files); }}>
      Drop, paste or <span className="underline">choose files</span>
      <input className="sr-only" type="file" multiple onChange={e => { if (e.target.files) add(e.target.files); e.target.value = ""; }} />
    </label>
    {items.map((row, index) => <div key={row.id} className="flex flex-wrap items-center gap-4 border-b py-5">
      <strong className="min-w-0 flex-1 truncate">{row.file.name}</strong>
      <span role="status">{row.status}</span>
      {row.format && <select aria-label={"Output for " + row.file.name} className="rounded border bg-[var(--card)] p-2" disabled={busy || !!row.url}
        value={row.format} onChange={e => patch(row.id, { format: e.target.value })}>
        {row.formats.map(value => <option key={value} value={value}>{value.toUpperCase()}</option>)}
      </select>}
      {row.url ? <a className="underline" href={row.url} download={row.file.name.replace(/\.[^.]+$/, "") + "." + row.format}>Download</a>
        : row.format && <button disabled={busy} onClick={() => start([row])}>{row.status === "Ready" ? "Convert" : "Retry"}</button>}
      {index > 0 && <button disabled={busy} onClick={() => {
        const next = items.slice();
        next.splice(index, 1);
        next.splice(index - 1, 0, row);
        setItems(next);
      }}>Move up</button>}
      <button disabled={busy} onClick={() => {
        if (row.url) { URL.revokeObjectURL(row.url); urls.current.delete(row.url); }
        setItems(items.filter(item => item !== row));
      }}>Remove</button>
    </div>)}
    <div className="mt-6 flex items-center gap-4">
      <button className="rounded-xl bg-[var(--primary)] px-6 py-3 text-white disabled:opacity-50"
        disabled={!busy && !items.some(row => row.format && !row.url)}
        onClick={() => busy ? active.current?.abort() : start(items)}>{busy ? "Cancel batch" : "Convert remaining"}</button>
      <span>{items.filter(row => row.url).length} of {items.length} finished</span>
    </div>
  </section></SitePageShell>;
}
