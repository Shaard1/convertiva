import type { SupabaseClient } from "@supabase/supabase-js";
import { AUTHENTICATED_DAILY_LIMIT } from "@/lib/constants";

export async function isAccountHeld(db: SupabaseClient, id: string) {
  const { data, error } = await db.from("conversion_account_holds").select("user_id").eq("user_id", id).maybeSingle();
  if (error) throw new Error("Could not check conversion access.");
  return Boolean(data);
}

export async function accountLimit(db: SupabaseClient, id: string) {
  if (await isAccountHeld(db, id)) return 0;
  if (process.env.NEXT_PUBLIC_TEST_BILLING !== "true") return AUTHENTICATED_DAILY_LIMIT;
  const { data, error } = await db.from("test_billing").select("active").eq("user_id", id).maybeSingle();
  if (error || !data?.active) return AUTHENTICATED_DAILY_LIMIT;
  return 300;
}
