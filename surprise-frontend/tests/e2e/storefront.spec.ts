import { expect, test } from "@playwright/test";
import { E2E } from "./settings";

test.beforeEach(({ page }) => {
  // Any uncaught error, including a hydration mismatch, fails the test.
  page.on("pageerror", (error) => {
    throw error;
  });
});

test("home page shows every section and loads more products", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "Sureprise" })).toBeVisible();
  await expect(page.getByText(/Sale ends in: \d+d \d\d:\d\d:\d\d/)).toBeVisible();
  const categories = page.getByRole("region", { name: "Categories" });
  await expect(categories.getByRole("link")).toHaveCount(16);

  const products = page.getByRole("region", { name: "Just For You" }).getByRole("listitem");
  await expect(products).toHaveCount(12);
  await page.getByRole("button", { name: "Load More" }).click();
  await expect(products).toHaveCount(24);
});

test("category menu opens, navigates and closes itself", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "All Categories" }).click();
  const menu = page.locator("#all-categories-menu");
  await expect(menu).toBeVisible();
  await menu.getByRole("link", { name: "Weddings" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Weddings" })).toBeVisible();
  await expect(menu).toBeHidden();
});

test("products can be sorted by price", async ({ page }) => {
  await page.goto("/categories/pets");
  const names = page.getByRole("main").getByRole("heading", { level: 3 });
  await expect(names).toHaveCount(3);
  await page.getByLabel("Sort by").selectOption("price-asc");
  await expect(names).toHaveText(["Pets Secret Envelope", "Pets Mystery Bag", "Pets Surprise Box"]);
});

test("a product leads to its shop, which lists only its own products", async ({ page }) => {
  await page.goto("/products/pets-surprise-box");
  await page.getByRole("main").getByRole("link", { name: "Sureprise" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Sureprise" })).toBeVisible();
  const products = page.getByRole("main").getByRole("listitem");
  await expect(products).toHaveCount(12);
  await page.getByRole("button", { name: "Load More" }).click();
  await expect(products).toHaveCount(24);
});

test("search finds products and explains an empty result", async ({ page }) => {
  await page.goto("/");
  const box = page.getByRole("searchbox", { name: "Search products" });
  await box.fill("wedding");
  await box.press("Enter");
  await expect(page.getByRole("heading", { name: "Results for “wedding”" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Weddings Surprise Box" })).toBeVisible();
  await box.fill("zzzz");
  await box.press("Enter");
  await expect(page.getByText("Nothing matched")).toBeVisible();
});

test("cart keeps its contents and updates totals", async ({ page }) => {
  await page.goto("/products/pets-mystery-bag");
  await page.getByRole("button", { name: "Add to Cart" }).click();
  await page.getByRole("button", { name: "Add to Cart" }).click();
  await expect(page.getByText("Added. You have 2 in your cart.")).toBeVisible();
  await page.getByRole("link", { name: /My Cart 2 items/ }).click();
  await expect(page.getByText("Total: ₱1,998.00")).toBeVisible();
  await page.getByRole("button", { name: "Add one Pets Mystery Bag" }).click();
  await expect(page.getByText("Total: ₱2,997.00")).toBeVisible();
  await page.reload();
  await expect(page.getByText("Total: ₱2,997.00")).toBeVisible();

  // Going back to the product and adding again must not show the cart as it was before.
  await page.getByRole("link", { name: "Pets Mystery Bag" }).click();
  await page.getByRole("button", { name: "Add to Cart" }).click();
  await page.getByRole("link", { name: /My Cart 4 items/ }).click();
  await expect(page.getByText("Total: ₱3,996.00")).toBeVisible();
  await page.getByRole("button", { name: "Remove Pets Mystery Bag from cart" }).click();
  await expect(page.getByText("Your cart is empty.")).toBeVisible();
});

test("browsing never asks the server for the cart or account", async ({ page }) => {
  const dynamic: string[] = [];
  let prefetches = 0;
  page.on("response", (response) => {
    const { pathname } = new URL(response.url());
    if (!["/cart", "/account"].includes(pathname)) return;
    prefetches++;
    // Static shells are served from the cache. Anything else means a prefetch ran the page.
    if (!/HIT|PRERENDER|STALE/.test(response.headers()["x-nextjs-cache"] ?? "")) dynamic.push(response.url());
  });
  await page.goto("/");
  await page.getByRole("link", { name: "Track your orders" }).scrollIntoViewIfNeeded();
  await page.waitForLoadState("networkidle");
  expect(prefetches).toBeGreaterThan(0);
  expect(dynamic).toEqual([]);
});

test("the signed-in header still fits on one line", async ({ page }) => {
  await page.context().addCookies([{ name: "signed_in", value: "1", url: E2E.appUrl }]);
  await page.goto("/");
  const top = async (name: string) => (await page.getByRole("banner").getByRole("link", { name, exact: true }).boundingBox())!.y;
  await expect(page.getByRole("banner").getByRole("link", { name: "Account" })).toBeVisible();
  expect(Math.abs((await top("Account")) - (await top("Home")))).toBeLessThan(10);
});

test("no page scrolls sideways", async ({ page }) => {
  for (const path of ["/", "/categories", "/products/pets-mystery-bag", "/shops/sureprise", "/sell", "/login", "/cart"]) {
    await page.goto(path);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, path).toBeLessThanOrEqual(0);
  }
});
