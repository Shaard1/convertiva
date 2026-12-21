# Accounts, limits and history

Follow [auth.ts](../lib/auth.ts) from the login modal. The callback exchanges a code for a Supabase session and routes back home. The reset page calls updatePassword. Check both a fresh callback and a reused link when testing session errors.

## Image conversion policy

| Identity | Daily files | Per file | Batch | Processing timeout |
| --- | ---: | ---: | ---: | ---: |
| Guest | 15 | 20 MiB | 10 | 60 s |
| Signed in | 75 | 75 MiB | 30 | 180 s |

[Policy constants](../lib/constants.ts) drive UI guidance. The image handler resolves the identity again on the server. Guest usage sync uses /api/v1/usage. Signed-in usage uses conversion_usage. The reserve and release functions in [setup.sql](../supabase/setup.sql) separate guest and authenticated counts. API key traffic has separate rate and daily usage tables. Avoid applying this table to every tool.

**Concurrency check.** With one allowance left, submit two independent single-file requests simultaneously. Verify one reservation succeeds and the final server count agrees with both tabs after refresh.

## History retention gap

[History saving](../lib/conversion-history.ts) uploads signed-in results to converted-images and then inserts conversion_history metadata. Reads filter expiry, take up to 20 rows and create signed URLs. The signed-in policy gives results 24 hours.

An insert failure after upload can leave an object without a row. Expired rows disappear from the list, while the repository's scheduled job cleanup targets a different table and bucket. No history purge was evident in the checked-in schedule. Verify any external lifecycle rules before promising physical deletion.

Test with a failed metadata insert and an expired fixture. Check the object store as well as the UI. Add compensating deletion on failed inserts and a retryable history sweep if no external process covers it.
