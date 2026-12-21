import {
  createApiSuccessResponse,
  handleApiRequest,
} from "@/lib/api/http";
import { cleanupExpiredConversionJobs } from "@/lib/conversion-jobs";
import { assertAuthorizedCronRequest } from "@/lib/cron-auth";
import { assertAuthorizedWorkerRequest } from "@/lib/worker-auth";

import { getSupabaseAdminClient } from "@/lib/supabase-server";

async function purgeHistory() {
  const db = getSupabaseAdminClient();
  if (!db) return 0;
  const { data, error } = await db.from("conversion_history").select("id,storage_path,user_id")
    .lt("expires_at", new Date().toISOString()).order("expires_at").limit(500);
  if (error) throw error;
  const paths = data.filter(row => row.storage_path.startsWith(row.user_id + "/")).map(row => row.storage_path);
  if (paths.length) {
    const removal = await db.storage.from("converted-images").remove(paths);
    if (removal.error) throw removal.error;
  }
  if (data.length) {
    const deletion = await db.from("conversion_history").delete().in("id", data.map(row => row.id));
    if (deletion.error) throw deletion.error;
  }
  return data.length;
}

export const runtime = "nodejs";
export const maxDuration = 60;

const SCHEDULED_CLEANUP_MAX_BATCHES = 10;

async function cleanupExpiredJobBacklog() {
  let batchesProcessed = 0;
  let deletedJobs = 0;
  let deletedObjects = 0;
  let hasMore = false;

  while (batchesProcessed < SCHEDULED_CLEANUP_MAX_BATCHES) {
    const result = await cleanupExpiredConversionJobs();

    batchesProcessed += 1;
    deletedJobs += result.deletedJobs;
    deletedObjects += result.deletedObjects;
    hasMore = result.hasMore;

    if (!hasMore) {
      break;
    }
  }

  return {
    batchesProcessed,
    deletedJobs,
    deletedObjects,
    hasMore,
  };
}

export async function POST(request: Request) {
  return handleApiRequest(
    request,
    "cleanup_expired_conversion_jobs",
    "Expired conversion jobs could not be cleaned up.",
    async (context) => {
      assertAuthorizedWorkerRequest(request);
      const result = await cleanupExpiredConversionJobs();

      return createApiSuccessResponse(context, result);
    },
  );
}

export async function GET(request: Request) {
  return handleApiRequest(
    request,
    "scheduled_cleanup_expired_conversion_jobs",
    "Expired conversion jobs could not be cleaned up.",
    async (context) => {
      assertAuthorizedCronRequest(request);
      const historyDeleted = await purgeHistory();
      const result = { ...await cleanupExpiredJobBacklog(), historyDeleted };

      return createApiSuccessResponse(context, result);
    },
  );
}
