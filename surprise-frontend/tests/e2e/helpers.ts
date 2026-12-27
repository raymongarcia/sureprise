import { randomUUID } from "node:crypto";
import { expect, type Browser, type Page } from "@playwright/test";
import { Client } from "pg";
import { E2E } from "./settings";

export const PASSWORD = "correct horse battery";

/** Waits for the newest email sent to an address and returns its text. */
export async function emailTo(email: string, subject: string): Promise<string> {
  let text: string | undefined;
  await expect(async () => {
    const response = await fetch(`${E2E.mockUrl}/emails?to=${encodeURIComponent(email)}`);
    const emails = (await response.json()) as { subject: string; text: string }[];
    text = emails.findLast((message) => message.subject === subject)?.text;
    expect(text, `an email "${subject}"`).toBeTruthy();
  }).toPass({ timeout: 10_000 });
  return text!;
}

export async function linkFromEmail(email: string, subject: string): Promise<string> {
  const link = (await emailTo(email, subject)).match(/https?:\/\/\S+/)?.[0];
  expect(link, `a link in "${subject}"`).toBeTruthy();
  return link!;
}

export async function register(page: Page, email: string, path = "/register") {
  await page.goto(path);
  await page.getByLabel("Name").fill("Maria Santos");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Register" }).click();
  await expect(page.getByText(`Check ${email}`)).toBeVisible();
}

/** Closes every window a test opened, so none is left to confuse the next one. */
export async function closeWindows({ browser }: { browser: Browser }) {
  await Promise.all(browser.contexts().map((context) => context.close()));
}

const randomByte = () => Math.floor(Math.random() * 255);

/** Poses as a different visitor, so the per-address limits on login do not mix. */
export const differentVisitor = () => ({ "x-forwarded-for": `10.${randomByte()}.${randomByte()}.${randomByte()}` });

/** Opens a separate browser session and signs in a new, confirmed account. */
export async function newAccount(browser: Browser) {
  const context = await browser.newContext({ baseURL: E2E.appUrl, extraHTTPHeaders: differentVisitor() });
  const page = await context.newPage();
  const email = `${randomUUID()}@example.test`;
  await register(page, email);
  await page.goto(await linkFromEmail(email, "Confirm your email for Sureprise"));
  await expect(page.getByRole("heading", { name: "Hi, Maria Santos" })).toBeVisible();
  return { page, email };
}

/** Runs SQL on the test database, for setting up what a test is not about. */
export async function query(text: string, values: unknown[] = []) {
  const client = new Client({ connectionString: E2E.appEnv.DATABASE_URL });
  await client.connect();
  try {
    return (await client.query(text, values)).rows;
  } finally {
    await client.end();
  }
}

/** Signs in a new account that already has an approved shop. Applying is covered in sellers.spec.ts. */
export async function newSeller(browser: Browser) {
  const { page, email } = await newAccount(browser);
  const slug = `shop-${randomUUID()}`;
  await query(
    `INSERT INTO sellers (owner_id, slug, name, status, approved) SELECT id, $2, $2, 'approved', true FROM users WHERE email = $1`,
    [email, slug],
  );
  return { page, slug, email };
}

export async function addProduct(shopSlug: string, name: string, pesos: number) {
  const [{ slug }] = (await query(
    `INSERT INTO products (slug, name, description, category_id, seller_id, seller_approved, price_centavos, stock)
     SELECT $2, $3, '', 1, id, true, $4, 5 FROM sellers WHERE slug = $1 RETURNING slug`,
    [shopSlug, randomUUID(), name, pesos * 100],
  )) as [{ slug: string }];
  return `/products/${slug}`;
}

export async function addToCart(page: Page, path: string) {
  await page.goto(path);
  await page.getByRole("button", { name: "Add to Cart" }).click();
  await expect(page.getByText("Added. You have 1 in your cart.")).toBeVisible();
}

export async function fillAddress(page: Page, province: string) {
  await page.getByLabel("Recipient name").fill("Juan dela Cruz");
  await page.getByLabel("Recipient phone").fill("0917 123 4567");
  await page.getByLabel("Address").fill("12 Rizal Street");
  await page.getByLabel("City or municipality").fill("Cebu City");
  await page.getByLabel("Province").selectOption(province);
  await page.getByLabel("Gift message (optional)").fill("Happy birthday!");
}

/** Buys one product and pays. Returns the path of the order. */
export async function buy(page: Page, productPath: string) {
  await addToCart(page, productPath);
  await page.goto("/checkout");
  await fillAddress(page, "Cebu");
  await page.getByRole("button", { name: /^Pay ₱/ }).click();
  await page.getByRole("button", { name: "Pay now" }).click();
  await expect(page.getByRole("heading", { name: "Paid", exact: true })).toBeVisible();
  return new URL(page.url()).pathname;
}

export async function newAdmin(browser: Browser) {
  const account = await newAccount(browser);
  await query("UPDATE users SET is_admin = true WHERE email = $1", [account.email]);
  // Refunds and payouts ask for confirmation first.
  account.page.on("dialog", (dialog) => void dialog.accept());
  return account;
}
