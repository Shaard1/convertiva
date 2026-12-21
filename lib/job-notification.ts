import { createHmac } from "node:crypto";
import { validatePublicHttpUrl } from "@/lib/security/public-network";

// Optional deployment-owned endpoint. Never accept a destination in a job payload.
export async function notifyCompletion(id: string) {
  const endpoint = process.env.CONVERSION_WEBHOOK_URL;
  const secret = process.env.CONVERSION_WEBHOOK_SECRET;
  if (!endpoint || !secret) return;
  try {
    const url = await validatePublicHttpUrl(endpoint);
    if (url.protocol !== "https:") throw Error("HTTPS required");
    const body = JSON.stringify({ event: "job.finished", id, timestamp: Date.now() });
    const signature = createHmac("sha256", secret).update(body).digest("hex");
    const response = await fetch(url, {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(3000), body,
      headers: { "Content-Type": "application/json", "X-Convertiva-Signature": signature },
    });
    await response.body?.cancel();
    if (!response.ok) throw Error("Delivery failed");
  } catch { console.warn(JSON.stringify({ event: "webhook_delivery_failed", job_id: id })); }
}
