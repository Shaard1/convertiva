// Server-side client. Never embed a conversion API key in browser code.
export function createClient(origin, key) {
  const base = new URL(origin);
  if (base.protocol !== "https:" && !["localhost", "127.0.0.1"].includes(base.hostname)) throw Error("Use HTTPS");
  async function send(path, options = {}) {
    const response = await fetch(new URL("/api/v1/jobs" + path, base), {
      ...options, redirect: "error", signal: AbortSignal.timeout(180000),
      headers: { Authorization: "Bearer " + key, ...options.headers },
    });
    if (!response.ok) throw Error("Conversion API returned " + response.status);
    return response;
  }
  return {
    async submit(files, task, idempotencyKey = crypto.randomUUID()) {
      const body = new FormData();
      for (const file of files) body.append("files", file);
      body.append("job", JSON.stringify({ tasks: { convert: { ...task, operation: "convert" } } }));
      return (await (await send("", { method: "POST", body, headers: { "Idempotency-Key": idempotencyKey } })).json()).data;
    },
    async status(id) { return (await (await send("/" + encodeURIComponent(id))).json()).data; },
    async download(id) { return (await send("/" + encodeURIComponent(id) + "/download")).blob(); },
  };
}
