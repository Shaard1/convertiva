import test from "node:test";
import assert from "node:assert/strict";
import ts from "typescript";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../lib/subscription-state.ts", import.meta.url), "utf8");
const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const { subscriptionState } = await import("data:text/javascript;base64," + Buffer.from(js).toString("base64"));
const sub = (status, id = "plan") => ({ status, livemode: false, items: { data: [{ price: { id } }] } });

test("sandbox access requires the configured price and excludes live subscriptions", () => {
  assert.equal(subscriptionState([sub("active", "other"), { ...sub("active"), livemode: true }], "plan").active, false);
});

test("trials and active plans retain access until cancellation takes effect", () => {
  for (const status of ["active", "trialing"]) {
    assert.deepEqual(subscriptionState([sub("past_due"), { ...sub(status), cancel_at_period_end: true }], "plan"),
      { active: true, status, ending: true });
  }
});

test("delinquent accounts can manage billing without receiving paid access", () => {
  for (const status of ["past_due", "unpaid", "paused", "incomplete"]) {
    assert.deepEqual(subscriptionState([sub(status)], "plan"), { active: false, status, ending: false });
  }
});

test("expired and canceled subscriptions allow a new checkout", () => {
  assert.deepEqual(subscriptionState([sub("canceled"), sub("incomplete_expired")], "plan"),
    { active: false, status: "none", ending: false });
});

test("webhook reconciles signed test events and rejects tampered or live events", async t => {
  const { default: Stripe } = await import("stripe");
  const stripe = new Stripe("sk_test_fixture");
  const secret = "whsec_fixture";
  const original = process.env.STRIPE_TEST_WEBHOOK_SECRET;
  process.env.STRIPE_TEST_WEBHOOK_SECRET = secret;
  t.after(() => {
    if (original === undefined) delete process.env.STRIPE_TEST_WEBHOOK_SECRET;
    else process.env.STRIPE_TEST_WEBHOOK_SECRET = original;
  });
  const route = readFileSync(new URL("../app/api/billing/webhook/route.ts", import.meta.url), "utf8");
  const compiled = ts.transpileModule(route, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const calls = [];
  const handler = {};
  new Function("exports", "require", compiled)(handler, () => ({
    testBilling: () => ({ stripe }),
    syncPlan: async customer => calls.push(customer),
  }));
  async function deliver(event, suffix = "") {
    const payload = JSON.stringify(event);
    const signature = stripe.webhooks.generateTestHeaderString({ payload, secret });
    const response = await handler.POST(new Request("https://example.test/api/billing/webhook", {
      method: "POST", headers: { "stripe-signature": signature }, body: payload + suffix,
    }));
    return response.status;
  }
  const event = { type: "customer.subscription.updated", livemode: false, data: { object: { customer: "cus_fixture" } } };
  assert.equal(await deliver(event, " "), 400);
  assert.equal(await deliver({ ...event, livemode: true }), 400);
  assert.equal(await deliver({ ...event, type: "invoice.created" }), 204);
  assert.equal(await deliver(event), 204);
  assert.deepEqual(calls, ["cus_fixture"]);
});

test("billing uses the signed-in customer's status and resumes only matching checkout", async () => {
  const route = readFileSync(new URL("../app/api/billing/route.ts", import.meta.url), "utf8");
  const compiled = ts.transpileModule(route, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const handler = {};
  const origin = "https://example.test";
  const url = "https://checkout.example.test/session";
  let status = "none";
  const query = {
    select: () => query,
    eq(column, id) {
      assert.equal(column, "user_id");
      assert.equal(id, "signed-in");
      return query;
    },
    maybeSingle: async () => ({ data: { customer: "own" } }),
  };
  const stripe = {
    checkout: { sessions: { list: async ({ customer }) => {
      assert.equal(customer, "own");
      const session = { mode: "subscription", success_url: origin + "/account?billing=return", url };
      return { data: [{ ...session, url: "wrong" }, { ...session, metadata: { plan: "plan" } }] };
    } } },
    billingPortal: { sessions: { create: async ({ customer }) => ({ url: "portal/" + customer }) } },
  };
  new Function("exports", "require", compiled)(handler, () => ({
    handleApiRequest: (_request, _name, _message, run) => run({}),
    createApiSuccessResponse: (_context, result) => result,
    authenticateSupabaseUser: async () => ({ id: "signed-in" }),
    getSupabaseAdminClient: () => ({ from: () => query }),
    testBilling: () => ({ stripe, price: "plan", origin }),
    syncPlan: async customer => {
      assert.equal(customer, "own");
      return { status, active: false, ending: false };
    },
  }));
  const request = new Request(origin + "/api/billing?customer=other");
  assert.deepEqual(await handler.GET(request), { status, active: false, ending: false, hasCustomer: true });
  assert.deepEqual(await handler.POST(request), { url });
  status = "past_due";
  assert.deepEqual(await handler.POST(request), { url: "portal/own" });
});
