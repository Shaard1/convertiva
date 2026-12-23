import { subscriptionState } from "./subscription-state";
import Stripe from "stripe";
import { PublicApiError } from "@/lib/api/http";
import { getSupabaseAdminClient } from "@/lib/supabase-server";

export function testBilling() {
  const key = process.env.STRIPE_TEST_SECRET;
  const price = process.env.STRIPE_TEST_PRICE;
  const base = process.env.CONVERSION_SITE_URL;
  if (process.env.NEXT_PUBLIC_TEST_BILLING !== "true" || !key?.startsWith("sk_test_") || !price?.startsWith("price_") || !base || !process.env.STRIPE_TEST_WEBHOOK_SECRET)
    throw new PublicApiError("BILLING_DISABLED", "Test billing is unavailable.", 503);
  return { stripe: new Stripe(key), price, origin: new URL(base).origin };
}

export async function syncPlan(customer: string) {
  const { stripe, price } = testBilling();
  const subscriptions: Stripe.Subscription[] = [];
  for await (const sub of stripe.subscriptions.list({ customer, status: "all", limit: 100 })) {
    subscriptions.push(sub);
  }
  const state = subscriptionState(subscriptions, price);
  const { error } = await getSupabaseAdminClient()!.from("test_billing")
    .update({ active: state.active }).eq("customer", customer);
  if (error) throw error;
  return state;
}
