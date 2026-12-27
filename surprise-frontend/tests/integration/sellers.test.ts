import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { db, pool } from "@/db";
import { deliveryZones, orders, products, sellers } from "@/db/schema";
import type { Application } from "@/lib/seller";
import { findProduct, findProductsById, listPopularSlugs, listProducts, listSaleProducts } from "@/server/catalog-queries";
import { placeOrder, settleOrder } from "@/server/orders";
import {
  decideSeller,
  findSellerByOwner,
  findSellerDocument,
  findSellerForAdmin,
  findShop,
  isAdmin,
  listSellers,
  listShopSlugs,
  submitApplication,
  type Decision,
} from "@/server/sellers";
import { startMockServices, type MockServices } from "../mock-services";
import { addProduct, addShop, addUser, emptyDatabase, getProduct } from "./helpers";

let paymongo: MockServices;
let adminId: string;

beforeAll(async () => {
  paymongo = await startMockServices({ port: 54330 });
});
afterAll(async () => {
  await paymongo.close();
  await pool.end();
});
beforeEach(async () => {
  await emptyDatabase();
  await db.update(deliveryZones).set({ feeCentavos: 0, freeOverCentavos: null });
  adminId = await addUser({ isAdmin: true });
});

const SECRET = { tin: "123456789", phone: "09170000001", legalName: "Rosa Private Trading", addressLine: "99 Hidden Lane" };
const application: Application = { shopName: "Rosa Gifts", description: "Flowers", city: "Cebu City", province: "Cebu", ...SECRET };
const document = (text = "first") => ({ type: "application/pdf" as const, bytes: Buffer.from(`%PDF-${text}`) });

/** Applies as a new user and returns the application as an admin would open it. */
async function apply(changes: Partial<Application> = {}) {
  const ownerId = await addUser({ name: "Rosa" });
  await submitApplication(ownerId, { ...application, ...changes }, document());
  const seller = (await findSellerByOwner(ownerId))!;
  return { ownerId, id: seller.id, slug: seller.slug, revision: seller.revision };
}

const decide = (seller: { id: number; revision: number }, decision: Decision, reason: string | null = "Because") =>
  decideSeller({ sellerId: seller.id, revision: seller.revision, adminId, decision, reason });

const status = async (id: number) => (await findSellerForAdmin(id))!.status;

describe("private data", () => {
  it("never reaches the shop page, the product page or the lists", async () => {
    const seller = await apply();
    await decide(seller, "approve");
    const productId = await addProduct({ sellerId: seller.id });
    const { slug } = await getProduct(productId);

    const shop = await findShop(seller.slug);
    const product = await findProduct(slug);
    expect(Object.keys(shop!).sort()).toEqual(["description", "id", "name", "slug"]);
    expect(product!.shop).toEqual({ id: seller.id, slug: seller.slug, name: "Rosa Gifts" });

    const everythingPublic = JSON.stringify([shop, product, await listProducts({ sort: "newest" }), await findProductsById([productId]), await listShopSlugs(10)]);
    for (const value of [...Object.values(SECRET), seller.ownerId]) expect(everythingPublic).not.toContain(value);
  });

  it("gives an owner only their own application", async () => {
    const rosa = await apply();
    const ben = await apply({ shopName: "Ben Boxes", tin: "987654321" });
    expect((await findSellerByOwner(rosa.ownerId))!.details!.tin).toBe(SECRET.tin);
    expect((await findSellerByOwner(ben.ownerId))!.details!.tin).toBe("987654321");
    expect(await findSellerByOwner(await addUser())).toBeNull();
  });

  it("loads the document only when it is asked for", async () => {
    const seller = await apply();
    const pages = JSON.stringify([await findSellerByOwner(seller.ownerId), await findSellerForAdmin(seller.id), await listSellers("pending")]);
    expect(pages).not.toContain("%PDF");
    expect(pages).not.toContain('"Buffer"');
    expect((await findSellerDocument(seller.id))!.bytes.toString()).toBe("%PDF-first");
  });

  it("makes nobody an admin by default", async () => {
    expect(await isAdmin(adminId)).toBe(true);
    expect(await isAdmin(await addUser())).toBe(false);
    expect(await isAdmin("nobody")).toBe(false);
  });
});

describe("applying", () => {
  it("does not open a shop before it is approved", async () => {
    const seller = await apply();
    expect(await status(seller.id)).toBe("pending");
    expect(await findShop(seller.slug)).toBeNull();
    expect(await listShopSlugs(10)).toEqual([]);
    await decide(seller, "approve", null);
    expect(await findShop(seller.slug)).toMatchObject({ name: "Rosa Gifts" });
  });

  it("files one application when the form is sent twice at once", async () => {
    const ownerId = await addUser();
    const results = await Promise.allSettled([1, 2, 3].map(() => submitApplication(ownerId, application, document())));
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(await listSellers("pending")).toHaveLength(1);
  });

  it("refuses a name another shop uses, whatever the capitals", async () => {
    await apply();
    await expect(apply({ shopName: "ROSA gifts" })).rejects.toMatchObject({ problem: "name-taken" });
  });

  it("gives similar names different addresses", async () => {
    const first = await apply({ shopName: "Café Niño" });
    const second = await apply({ shopName: "Cafe Nino" });
    expect(first.slug).toBe("cafe-nino");
    expect(second.slug).toMatch(/^cafe-nino-[0-9a-f]{6}$/);
  });
});

describe("changed approvals", () => {
  it("does not let a waiting, open or suspended application be swapped", async () => {
    const seller = await apply();
    const swap = () => submitApplication(seller.ownerId, { ...application, shopName: "Swapped" }, document("swapped"));
    await expect(swap()).rejects.toMatchObject({ problem: "not-open" });
    await decide(seller, "approve");
    await expect(swap()).rejects.toMatchObject({ problem: "not-open" });
    await decide(seller, "suspend");
    await expect(swap()).rejects.toMatchObject({ problem: "not-open" });
    expect((await findSellerForAdmin(seller.id))!.name).toBe("Rosa Gifts");
    expect((await findSellerDocument(seller.id))!.bytes.toString()).toBe("%PDF-first");
  });

  it("refuses to approve a version the admin has not seen", async () => {
    const seen = await apply();
    await decide(seen, "reject", "The certificate is blurry");
    expect((await findSellerByOwner(seen.ownerId))!.statusReason).toBe("The certificate is blurry");
    await submitApplication(seen.ownerId, { ...application, legalName: "Someone Else Inc" }, document("second"));

    expect(await decide(seen, "approve")).toBeNull();
    expect(await status(seen.id)).toBe("pending");

    const current = (await findSellerForAdmin(seen.id))!;
    expect(current).toMatchObject({ revision: 2, statusReason: null, details: { legalName: "Someone Else Inc" } });
    expect((await findSellerDocument(seen.id))!.bytes.toString()).toBe("%PDF-second");
    expect(await decide(current, "approve")).toMatchObject({ slug: seen.slug });
  });

  it("applies one decision when two admins decide at once", async () => {
    const seller = await apply();
    const results = await Promise.all([decide(seller, "approve"), decide(seller, "reject"), decide(seller, "approve")]);
    expect(results.filter(Boolean)).toHaveLength(1);
  });

  it.each<[Decision, Decision[]]>([
    ["suspend", []],
    ["restore", []],
    ["approve", ["reject"]],
    ["reject", ["approve"]],
    ["approve", ["approve", "suspend"]],
  ])("refuses to %s after %j", async (decision, before) => {
    const seller = await apply();
    for (const step of before) expect(await decide(seller, step)).not.toBeNull();
    const unchanged = await status(seller.id);
    expect(await decide(seller, decision)).toBeNull();
    expect(await status(seller.id)).toBe(unchanged);
  });
});

describe("suspended sellers", () => {
  async function openShop() {
    const seller = await apply();
    await decide(seller, "approve");
    const sale = { priceCentavos: 40_000, wasPriceCentavos: 50_000, saleEndsAt: new Date(Date.now() + 60_000) };
    const productId = await addProduct({ sellerId: seller.id, name: "Rosa Bouquet", ...sale });
    return { seller, productId, slug: (await getProduct(productId)).slug };
  }

  /** Every place a buyer could find the product. */
  async function placesShowing(productId: number, slug: string, sellerId: number) {
    const has = (list: { id: number }[]) => list.some((product) => product.id === productId);
    const places = {
      "all products": has((await listProducts({ sort: "newest" })).products),
      category: has((await listProducts({ sort: "popular", categoryId: 1 })).products),
      shop: has((await listProducts({ sort: "popular", sellerId })).products),
      search: has((await listProducts({ sort: "popular", search: "bouquet" })).products),
      sale: has(await listSaleProducts(10)),
      cart: has(await findProductsById([productId])),
      "product page": (await findProduct(slug)) !== null,
      prerendering: (await listPopularSlugs(10)).includes(slug),
    };
    return Object.entries(places).flatMap(([place, shown]) => (shown ? [place] : []));
  }

  it("disappear everywhere, and come back when restored", async () => {
    const { seller, productId, slug } = await openShop();
    expect(await placesShowing(productId, slug, seller.id)).toHaveLength(8);
    await decide(seller, "suspend");
    expect(await placesShowing(productId, slug, seller.id)).toEqual([]);
    expect(await findShop(seller.slug)).toBeNull();
    await decide(seller, "restore");
    expect(await placesShowing(productId, slug, seller.id)).toHaveLength(8);
  });

  it("do not affect other sellers, or products the seller had hidden", async () => {
    const { seller } = await openShop();
    const hidden = await addProduct({ sellerId: seller.id, active: false });
    const other = await addProduct({ sellerId: await addShop() });
    await decide(seller, "suspend");
    expect((await listProducts({ sort: "newest" })).products.map((product) => product.id)).toEqual([other]);
    await decide(seller, "restore");
    expect((await findProductsById([hidden, other])).map((product) => product.id)).toEqual([other]);
  });

  const delivery = { recipientName: "Ana", recipientPhone: "09171234567", addressLine: "1 St", city: "Cebu City", province: "Cebu", giftMessage: "" };
  const buy = async (productId: number) =>
    placeOrder({ userId: await addUser(), lines: [{ productId, quantity: 1 }], delivery, formKey: randomUUID(), expectedTotalCentavos: 40_000 });

  it("cannot be bought from, even with the product already in the cart", async () => {
    const { seller, productId } = await openShop();
    await decide(seller, "suspend");
    await expect(buy(productId)).rejects.toMatchObject({ problem: "unavailable" });
    expect((await getProduct(productId)).stock).toBe(5);
  });

  it("still have earlier orders recorded as paid", async () => {
    const { seller, productId } = await openShop();
    const { orderId } = await buy(productId);
    await decide(seller, "suspend");
    const [order] = await db.select().from(orders).where(eq(orders.id, orderId));
    const session = paymongo.pay(order!.checkoutSessionId!);
    const payment = { id: session.attributes.payments[0]!.id, amountCentavos: 40_000, currency: "PHP", method: "gcash" };
    expect(await settleOrder(session.id, orderId, payment)).toBe("paid");
  });

  it("cannot be bypassed by writing to the database directly", async () => {
    const { seller, productId } = await openShop();
    await decide(seller, "suspend");
    const unhide = db.update(products).set({ sellerApproved: true }).where(eq(products.id, productId));
    await expect(unhide).rejects.toMatchObject({ cause: { constraint: "products_seller_fk" } });
    const halfApproved = db.update(sellers).set({ approved: true }).where(eq(sellers.id, seller.id));
    await expect(halfApproved).rejects.toMatchObject({ cause: { constraint: "sellers_approved_matches_status" } });
    await expect(db.execute(sql`delete from sellers where id = ${seller.id}`)).rejects.toMatchObject({ cause: { constraint: "products_seller_fk" } });
  });
});
