import { authenticateSupabaseUser } from "@/lib/api-keys";
import { createApiSuccessResponse, handleApiRequest, PublicApiError } from "@/lib/api/http";
import { getSupabaseAdminClient } from "@/lib/supabase-server";

export function GET(request: Request) {
  return handleApiRequest(request, "account_activity", "Could not load activity.", async context => {
    const { id } = await authenticateSupabaseUser(request);
    const db = getSupabaseAdminClient()!;
    const file = new URL(request.url).searchParams.get("file");
    const now = new Date();
    if (file) {
      const { data, error } = await db.from("conversion_platform_files")
        .select("file_name,storage_path,job_id,conversion_platform_jobs!inner(user_id,status,expires_at)")
        .eq("id", file).eq("role", "output").eq("conversion_platform_jobs.user_id",id)
        .eq("conversion_platform_jobs.status","finished").gt("conversion_platform_jobs.expires_at",now.toISOString())
        .maybeSingle();
      if (error || !data?.storage_path?.startsWith(data.job_id + "/outputs/"))
        throw new PublicApiError("MISSING_FILE","File expired or unavailable.",404);
      const job = Array.isArray(data.conversion_platform_jobs) ? data.conversion_platform_jobs[0] : data.conversion_platform_jobs;
      const seconds = Math.min(60,Math.floor((Date.parse(job.expires_at)-Date.now())/1000));
      if (!(seconds > 0)) throw new PublicApiError("EXPIRED","File expired.",404);
      const signed = await db.storage.from("conversion-platform-files")
        .createSignedUrl(data.storage_path, seconds, { download: data.file_name });
      if (signed.error) throw signed.error;
      return createApiSuccessResponse(context, {url:signed.data.signedUrl});
    }
    const start = new Date(now.getTime()-6*86400000).toISOString().slice(0,10);
    const [jobs,usage] = await Promise.all([
      db.from("conversion_platform_jobs")
        .select("id,status,created_at,expires_at,tool:task_payload->>tool,format:task_payload->>output_format,conversion_platform_files(id,file_name,role)")
        .eq("user_id",id).gt("expires_at",now.toISOString()).order("created_at",{ascending:false}).limit(30),
      db.from("conversion_usage").select("date,conversions_used").eq("user_id",id).gte("date",start),
    ]);
    if (jobs.error || usage.error) throw Error("Activity query failed");
    return createApiSuccessResponse(context,{
      days: Array.from({length:7},(_,i)=>{
        const date = new Date(now.getTime()-(6-i)*86400000).toISOString().slice(0,10);
        return {date,count:usage.data.find(row=>row.date===date)?.conversions_used ?? 0};
      }),
      jobs: jobs.data.map(({conversion_platform_files: files,...job})=>({
        ...job, files:job.status==="finished" ? files.filter(f=>f.role==="output") : [],
      })),
    });
  });
}
