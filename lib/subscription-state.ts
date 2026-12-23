import type Stripe from "stripe";

export function subscriptionState(subscriptions: Stripe.Subscription[], price: string) {
  const matching = subscriptions.filter(sub =>
    !sub.livemode && sub.items.data.some(item => item.price.id === price));
  const entitled = matching.find(sub => ["active", "trialing"].includes(sub.status));
  const current = entitled ?? matching.find(sub =>
    !["canceled", "incomplete_expired"].includes(sub.status));
  return {
    active: Boolean(entitled),
    status: current?.status ?? "none",
    ending: Boolean(current?.cancel_at_period_end || current?.cancel_at),
  };
}

export type BillingState = ReturnType<typeof subscriptionState> & { hasCustomer: boolean };
