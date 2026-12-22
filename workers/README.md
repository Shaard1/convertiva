# Local worker runtime

Build from the repository root with `docker build -t convertiva-workers:local workers`. Run the self-contained smoke test with `docker run --rm --network none --memory=1g --cpus=2 convertiva-workers:local node check-runtime.mjs`. The test starts a local queue fixture inside the container, synthesizes audio and video with FFmpeg, runs the actual Office and Go workers, and checks the output files. It uses no hosted credentials.

For normal processing run one container per command. Supply CONVERSION_API_BASE_URL (a reachable HTTPS API origin) and CONVERSION_WORKER_SECRET via your deployment secret store. Restrict outbound traffic to your API. Keep the service-role key on the application server. Scope writable scratch space to /tmp and cap CPU and memory.

| Command | Additional configuration |
| --- | --- |
| media-worker | Set MEDIA_WORKER_ENABLE_PROCESSING=true and use a secret of at least 32 characters |
| node office.mjs | LibreOffice Writer for document jobs |
| node images.mjs | Calls the Next.js image queue processor |

Queued processing requires the database functions in [setup.sql](../supabase/setup.sql). Do not point test consumers at the live queue. The [specialist image](specialist/README.md) has its own per-request runtime.
