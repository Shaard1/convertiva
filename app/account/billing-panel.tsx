import { useEffect, useState } from "react";
import { accountRequest } from "@/lib/account-request";
import type { BillingState } from "@/lib/subscription-state";
import styles from "./account.module.css";

export function BillingPanel() {
  const [state, setState] = useState<BillingState>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    accountRequest<BillingState>("/api/billing").then(result => {
      if (current) setState(result);
    }).catch(() => {
      if (current) setError("Could not check your test subscription.");
    });
    return () => { current = false; };
  }, [attempt]);

  async function openBilling(destination: "checkout" | "portal") {
    setBusy(true);
    setError("");
    try {
      const path = destination === "portal" ? "/api/billing?portal" : "/api/billing";
      const { url } = await accountRequest<{ url: string }>(path, "POST");
      window.location.assign(url);
    } catch {
      setBusy(false);
      setError("Could not open Stripe. Check the sandbox configuration.");
    }
  }

  return <section className={styles.panel}>
    <h2>Test subscription</h2>
    <p role="status">{error || (!state ? "Checking subscription..." :
      state.status === "none" ? "Free plan. The test subscription includes 300 daily conversions." :
      [state.status.replaceAll("_", " "), state.active ? "300 daily conversions" : "Free allowance",
        state.ending && "Cancellation scheduled"].filter(Boolean).join(" / "))}</p>
    {state?.status === "none" && <button disabled={busy} className="button-primary"
      onClick={() => openBilling("checkout")}>Open test checkout</button>}
    {state?.hasCustomer && <button disabled={busy} onClick={() => openBilling("portal")}>
      Manage subscription and invoices</button>}
    {(state || error) && <button disabled={busy} onClick={() => {
      setState(undefined);
      setError("");
      setAttempt(value => value + 1);
    }}>Refresh status</button>}
  </section>;
}
