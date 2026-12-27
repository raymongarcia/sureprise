import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { E2E } from "./settings";

const PASSWORD = "correct horse battery";

/** Waits for the newest email sent to an address and returns the link in it. */
async function linkFromEmail(email: string, subject: string): Promise<string> {
  let link: string | undefined;
  await expect(async () => {
    const response = await fetch(`${E2E.mockUrl}/emails?to=${encodeURIComponent(email)}`);
    const emails = (await response.json()) as { subject: string; text: string }[];
    link = emails.findLast((message) => message.subject === subject)?.text.match(/https?:\/\/\S+/)?.[0];
    expect(link).toBeTruthy();
  }).toPass({ timeout: 10_000 });
  return link!;
}

async function register(page: Page, email: string, path = "/register") {
  await page.goto(path);
  await page.getByLabel("Name").fill("Maria Santos");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Register" }).click();
  await expect(page.getByText(`Check ${email}`)).toBeVisible();
}

async function login(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Login" }).click();
}

// Each test acts as a different visitor, so the per-address limits on login do not mix.
test.beforeEach(({ context }) => context.setExtraHTTPHeaders({ "x-forwarded-for": `10.0.${Math.floor(Math.random() * 255)}.${Math.floor(Math.random() * 255)}` }));

test("buying: cart, register, confirm email, pay, order confirmed", async ({ page }) => {
  const email = `${randomUUID()}@example.test`;
  await page.goto("/products/romantic-secret-envelope");
  await page.getByRole("button", { name: "Add to Cart" }).click();
  await page.goto("/checkout");
  await expect(page).toHaveURL(/\/login\?next=%2Fcheckout/);
  await page.getByRole("link", { name: "Create an account" }).click();
  await expect(page).toHaveURL(/\/register\?next=%2Fcheckout/);
  await register(page, email, page.url());

  // The link in the email signs the buyer in and returns to checkout.
  await page.goto(await linkFromEmail(email, "Confirm your email for Sureprise"));
  await expect(page).toHaveURL(/\/checkout/);

  await page.getByLabel("Recipient name").fill("Juan dela Cruz");
  await page.getByLabel("Recipient phone").fill("abc");
  await page.getByLabel("Address").fill("12 Rizal Street");
  await page.getByLabel("City or municipality").fill("Quezon City");
  await page.getByLabel("Province").selectOption("Cebu");
  await expect(page.getByRole("button", { name: "Pay ₱699.00" })).toBeVisible();
  await page.getByLabel("Province").selectOption("Metro Manila");
  await page.getByLabel("Gift message (optional)").fill("Happy anniversary!");
  await page.getByRole("button", { name: "Pay ₱599.00" }).click();
  await expect(page.getByText("Enter a valid phone number")).toBeVisible();
  await expect(page.getByLabel("Recipient name")).toHaveValue("Juan dela Cruz");
  await expect(page.getByLabel("Province")).toHaveValue("Metro Manila");

  await page.getByLabel("Recipient phone").fill("0917 123 4567");
  await page.getByRole("button", { name: "Pay ₱599.00" }).click();
  await expect(page.getByRole("heading", { name: "Fake PayMongo" })).toBeVisible();
  await expect(page.getByText("Total 59900")).toBeVisible();
  await page.getByRole("button", { name: "Pay now" }).click();

  await expect(page.getByRole("heading", { name: "Paid", exact: true })).toBeVisible();
  await expect(page.getByText("Happy anniversary!")).toBeVisible();
  await expect(page.getByRole("link", { name: "My Cart", exact: true })).toBeVisible();

  // Someone else who has the link sees nothing.
  const orderUrl = page.url();
  const stranger = await page.context().browser()!.newContext();
  const strangerPage = await stranger.newPage();
  await strangerPage.goto(orderUrl);
  await expect(strangerPage).toHaveURL(/\/login/);
  await stranger.close();

  await page.getByRole("link", { name: "Account" }).click();
  await expect(page.getByRole("link", { name: /Paid.*₱599\.00/ })).toBeVisible();
});

test("resetting a password replaces the old one", async ({ page }) => {
  const email = `${randomUUID()}@example.test`;
  await register(page, email);

  await login(page, email, PASSWORD);
  await expect(page.getByText("Please confirm your email first")).toBeVisible();
  await page.goto(await linkFromEmail(email, "Confirm your email for Sureprise"));
  await expect(page.getByRole("heading", { name: "Hi, Maria Santos" })).toBeVisible();
  await page.getByRole("button", { name: "Log out" }).click();
  await expect(page.getByRole("link", { name: "Login" })).toBeVisible();

  await page.goto("/forgot-password");
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Send Reset Link" }).click();
  await expect(page.getByText("a reset link is on its way")).toBeVisible();
  await page.goto(await linkFromEmail(email, "Reset your Sureprise password"));
  await page.getByLabel("New password").fill("a brand new password");
  await page.getByRole("button", { name: "Save new password" }).click();
  await expect(page.getByText("Your password is changed")).toBeVisible();

  await login(page, email, PASSWORD);
  await expect(page.getByText("That email and password do not match.")).toBeVisible();
  await login(page, email, "a brand new password");
  await expect(page.getByRole("heading", { name: "Hi, Maria Santos" })).toBeVisible();
});

test("sign-up and password reset do not reveal who has an account", async ({ page, request }) => {
  const known = `${randomUUID()}@example.test`;
  await register(page, known);
  const unknown = `${randomUUID()}@example.test`;
  const shape = async (path: string, data: Record<string, string>) => {
    const response = await request.post(`/api/auth/${path}`, { data, headers: { origin: E2E.appUrl } });
    const body = (await response.json()) as Record<string, unknown>;
    return { status: response.status(), keys: Object.keys(body).sort(), user: Object.keys((body.user as object) ?? {}).sort() };
  };
  const signUp = (email: string) => shape("sign-up/email", { name: "X", email, password: PASSWORD });
  const reset = (email: string) => shape("request-password-reset", { email, redirectTo: "/reset-password" });
  expect(await signUp(known)).toEqual(await signUp(unknown));
  expect(await reset(known)).toEqual(await reset(`${randomUUID()}@example.test`));
});
