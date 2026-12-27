import { randomUUID } from "node:crypto";
import { expect, type Browser, type Page } from "@playwright/test";
import { Client } from "pg";
import { E2E } from "./settings";

export const PASSWORD = "correct horse battery";

/** Waits for the newest email sent to an address and returns the link in it. */
export async function linkFromEmail(email: string, subject: string): Promise<string> {
  let link: string | undefined;
  await expect(async () => {
    const response = await fetch(`${E2E.mockUrl}/emails?to=${encodeURIComponent(email)}`);
    const emails = (await response.json()) as { subject: string; text: string }[];
    link = emails.findLast((message) => message.subject === subject)?.text.match(/https?:\/\/\S+/)?.[0];
    expect(link).toBeTruthy();
  }).toPass({ timeout: 10_000 });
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
