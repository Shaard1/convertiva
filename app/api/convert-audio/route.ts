import { handleToolRequest } from "@/lib/tools/routeUtils";
import { submitBrowserJob } from "@/lib/browser-jobs";

export async function POST(request: Request) {
  return handleToolRequest(request, "convert_audio", "Could not queue audio.",
    () => submitBrowserJob(request, "audio"));
}
