"use client";

import { useEffect, useState } from "react";
import { SitePageShell } from "@/components/SitePageShell";
import { useAppShellState } from "@/hooks/useAppShellState";
import { accountRequest } from "@/lib/account-request";
import { updatePassword } from "@/lib/auth";
import { loadAuthenticatedConversionHistory } from "@/lib/conversion-history";
import { formatFileSize } from "@/lib/format";
import { getSupabaseBrowserClient } from "@/lib/supabase";
import type { ConversionHistoryItem } from "@/types/converter";

export default function Account() {
  const { user, usage } = useAppShellState();
  const [history, setHistory] = useState<ConversionHistoryItem[]>([]);
  const [message, setMessage] = useState("");
  const [name, setName] = useState("");
  useEffect(() => {
    let active = true;
    if (user) {
      loadAuthenticatedConversionHistory(user).then(items => { if (active) setHistory(items); });
      getSupabaseBrowserClient()?.auth.getUser().then(({data}) => {
        if (active) setName(data.user?.user_metadata.display_name ?? "");
      });
    }
    return () => { active = false; };
  }, [user]);

  async function billing(portal: boolean) {
    try {
      const { url } = await accountRequest<{ url: string }>("/api/billing" + (portal ? "?portal" : ""), "POST");
      window.location.assign(url);
    } catch { setMessage("Test billing is unavailable. Check the sandbox configuration."); }
  }

  async function remove(id: string) {
    if (!confirm(id === "all" ? "Permanently delete all saved image history?" : "Permanently delete this file?")) return;
    try {
      for (;;) {
        const { deleted } = await accountRequest<{ deleted: number }>("/api/account/history?id=" + encodeURIComponent(id), "DELETE");
        if (id !== "all" || deleted < 100) break;
      }
      setHistory(rows => rows.filter(row => id !== "all" && row.id !== id));
      setMessage("History updated.");
    } catch { setMessage("Could not finish deleting history. Refresh to check remaining files."); }
  }

  return <SitePageShell><section className="mx-auto max-w-3xl space-y-7 px-6 py-16">
    <h1 className="text-4xl font-semibold">Account</h1>
    {!user ? <p>Sign in from the navigation bar to manage your account.</p> : <>
      {usage?.limit === 0 && <p role="alert">Account conversions and API access are paused. Contact support for help.</p>}
      <p>{user.email} · {usage?.remaining} conversions remaining today</p>
      <form className="flex flex-wrap gap-3" onSubmit={async e => {
        e.preventDefault();
        const result = await getSupabaseBrowserClient()?.auth.updateUser({ data: { display_name: name.trim() } });
        setMessage(result && !result.error ? "Profile saved." : "Could not save profile.");
      }}>
        <label>Display name <input className="rounded-lg border p-2" maxLength={80} value={name} onChange={e => setName(e.target.value)} /></label>
        <button className="underline">Save profile</button>
      </form>
      <form className="flex flex-wrap gap-3" onSubmit={async e => {
        e.preventDefault();
        const form = e.currentTarget;
        const result = await updatePassword(String(new FormData(form).get("password")));
        setMessage(result.error ?? "Password updated.");
        if (!result.error) form.reset();
      }}>
        <label>New password <input required type="password" name="password" autoComplete="new-password" minLength={12} className="rounded-lg border p-2" /></label>
        <button className="underline">Change password</button>
      </form>
      {process.env.NEXT_PUBLIC_TEST_BILLING === "true" && <section className="space-y-3">
        <h2 className="text-xl font-semibold">Test subscription · 300 daily conversions</h2>
        <button className="button-primary" onClick={() => billing(false)}>Open test checkout</button>
        <button className="ml-3 underline" onClick={() => billing(true)}>Invoices and cancellation</button>
      </section>}
      <p role="status">{message}</p>
      <h2 className="text-2xl font-semibold">Recent images</h2>
      <p>Up to 20 unexpired results · {formatFileSize(history.reduce((sum, item) => sum + item.size, 0))} shown</p>
      {history.map(item => <div key={item.id} className="flex justify-between gap-3 border-b pb-3">
        <a className="truncate underline" href={item.downloadUrl} download={item.fileName}>{item.fileName}</a>
        <button onClick={() => remove(item.id)}>Delete</button>
      </div>)}
      {!!history.length && <button onClick={() => remove("all")}>Clear all image history</button>}
    </>}
  </section></SitePageShell>;
}
