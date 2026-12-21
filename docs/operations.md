# Deployment and data lifecycle

## What the probes establish

GET /api/v1/health is the liveness entry point. [Readiness](../app/api/v1/ready/route.ts) checks database configuration in queued mode, queries the jobs table when configured and requires a worker secret in queued production. It returns 503 if a check fails. A 200 does not exercise storage, FFmpeg, Chromium, 7-Zip or a worker round trip.

After deployment, convert and download a small image and a short audio fixture through the respective consumers. Verify status, content and expiry. Test remote tools separately. [Public network checks](../lib/security/public-network.ts) gate production fetches on PUBLIC_URL_FETCH_ENABLED. Confirm deployment egress controls before enabling them.

## What gets deleted

[vercel.json](../vercel.json) schedules GET /api/v1/workers/cleanup at 03:00 UTC daily. The [route](../app/api/v1/workers/cleanup/route.ts) verifies cron authentication for GET and worker authentication for POST. POST runs one batch. GET runs up to ten batches within a 60-second function budget.

[cleanupExpiredConversionJobs](../lib/conversion-jobs.ts) selects up to ten expired jobs oldest first, reads their file paths, removes objects from conversion-platform-files and then deletes expired job rows. A storage error stops deletion of the corresponding rows. A full batch sets hasMore even when the next batch is empty.

**Capacity limit.** The scheduled run can delete at most 100 persisted jobs per day. With 150 new expirations daily and no other cleanup, the backlog grows by at least 50 per day. Access expires after one hour even if bytes remain stored.

Track the age of the oldest expired row and the final hasMore flag. In staging, seed 101 expired jobs and one active job. Confirm the scheduled handler leaves one expired job, an authenticated follow-up clears it and the active object survives. Check [image history](accounts.md) separately.

## Repository hygiene

The baseline tracks Supabase CLI state under supabase/.temp. Keep generated project links and connection metadata out of future commits. Review tracked values privately before deciding whether any credentials need rotation. This review leaves the files intact.
