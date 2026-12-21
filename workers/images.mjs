import { setTimeout as delay } from "node:timers/promises";

const origin = new URL(process.env.CONVERSION_API_BASE_URL);
const secret = process.env.CONVERSION_WORKER_SECRET;
if (!secret || (origin.protocol !== "https:" && !["localhost","127.0.0.1"].includes(origin.hostname)))
  throw Error("Configure the worker secret and a trusted HTTPS or local API origin.");

async function call(path, body, attempt) {
  const url = new URL(path, origin);
  if (url.origin !== origin.origin) throw Error("Invalid worker destination");
  const json = body && !(body instanceof FormData);
  const response = await fetch(url, {
    method: body ? "POST" : "GET", redirect: "error", signal: AbortSignal.timeout(120000),
    headers: { ...(attempt ? { "X-Job-Attempt": String(attempt) } : {}), Authorization: "Bearer " + secret, ...(json ? { "Content-Type": "application/json" } : {}) },
    body: json ? JSON.stringify(body) : body,
  });
  if (!response.ok) throw Error("Worker request failed " + response.status);
  return response;
}

for (;;) {
  try {
    const result = await call("/api/v1/workers/process", {});
    if ((await result.json()).data.processed) continue;
  } catch { console.error("Image processing request failed"); }
  await delay(5000);
}
