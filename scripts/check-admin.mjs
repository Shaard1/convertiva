import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright-core";

const base = new URL(process.env.ADMIN_TEST_URL || "http://127.0.0.1:3020");
assert.ok(["127.0.0.1", "localhost"].includes(base.hostname));
const project = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).hostname.split(".")[0];
const now = Date.now();
const fixture = {
  now: new Date(now).toISOString(), accounts: 120, queued: 3, processing: 1, expired: 2, history: 5,
  jobs: Array.from({ length: 18 }, (_, i) => ({
    id: "job_" + String(i).padStart(8, "0") + "-1111-4111-8111-111111111111",
    status: ["failed", "processing", "queued", "finished", "finished", "finished"][i] || "finished",
    created_at: new Date(now - (i + 1) * 165000).toISOString(), attempt_count: 1,
    expires_at: new Date(now + 600000).toISOString(), cancelled: false, retryable: i === 0,
    tool: ["video","image","document","audio"][i%4], engine: ["ffmpeg","sharp","libreoffice","ffmpeg"][i%4],
    worker_lease_expires_at: i === 1 ? new Date(now + 120000).toISOString() : null,
  })),
};
const browser = await chromium.launch({ headless:true, ...(process.env.BROWSER_EXECUTABLE_PATH
  ? { executablePath: process.env.BROWSER_EXECUTABLE_PATH } : { channel: "msedge" }) });
await mkdir("test-results/admin", {recursive:true});
try {
  for (const width of [1440, 1024, 768, 375, 320]) {
    const page = await browser.newPage({ viewport:{width,height:960} });
    page.setDefaultTimeout(8000);
    const errors = [];
    let allowed = false;
    let retries = 0;
    const actions = [];
    const account = { id:"test-user", email:"sample@example.invalid", held:false, used:3,
      created_at:fixture.now, keys:[{id:"key",name:"Test key",key_prefix:"sample"}] };
    page.on("pageerror", err => errors.push(err.message));
    await page.route("**/*", route => {
      const url = new URL(route.request().url());
      if (url.origin !== base.origin) return route.abort();
      if (url.pathname === "/api/admin") {
        if (url.searchParams.has("access")) return route.fulfill({json:{data:{isAdmin:allowed}}});
        if (!allowed) return route.fulfill({status:403,json:{error:"Administrator access required."}});
        if (url.searchParams.get("section") === "accounts") return route.fulfill({json:{data:{accounts:[account],more:false}}});
        if (url.searchParams.get("section") === "audit") return route.fulfill({json:{data:{events:actions.map((action,i) => ({
          id:String(i),action,actor_id:"admin",target:"test-user",created_at:fixture.now,
        })),more:false}}});
        if (route.request().method() === "POST") {
          const action = url.searchParams.get("action");
          actions.push(action);
          if (action === "retry") retries++;
          if (action === "hold") account.held = true;
          if (action === "resume") account.held = false;
          if (action === "revoke") account.keys = [];
        }
        return route.fulfill({json:{data:fixture}});
      }
      if (url.pathname.startsWith("/api/")) return route.fulfill({json:{}});
      return route.continue();
    });
    await page.goto(new URL("/admin", base).href);
    await page.getByText(/Log in with an administrator/).waitFor();
    assert.equal(await page.locator('a[href="/admin"]').count(),0);
    await page.evaluate(({ project, now }) => {
      localStorage.setItem("sb-" + project + "-auth-token", JSON.stringify({
        access_token:"test-only", refresh_token:"test-only", expires_at: Math.floor(now/1000)+3600,
        user:{ id:"fixture", email:"fixture@example.invalid" },
      }));
    }, {project,now});
    await page.reload();
    await page.getByText("Administrator access required.", {exact:true}).waitFor();
    assert.equal(await page.locator("table").count(),0);
    assert.equal(await page.locator('a[href="/admin"]').count(),0);
    allowed = true;
    await page.getByRole("button",{name:"Check again"}).click();
    await page.getByRole("heading",{name:"Overview"}).waitFor();
    const fits = async () => assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, "overflow at " + width);
    await fits();
    await page.screenshot({path:"test-results/admin/overview-" + width + ".png"});
    await page.getByRole("button",{name:"View all"}).click();
    await page.getByLabel("Filter by status").selectOption("failed");
    assert.equal(await page.locator("tbody tr").count(),1);
    await page.getByRole("button",{name:"Retry"}).click();
    await page.getByText("Job returned to the queue.").waitFor();
    assert.equal(retries,1);
    await fits();
    page.on("dialog",dialog => dialog.accept());
    await page.getByLabel("Filter by status").selectOption("queued");
    await page.getByRole("button",{name:"Cancel",exact:true}).click();
    await page.getByText("Job cancelled.").waitFor();
    await page.getByRole("button",{name:"Accounts",exact:true}).click();
    await page.getByRole("button",{name:"Pause access"}).click();
    await page.getByRole("button",{name:"Resume access"}).click();
    await page.getByText(/Account details/).click();
    await page.getByRole("button",{name:"Revoke key"}).click();
    await page.getByText(/0 enabled API keys/).waitFor();
    await fits();
    await page.getByRole("button",{name:"Audit log"}).click();
    await page.getByText("revoke",{exact:true}).waitFor();
    assert.deepEqual(actions,["retry","cancel","hold","resume","revoke"]);
    await fits();
    await page.getByRole("button",{name:"Workers", exact:true}).click();
    await page.getByText("Worker leases").waitFor();
    await fits();
    await page.getByRole("button",{name:"Retention", exact:true}).click();
    await page.getByText("Expired records awaiting cleanup").waitFor();
    await fits();
    await page.goto(new URL("/formats",base).href);
    if (width < 1024) await page.getByRole("button",{name:"Open navigation menu",exact:true}).click();
    const menu = page.getByRole("navigation",{name:width < 1024 ? "Mobile navigation" : "Primary navigation"});
    await menu.getByRole("link",{name:"Admin",exact:true}).waitFor();
    await fits();
    assert.deepEqual(errors,[]);
    await page.close();
    console.log("Admin UI passed at",width);
  }
} finally { await browser.close(); }
