import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { db, pool } from "@/db";
import { deliveryZones, orders, sellerOrders, sellers, users } from "@/db/schema";
import type { DeliveryFees } from "@/lib/delivery";
import { hasOwnDeliveryFees, loadDeliveryFees, saveDeliveryFees } from "@/server/delivery";
import { confirmReceived, countToShip, emailNewOrders, findSellerOrder, listSellerOrders, shipOrder } from "@/server/fulfilment";
import { findOrder, placeOrder, releaseOverdueOrders, settleOrder } from "@/server/orders";
import { findPaidPayment } from "@/server/paymongo";
import { startMockServices, type MockServices } from "../mock-services";
import { addProduct, addShop, addUser, emptyDatabase, getProduct } from "./helpers";

let mock: MockServices;
let buyer: string;
let rosa: { id: number; roses: number; email: string };
let ben: { id: number; boxes: number; email: string };

async function addSeller(name: string) {
  const email = `${randomUUID()}@example.test`;
  const ownerId = await addUser({ name, email });
  const id = await addShop(name);
  await db.update(sellers).set({ ownerId }).where(eq(sellers.id, id));
  return { id, email };
}

beforeAll(async () => {
  mock = await startMockServices({ port: 54330 });
});
afterAll(async () => {
  await mock.close();
  await pool.end();
});
beforeEach(async () => {
  Object.assign(mock.state, { failCreate: false, createDelayMs: 0, failEmails: false });
  mock.emails.length = 0;
  await emptyDatabase();
  await db.update(deliveryZones).set({ feeCentavos: 10_000, freeOverCentavos: null });
  buyer = await addUser({ name: "Ana Buyer" });
  const [first, second] = [await addSeller("Rosa Gifts"), await addSeller("Ben Boxes")];
  rosa = { ...first, roses: await addProduct({ sellerId: first.id, name: "Roses", priceCentavos: 50_000 }) };
  ben = { ...second, boxes: await addProduct({ sellerId: second.id, name: "Secret box", priceCentavos: 30_000 }) };
});

const delivery = {
  recipientName: "Juan",
  recipientPhone: "09171234567",
  addressLine: "12 Rizal Street",
  city: "Cebu City",
  province: "Cebu",
  giftMessage: "Happy birthday",
};
const fee = (feeCentavos: number, freeOverCentavos: number | null = null) => ({ feeCentavos, freeOverCentavos });
const everywhere = (area: ReturnType<typeof fee>): DeliveryFees => ({ "metro-manila": area, provinces: area });

/** Orders two bunches of roses from Rosa and one box from Ben. */
const order = (expectedTotalCentavos = 150_000, province = "Cebu") =>
  placeOrder({
    userId: buyer,
    lines: [
      { productId: rosa.roses, quantity: 2 },
      { productId: ben.boxes, quantity: 1 },
    ],
    delivery: { ...delivery, province },
    formKey: randomUUID(),
    expectedTotalCentavos,
  });

async function pay(orderId: string, amount?: number) {
  const [row] = await db.select().from(orders).where(eq(orders.id, orderId));
  const session = mock.pay(row!.checkoutSessionId!, amount);
  return settleOrder(session.id, orderId, findPaidPayment(session)!);
}

async function paidOrder() {
  const { orderId } = await order();
  expect(await pay(orderId)).toBe("paid");
  return orderId;
}

describe("one payment for several shops", () => {
  it("adds each shop's own delivery fee, and PayMongo asks for exactly that", async () => {
    await saveDeliveryFees(rosa.id, everywhere(fee(15_000, 100_000))); // Free, because the roses cost 1,000 pesos.
    const { orderId } = await order(140_000);
    const { parts, totalCentavos } = (await findOrder(buyer, orderId))!;
    expect(parts.map((part) => [part.shop.name, part.deliveryFeeCentavos, part.items.map((item) => item.name)])).toEqual([
      ["Rosa Gifts", 0, ["Roses"]],
      ["Ben Boxes", 10_000, ["Secret box"]],
    ]);
    expect(totalCentavos).toBe(140_000);

    const session = [...mock.sessions.values()].find((candidate) => candidate.attributes.reference_number === orderId)!;
    expect(session.attributes.line_items.map(({ name, amount, quantity }) => [name, amount, quantity])).toEqual([
      ["Roses", 50_000, 2],
      ["Secret box", 30_000, 1],
      ["Delivery by Ben Boxes", 10_000, 1],
    ]);
  });

  it("refuses a province one shop does not deliver to, and takes no stock from either", async () => {
    await saveDeliveryFees(ben.id, { "metro-manila": fee(5_000), provinces: null });
    await expect(order()).rejects.toMatchObject({ problem: "no-delivery" });
    expect([(await getProduct(rosa.roses)).stock, (await getProduct(ben.boxes)).stock]).toEqual([5, 5]);
    await expect(order(145_000, "Metro Manila")).resolves.toBeDefined();
  });

  it("refuses the order when a seller raised a fee after the buyer saw the total", async () => {
    await saveDeliveryFees(ben.id, everywhere(fee(99_000)));
    await expect(order()).rejects.toMatchObject({ problem: "price-changed" });
  });
});

describe("a seller's delivery fees", () => {
  it("are the standard ones until they set their own", async () => {
    expect(await hasOwnDeliveryFees(rosa.id)).toBe(false);
    await saveDeliveryFees(rosa.id, { "metro-manila": fee(0), provinces: null });
    await saveDeliveryFees(rosa.id, { "metro-manila": fee(2_000, 50_000), provinces: null });
    const fees = await loadDeliveryFees([rosa.id, ben.id]);
    expect(fees.get(rosa.id)).toEqual({ "metro-manila": fee(2_000, 50_000), provinces: null });
    expect(fees.get(ben.id)).toEqual(everywhere(fee(10_000)));
    expect(await hasOwnDeliveryFees(rosa.id)).toBe(true);
  });
});

describe("what a seller can see", () => {
  it("nothing until the buyer has paid", async () => {
    const { orderId } = await order();
    const seen = async () => [await findSellerOrder(rosa.id, orderId), await listSellerOrders(rosa.id, "to_ship"), await countToShip(rosa.id)];
    expect(await seen()).toEqual([null, [], 0]);
    expect(await pay(orderId, 100)).toBe("needs_attention");
    expect(await seen()).toEqual([null, [], 0]);
  });

  it("their own items and the recipient, but nothing about the other shop or the buyer's account", async () => {
    const orderId = await paidOrder();
    const part = await findSellerOrder(rosa.id, orderId);
    expect(part).toMatchObject({ productsCentavos: 100_000, deliveryFeeCentavos: 10_000, recipientName: "Juan", giftMessage: "Happy birthday" });
    expect(part!.items.map((item) => item.name)).toEqual(["Roses"]);
    const list = await listSellerOrders(rosa.id, "to_ship");
    expect(list).toMatchObject([{ orderId, items: "2 × Roses", city: "Cebu City" }]);

    const [account] = await db.select().from(users).where(eq(users.id, buyer));
    const everything = JSON.stringify([part, list]);
    for (const secret of ["Secret box", "Ben Boxes", "150000", account!.email, account!.id, "Ana Buyer"]) expect(everything).not.toContain(secret);
  });

  it("no order that has nothing from their shop", async () => {
    const orderId = await paidOrder();
    const other = await addShop("Stranger");
    expect(await findSellerOrder(other, orderId)).toBeNull();
    expect(await shipOrder(other, orderId, "Stolen")).toBeNull();
    expect(await countToShip(other)).toBe(0);
  });
});

describe("shipping", () => {
  const statusOf = async (orderId: string) => Object.fromEntries((await findOrder(buyer, orderId))!.parts.map((part) => [part.shop.name, part.status]));

  it("concerns one shop's part only", async () => {
    const orderId = await paidOrder();
    expect(await shipOrder(rosa.id, orderId, "LBC 123")).toMatchObject({ buyer: { name: "Ana Buyer" } });
    expect(await statusOf(orderId)).toEqual({ "Rosa Gifts": "shipped", "Ben Boxes": "to_ship" });
    expect(await confirmReceived(buyer, orderId, ben.id)).toBe(false);
    expect(await confirmReceived(buyer, orderId, rosa.id)).toBe(true);
    expect(await statusOf(orderId)).toEqual({ "Rosa Gifts": "received", "Ben Boxes": "to_ship" });
  });

  it("is impossible before payment", async () => {
    const { orderId } = await order();
    expect(await shipOrder(rosa.id, orderId, null)).toBeNull();
    expect(await statusOf(orderId)).toEqual({ "Rosa Gifts": "unpaid", "Ben Boxes": "unpaid" });
  });

  it("tells the buyer once, however often the button is pressed", async () => {
    const orderId = await paidOrder();
    const results = await Promise.all(Array.from({ length: 5 }, () => shipOrder(rosa.id, orderId, "LBC 123")));
    expect(results.filter((result) => result?.buyer)).toHaveLength(1);
  });

  it("lets the note be corrected until the buyer has the parcel, and keeps the date", async () => {
    const orderId = await paidOrder();
    await shipOrder(rosa.id, orderId, "Wrong number");
    const { shippedAt } = (await findSellerOrder(rosa.id, orderId))!;
    expect(await shipOrder(rosa.id, orderId, "LBC 456")).toEqual({ buyer: null });
    expect(await findSellerOrder(rosa.id, orderId)).toMatchObject({ trackingNote: "LBC 456", shippedAt });
    await confirmReceived(buyer, orderId, rosa.id);
    expect(await shipOrder(rosa.id, orderId, "Changed later")).toBeNull();
    expect(await findSellerOrder(rosa.id, orderId)).toMatchObject({ status: "received", trackingNote: "LBC 456" });
  });

  it("can be confirmed only by the person who bought it", async () => {
    const orderId = await paidOrder();
    await shipOrder(rosa.id, orderId, null);
    expect(await confirmReceived(await addUser(), orderId, rosa.id)).toBe(false);
    const [owner] = await db.select({ id: sellers.ownerId }).from(sellers).where(eq(sellers.id, rosa.id));
    expect(await confirmReceived(owner!.id!, orderId, rosa.id)).toBe(false);
    expect((await statusOf(orderId))["Rosa Gifts"]).toBe("shipped");
  });
});

describe("telling sellers about new orders", () => {
  const recipients = () => mock.emails.map((email) => email.to).sort();

  it("emails each seller once, even when several runs overlap", async () => {
    await paidOrder();
    const sent = await Promise.all([emailNewOrders(), emailNewOrders(), emailNewOrders()]);
    expect(sent.reduce((a, b) => a + b)).toBe(2);
    expect(recipients()).toEqual([rosa.email, ben.email].sort());
    expect(await emailNewOrders()).toBe(0);
  });

  it("stays quiet about unpaid orders", async () => {
    await order();
    expect(await emailNewOrders()).toBe(0);
  });

  it("tries again after the email service was down", async () => {
    await paidOrder();
    mock.state.failEmails = true;
    expect(await emailNewOrders()).toBe(0);
    mock.state.failEmails = false;
    expect(await emailNewOrders()).toBe(2);
  });

  it("includes orders whose payment notification was lost", async () => {
    const { orderId } = await order();
    const [row] = await db.select().from(orders).where(eq(orders.id, orderId));
    mock.pay(row!.checkoutSessionId!);
    await db.update(orders).set({ expiresAt: sql`now() - interval '1 minute'` }).where(eq(orders.id, orderId));
    await releaseOverdueOrders({ limit: 5 });
    expect(await emailNewOrders()).toBe(2);
    expect(await countToShip(rosa.id)).toBe(1);
  });

  it("does not stop at a shop without an owner", async () => {
    await db.update(sellers).set({ ownerId: null }).where(eq(sellers.id, rosa.id));
    await paidOrder();
    expect(await emailNewOrders()).toBe(1);
    expect(recipients()).toEqual([ben.email]);
  });
});

it("keeps every part and its items together in the database", async () => {
  const orderId = await paidOrder();
  const moveItem = db.execute(sql`update order_items set seller_id = ${ben.id} where order_id = ${orderId} and product_id = ${rosa.roses}`);
  await moveItem; // Allowed only because Ben has a part in this order too.
  const stranger = await addShop("Stranger");
  await expect(db.execute(sql`update order_items set seller_id = ${stranger} where order_id = ${orderId}`)).rejects.toMatchObject({
    cause: { constraint: "order_items_seller_order_fk" },
  });
  expect(await db.$count(sellerOrders)).toBe(2);
});
