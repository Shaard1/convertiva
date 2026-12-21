# Convertiva project review

Baseline `4826277` includes 191 tracked files, 30 App Router pages and 29 API handlers. The review follows the application code, SQL and worker contracts. Generated builds, dependency internals and live infrastructure are outside the source review. See the [verification log](../logs/verification-4826277.md) for measured results and untested paths.

## Which path handles a request?

| Start | Next step | Result |
| --- | --- | --- |
| Homepage or image tool | [Image selection and conversion](images.md) | Direct binary or ZIP response, then optional [account history](accounts.md) |
| Other tool pages | [Availability and processing matrix](tools.md) | Direct download, unavailable handler or placeholder |
| API client | [Job submission and replay](jobs.md) | Inline processing or [worker claim](workers.md), followed by download |
| Scheduled maintenance | [Readiness and cleanup](operations.md) | Deletes expired job files and rows in bounded batches |

The direct and job paths share conversion capabilities but have separate identities, accounting and storage. For example, a successful Sharp job does not exercise browser history, and a healthy FFmpeg worker does not change the direct audio endpoint.

## Recommended work in priority order

| Priority | Finding | Evidence and acceptance check |
| --- | --- | --- |
| High | Three forms lead to unavailable routes | [Handlers return 501](tools.md). Either prevent submission or demonstrate a downloadable result through the UI. |
| High | An expired worker attempt may affect a newer attempt | [Source-level race](workers.md). Reject late success and failure callbacks after reclaim. |
| High | Expiry and physical deletion can diverge | Check [history storage](accounts.md) and [job cleanup throughput](operations.md) independently with expired fixtures. |
| Medium | Queued images need an active consumer | [Deployment dependency](workers.md). Verify an image leaves the queue without manual intervention. |
| Medium | Text spreadsheet exports drop subsequent sheets | [First-sheet conversion](tools.md). Show the selected sheet before export. |

These are review findings and proposed checks. No application behavior changed. Start with the [project README](../README.md) for setup.
