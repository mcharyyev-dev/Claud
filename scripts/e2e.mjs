import { chromium } from "playwright-core";

// Usage: npm run setup && next start, then:
//   BASE_URL=http://localhost:3000 CHROMIUM_BIN=/path/to/chrome node scripts/e2e.mjs
const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const SHOTS = process.env.SHOTS_DIR ?? ".e2e-shots";
await import("node:fs").then((fs) => fs.mkdirSync(SHOTS, { recursive: true }));
let failures = 0;

function check(name, cond, extra = "") {
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${extra ? " — " + extra : ""}`);
  if (!cond) failures++;
}

const browser = await chromium.launch(
  process.env.CHROMIUM_BIN ? { executablePath: process.env.CHROMIUM_BIN } : {},
);

async function login(page, email, home = "/") {
  await page.goto(`${BASE}/login`);
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="password"]', "demo123");
  await Promise.all([page.waitForURL((u) => u.pathname === home), page.click("button")]);
  await page.waitForSelector("h1");
}

// ---- 1. Operations: dispatch board + auto-dispatch ----
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const page = await ctx.newPage();
  await login(page, "ops@falcon.ae");
  check("ops login lands on company dashboard", (await page.textContent("h1"))?.includes("Desert Falcon"));

  await page.goto(`${BASE}/dispatch`);
  const pendingBefore = await page.locator("form button", { hasText: "Auto-dispatch" }).count();
  check("dispatch queue has 3 pending bookings", pendingBefore === 3, `found ${pendingBefore}`);
  await page.screenshot({ path: `${SHOTS}/1-dispatch-before.png`, fullPage: true });

  // 1a. Russian city tour (Coaster + guide) — should succeed with Aman + Maya
  await page.locator("tr", { hasText: "Dubai City Tour" }).locator("button").click();
  await page.waitForURL(/\/bookings\//);
  let body = (await page.textContent("main")) ?? "";
  check("city tour: coaster assigned", /Coaster #\d/.test(body));
  check("city tour: driver ru + HEAVY_BUS (Aman Berdiyew)", body.includes("Aman Berdiyew"));
  check("city tour: guide ru (Maya Rejepowa)", body.includes("Maya Rejepowa"));
  check("city tour: booking DISPATCHED", body.includes("Dispatched"));
  await page.screenshot({ path: `${SHOTS}/2-booking-dispatched.png`, fullPage: true });

  // 1b. Airport transfer (Sedan, no guide) — should succeed
  await page.goto(`${BASE}/dispatch`);
  await page.locator("tr", { hasText: "Airport" }).locator("button").click();
  await page.waitForURL(/\/bookings\//);
  body = (await page.textContent("main")) ?? "";
  check("transfer: sedan assigned", body.includes("Toyota Camry"));
  check("transfer: booking DISPATCHED", body.includes("Dispatched"));

  // 1c. Safari overlapping Maya's city tour — the ONLY ru guide is busy, so
  // the engine must refuse and surface the reason (exception queue).
  await page.goto(`${BASE}/dispatch`);
  await page.locator("tr", { hasText: "Desert Safari" }).locator("button").click();
  await page.waitForURL(/\/bookings\//);
  body = (await page.textContent("main")) ?? "";
  check("safari: dispatch refused (no ru guide free)", body.includes("Dispatch failed"));
  check("safari: machine-readable reason shown", body.includes("guide"));
  await page.screenshot({ path: `${SHOTS}/3-dispatch-conflict.png`, fullPage: true });

  await page.goto(`${BASE}/dispatch`);
  const pendingAfter = await page.locator("form button", { hasText: "Auto-dispatch" }).count();
  check("queue reduced 3 → 1 (safari waits for ops)", pendingAfter === 1, `found ${pendingAfter}`);
  await ctx.close();
}

// ---- 2. Driver: sees trip sheet, accepts and starts ----
{
  const ctx = await browser.newContext({ viewport: { width: 900, height: 1100 } });
  const page = await ctx.newPage();
  await login(page, "aman@falcon.ae", "/my-trips");
  check("driver redirected to My trips", page.url().includes("/my-trips"));
  const body = (await page.textContent("main")) ?? "";
  check("driver sees the city tour trip", body.includes("Dubai City Tour"));
  check("driver sees pickup + pax", body.includes("Marina") && body.includes("18"));
  check("driver sees guide contact", body.includes("Maya Rejepowa"));
  await page.screenshot({ path: `${SHOTS}/4-driver-trips.png`, fullPage: true });

  await page.locator("button", { hasText: "Accept trip" }).first().click();
  await page.locator("button", { hasText: "Start trip" }).first().waitFor({ timeout: 15000 });
  await page.locator("button", { hasText: "Start trip" }).first().click();
  await page.locator(".badge", { hasText: "Started" }).first().waitFor({ timeout: 15000 });
  check("trip is now Started", true);
  await ctx.close();
}

// ---- 3. Guide sees the tour ----
{
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await login(page, "maya@falcon.ae", "/my-tours");
  const body = (await page.textContent("main")) ?? "";
  check(
    "guide sees assigned tour with group size",
    body.includes("Dubai City Tour") && body.includes("18 passengers"),
  );
  await ctx.close();
}

// ---- 4. Tenant isolation: Marina Star admin must NOT see Falcon data ----
{
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await login(page, "admin@marinastar.ae");
  await page.goto(`${BASE}/bookings`);
  const body = (await page.textContent("main")) ?? "";
  check("marina star sees own booking", body.includes("Global Village"));
  check(
    "marina star cannot see Falcon bookings",
    !body.includes("Dubai City Tour") && !body.includes("Desert Safari"),
  );
  await ctx.close();
}

// ---- 5. Super Admin global DB + accountant finance ----
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1200 } });
  const page = await ctx.newPage();
  await login(page, "super@platform.ae", "/admin");
  check("super admin redirected to global view", page.url().includes("/admin"));
  const body = (await page.textContent("main")) ?? "";
  check(
    "sees both companies",
    body.includes("Desert Falcon Tours") && body.includes("Marina Star Transport"),
  );
  check("sees company staff & admins", body.includes("Batyr Orazow") && body.includes("Rustam Kadyrov"));
  await page.screenshot({ path: `${SHOTS}/5-superadmin.png`, fullPage: true });
  await ctx.close();

  const ctx2 = await browser.newContext({ viewport: { width: 1440, height: 1100 } });
  const page2 = await ctx2.newPage();
  await login(page2, "finance@falcon.ae");
  await page2.goto(`${BASE}/finance`);
  const fin = (await page2.textContent("main")) ?? "";
  check("accountant sees VAT position", fin.includes("Net VAT position"));
  await page2.screenshot({ path: `${SHOTS}/6-finance.png`, fullPage: true });
  await page2.goto(`${BASE}/reports`);
  await page2.screenshot({ path: `${SHOTS}/7-reports.png`, fullPage: true });
  await ctx2.close();
}

await browser.close();
console.log(failures === 0 ? "\nALL CHECKS PASSED" : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
