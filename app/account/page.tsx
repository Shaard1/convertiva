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

import { Activity, Favorites } from "./activity";
import styles from "./account.module.css";
import type { AuthUser } from "@/types/auth";
import type { UserUsage } from "@/types/usage";

export default function Account() {
  const {user,usage} = useAppShellState();
  return <SitePageShell><section className={styles.wrap}>
    {user ? <Dashboard key={user.id} user={user} usage={usage}/> :
      <><h1>My account</h1><p>Sign in from the navigation bar to manage your account.</p></>}
  </section></SitePageShell>;
}

function Dashboard({user,usage}:{user:AuthUser; usage:UserUsage|null}) {
  const [view,setView] = useState("Overview");
  const [favorites,setFavorites] = useState<string[]>();
  const [history, setHistory] = useState<ConversionHistoryItem[]>([]);
  const [message, setMessage] = useState("");
  const [name, setName] = useState("");
  useEffect(() => {
    let active = true;
    if (user) {
      loadAuthenticatedConversionHistory(user).then(items => { if (active) setHistory(items); });
      getSupabaseBrowserClient()?.auth.getUser().then(({data}) => {
        if (!active || data.user?.id !== user.id) return;
        const metadata = data.user.user_metadata;
        setName(typeof metadata.display_name === "string" ? metadata.display_name : "");
        const list = metadata.favorite_tools;
        setFavorites(Array.isArray(list) ? list.filter(id=>typeof id==="string") : []);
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

  return <>
      <div className={styles.row}><div><h1>My account</h1><p>{user.email}</p></div>
        {usage && <div><strong>{usage.remaining} of {usage.limit} left today</strong>
          <progress aria-label="Daily conversions used" className="block mt-2" max={usage.limit || 1} value={usage.conversionsUsed}/></div>}
      </div>
      <nav aria-label="Account sections">{["Overview","History","Settings"].map(label=>
        <button key={label} aria-current={view===label?"page":undefined} onClick={()=>{setView(label);setMessage("");}}>{label}</button>)}</nav>
      {usage?.limit === 0 && <p role="alert">Account conversions and API access are paused. Contact support for help.</p>}
      <p role="status">{message}</p>
      {view === "Overview" && <div className={styles.grid}><Activity overview/>{favorites && <Favorites initial={favorites}/>}</div>}
      {view === "Settings" && <><section className={styles.panel}><h2>Profile and security</h2>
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
      <button onClick={async()=>{
        const result = await getSupabaseBrowserClient()?.auth.signOut({scope:"others"});
        setMessage(result && !result.error ? "Other sessions signed out. Existing access tokens expire normally." : "Could not sign out other sessions.");
      }}>Sign out on other devices</button></section>
      {process.env.NEXT_PUBLIC_TEST_BILLING === "true" && <section className="space-y-3">
        <h2 className="text-xl font-semibold">Test subscription · 300 daily conversions</h2>
        <button className="button-primary" onClick={() => billing(false)}>Open test checkout</button>
        <button className="ml-3 underline" onClick={() => billing(true)}>Invoices and cancellation</button>
      </section>}
      <details className={styles.panel}><summary>Delete account</summary>
        <p>This permanently removes your account and API keys. Clear your image history and sign in again first.</p>
        <form onSubmit={async event=>{
          event.preventDefault();
          const confirmation=String(new FormData(event.currentTarget).get("confirmation"));
          if (!confirm("Permanently delete this account and its keys?")) return;
          try {
            await accountRequest("/api/account","DELETE",{confirmation});
            await getSupabaseBrowserClient()?.auth.signOut({scope:"local"});
            window.location.replace("/");
          } catch (error) { setMessage(error instanceof Error ? error.message : "Could not delete account."); }
        }}>
          <label>Type DELETE followed by a space and your email <input className="border p-2" required name="confirmation" autoComplete="off"/></label>
          <button>Delete permanently</button>
        </form>
      </details></>}
      {view === "History" && <><Activity overview={false}/><section className={styles.panel}>
      <h2 className="text-2xl font-semibold">Recent images</h2>
      <p>Up to 20 unexpired results · {formatFileSize(history.reduce((sum, item) => sum + item.size, 0))} shown</p>
      {history.map(item => <div key={item.id} className="flex justify-between gap-3 border-b pb-3">
        <a className="truncate underline" href={item.downloadUrl} download={item.fileName}>{item.fileName}</a>
        <button onClick={() => remove(item.id)}>Delete</button>
      </div>)}
      <button onClick={() => remove("all")}>Clear all image history</button>
    </section></>}
  </>;
}
