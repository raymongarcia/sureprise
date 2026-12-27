import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { closeWindows, linkFromEmail, newAccount, newSeller, query } from "./helpers";

test.afterEach(closeWindows);

async function addProduct(shopSlug: string, name: string, pesos: number) {
  const [{ slug }] = (await query(
    `INSERT INTO products (slug, name, description, category_id, seller_id, seller_approved, price_centavos, stock)
     SELECT $2, $3, '', 1, id, true, $4, 5 FROM sellers WHERE slug = $1 RETURNING slug`,
    [shopSlug, randomUUID(), name, pesos * 100],
  )) as [{ slug: string }];
  return `/products/${slug}`;
}

async function addToCart(page: Page, path: string) {
  await page.goto(path);
  await page.getByRole("button", { name: "Add to Cart" }).click();
  await expect(page.getByText("Added. You have 1 in your cart.")).toBeVisible();
}

async function fillAddress(page: Page, province: string) {
  await page.getByLabel("Recipient name").fill("Juan dela Cruz");
  await page.getByLabel("Recipient phone").fill("0917 123 4567");
  await page.getByLabel("Address").fill("12 Rizal Street");
  await page.getByLabel("City or municipality").fill("Cebu City");
  await page.getByLabel("Province").selectOption(province);
  await page.getByLabel("Gift message (optional)").fill("Happy birthday!");
}

test("one cart from two shops: pay once, each shop ships its own part", async ({ browser }) => {
  test.setTimeout(90_000);
  const id = randomUUID().slice(0, 8);
  const rosa = await newSeller(browser);
  const ben = await newSeller(browser);
  const roses = await addProduct(rosa.slug, `Roses ${id}`, 500);
  const box = await addProduct(ben.slug, `Box ${id}`, 300);

  // Rosa sets her own fees. Her product page is already cached, so this also checks that it refreshes.
  const { page: buyer, email: buyerEmail } = await newAccount(browser);
  await buyer.goto(roses);
  await expect(buyer.getByText("₱200.00")).toBeVisible();
  await rosa.page.goto("/seller/delivery");
  await expect(rosa.page.getByText("These are Sureprise's standard fees.")).toBeVisible();
  const provinces = rosa.page.getByRole("group", { name: "Other provinces" });
  await rosa.page.getByRole("group", { name: "Metro Manila" }).getByLabel("We deliver here").uncheck();
  await provinces.getByLabel("Fee in pesos").fill("abc");
  await rosa.page.getByRole("button", { name: "Save delivery fees" }).click();
  await expect(rosa.page.getByText("Enter a fee from 0 to 10,000 pesos")).toBeVisible();
  await expect(rosa.page.getByRole("group", { name: "Metro Manila" }).getByLabel("We deliver here")).not.toBeChecked();
  await provinces.getByLabel("Fee in pesos").fill("150");
  await provinces.getByLabel("Free from (optional)").fill("1,000");
  await rosa.page.getByRole("button", { name: "Save delivery fees" }).click();
  await expect(rosa.page.getByText("Saved. New orders use these fees.")).toBeVisible();
  await expect(provinces.getByLabel("Fee in pesos")).toHaveValue("150");

  await addToCart(buyer, roses);
  await expect(buyer.getByText("₱150.00, free from ₱1,000.00")).toBeVisible();
  await expect(buyer.getByText("Not available")).toBeVisible();
  await addToCart(buyer, box);
  await buyer.goto("/cart");
  await expect(buyer.getByRole("region", { name: rosa.slug })).toContainText(`Roses ${id}`);
  await expect(buyer.getByRole("region", { name: ben.slug })).toContainText(`Box ${id}`);
  await expect(buyer.getByText("Each shop's delivery fee is added at checkout.")).toBeVisible();
  await buyer.goto("/checkout");

  await fillAddress(buyer, "Metro Manila");
  await expect(buyer.getByText(`${rosa.slug} does not deliver to Metro Manila.`)).toBeVisible();
  await expect(buyer.getByRole("button", { name: "Pay", exact: true })).toBeDisabled();
  await buyer.getByLabel("Province").selectOption("Cebu");
  await expect(buyer.getByText("Add ₱500.00 more from this shop for free delivery.")).toBeVisible();
  await buyer.getByRole("button", { name: "Pay ₱1,150.00" }).click(); // 500 + 150 and 300 + 200
  await expect(buyer.getByText("Total 115000")).toBeVisible();
  await buyer.getByRole("button", { name: "Pay now" }).click();
  await expect(buyer.getByRole("heading", { name: "Paid", exact: true })).toBeVisible();
  await expect(buyer.getByText("The shop is preparing this")).toHaveCount(2);
  const orderUrl = new URL(buyer.url()).pathname;

  // Each seller is told, and sees only what they have to send.
  await rosa.page.goto(await linkFromEmail(rosa.email, `New order for ${rosa.slug}`));
  await expect(rosa.page.getByRole("heading", { name: "To ship" })).toBeVisible();
  const rosaSees = await rosa.page.getByRole("main").innerText();
  for (const shown of [`Roses ${id}`, "Juan dela Cruz", "0917 123 4567", "12 Rizal Street", "Happy birthday!", "₱150.00"]) expect(rosaSees).toContain(shown);
  for (const hidden of [`Box ${id}`, ben.slug, buyerEmail, "1,150"]) expect(rosaSees).not.toContain(hidden);
  await linkFromEmail(ben.email, `New order for ${ben.slug}`);

  await rosa.page.getByLabel("How are you sending it? (optional)").fill("LBC 1234-5678");
  await rosa.page.getByRole("button", { name: "Mark as shipped" }).click();
  await expect(rosa.page.getByRole("heading", { name: "Shipped" })).toBeVisible();

  // The buyer hears about Rosa's part, and Ben's stays as it was.
  await buyer.goto(await linkFromEmail(buyerEmail, `${rosa.slug} has sent your order`));
  const rosaPart = buyer.getByRole("region", { name: rosa.slug });
  await expect(rosaPart).toContainText("LBC 1234-5678");
  await expect(buyer.getByRole("region", { name: ben.slug })).toContainText("The shop is preparing this");
  await expect(buyer.getByRole("button", { name: "I received this" })).toHaveCount(1);
  await rosaPart.getByRole("button", { name: "I received this" }).click();
  await expect(rosaPart).toContainText("You received this");

  await rosa.page.goto("/seller/orders?status=received");
  await expect(rosa.page.getByRole("link", { name: new RegExp(`1 × Roses ${id}`) })).toBeVisible();
  await ben.page.goto("/seller");
  await expect(ben.page.getByRole("link", { name: "Orders (1 to ship)" })).toBeVisible();

  // The page for buyers is closed to sellers, and a shop without a part in the order sees nothing.
  await rosa.page.goto(orderUrl);
  await expect(rosa.page.getByRole("heading", { name: "We could not find that page" })).toBeVisible();
  const stranger = await newSeller(browser);
  await stranger.page.goto(orderUrl.replace("/orders/", "/seller/orders/"));
  await expect(stranger.page.getByRole("heading", { name: "We could not find that page" })).toBeVisible();
});
