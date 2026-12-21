# Conversion API lifecycle

Use [operations](../app/api/v1/operations/route.ts) for discovery and [engine registration](../lib/conversion-engines.ts) to check implementation. Sharp handles images. FFmpeg requires queued mode. LibreOffice and SevenZip are registered as unimplemented worker engines. The direct archive tool has independent 7-Zip code.

## Request and replay

The job JSON must contain a tasks object with exactly one conversion task. A multi-step task graph fails validation.

1. POST /api/v1/api-keys uses a Supabase user session. [Key handling](../lib/api-keys.ts) separates user authentication for issuance from API identity for conversion requests.
2. POST /api/v1/jobs checks the 251 MiB request ceiling, authenticates the request, enforces the rate limit and parses the optional Idempotency-Key. Send multipart fields named job (JSON up to 16 KiB) and files (repeat per input, at most 250 MiB combined, subject to tool limits).
3. [createConversionJob](../lib/conversion-jobs.ts) selects the conversion task, validates files and output, and normalizes options. It reserves a job before reserving daily file usage. A matching replay returns the existing job. A changed payload with the same key conflicts. Rate limiting precedes replay detection.
4. A new job starts in uploading. The service reserves usage, uploads inputs, writes file metadata and persists queued. A failure in this block invokes rollback for storage, the job and the reservation. These operations span separate systems. Check all three after a partial outage.
5. Inline mode calls processing within the request. Queued mode waits for a [consumer](workers.md). Capacity pressure can put inline work back into queued. Other caught processing errors mark it failed. Creation rollback does not cover later engine failures.

## Reading the result

| POST status | Meaning in the route | Client action |
| --- | --- | --- |
| 202 | uploading or queued | Poll GET /api/v1/jobs/{jobId} with backoff. |
| 422 | Returned job is failed | Read the job error before retrying. |
| 201 | Other returned states, including processing on replay | Inspect status before downloading. |

Check Idempotency-Replayed. Only finished jobs expose a download URL. The download route checks access and expiry and packages multiple outputs with JSZip.

**Accounting check.** Daily reservations count inputs. A completion event counts output files. recordUsageEvent logs an insert error without reversing completion. Correlate by job ID before treating differences between the two totals as duplicate charges.
