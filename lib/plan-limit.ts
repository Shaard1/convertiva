import type { SupabaseClient } from "@supabase/supabase-js";
import { AUTHENTICATED_DAILY_LIMIT } from "@/lib/constants";

export async function accountLimit(db: SupabaseClient, id: string) {
  if (process.env.NEXT_PUBLIC_TEST_BILLING !== "true") return AUTHENTICATED_DAILY_LIMIT;
  const { data, error } = await db.from("test_billing").select("active").eq("user_id", id).maybeSingle();
  if (error || !data?.active) return AUTHENTICATED_DAILY_LIMIT;
  return 300;
}
