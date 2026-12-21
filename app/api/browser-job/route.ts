import { readBrowserJob } from "@/lib/browser-jobs";
import { handleToolRequest } from "@/lib/tools/routeUtils";

export function GET(request: Request) {
  return handleToolRequest(request, "browser_job", "Could not read conversion.", () => readBrowserJob(request));
}

export const DELETE = GET;
