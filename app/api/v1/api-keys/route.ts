import { getSupabaseAdminClient } from "@/lib/supabase-server";
import { PublicApiError } from "@/lib/api/http";
import { authenticateSupabaseUser, createConversionApiKey } from "@/lib/api-keys";
import {
  assertRequestSize,
  createApiSuccessResponse,
  handleApiRequest,
} from "@/lib/api/http";

export const runtime = "nodejs";

export async function POST(request: Request) {
  return handleApiRequest(
    request,
    "create_api_key",
    "The API key could not be created.",
    async (context) => {
      assertRequestSize(request, 16 * 1024);
      const apiKey = await createConversionApiKey(request);
      return createApiSuccessResponse(context, apiKey, { status: 201 });
    },
  );
}

export function GET(request: Request) {
  return handleApiRequest(request, "list_api_keys", "Cannot list keys.", async context => {
    const user = await authenticateSupabaseUser(request);
    const db = getSupabaseAdminClient()!;
    const [keys, events] = await Promise.all([
      db.from("conversion_api_keys").select("id,name,key_prefix,last_used_at,daily_conversion_limit")
        .eq("user_id", user.id).eq("is_active", true),
      db.from("conversion_usage_events").select("created_at,conversion_count,job_id")
        .eq("user_id", user.id).order("created_at", { ascending: false }).limit(100),
    ]);
    if (keys.error || events.error) throw Error("Key query failed");
    return createApiSuccessResponse(context, { keys: keys.data, events: events.data });
  });
}

export function DELETE(request: Request) {
  return handleApiRequest(request, "revoke_api_key", "Cannot revoke key.", async context => {
    const user = await authenticateSupabaseUser(request);
    const id = new URL(request.url).searchParams.get("id");
    if (!id) throw new PublicApiError("INVALID_ID", "Select a key.");
    const { data, error } = await getSupabaseAdminClient()!.from("conversion_api_keys")
      .update({ is_active: false }).eq("user_id", user.id).eq("id", id).select("id").maybeSingle();
    if (error) throw error;
    if (!data) throw new PublicApiError("NOT_FOUND", "Key not found.", 404);
    return createApiSuccessResponse(context, data);
  });
}
