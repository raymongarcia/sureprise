import { randomBytes, randomUUID } from "node:crypto";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { Client } from "pg";
import sharp from "sharp";
import { closeWindows, newAccount } from "./helpers";
import { E2E } from "./settings";

async function query(text: string, values: unknown[] = []) {
  const client = new Client({ connectionString: E2E.appEnv.DATABASE_URL });
  await client.connect();
  try {
    return (await client.query(text, values)).rows;
  } finally {
    await client.end();
  }
}

/** Signs in a new account that already has an approved shop. Applying is covered in sellers.spec.ts. */
async function newSeller(browser: Browser) {
  const { page, email } = await newAccount(browser);
  const slug = `shop-${randomUUID()}`;
  await query(
    `INSERT INTO sellers (owner_id, slug, name, status, approved) SELECT id, $2, $2, 'approved', true FROM users WHERE email = $1`,
    [email, slug],
  );
  return { page, slug };
}

const photo = async (width: number, height: number, background = "tomato") => ({
  name: "photo.jpg",
  mimeType: "image/jpeg",
  buffer: await sharp({ create: { width, height, channels: 3, background } }).jpeg().toBuffer(),
});

async function fillProduct(page: Page, name: string) {
  await page.getByLabel("Name").fill(name);
  await page.getByLabel("Description").fill("Twelve red roses");
  await page.getByLabel("Category").selectOption("Romantic");
  await page.getByLabel("Price in pesos", { exact: true }).fill("1,500");
  await page.getByLabel("Stock").fill("5");
}

const loadedWidth = (page: Page, name: string) =>
  page.getByRole("img", { name }).evaluate((image: HTMLImageElement) => image.decode().then(() => image.naturalWidth));

/** Opens a product from the seller's list. The reload drops the earlier form, which Next.js keeps hidden in the page. */
async function openProduct(page: Page, name: string) {
  await page.getByRole("link", { name: new RegExp(name) }).click();
  await page.waitForURL(/\/seller\/products\/\d+$/);
  await page.reload();
}

const save = (page: Page) => page.getByRole("button", { name: "Save changes" }).click();

test.afterEach(closeWindows);

test("a seller adds, changes and hides a product", async ({ browser, page: buyer, request }) => {
  test.setTimeout(60_000);
  const { page: seller, slug } = await newSeller(browser);
  const name = `Rose Box ${randomUUID().slice(0, 8)}`;

  // The shop page is cached while empty, so this also checks that adding a product refreshes it.
  await buyer.goto(`/shops/${slug}`);
  await expect(buyer.getByText("This shop has not added any products yet.")).toBeVisible();

  await seller.goto("/seller");
  await seller.getByRole("link", { name: "Add a product" }).click();
  await fillProduct(seller, name);
  await seller.getByLabel("Sale price in pesos").fill("1600");
  await seller.getByLabel("Last day of the sale").fill("2099-12-31");
  await seller.getByRole("button", { name: "Add product" }).click();
  await expect(seller.getByText("Make the sale price lower than the regular price")).toBeVisible();
  await expect(seller.getByLabel("Name")).toHaveValue(name);
  await expect(seller.getByLabel("Category")).toHaveValue(/\d+/);
  await seller.getByLabel("Sale price in pesos").fill("999");
  await seller.getByLabel("Photo").setInputFiles(await photo(800, 600));
  await seller.getByRole("button", { name: "Add product" }).click();
  await expect(seller.getByRole("heading", { name: "Your products (1)" })).toBeVisible();

  await buyer.reload();
  await buyer.getByRole("link", { name }).click();
  await expect(buyer.getByRole("heading", { level: 1, name })).toBeVisible();
  await buyer.reload(); // Drops the shop page, which stays hidden in the document with the same prices.
  await expect(buyer.getByText("₱999.00")).toBeVisible();
  await expect(buyer.getByText("₱1,500.00")).toBeVisible();
  expect(await loadedWidth(buyer, name)).toBeGreaterThan(0);
  const productUrl = buyer.url();

  // Two are sold while the seller has the form open. Adding three must not bring those back.
  await openProduct(seller, name);
  await expect(seller.getByLabel("Price in pesos", { exact: true })).toHaveValue("1500");
  await expect(seller.getByLabel("Last day of the sale")).toHaveValue("2099-12-31");
  await query("UPDATE products SET stock = stock - 2 WHERE name = $1", [name]);
  await seller.getByLabel("Stock").fill("8");
  await seller.getByLabel("Sale price in pesos").fill("");
  await seller.getByLabel("Last day of the sale").fill("");
  await seller.getByLabel("Description").fill("Twenty-four red roses");
  await save(seller);
  await expect(seller.getByText("Saved. Your shop is up to date.")).toBeVisible();
  await expect(seller.getByLabel("Stock")).toHaveValue("6");
  await expect(seller.getByLabel("Description")).toHaveValue("Twenty-four red roses");

  await buyer.goto(productUrl);
  await expect(buyer.getByText("Twenty-four red roses")).toBeVisible();
  await expect(buyer.getByText("₱1,500.00")).toBeVisible();
  await expect(buyer.getByText("₱999.00")).toHaveCount(0);

  // Hiding it takes the page away at once.
  await seller.getByLabel("Show this product to buyers").uncheck();
  await save(seller);
  await expect(seller.getByText("Saved. Your shop is up to date.")).toBeVisible();
  await expect(seller.getByLabel("Show this product to buyers")).not.toBeChecked();
  expect((await request.get(productUrl)).status()).toBe(404);
  await seller.goto("/seller");
  await expect(seller.getByText("Hidden")).toBeVisible();
});

test("photos are made smaller, replaced and removed", async ({ browser, request }) => {
  const { page } = await newSeller(browser);
  const name = `Photo ${randomUUID().slice(0, 8)}`;
  const imageUrl = async () => (await query("SELECT image_url FROM products WHERE name = $1", [name]))[0]?.image_url as string | null;

  // Random dots do not compress, which makes this as heavy as a real phone photo.
  const noise = await sharp(randomBytes(3000 * 2000 * 3), { raw: { width: 3000, height: 2000, channels: 3 } }).jpeg({ quality: 95 }).toBuffer();
  expect(noise.length).toBeGreaterThan(5_000_000);
  await page.goto("/seller/products/new");
  await fillProduct(page, name);
  await page.getByLabel("Photo").setInputFiles({ name: "phone.jpg", mimeType: "image/jpeg", buffer: noise });
  await page.getByRole("button", { name: "Add product" }).click();
  await expect(page.getByRole("heading", { name: "Your products (1)" })).toBeVisible();
  const first = (await imageUrl())!;
  const stored = await request.get(first);
  expect(stored.headers()["cache-control"]).toContain("immutable");
  expect(await sharp(await stored.body()).metadata()).toMatchObject({ format: "webp", width: 1600, height: 1067 });

  await openProduct(page, name);
  await page.getByLabel("Replace the photo").setInputFiles({ name: "fake.jpg", mimeType: "image/jpeg", buffer: Buffer.from("not a photo") });
  await save(page);
  await expect(page.getByText("Choose a JPG, PNG or WebP photo")).toBeVisible();
  expect(await imageUrl()).toBe(first);

  await page.getByLabel("Replace the photo").setInputFiles(await photo(200, 200, "teal"));
  await save(page);
  await expect(page.getByText("Saved. Your shop is up to date.")).toBeVisible();
  const second = (await imageUrl())!;
  expect(second).not.toBe(first);
  await expect(async () => expect((await request.get(first)).status()).toBe(404)).toPass({ timeout: 5_000 });

  await page.getByLabel("Remove the photo").check();
  await save(page);
  await expect(page.getByRole("img", { name: "Current photo" })).toHaveCount(0);
  expect(await imageUrl()).toBeNull();
});

test("sellers cannot open or change each other's products", async ({ browser }) => {
  const rosa = await newSeller(browser);
  const ben = await newSeller(browser);
  const name = `Private ${randomUUID().slice(0, 8)}`;
  await rosa.page.goto("/seller/products/new");
  await fillProduct(rosa.page, name);
  await rosa.page.getByRole("button", { name: "Add product" }).click();
  await expect(rosa.page.getByRole("heading", { name: "Your products (1)" })).toBeVisible();
  const [{ id }] = (await query("SELECT id FROM products WHERE name = $1", [name])) as [{ id: number }];

  await ben.page.goto(`/seller/products/${id}`);
  await expect(ben.page.getByRole("heading", { name: "We could not find that page" })).toBeVisible();

  // Ben sends his own form with the id of Rosa's product in it.
  const benProduct = `Ben ${randomUUID().slice(0, 8)}`;
  await ben.page.goto("/seller/products/new");
  await fillProduct(ben.page, benProduct);
  await ben.page.getByRole("button", { name: "Add product" }).click();
  await openProduct(ben.page, benProduct);
  await ben.page.getByLabel("Name").fill("Taken over");
  await ben.page.locator('input[name="id"]').evaluate((input: HTMLInputElement, value) => (input.value = value), String(id));
  await save(ben.page);
  await expect(ben.page.getByText("We could not find this product in your shop.")).toBeVisible();
  expect(await query("SELECT name FROM products WHERE id = $1", [id])).toEqual([{ name }]);
});

test("a suspended seller cannot save a form that is already open", async ({ browser }) => {
  const { page, slug } = await newSeller(browser);
  await page.goto("/seller/products/new");
  await fillProduct(page, "Too late");
  await query("UPDATE sellers SET status = 'suspended', approved = false, status_reason = 'Testing' WHERE slug = $1", [slug]);
  await page.getByRole("button", { name: "Add product" }).click();
  await expect(page.getByRole("heading", { name: `${slug} is suspended` })).toBeVisible();
  expect(await query("SELECT count(*)::int AS total FROM products p JOIN sellers s ON s.id = p.seller_id WHERE s.slug = $1", [slug])).toEqual([{ total: 0 }]);
});
