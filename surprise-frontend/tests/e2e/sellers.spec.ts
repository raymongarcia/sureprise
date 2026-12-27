import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { closeWindows, linkFromEmail, newAccount } from "./helpers";
import { E2E } from "./settings";

/** Runs the real `npm run admin` command against the test database. */
function setAdmin(command: "add" | "remove", email: string) {
  const root = path.resolve(__dirname, "../..");
  execFileSync(process.execPath, ["node_modules/tsx/dist/cli.mjs", "scripts/admin.ts", command, email], { cwd: root, env: { ...process.env, ...E2E.appEnv } });
}

const pdf = (text: string) => ({ name: "certificate.pdf", mimeType: "application/pdf", buffer: Buffer.from(`%PDF-1.4 ${text}`) });

async function fillApplication(page: Page, shopName: string) {
  await page.getByLabel("Shop name").fill(shopName);
  await page.getByLabel("Description (optional)").fill("Hand-made bouquets");
  await page.getByLabel("Registered business name").fill("Santos Flower Trading");
  await page.getByLabel("TIN").fill("123-456-789-00000");
  await page.getByLabel("Phone").fill("0917 123 4567");
  await page.getByLabel("Address").fill("12 Rizal Street");
  await page.getByLabel("City or municipality").fill("Cebu City");
  await page.getByLabel("Province").selectOption("Cebu");
}

const document = (page: Page) => page.getByLabel("BIR Certificate of Registration (Form 2303)");
const send = (page: Page) => page.getByRole("button", { name: "Send application" }).click();

test.afterEach(closeWindows);

test("a shop is applied for, corrected, approved and suspended", async ({ browser, request }) => {
  test.setTimeout(60_000);
  const { page: seller, email: sellerEmail } = await newAccount(browser);
  const { page: admin, email: adminEmail } = await newAccount(browser);
  setAdmin("add", adminEmail);

  const shopName = `Bloom ${randomUUID().slice(0, 8)}`;
  const shopPath = `/shops/${shopName.toLowerCase().replace(" ", "-")}`;
  expect((await request.get(shopPath)).status()).toBe(404);

  // A web page renamed to .pdf is refused, and the rest of the form is kept.
  await seller.goto("/sell");
  await seller.getByRole("link", { name: "Apply to sell" }).click();
  await fillApplication(seller, shopName);
  await document(seller).setInputFiles({ ...pdf(""), buffer: Buffer.from("<script>alert(1)</script>") });
  await send(seller);
  await expect(seller.getByText("Choose a PDF, JPG or PNG file")).toBeVisible();
  await expect(seller.getByLabel("Shop name")).toHaveValue(shopName);
  await expect(seller.getByLabel("Province")).toHaveValue("Cebu");
  await document(seller).setInputFiles(pdf("first"));
  await send(seller);
  await expect(seller.getByRole("heading", { name: `We are reviewing ${shopName}` })).toBeVisible();
  expect((await request.get(shopPath)).status()).toBe(404);

  // The admin reads it in two tabs. One is left open and becomes out of date.
  await linkFromEmail(adminEmail, "New seller application");
  await admin.goto("/admin/sellers");
  await admin.getByRole("link", { name: new RegExp(shopName) }).click();
  await expect(admin.getByText("123-456-789-00000")).toBeVisible();
  const reviewUrl = admin.url();
  const oldTab = await admin.context().newPage();
  await oldTab.goto(reviewUrl);

  const downloading = admin.waitForEvent("download");
  await admin.getByRole("link", { name: "Download BIR certificate" }).click();
  expect(readFileSync(await (await downloading).path()).toString()).toBe("%PDF-1.4 first");

  await admin.getByRole("button", { name: "Do not approve" }).click();
  await expect(admin.getByText("Write a reason. The seller will see it.")).toBeVisible();
  await admin.getByLabel(/^Reason/).fill("The certificate is blurry.");
  await admin.getByRole("button", { name: "Do not approve" }).click();
  await expect(admin.getByText("Waiting for the seller to correct")).toBeVisible();

  // The seller corrects it. The form remembers everything but the file.
  await seller.goto(await linkFromEmail(sellerEmail, `About your application for ${shopName}`));
  await expect(seller.getByText("The certificate is blurry.")).toBeVisible();
  await expect(seller.getByLabel("Registered business name")).toHaveValue("Santos Flower Trading");
  await document(seller).setInputFiles(pdf("second"));
  await send(seller);
  await expect(seller.getByRole("heading", { name: `We are reviewing ${shopName}` })).toBeVisible();

  // The old tab cannot approve what it does not show.
  await oldTab.getByRole("button", { name: "Approve", exact: true }).click();
  await expect(oldTab.getByText("This seller changed since you opened the page")).toBeVisible();
  expect((await request.get(shopPath)).status()).toBe(404);
  await oldTab.reload();
  await oldTab.getByRole("button", { name: "Approve", exact: true }).click();
  await expect(oldTab.getByRole("button", { name: "Suspend shop" })).toBeVisible();

  // The shop opens at once, not at the next refresh of the cached pages.
  await seller.goto(await linkFromEmail(sellerEmail, `${shopName} is approved`));
  await expect(seller.getByRole("heading", { level: 1, name: shopName })).toBeVisible();
  const publicPage = await (await request.get(shopPath)).text();
  for (const secret of ["Santos Flower Trading", "123456789", "12 Rizal Street", "0917 123 4567", sellerEmail]) expect(publicPage).not.toContain(secret);

  await oldTab.getByLabel(/^Reason/).fill("Buyers reported problems.");
  await oldTab.getByRole("button", { name: "Suspend shop" }).click();
  await expect(oldTab.getByRole("button", { name: "Open shop again" })).toBeVisible();
  expect((await request.get(shopPath)).status()).toBe(404);
  await seller.goto("/seller");
  await expect(seller.getByText("Buyers reported problems.")).toBeVisible();

  // Taking admin rights away works at once, on a page that is already open.
  setAdmin("remove", adminEmail);
  await oldTab.getByRole("button", { name: "Open shop again" }).click();
  await expect(oldTab.getByRole("heading", { name: "We could not find that page" })).toBeVisible();
  expect((await request.get(shopPath)).status()).toBe(404);
});

test("ordinary accounts cannot reach admin pages or make themselves admin", async ({ browser }) => {
  const { page } = await newAccount(browser);
  const origin = { origin: E2E.appUrl };
  for (const data of [{ isAdmin: true }, { is_admin: true }, { name: "Maria Santos", isAdmin: true }]) {
    await page.request.post("/api/auth/update-user", { data, headers: origin });
  }
  await page.goto("/account");
  await expect(page.getByRole("link", { name: "Sell on Sureprise" }).first()).toBeVisible();
  await expect(page.getByRole("link", { name: "Admin" })).toHaveCount(0);
  for (const url of ["/admin/sellers", "/admin/sellers/1", "/admin/orders", "/admin/payouts", "/admin/settings"]) {
    await page.goto(url);
    await expect(page.getByRole("heading", { name: "We could not find that page" })).toBeVisible();
  }
  expect((await page.request.get("/admin/sellers/1/document")).status()).toBe(404);
});
