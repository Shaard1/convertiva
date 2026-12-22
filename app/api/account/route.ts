import { authenticateSupabaseUser } from "@/lib/api-keys";
import { getSupabaseAdminClient } from "@/lib/supabase-server";
import { assertRequestSize, createApiSuccessResponse, handleApiRequest, PublicApiError, readApiJson } from "@/lib/api/http";

export function DELETE(request: Request) {
  return handleApiRequest(request, "delete_account", "Account deletion failed.", async context => {
    const user = await authenticateSupabaseUser(request);
    assertRequestSize(request,1024);
    const body = await readApiJson(request);
    if (!user.email || !body || typeof body !== "object" || !("confirmation" in body) || body.confirmation !== "DELETE " + user.email)
      throw new PublicApiError("CONFIRM_ACCOUNT","Type DELETE followed by your email address.");
    if (process.env.CONVERSION_ADMIN_IDS?.split(",").some(id=>id.trim()===user.id))
      throw new PublicApiError("ADMIN_ACCOUNT","Transfer administrator access before deleting this account.",403);
    if (!user.last_sign_in_at || !(Date.parse(user.last_sign_in_at) > Date.now()-300000))
      throw new PublicApiError("RECENT_LOGIN","Sign out and sign in again within five minutes of deleting your account.",403);
    const db = getSupabaseAdminClient()!;
    const checks = await Promise.all([
      db.from("conversion_history").select("id").eq("user_id",user.id).limit(1),
      db.from("conversion_platform_jobs").select("id").eq("user_id",user.id).limit(1),
      db.from("test_billing").select("active").eq("user_id",user.id).eq("active",true).limit(1),
    ]);
    if (checks.some(check=>check.error)) throw Error("Account preflight failed");
    if (checks.some(check=>check.data?.length))
      throw new PublicApiError("ACCOUNT_BUSY","Clear saved images, cancel active subscriptions and wait for scheduled job cleanup before deleting.",409);
    const { error } = await db.auth.admin.deleteUser(user.id);
    if (error) throw new PublicApiError("DELETE_FAILED","Could not delete account. Contact support to check remaining stored files.",409);
    return createApiSuccessResponse(context,{deleted:true});
  });
}
