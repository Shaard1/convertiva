# From file selection to download

The homepage renders PlatformDashboard. HomeConverter validates the selection and stages the files and output format in [pending-image-upload.ts](../lib/pending-image-upload.ts). The image page consumes the selection once. The five-minute timer, a hard reload or switching to a different tab can all leave the destination empty. Test the handoff with client navigation and then reload to check the distinction.

## Where a batch can fail

1. [ConverterCard](../components/ConverterCard.tsx) prepares batches, obtains the session and sends multipart requests to POST /api/convert. URL import is a separate step through /api/import-url, which validates a public HTTP URL and limits the remote body to 20 MiB.
2. [The handler](../app/api/convert/route.ts) checks request size, resolves identity and validates form input before reserving usage by file count. The shared tool wrapper also applies rate and capacity limits.
3. The server maps work with bounded concurrency. [Sharp processing](../lib/conversion.ts) reads metadata, checks the 40 million pixel ceiling and encodes the selected output. A small compressed file can still exceed the pixel limit.
4. One result comes back as a file. Multiple results come back as a ZIP. The browser unpacks entries for individual results and can package the selection again for download.
5. A conversion or ZIP failure inside the server's reservation block triggers a release for that request. Earlier successful requests, browser-side unpacking and history writes sit outside that rollback boundary.

## Checks to add

- Convert two files with the same basename and verify both ZIP entries and downloads survive.
- Mix a valid file and an unreadable image in one request. Compare usage before and after failure. Repeat across two requests to verify earlier success remains charged.
- Measure browser memory during a large batch. ZIP unpacking, result blobs and a second archive can coexist even with bounded server concurrency.
