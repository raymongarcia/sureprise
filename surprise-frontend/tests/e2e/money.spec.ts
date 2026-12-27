import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { addProduct, buy, closeWindows, emailTo, linkFromEmail, newAccount, newAdmin, newSeller, query } from "./helpers";

test.afterEach(closeWindows);

test("an order the shop cannot send is refunded and cancelled", async ({ browser }) => {
  test.setTimeout(60_000);
  const seller = await newSeller(browser);
  const admin = await newAdmin(browser);
  const { page: buyer, email } = await newAccount(browser);
  const product = await addProduct(seller.slug, `Tulips ${randomUUID().slice(0, 8)}`, 500);
  const order = await buy(buyer, product);

  await seller.page.goto(`/seller${order}`);
  await expect(seller.page.getByText("You earn", { exact: true })).toBeVisible();
  await expect(seller.page.getByText("₱650.00")).toBeVisible(); // 500 minus 10%, plus 200 for delivery
  await seller.page.getByText("I cannot send this order").click();
  await seller.page.getByLabel("Why not?").fill("The tulips did not arrive.");
  await seller.page.getByRole("button", { name: "Ask Sureprise to refund the buyer" }).click();
  await expect(seller.page.getByText("On hold until the problem is solved.")).toBeVisible();

  await admin.page.goto(await linkFromEmail(admin.email, `${seller.slug} cannot send an order`));
  const part = admin.page.getByRole("region", { name: seller.slug });
  await expect(part).toContainText("The tulips did not arrive.");
  await part.getByLabel("Products, in pesos").fill("501");
  await part.getByLabel("Message", { exact: true }).fill("Sorry, the shop ran out of tulips.");
  await part.getByRole("button", { name: "Refund", exact: true }).click();
  await expect(part.getByText("That is more than is left to refund.")).toBeVisible();
  await part.getByLabel("Products, in pesos").fill("500");
  await part.getByRole("button", { name: "Refund", exact: true }).click();
  await expect(part).toContainText("Refund of ₱700.00");
  await expect(part).toContainText("Cancelled");

  await buyer.goto(await linkFromEmail(email, `About your order from ${seller.slug}`));
  const bought = buyer.getByRole("region", { name: seller.slug });
  await expect(bought).toContainText("Cancelled and refunded");
  await expect(bought).toContainText("Sorry, the shop ran out of tulips.");
  await expect(bought.getByText("Cancel or report a problem")).toHaveCount(0);
  await seller.page.reload();
  await expect(seller.page.getByRole("heading", { name: "Cancelled" })).toBeVisible();
  await expect(seller.page.getByRole("button", { name: "Mark as shipped" })).toHaveCount(0);
  expect(await query("SELECT stock FROM products WHERE slug = $1", [product.replace("/products/", "")])).toEqual([{ stock: 5 }]);
});

test("a damaged parcel is partly refunded, and the seller is paid the rest", async ({ browser }) => {
  test.setTimeout(90_000);
  const seller = await newSeller(browser);
  const admin = await newAdmin(browser);
  const { page: buyer, email } = await newAccount(browser);

  // This shop pays 20%, and tells Sureprise where to send its money.
  const [{ id }] = (await query("SELECT id FROM sellers WHERE slug = $1", [seller.slug])) as [{ id: number }];
  await admin.page.goto(`/admin/sellers/${id}`);
  await admin.page.getByLabel("Percent for this shop").fill("20");
  await admin.page.getByRole("button", { name: "Save commission" }).click();
  await expect(admin.page.getByText("Saved. New orders use this rate.")).toBeVisible();
  await seller.page.goto("/seller/payouts");
  await seller.page.getByLabel("GCash, Maya or bank").fill("GCash");
  await seller.page.getByLabel("Account name").fill("Maria Santos");
  await seller.page.getByLabel("Account number").fill("0917 555 0001");
  await seller.page.getByRole("button", { name: "Save account" }).click();
  await expect(seller.page.getByText("Saved. Your next payout goes to this account.")).toBeVisible();
  expect(await emailTo(seller.email, `The payout account of ${seller.slug} was changed`)).toContain("GCash, ending in 0001");

  const order = await buy(buyer, await addProduct(seller.slug, `Vase ${randomUUID().slice(0, 8)}`, 1000));
  await seller.page.goto(`/seller${order}`);
  await expect(seller.page.getByText("₱1,000.00", { exact: true }).last()).toBeVisible(); // 1,000 minus 20%, plus 200
  await seller.page.getByRole("button", { name: "Mark as shipped" }).click();
  await expect(seller.page.getByRole("heading", { name: "Shipped" })).toBeVisible();

  await buyer.reload();
  const bought = buyer.getByRole("region", { name: seller.slug });
  await expect(bought).toContainText("report it before");
  await bought.getByText("Report a problem").click();
  await bought.getByLabel("What happened?").selectOption("It arrived damaged");
  await bought.getByLabel("Tell us more").fill("There is a crack in it.");
  await bought.getByRole("button", { name: "Send to Sureprise" }).click();
  await expect(bought).toContainText("Sureprise is looking into this.");

  await linkFromEmail(seller.email, `Problem with an order from ${seller.slug}`);
  await seller.page.goto("/seller/payouts");
  await expect(seller.page.getByText("On hold because of a problem").locator("xpath=following-sibling::dd")).toHaveText("₱1,000.00");

  await admin.page.goto("/admin/orders");
  await admin.page.getByRole("link", { name: new RegExp(`${seller.slug}: There is a crack in it.`) }).click();
  const part = admin.page.getByRole("region", { name: seller.slug });
  await part.getByLabel("Products, in pesos").fill("250");
  await part.getByLabel("Delivery, in pesos").fill("");
  await part.getByLabel("Message", { exact: true }).fill("You can keep the vase. We refund part of the price.");
  await part.getByRole("button", { name: "Refund", exact: true }).click();
  await expect(part).toContainText("Refund of ₱250.00");
  await expect(part).toContainText("₱800.00"); // 750 minus 20%, plus 200

  await buyer.goto(await linkFromEmail(email, `About your order from ${seller.slug}`));
  await expect(bought).toContainText("You can keep the vase.");
  await bought.getByRole("button", { name: "I received this" }).click();
  await expect(bought).toContainText("You received this");

  await admin.page.goto("/admin/payouts");
  await admin.page.getByRole("button", { name: /^Prepare \d+ payouts?$/ }).click();
  const payout = admin.page.getByRole("listitem").filter({ hasText: seller.slug });
  await expect(payout).toContainText("₱800.00");
  await expect(payout).toContainText("0917 555 0001");
  await expect(payout).toContainText("Call them before you send money.");
  await payout.getByLabel("Reference number").fill("GC-12345");
  await payout.getByRole("button", { name: "I sent this" }).click();
  await expect(payout).toContainText("Reference GC-12345");

  await seller.page.goto(await linkFromEmail(seller.email, "Your payout of ₱800.00"));
  await expect(seller.page.getByText("GCash, reference GC-12345")).toBeVisible();
  await buyer.reload();
  await expect(bought.getByText("Report a problem")).toHaveCount(0);
});

test("settings refuse nonsense", async ({ browser }) => {
  const { page } = await newAdmin(browser);
  await page.goto("/admin/settings");
  await expect(page.getByLabel("Commission, in percent")).toHaveValue("10");
  await expect(page.getByLabel("Pay sellers this many days after shipping")).toHaveValue("14");
  await page.getByLabel("Commission, in percent").fill("51");
  await page.getByLabel("Pay sellers this many days after shipping").fill("0");
  await page.getByRole("button", { name: "Save settings" }).click();
  await expect(page.getByText("Enter a percentage from 0 to 50")).toBeVisible();
  await expect(page.getByText("Enter a number of days from 1 to 60")).toBeVisible();
  await page.getByLabel("Commission, in percent").fill("10");
  await page.getByLabel("Pay sellers this many days after shipping").fill("14");
  await page.getByRole("button", { name: "Save settings" }).click();
  await expect(page.getByText("Saved.")).toBeVisible();
});
