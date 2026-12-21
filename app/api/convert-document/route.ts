import { handleToolRequest } from "@/lib/tools/routeUtils";
import { submitBrowserJob } from "@/lib/browser-jobs";

export async function POST(request: Request) {
  return handleToolRequest(request, "convert_document", "Could not queue document.",
    () => submitBrowserJob(request, "document"));
}
