import { accountLimit } from "@/lib/plan-limit";
import { createHmac } from "node:crypto";
import { authenticateSupabaseUser } from "@/lib/api-keys";
import { createConversionJob, getConversionJob, getConversionJobOutputs } from "@/lib/conversion-jobs";
import { getGuestUsageKey, getUsageDate } from "@/lib/guest-usage-server";
import { getSupabaseAdminClient } from "@/lib/supabase-server";
import { CONVERSION_POLICIES } from "@/lib/constants";
import { getBearerSecret, secretsMatch } from "@/lib/worker-auth";
import { buildToolErrorResponse, createDownloadHeaders, parseToolFormData, rejectOversizedRequest } from "@/lib/tools/routeUtils";

function ticket(id: string, secret: string) {
  return createHmac("sha256", secret).update("browser-job:" + id).digest("base64url");
}

export async function submitBrowserJob(request: Request, tool: "audio" | "video" | "document") {
  const db = getSupabaseAdminClient();
  const secret = process.env.CONVERSION_WORKER_SECRET;
  if (!db || !secret || process.env.CONVERSION_PROCESSING_MODE !== "queued")
    return buildToolErrorResponse("The conversion queue is offline.", 503);
  const oversized = rejectOversizedRequest(request, 251 * 1024 * 1024);
  if (oversized) return oversized;
  const user = request.headers.has("authorization") ? await authenticateSupabaseUser(request) : null;
  const form = await parseToolFormData(request);
  const file = form.get("file");
  if (!(file instanceof File)) return buildToolErrorResponse("Choose one file.");
  if (tool === "document" && !/\.(docx?|odt|txt|rtf)$/i.test(file.name))
    return buildToolErrorResponse("Choose a Word, OpenDocument, text or RTF file.");
  const raw = String(form.get("options") ?? "{}");
  if (raw.length > 4096) return buildToolErrorResponse("Options too large.");
  let options;
  try { options = JSON.parse(raw); }
  catch { return buildToolErrorResponse("Invalid options."); }
  const payload = new FormData();
  payload.append("files", file);
  payload.set("job", JSON.stringify({ tasks: { convert: {
    operation: "convert", tool, output_format: form.get("outputFormat"), options,
  } } }));
  const policy = CONVERSION_POLICIES[user ? "authenticated" : "guest"];
  const dailyLimit = user ? await accountLimit(db, user.id) : policy.dailyLimit;
  if (!dailyLimit) return buildToolErrorResponse("Account conversions are paused.", 403);
  const kind = user ? "authenticated" : "guest";
  const args = { p_amount: 1, p_day: getUsageDate(),
    ...(user ? { p_user_id: user.id } : { p_guest_key: getGuestUsageKey(request) }) };
  const { data, error } = await db.rpc("reserve_" + kind + "_conversion_usage", { ...args, p_limit: dailyLimit });
  if (error || !data?.[0]) return buildToolErrorResponse("Could not reserve usage.", 503);
  if (!data[0].allowed) return buildToolErrorResponse("Daily limit reached.", 429);
  try {
    const { job } = await createConversionJob(payload, {
      type: "browser", userId: user?.id ?? null, apiKeyId: null,
      dailyConversionLimit: dailyLimit, rateLimitPerMinute: 20,
    });
    return Response.json({ id: job.id, ticket: ticket(job.id, secret) },
      { status: 202, headers: { "Cache-Control": "private, no-store" } });
  } catch (cause) {
    const released = await db.rpc("release_" + kind + "_conversion_usage", args);
    if (released.error) console.error("Browser reservation release failed");
    throw cause;
  }
}

export async function readBrowserJob(request: Request) {
  const secret = process.env.CONVERSION_WORKER_SECRET;
  const id = new URL(request.url).searchParams.get("id") ?? "";
  if (!secret || !/^job_[a-f0-9-]{36}$/.test(id) || !secretsMatch(getBearerSecret(request), ticket(id, secret)))
    return buildToolErrorResponse("Invalid job ticket.", 403);
  if (request.method === "DELETE") {
    const db = getSupabaseAdminClient();
    if (!db) return buildToolErrorResponse("Queue offline.", 503);
    const { data, error } = await db.from("conversion_platform_jobs")
      .update({ status: "failed", error: "Cancelled", worker_lease_expires_at: null })
      .eq("id", id).in("status", ["queued", "processing"]).select("id");
    if (error || !data?.length) return buildToolErrorResponse("Job is no longer active.", 409);
    return new Response(null, { status: 204 });
  }
  const job = await getConversionJob(id);
  if (!job) return buildToolErrorResponse("Job expired.", 404);
  if (job.status === "failed") return buildToolErrorResponse("Conversion failed. Check the source and format.", 422);
  if (job.status !== "finished") return Response.json({ status: job.status }, { status: 202, headers: { "Cache-Control": "no-store" } });
  const output = (await getConversionJobOutputs(id))?.[0];
  if (!output) return buildToolErrorResponse("Output unavailable.", 503);
  return new Response(new Uint8Array(output.buffer), { headers: createDownloadHeaders(output.fileName, output.mimeType) });
}
