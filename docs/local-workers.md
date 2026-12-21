# Self-hosted worker setup

Use a private test Supabase project with setup.sql applied. Set CONVERSION_PROCESSING_MODE=queued and a strong CONVERSION_WORKER_SECRET on the Next.js server. Give workers the same secret and CONVERSION_API_BASE_URL pointing to the API origin. Keep worker secrets out of client environment variables.

Run the [media worker](../workers/media-go/README.md) with processing enabled and FFmpeg available. Run node workers/office.mjs with LibreOffice on PATH or set SOFFICE_PATH. Run untrusted file processing in isolated, nonprivileged containers with CPU, disk and memory limits and network access limited to the API. Never give converters the database service role.

Browser jobs use a scoped ticket valid for the job lifetime. A successful submission consumes one daily conversion. Office conversion uses LibreOffice defaults. Advanced layout and OCR options are not applied. Test a TXT to PDF, WAV to MP3 and short MOV to MP4 before enabling public traffic.

Run node workers/images.mjs for queued images. Upgrade the SQL and all consumers together. Output and failure callbacks must send the claim attempt in X-Job-Attempt. Cancelling prevents publication but does not kill an already running external process.
