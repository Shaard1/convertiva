# Test subscriptions

Set NEXT_PUBLIC_TEST_BILLING=true before building the test instance. Use only Stripe sandbox credentials and synthetic users. Set STRIPE_TEST_SECRET, STRIPE_TEST_PRICE (one recurring test price), STRIPE_TEST_WEBHOOK_SECRET and CONVERSION_SITE_URL on the server. Apply the test_billing table and policies in setup.sql. Enable invoice history and cancellation in the test customer portal.

Forward signed customer.subscription.created, updated and deleted events to /api/billing/webhook. The handler reads the current subscriptions on each event. Test that the matching active price increases the account's allowance to 300 files per day, then cancel and verify the free allowance returns. API key quotas are separate. This simulated entitlement must stay in a test database.
