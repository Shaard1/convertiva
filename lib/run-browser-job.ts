import { getSupabaseBrowserClient } from "@/lib/supabase";

async function check(response: Response) {
  if (response.ok) return;
  const problem = await response.json().catch(() => null);
  throw new Error(problem?.error ?? "Could not complete this conversion.");
}

export async function runBrowserJob(tool: string, body: FormData, update: (message: string) => void, signal?: AbortSignal) {
  const session = (await getSupabaseBrowserClient()?.auth.getSession())?.data.session;
  const created = await fetch("/api/convert-" + tool, {
    method: "POST", body, headers: session ? { Authorization: "Bearer " + session.access_token } : {},
  });
  await check(created);
  const { id, ticket } = await created.json();
  const url = "/api/browser-job?id=" + encodeURIComponent(id);
  const cancel = () => {
    void fetch(url, { method: "DELETE", headers: { Authorization: "Bearer " + ticket } })
      .catch(() => console.warn("Could not cancel remote job"));
  };
  if (signal?.aborted) { cancel(); signal.throwIfAborted(); }
  signal?.addEventListener("abort", cancel, { once: true });
  try {
    update("Queued for conversion…");
    const deadline = Date.now() + 55 * 60_000;
    while (Date.now() < deadline) {
      await new Promise(resolve => setTimeout(resolve, 5000));
      const result = await fetch(url, { signal,
        headers: { Authorization: "Bearer " + ticket }, cache: "no-store",
      });
      if (result.status === 429) continue;
      await check(result);
      if (result.status !== 202) return result.blob();
      if ((await result.json()).status === "processing") update("Converting your file…");
    }
    throw new Error("Conversion timed out. Please try again.");
  } finally { signal?.removeEventListener("abort",cancel); }
}
