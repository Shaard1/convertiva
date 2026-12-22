"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { LoaderCircle } from "lucide-react";
import { getSupabaseBrowserClient } from "@/lib/supabase";

export default function AuthCallbackPage() {
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function handleCallback() {
      const url = new URL(window.location.href);
      const fragment = new URLSearchParams(url.hash.slice(1));
      const failed = [url.searchParams,fragment].some(params => params.has("error") || params.has("error_description"));
      if (failed || (!url.searchParams.has("code") && !fragment.has("access_token"))) {
        throw Error("Incomplete callback");
      }
      const supabase = getSupabaseBrowserClient();
      if (!supabase) throw Error("Missing authentication configuration");

      // initialize() shares the SDK's in-flight exchange, including in React Strict Mode.
      const { error } = await supabase.auth.initialize();
      if (error || new URL(window.location.href).searchParams.has("code")) throw Error("Callback rejected");
      const session = await supabase.auth.getSession();
      if (session.error || !session.data.session) throw Error("Missing session");
      if (active) window.location.replace(url.searchParams.get("next") === "admin" ? "/admin" : "/");
    }
    void handleCallback().catch(() => {
      if (!active) return;
      window.history.replaceState(window.history.state, "", "/auth/callback");
      setError("Sign-in was cancelled or the link expired. Try signing in again in this browser.");
    });
    return () => { active = false; };
  }, []);

  return (
    <main className="auth-page mx-auto flex min-h-screen max-w-xl items-center justify-center px-6">
      <div className="w-full rounded-3xl border bg-[var(--card)] p-8 text-center">
        <h1 className="mb-6">Signing you in</h1>
        {error ? (
          <><p role="alert" className="mb-4 text-sm text-[var(--danger)]">{error}</p>
          <Link className="underline" href="/">Return to Convertiva</Link></>
        ) : (
          <div role="status" className="inline-flex items-center gap-2 text-sm text-[var(--muted-foreground)]">
            <LoaderCircle className="h-4 w-4 animate-spin" />
            Completing sign in...
          </div>
        )}
      </div>
    </main>
  );
}
