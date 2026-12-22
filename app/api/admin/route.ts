import { authenticateSupabaseUser } from "@/lib/api-keys";
import { createApiSuccessResponse, handleApiRequest, PublicApiError } from "@/lib/api/http";
import { getSupabaseAdminClient } from "@/lib/supabase-server";

async function access(request: Request) {
  const user = await authenticateSupabaseUser(request);
  const allowed = process.env.CONVERSION_ADMIN_IDS?.split(",").map(id => id.trim());
  return { user, isAdmin: allowed?.includes(user.id) ?? false };
}

async function admin(request: Request) {
  const { user, isAdmin } = await access(request);
  if (!isAdmin) throw new PublicApiError("FORBIDDEN", "Administrator access required.", 403);
  return { db: getSupabaseAdminClient()!, user };
}

export function GET(request: Request) {
  return handleApiRequest(request, "admin_status", "Cannot load operations.", async context => {
    if (new URL(request.url).searchParams.has("access")) {
      const { isAdmin } = await access(request);
      return createApiSuccessResponse(context, { isAdmin });
    }
    const { db } = await admin(request);
    const now = new Date().toISOString();
    const count = (status: string) => db.from("conversion_platform_jobs")
      .select("id", { count: "exact", head: true }).eq("status", status).gt("expires_at", now);
    const [jobs, expired, history, accounts, queued, processing] = await Promise.all([
      db.from("conversion_platform_jobs").select("id,status,created_at,expires_at,attempt_count,worker_lease_expires_at,tool:task_payload->>tool,engine:task_payload->>engine,error")
        .order("created_at", { ascending: false }).limit(100),
      db.from("conversion_platform_jobs").select("id", { count: "exact", head: true }).lt("expires_at", new Date().toISOString()),
      db.from("conversion_history").select("id", { count: "exact", head: true }).lt("expires_at", new Date().toISOString()),
      db.auth.admin.listUsers({ page: 1, perPage: 1 }),
      count("queued"), count("processing"),
    ]);
    if (jobs.error || expired.error || history.error || accounts.error || queued.error || processing.error) throw Error("Admin query failed");
    return createApiSuccessResponse(context, {
      now, queued: queued.count, processing: processing.count,
      jobs: jobs.data.map(({ error, ...row }) => ({
        ...row, cancelled: error === "Cancelled",
        retryable: row.status === "failed" && error !== "Cancelled" &&
          row.attempt_count < 3 && Date.parse(row.expires_at) > Date.parse(now),
      })),
      expired: expired.count, history: history.count, accounts: accounts.data.total,
    });
  });
}

export function POST(request: Request) {
  return handleApiRequest(request, "admin_retry", "Could not retry job.", async context => {
    const { db, user } = await admin(request);
    const id = new URL(request.url).searchParams.get("id");
    if (!id || !/^job_[a-f0-9-]{36}$/.test(id)) throw new PublicApiError("INVALID_JOB", "Invalid job.");
    const { data, error } = await db.from("conversion_platform_jobs")
      .update({ status: "queued", error: null, worker_lease_expires_at: null, updated_at: new Date().toISOString() })
      .eq("id", id).eq("status", "failed").or("error.is.null,error.neq.Cancelled")
      .lt("attempt_count", 3).gt("expires_at", new Date().toISOString()).select("id").maybeSingle();
    if (error) throw error;
    if (!data) throw new PublicApiError("INACTIVE", "Job cannot be retried.", 409);
    console.info(JSON.stringify({ event: "admin_retry", actor: user.id, job: id }));
    return createApiSuccessResponse(context, data);
  });
}
