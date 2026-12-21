import { syncPlan, testBilling } from "@/lib/billing";

export async function POST(request: Request) {
  const { stripe } = testBilling();
  const signature = request.headers.get("stripe-signature");
  if (!signature || Number(request.headers.get("content-length")) > 1024 * 1024) return new Response(null, { status: 400 });
  let event;
  try {
    event = stripe.webhooks.constructEvent(await request.text(), signature, process.env.STRIPE_TEST_WEBHOOK_SECRET!);
  } catch { return new Response(null, { status: 400 }); }
  if (event.livemode) return new Response(null, { status: 400 });
  if (event.type === "customer.subscription.created" || event.type === "customer.subscription.updated" || event.type === "customer.subscription.deleted") {
    const customer = event.data.object.customer;
    await syncPlan(typeof customer === "string" ? customer : customer.id);
  }
  return new Response(null, { status: 204 });
}
