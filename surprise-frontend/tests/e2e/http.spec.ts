import { expect, test } from "@playwright/test";
import { E2E } from "./settings";

test("public pages can be cached by a CDN and set no cookies", async ({ request }) => {
  for (const path of ["/", "/categories", "/categories/pets", "/products/pets-surprise-box", "/shops/sureprise", "/sell", "/login"]) {
    const response = await request.get(path);
    expect(response.status(), path).toBe(200);
    expect(response.headers()["cache-control"], path).toMatch(/s-maxage=\d+/);
    expect(response.headers()["set-cookie"], path).toBeUndefined();
  }
});

test("missing products and categories answer 404", async ({ request }) => {
  for (const path of ["/products/does-not-exist", "/categories/does-not-exist", "/shops/does-not-exist", "/nope"]) {
    expect((await request.get(path)).status(), path).toBe(404);
  }
});

test("product API validates its input", async ({ request }) => {
  const ok = await request.get("/api/products?category=pets&sort=price-asc");
  expect(ok.headers()["cache-control"]).toContain("s-maxage=300");
  expect((await ok.json()).products).toHaveLength(3);
  expect((await request.get("/api/products?bust=1")).status()).toBe(400);
  expect((await request.get("/api/products?cursor=abc")).status()).toBe(400);
  expect((await request.get("/api/products?category=nope")).status()).toBe(404);
  expect((await request.get("/api/products?shop=nope")).status()).toBe(404);
});

test("private pages send visitors to login", async ({ request }) => {
  for (const path of ["/account", "/checkout", "/seller", "/seller/orders", "/seller/delivery", "/seller/payouts", "/admin/orders", "/admin/payouts", "/admin/settings", "/admin/sellers", "/admin/sellers/1", "/admin/sellers/1/document", "/orders/00000000-0000-4000-8000-000000000000"]) {
    const response = await request.get(path, { maxRedirects: 0 });
    expect(response.status(), path).toBe(307);
    expect(response.headers().location, path).toContain("/login?next=");
  }
});

test("a made-up session cookie does not get in", async ({ browser }) => {
  const context = await browser.newContext({ baseURL: E2E.appUrl });
  await context.addCookies([{ name: "better-auth.session_token", value: "forged.signature", url: E2E.appUrl }]);
  const page = await context.newPage();
  await page.goto("/account");
  await expect(page).toHaveURL(/\/login/);
  await context.close();
});

test("webhook and maintenance endpoints reject unsigned calls", async ({ request }) => {
  const forged = { data: { "data": { type: "checkout_session.payment.paid" } } };
  expect((await request.post("/api/webhooks/paymongo", forged)).status()).toBe(401);
  expect((await request.get("/api/cron/maintenance")).status()).toBe(401);
  const authorized = await request.get("/api/cron/maintenance", {
    headers: { Authorization: `Bearer ${E2E.appEnv.CRON_SECRET}` },
  });
  expect(await authorized.json()).toEqual({
    releasedOrders: expect.any(Number),
    endedSales: expect.any(Number),
    emailedSellers: expect.any(Number),
    finishedRefunds: expect.any(Number),
  });
});

test("security headers are present", async ({ request }) => {
  const headers = (await request.get("/")).headers();
  expect(headers["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(headers["x-content-type-options"]).toBe("nosniff");
  expect(headers["x-powered-by"]).toBeUndefined();
});
