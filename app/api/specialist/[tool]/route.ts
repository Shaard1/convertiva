import { spawn } from "node:child_process";
import { specialist } from "@/lib/tools/specialist";
import { buildToolErrorResponse, createDownloadHeaders, getFileExtension, handleToolRequest, parseToolFormData, rejectOversizedRequest } from "@/lib/tools/routeUtils";

const limit = 50 * 1024 * 1024;

async function convert(file: File, tool: string, input: string, output: string, signal: AbortSignal) {
  const bytes = Buffer.from(await file.arrayBuffer());
  const processHandle = spawn("docker", [
    "run", "--rm", "-i", "--network=none", "--read-only", "--cap-drop=ALL",
    "--security-opt=no-new-privileges", "--memory=1g", "--cpus=1", "--pids-limit=128",
    "--tmpfs=/tmp:rw,nosuid,size=512m", "--pull=never", "convertiva-specialist:local", tool, input, output,
  ], { windowsHide: true, signal, timeout: 150000, stdio: ["pipe","pipe","ignore"] });
  return new Promise<Buffer>((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    processHandle.on("error", reject);
    processHandle.stdin.on("error", reject);
    processHandle.stdout.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > limit * 2) processHandle.kill();
      else chunks.push(chunk);
    });
    processHandle.on("close", code => {
      if (code || code === null || !size || size > limit * 2) reject(new Error("Specialist conversion failed"));
      else resolve(Buffer.concat(chunks));
    });
    processHandle.stdin.end(bytes);
  });
}

export async function POST(request: Request, context: { params: Promise<{ tool: string }> }) {
  const { tool } = await context.params;
  return handleToolRequest(request, "specialist", "The converter could not process this file.", async () => {
    if (!Object.hasOwn(specialist, tool)) return buildToolErrorResponse("Unknown tool.", 404);
    if (process.env.SPECIALIST_ENABLED !== "true") return buildToolErrorResponse("Specialist worker is offline.", 503);
    const oversized = rejectOversizedRequest(request, limit + 1024 * 1024);
    if (oversized) return oversized;
    const form = await parseToolFormData(request);
    const file = form.get("file");
    const output = String(form.get("outputFormat")).toLowerCase();
    const config = specialist[tool as keyof typeof specialist];
    if (!(file instanceof File) || !file.size || file.size > limit) return buildToolErrorResponse("Choose a file up to 50 MiB.");
    const input = getFileExtension(file.name);
    if (!config.inputs.includes(input) || !config.outputs.includes(output)) return buildToolErrorResponse("Unsupported format.");
    const bytes = await convert(file, tool, input, output, request.signal);
    return new Response(new Uint8Array(bytes), { headers: createDownloadHeaders("converted." + output, "application/octet-stream") });
  });
}
