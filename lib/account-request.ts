import { getSupabaseBrowserClient } from "@/lib/supabase";

export async function accountRequest<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  const session = (await getSupabaseBrowserClient()?.auth.getSession())?.data.session;
  if (!session) throw Error("Sign in to continue.");
  const result = await fetch(path, {
    method, cache: "no-store", redirect: "error",
    headers: { Authorization: "Bearer " + session.access_token, "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const payload = await result.json();
  if (!result.ok) throw Error((typeof payload.error === "string" ? payload.error : payload.error?.message) ?? payload.message ?? "The request failed.");
  return payload.data;
}
