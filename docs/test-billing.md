# Test subscriptions

Set NEXT_PUBLIC_TEST_BILLING=true before building the test instance. Use only Stripe sandbox credentials and synthetic users. Set STRIPE_TEST_SECRET, STRIPE_TEST_PRICE (one recurring test price), STRIPE_TEST_WEBHOOK_SECRET and CONVERSION_SITE_URL on the server. Apply the test_billing table and policies in setup.sql. Enable invoice history and cancellation in the test customer portal.

Forward signed customer.subscription.created, updated and deleted events to /api/billing/webhook. The handler reads the current subscriptions on each event. Test that the matching active price increases the account's allowance to 300 files per day, then cancel and verify the free allowance returns. API key quotas are separate. This simulated entitlement must stay in a test database.

## Account flow

Open Account > Settings on a sandbox build. Refresh status reads the signed-in user's customer mapping and reconciles the current Stripe subscription with Supabase. Opening Settings alone never creates a Stripe customer. The return URL opens Settings again. A return from checkout does not grant access by itself.

- Start checkout twice before completing payment. The second request should reuse a matching open session.
- Complete the test payment. Verify the account shows an active plan and the daily limit changes on the next usage request.
- Schedule cancellation in the portal. Verify the cancellation notice appears and the allowance stays in effect through the paid period.
- Verify a past-due subscription retains portal access with the free allowance. Once canceled, checkout should be available again.
- Sign in as another test user and confirm the first user's subscription and invoice link are absent.

Run the offline checks with `node --test tests/billing.test.mjs`. These checks use fixtures. The steps above require Stripe sandbox access and a separate test database.
