import { authenticateSupabaseUser } from "@/lib/api-keys";
import { createApiSuccessResponse, handleApiRequest, PublicApiError } from "@/lib/api/http";
import { getSupabaseAdminClient } from "@/lib/supabase-server";

function isAdministrator(id: string) {
  return process.env.CONVERSION_ADMIN_IDS?.split(",").some(value => value.trim() === id) ?? false;
}

async function access(request: Request) {
  const user = await authenticateSupabaseUser(request);
  return { user, isAdmin: isAdministrator(user.id) };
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
    const params = new URL(request.url).searchParams;
    const page = Number(params.get("page") ?? 1);
    if (!Number.isSafeInteger(page) || page < 1 || page > 100000) throw new PublicApiError("INVALID_PAGE", "Invalid page.");
    const size = 20;
    if (params.get("section") === "audit") {
      const { data, count, error } = await db.from("conversion_admin_events")
        .select("id,actor_id,target,action,created_at", { count: "exact" })
        .order("created_at", { ascending: false }).range((page-1)*size, page*size-1);
      if (error) throw error;
      return createApiSuccessResponse(context, { events: data, more: (count ?? 0) > page*size });
    }
    if (params.get("section") === "accounts") {
      const { data, error } = await db.auth.admin.listUsers({page, perPage:size});
      if (error) throw error;
      const ids = data.users.map(user => user.id);
      if (!ids.length) return createApiSuccessResponse(context, { accounts: [], more:false });
      const [usage, plans, holds, keys] = await Promise.all([
        db.from("conversion_usage").select("user_id,conversions_used").in("user_id",ids).eq("date",new Date().toISOString().slice(0,10)),
        db.from("test_billing").select("user_id,active").in("user_id",ids),
        db.from("conversion_account_holds").select("user_id").in("user_id",ids),
        db.from("conversion_api_keys").select("id,user_id,name,key_prefix").in("user_id",ids).eq("is_active",true),
      ]);
      if (usage.error || plans.error || holds.error || keys.error) throw Error("Cannot load account details.");
      return createApiSuccessResponse(context, {
        more: data.total > page*size,
        accounts: data.users.map(({id,email,created_at}) => ({
          id, email, created_at, protected: isAdministrator(id),
          held: holds.data.some(row => row.user_id === id),
          used: usage.data.find(row => row.user_id === id)?.conversions_used ?? 0,
          testPlan: plans.data.some(row => row.user_id === id && row.active),
          keys: keys.data.filter(row => row.user_id === id),
        })),
      });
    }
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
  return handleApiRequest(request, "admin_action", "Could not perform this action.", async context => {
    const { db, user } = await admin(request);
    const params = new URL(request.url).searchParams;
    const target = params.get("id") ?? "";
    const action = params.get("action") ?? "retry";
    const job = action === "cancel" || action === "retry";
    const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
    if (job ? !target.startsWith("job_") || !uuid.test(target.slice(4))
      : !["hold","resume","revoke"].includes(action) || !uuid.test(target))
      throw new PublicApiError("INVALID_TARGET", "Invalid management action.");
    if (action === "hold" && isAdministrator(target))
      throw new PublicApiError("PROTECTED", "Administrator accounts cannot be put on hold.", 403);
    const { data, error } = await db.rpc("manage_conversion_resource", {
      p_actor: user.id, p_target: target, p_action: action,
    });
    if (error) throw error;
    if (!data) throw new PublicApiError("INACTIVE", "The target is no longer eligible. Refresh and try again.", 409);
    return createApiSuccessResponse(context, { id: target, action });
  });
}
