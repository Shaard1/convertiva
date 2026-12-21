# Queue processing and recovery

Set CONVERSION_PROCESSING_MODE to queued for worker processing. The [claim functions](../supabase/setup.sql) select eligible jobs and change state in the database. A local in-memory queue cannot coordinate separate deployments.

| Consumer | Entry point | SQL lease |
| --- | --- | --- |
| Inline engine queue | POST /api/v1/workers/process | 5 minutes |
| External media worker | POST /api/v1/workers/claim | 20 minutes |

The [Go worker](../workers/media-go/cmd/worker/main.go) polls for audio and video, expects one input and downloads it from the claimed job's inputs/{fileId} endpoint. It runs FFmpeg in temporary storage and posts to outputs or fail. See the [worker setup](../workers/media-go/README.md) for runtime configuration.

The claim queries consider expired leases, cap attempts at three and exclude expired jobs from new claims. Lease recovery requires another claim call. A job's one-hour lifetime starts at creation, so waiting and retries consume the same time budget.

## Stale completion risk

[completeWorkerConversionJob](../lib/conversion-jobs.ts) checks processing state. failWorkerConversionJob rejects a finished job. Neither check establishes which attempt owns a job after a reclaim. persistJobStatus updates by job ID alone. This is a static concurrency finding.

1. In an isolated database, claim a media job as A and pause it.
2. Advance the lease expiry while keeping the job unexpired. Reclaim as B.
3. Deliver A's failure while B is processing. Verify B retains ownership and can publish its output. Repeat with a late success.

Bind callbacks to a claim identifier and condition the database transition on that identifier and processing state. Keep output paths separate per attempt so a rejected callback cannot overwrite the current output.

## Queue without a consumer

The checked-in Vercel schedule invokes cleanup only. The Go worker requests audio and video. In queued mode, provision an independent caller of workers/process for images. Monitor the oldest queued job by tool. A successful readiness response cannot prove either consumer is running.
