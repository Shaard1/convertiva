import { mkdir, mkdtemp, writeFile, readFile, rm, stat } from "node:fs/promises";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { tmpdir } from "node:os";
import { join, extname } from "node:path";
import { pathToFileURL } from "node:url";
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

async function convert(job) {
  const dir = await mkdtemp(join(tmpdir(), "office-"));
  try {
    const input = job.inputFiles[0];
    const ext = extname(input.fileName).toLowerCase();
    const format = job.task.output_format;
    if (!/^\.(docx?|odt|rtf|txt)$/.test(ext) || !["pdf","docx","odt","rtf","txt"].includes(format))
      throw Error("Unsupported format");
    const source = join(dir, "source" + ext);
    await writeFile(source, new Uint8Array(await (await call(input.downloadUrl)).arrayBuffer()));
    const destination = join(dir, "output");
    await mkdir(destination);
    await promisify(execFile)(process.env.SOFFICE_PATH || "soffice", [
      "-env:UserInstallation=" + pathToFileURL(join(dir, "profile")).href,
      "--headless", "--norestore", "--convert-to", format, "--outdir", destination, source,
    ], { timeout: 120000, windowsHide: true });
    const target = join(destination, "source." + format);
    const size = (await stat(target)).size;
    if (!size || size > 100 * 1024 * 1024) throw Error("Invalid output size");
    const form = new FormData();
    form.append("files", new Blob([await readFile(target)], { type: "application/octet-stream" }), "converted." + format);
    await call("/api/v1/workers/jobs/" + job.id + "/outputs", form, job.attempt);
  } finally { await rm(dir, { recursive: true, force: true }); }
}

for (;;) {
  try {
    const response = await call("/api/v1/workers/claim", { tools: ["document"] });
    const { job } = (await response.json()).data;
    if (job) {
      try { await convert(job); }
      catch { await call("/api/v1/workers/jobs/" + job.id + "/fail", { error: "Office conversion failed" }, job.attempt); }
    }
  } catch { console.error("Office worker request failed"); }
  await delay(5000);
}
