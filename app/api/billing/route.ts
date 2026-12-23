import { authenticateSupabaseUser } from "@/lib/api-keys";
import { PublicApiError, createApiSuccessResponse, handleApiRequest } from "@/lib/api/http";
import { syncPlan, testBilling } from "@/lib/billing";
import { getSupabaseAdminClient } from "@/lib/supabase-server";

export function POST(request: Request) {
  return handleApiRequest(request, "billing", "Unable to start test billing.", async context => {
    const user = await authenticateSupabaseUser(request);
    const { stripe, price, origin } = testBilling();
    const db = getSupabaseAdminClient()!;
    let customer = await customerFor(user.id);
    const portal = new URL(request.url).searchParams.has("portal");
    if (portal && !customer) throw new PublicApiError("NO_CUSTOMER", "No billing history.", 404);
    if (!customer) {
      const created = await stripe.customers.create({ metadata: { owner: user.id } }, { idempotencyKey: "customer:" + user.id });
      customer = created.id;
      const saved = await db.from("test_billing").upsert({ user_id: user.id, customer }, { ignoreDuplicates: true });
      if (saved.error) throw saved.error;
    }
    const state = await syncPlan(customer);
    const returnUrl = origin + "/account?billing=return";
    if (state.status !== "none" || portal) {
      const { url } = await stripe.billingPortal.sessions.create({ customer, return_url: returnUrl });
      return createApiSuccessResponse(context, { url });
    }
    const sessions = await stripe.checkout.sessions.list({ customer, status: "open", limit: 10 });
    const existing = sessions.data.find(session =>
      session.mode === "subscription" && session.metadata?.plan === price &&
      session.success_url === returnUrl && session.url);
    const { url } = existing ?? await stripe.checkout.sessions.create({
      mode: "subscription", customer, line_items: [{ price, quantity: 1 }],
      metadata: { plan: price }, success_url: returnUrl, cancel_url: returnUrl,
    }, { idempotencyKey: "checkout:" + customer + ":" + price + ":" + Math.floor(Date.now() / 60000) });
    if (!url) throw Error("Missing checkout URL");
    return createApiSuccessResponse(context, { url });
  });
}

async function customerFor(userId: string) {
  const { data, error } = await getSupabaseAdminClient()!.from("test_billing")
    .select("customer").eq("user_id", userId).maybeSingle();
  if (error) throw error;
  return data?.customer as string | undefined;
}

export function GET(request: Request) {
  return handleApiRequest(request, "billing", "Unable to check test billing.", async context => {
    const user = await authenticateSupabaseUser(request);
    testBilling();
    const customer = await customerFor(user.id);
    const state = customer ? await syncPlan(customer) : { active: false, status: "none", ending: false };
    return createApiSuccessResponse(context, { ...state, hasCustomer: Boolean(customer) });
  });
}
