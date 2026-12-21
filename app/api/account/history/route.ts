import { authenticateSupabaseUser } from "@/lib/api-keys";
import { createApiSuccessResponse, handleApiRequest, PublicApiError } from "@/lib/api/http";
import { getSupabaseAdminClient } from "@/lib/supabase-server";

export function DELETE(request: Request) {
  return handleApiRequest(request, "delete_history", "Could not remove history.", async context => {
    const user = await authenticateSupabaseUser(request);
    const db = getSupabaseAdminClient()!;
    const id = new URL(request.url).searchParams.get("id");
    if (!id) throw new PublicApiError("MISSING_ID", "Select a file.", 400);
    let query = db.from("conversion_history").select("id,storage_path").eq("user_id", user.id).limit(100);
    if (id !== "all") query = query.eq("id", id);
    const { data, error } = await query;
    if (error) throw error;
    if (data.length) {
      const paths = data.map(row => row.storage_path as string);
      if (!paths.every(path => path.startsWith(user.id + "/") && !path.includes(".."))) throw Error("Invalid history path");
      const result = await db.storage.from("converted-images").remove(paths);
      if (result.error) throw result.error;
      const deletion = await db.from("conversion_history").delete().eq("user_id", user.id).in("id", data.map(row => row.id));
      if (deletion.error) throw deletion.error;
    }
    return createApiSuccessResponse(context, { deleted: data.length });
  });
}
