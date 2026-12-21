# Tool availability

The 20 pages under [app/tools](../app/tools) have three different levels of implementation. This inventory describes the checked-in handlers. Dependencies still need to be present at runtime.

## Eleven tools with processing code

The image converter has its [own workflow](images.md). The other ten use [WorkingToolPage](../components/WorkingToolPage.tsx) and [tool configurations](../lib/tools/workingToolConfigs.ts). Trace config.apiRoute to the matching POST handler under [app/api](../app/api).

| Handler under /api | Processing | What to check |
| --- | --- | --- |
| compress-jpg, compress-png | Sharp re-encoding | Check dimensions and PNG transparency after decoding. |
| compress-pdf | pdf-lib loads and saves a PDF up to 50 MiB | Compare bytes and render pages. Size reduction is not guaranteed. |
| merge-pdf | pdf-lib copies pages | Verify page order using numbered inputs. |
| create-archive | JSZip builds a ZIP | Check duplicate names and extracted bytes. |
| extract-archive | Bounded ZIP reads with path and count checks | One file returns directly. Multiple files return in a new ZIP. |
| archive-converter | Runs 7-Zip in temporary storage | Verify the executable on the deployment host and cleanup after failure. |
| spreadsheet-converter | SheetJS reads XLSX, XLS, CSV, TSV or ODS | CSV and TSV export only the first sheet. Warn before exporting a multi-sheet workbook. |
| website-screenshot, website-to-pdf | Playwright launches Chromium | Check browser availability and network policy. Subrequests pass through [browser routing](../lib/tools/browser.ts). |

## Three forms that cannot complete

AudioConverter, VideoConverter and DocumentConverter post to convert-audio, convert-video and convert-document. All three handlers return 501 when reached. The [media worker](workers.md) only consumes jobs. Starting it alone leaves the browser forms unchanged.

Until integration is complete, indicate unavailability before file selection. For audio and video, create a server-mediated job, poll status and download the finished result. Keep worker credentials on the server. Document conversion also needs an implemented LibreOffice engine.

## Six placeholder pages

CAD, ebook, font, PDF OCR, presentation and vector use ToolPlaceholderPage. Keep them distinct from implemented conversions when counting supported features.

The contact form opens a mailto draft. Delivery depends on the visitor's mail client. Test the subject and body separately from mail delivery.
