import assert from "node:assert/strict";
import { chromium } from "playwright-core";

// Check the real app and Supabase SDK against isolated authorization and token fixtures.
const origin = new URL(process.env.ADMIN_TEST_URL || "http://127.0.0.1:3020").origin;
assert.ok(["localhost", "127.0.0.1"].includes(new URL(origin).hostname));
const auth = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).origin;
const browser = await chromium.launch({ headless: true, ...(process.env.BROWSER_EXECUTABLE_PATH
  ? { executablePath:process.env.BROWSER_EXECUTABLE_PATH } : { channel:"msedge" }) });
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(12000);
  let exchanges = 0;
  let authorize;
  let verifierPresent = false;
  await page.route("**/*", async route => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.origin === auth && url.pathname === "/auth/v1/authorize") {
      authorize = url;
      const redirect = new URL(url.searchParams.get("redirect_to"));
      redirect.searchParams.set("code","test-code");
      return route.fulfill({status:302,headers:{location:redirect.href}});
    }
    if (url.origin === auth && url.pathname === "/auth/v1/token" && req.method() === "POST") {
      exchanges++;
      const payload = req.postDataJSON();
      verifierPresent = !!payload.code_verifier && payload.auth_code === "test-code" && url.searchParams.get("grant_type") === "pkce";
      await new Promise(resolve => setTimeout(resolve,200));
      return route.fulfill({json:{
        access_token:"test-only", refresh_token:"test-only", token_type:"bearer", expires_in:3600,
        user:{id:"fixture", email:"fixture@example.invalid", app_metadata:{provider:"google"}},
      }});
    }
    if (url.origin !== origin) return route.abort();
    if (url.pathname === "/api/admin") return route.fulfill({json:{data:{
      now:new Date().toISOString(),accounts:1,expired:0,history:0,processing:0,queued:0,jobs:[],
    }}});
    if (url.pathname.startsWith("/api/")) return route.fulfill({json:{}});
    return route.continue();
  });
  await page.goto(origin + "/admin");
  await page.getByRole("button",{name:"Log in",exact:true}).first().click();
  await page.getByRole("button",{name:"Continue with Google"}).click();
  await page.getByRole("heading",{name:"Overview"}).waitFor();
  assert.equal(new URL(page.url()).pathname,"/admin");
  assert.equal(authorize.searchParams.get("provider"),"google");
  assert.ok(authorize.searchParams.has("code_challenge"));
  assert.equal(verifierPresent,true);
  assert.equal(exchanges,1);
  await page.reload();
  await page.getByRole("heading",{name:"Overview"}).waitFor();
  for (const suffix of ["?error=access_denied", "#error=access_denied", "?code=expired", ""]) {
    // A fragment-only change on the same page does not remount the callback.
    await page.goto("about:blank");
    await page.goto(origin + "/auth/callback" + suffix);
    await page.getByRole("alert").filter({hasText:"Sign-in was cancelled"}).waitFor();
    assert.equal(page.url(),origin + "/auth/callback");
  }
  assert.equal(exchanges,1);
  console.log("Google flow passed: PKCE, one exchange, session reload, admin return and rejected callbacks.");
} finally { await browser.close(); }
