import { authenticateSupabaseUser } from "@/lib/api-keys";
import { createApiSuccessResponse, handleApiRequest } from "@/lib/api/http";
import { syncPlan, testBilling } from "@/lib/billing";
import { getSupabaseAdminClient } from "@/lib/supabase-server";

export function POST(request: Request) {
  return handleApiRequest(request, "billing", "Unable to start test billing.", async context => {
    const user = await authenticateSupabaseUser(request);
    const { stripe, price, origin } = testBilling();
    const db = getSupabaseAdminClient()!;
    const { data, error } = await db.from("test_billing").select("customer").eq("user_id", user.id).maybeSingle();
    if (error) throw error;
    let customer = data?.customer;
    if (!customer) {
      const created = await stripe.customers.create({ metadata: { owner: user.id } }, { idempotencyKey: "customer:" + user.id });
      customer = created.id;
      const saved = await db.from("test_billing").upsert({ user_id: user.id, customer }, { ignoreDuplicates: true });
      if (saved.error) throw saved.error;
    }
    const active = await syncPlan(customer);
    const portal = new URL(request.url).searchParams.has("portal");
    const url = active || portal
      ? (await stripe.billingPortal.sessions.create({ customer, return_url: origin + "/account" })).url
      : (await stripe.checkout.sessions.create({
          mode: "subscription", customer, line_items: [{ price, quantity: 1 }],
          success_url: origin + "/account", cancel_url: origin + "/account",
        }, { idempotencyKey: "checkout:" + user.id + ":" + Math.floor(Date.now() / 60000) })).url;
    return createApiSuccessResponse(context, { url });
  });
}
