import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { db, pool } from "@/db";
import { deliveryZones, orders, products, users } from "@/db/schema";
import {
  CheckoutError,
  endFinishedSales,
  findOrder,
  placeOrder,
  releaseOverdueOrders,
  settleOrder,
} from "@/server/orders";
import { findPaidPayment } from "@/server/paymongo";
import { startMockServices, type MockServices } from "../mock-services";

let paymongo: MockServices;

beforeAll(async () => {
  paymongo = await startMockServices({ port: 54330 });
});
afterAll(async () => {
  await paymongo.close();
  await pool.end();
});
beforeEach(async () => {
  Object.assign(paymongo.state, { failCreate: false, createDelayMs: 0 });
  await db.execute(sql`truncate order_items, orders, products, users cascade`);
  // Most tests are about stock and payment, so delivery is free unless a test sets a fee.
  await db.update(deliveryZones).set({ feeCentavos: 0, freeOverCentavos: null });
});

const delivery = {
  recipientName: "Ana",
  recipientPhone: "09171234567",
  addressLine: "1 Mabini St",
  city: "Cebu City",
  province: "Cebu",
  giftMessage: "",
};

async function addUser() {
  const id = randomUUID();
  await db.insert(users).values({ id, name: "Buyer", email: `${id}@example.test` });
  return id;
}

async function addProduct(values: Partial<typeof products.$inferInsert> = {}) {
  const [row] = await db
    .insert(products)
    .values({ slug: randomUUID(), name: "Box", categoryId: 1, priceCentavos: 50_000, stock: 5, ...values })
    .returning({ id: products.id });
  return row!.id;
}

async function getProduct(id: number) {
  const [row] = await db.select().from(products).where(eq(products.id, id));
  return row!;
}

async function getOrder(id: string) {
  const [row] = await db.select().from(orders).where(eq(orders.id, id));
  return row!;
}

const buy = (userId: string, productId: number, extra: Partial<Parameters<typeof placeOrder>[0]> = {}) =>
  placeOrder({
    userId,
    lines: [{ productId, quantity: 1 }],
    delivery,
    formKey: randomUUID(),
    expectedTotalCentavos: 50_000,
    ...extra,
  });

/** Pays at PayMongo and returns a function that delivers the notification. */
async function pay(orderId: string, amount?: number) {
  const { checkoutSessionId } = await getOrder(orderId);
  const session = paymongo.pay(checkoutSessionId!, amount);
  return () => settleOrder(session.id, orderId, findPaidPayment(session)!);
}

const makeOverdue = (orderId: string) =>
  db.update(orders).set({ expiresAt: sql`now() - interval '1 minute'` }).where(eq(orders.id, orderId));

describe("holding stock", () => {
  it("never sells more than there is, with 40 buyers racing for 5 items", async () => {
    const productId = await addProduct({ stock: 5 });
    const buyers = await Promise.all(Array.from({ length: 40 }, addUser));
    const results = await Promise.allSettled(buyers.map((userId) => buy(userId, productId)));
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(5);
    for (const result of results) {
      if (result.status === "rejected") expect(result.reason).toMatchObject({ problem: "unavailable" });
    }
    expect((await getProduct(productId)).stock).toBe(0);
  });

  it("does not deadlock when carts list the same products in opposite orders", async () => {
    const a = await addProduct({ stock: 100 });
    const b = await addProduct({ stock: 100 });
    const buyers = await Promise.all(Array.from({ length: 30 }, addUser));
    await Promise.all(
      buyers.map((userId, i) => {
        const lines = [
          { productId: a, quantity: 1 },
          { productId: b, quantity: 1 },
        ];
        return buy(userId, a, { lines: i % 2 ? lines : lines.reverse(), expectedTotalCentavos: 100_000 });
      }),
    );
    expect([(await getProduct(a)).stock, (await getProduct(b)).stock]).toEqual([70, 70]);
  });

  it("treats a double click as one order", async () => {
    const productId = await addProduct();
    const userId = await addUser();
    paymongo.state.createDelayMs = 100;
    const formKey = randomUUID();
    const [first, second, third] = await Promise.all([1, 2, 3].map(() => buy(userId, productId, { formKey })));
    expect(second).toMatchObject({ orderId: first!.orderId, nextUrl: first!.nextUrl });
    expect(third!.orderId).toBe(first!.orderId);
    expect((await getProduct(productId)).stock).toBe(4);
  });

  it("sends a resubmitted form to the order once it is paid", async () => {
    const productId = await addProduct();
    const userId = await addUser();
    const formKey = randomUUID();
    const { orderId } = await buy(userId, productId, { formKey });
    await (await pay(orderId))();
    expect((await buy(userId, productId, { formKey })).nextUrl).toBe(`/orders/${orderId}`);
  });

  it("refuses a total that does not match the database price", async () => {
    const productId = await addProduct();
    const attempt = buy(await addUser(), productId, { expectedTotalCentavos: 100 });
    await expect(attempt).rejects.toMatchObject({ problem: "price-changed" });
    expect((await getProduct(productId)).stock).toBe(5);
  });

  it("takes nothing when one product in the cart is unavailable", async () => {
    const inStock = await addProduct();
    const unavailable = [await addProduct({ stock: 0 }), await addProduct({ active: false })];
    for (const productId of unavailable) {
      const lines = [
        { productId: inStock, quantity: 1 },
        { productId, quantity: 1 },
      ];
      const attempt = buy(await addUser(), inStock, { lines, expectedTotalCentavos: 100_000 });
      await expect(attempt).rejects.toBeInstanceOf(CheckoutError);
    }
    expect((await getProduct(inStock)).stock).toBe(5);
  });

  it("limits how much stock one person can hold without paying", async () => {
    const productId = await addProduct();
    const userId = await addUser();
    const results = await Promise.allSettled(Array.from({ length: 5 }, () => buy(userId, productId)));
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(3);
    expect((await getProduct(productId)).stock).toBe(2);
  });

  it("gives stock back when PayMongo is down", async () => {
    const productId = await addProduct();
    paymongo.state.failCreate = true;
    await expect(buy(await addUser(), productId)).rejects.toMatchObject({ problem: "payment-provider" });
    expect((await getProduct(productId)).stock).toBe(5);
  });
});

it("charges the sale price until the sale ends, then the regular price", async () => {
  const sale = { priceCentavos: 30_000, wasPriceCentavos: 50_000 };
  const running = await addProduct({ ...sale, saleEndsAt: new Date(Date.now() + 60_000) });
  const finished = await addProduct({ ...sale, saleEndsAt: new Date(Date.now() - 60_000) });
  await buy(await addUser(), running, { expectedTotalCentavos: 30_000 });
  await buy(await addUser(), finished, { expectedTotalCentavos: 50_000 });
  expect(await endFinishedSales()).toBe(1);
  expect(await getProduct(finished)).toMatchObject({
    priceCentavos: 50_000,
    wasPriceCentavos: null,
    saleEndsAt: null,
  });
});

describe("delivery fee", () => {
  const setZone = (slug: string, feeCentavos: number, freeOverCentavos: number | null = null) =>
    db.update(deliveryZones).set({ feeCentavos, freeOverCentavos }).where(eq(deliveryZones.slug, slug));
  const manila = { ...delivery, city: "Makati", province: "Metro Manila" };

  it("charges by area, and PayMongo asks for the same total", async () => {
    await setZone("metro-manila", 10_000);
    await setZone("provinces", 20_000);
    const productId = await addProduct();
    const near = await buy(await addUser(), productId, { delivery: manila, expectedTotalCentavos: 60_000 });
    const far = await buy(await addUser(), productId, { expectedTotalCentavos: 70_000 });
    expect(await getOrder(near.orderId)).toMatchObject({ totalCentavos: 60_000, deliveryFeeCentavos: 10_000 });
    expect(await getOrder(far.orderId)).toMatchObject({ totalCentavos: 70_000, deliveryFeeCentavos: 20_000 });
    expect(await (await pay(far.orderId))()).toBe("paid");
    expect((await getOrder(far.orderId)).paidCentavos).toBe(70_000);
  });

  it("is free from the amount the seller chose, judged on products alone", async () => {
    await setZone("provinces", 20_000, 100_000);
    const productId = await addProduct();
    const two = { lines: [{ productId, quantity: 2 }], expectedTotalCentavos: 100_000 };
    expect(await getOrder((await buy(await addUser(), productId, two)).orderId)).toMatchObject({ deliveryFeeCentavos: 0 });
    // Products plus delivery reaching the amount is not enough.
    await setZone("provinces", 60_000, 100_000);
    const one = await buy(await addUser(), productId, { expectedTotalCentavos: 110_000 });
    expect(await getOrder(one.orderId)).toMatchObject({ deliveryFeeCentavos: 60_000 });
  });

  it("refuses a total without the fee, and takes no stock", async () => {
    await setZone("provinces", 20_000);
    const productId = await addProduct();
    await expect(buy(await addUser(), productId, { expectedTotalCentavos: 50_000 })).rejects.toMatchObject({ problem: "price-changed" });
    expect((await getProduct(productId)).stock).toBe(5);
  });
});

describe("payment", () => {
  it("counts once, however often PayMongo repeats the event", async () => {
    const productId = await addProduct();
    const { orderId } = await buy(await addUser(), productId);
    const deliver = await pay(orderId);
    const results = await Promise.all(Array.from({ length: 6 }, deliver));
    expect(results.filter((result) => result === "paid")).toHaveLength(1);
    expect(await getOrder(orderId)).toMatchObject({ status: "paid", paidCentavos: 50_000 });
    expect(await getProduct(productId)).toMatchObject({ stock: 4, salesCount: 1 });
  });

  it("flags a payment of the wrong amount", async () => {
    const { orderId } = await buy(await addUser(), await addProduct());
    expect(await (await pay(orderId, 100))()).toBe("needs_attention");
    expect((await getOrder(orderId)).status).toBe("needs_attention");
  });

  it("does not let one order's payment settle another", async () => {
    const productId = await addProduct();
    const a = await buy(await addUser(), productId);
    const b = await buy(await addUser(), productId);
    const session = paymongo.pay((await getOrder(a.orderId)).checkoutSessionId!);
    expect(await settleOrder(session.id, b.orderId, findPaidPayment(session)!)).toBe("unknown-order");
    expect((await getOrder(b.orderId)).status).toBe("pending");
  });

  it("shows an order only to its owner", async () => {
    const userId = await addUser();
    const { orderId } = await buy(userId, await addProduct());
    expect(await findOrder(userId, orderId)).toMatchObject({ id: orderId, items: [{ quantity: 1 }] });
    expect(await findOrder(await addUser(), orderId)).toBeNull();
  });
});

describe("unpaid orders", () => {
  it("returns stock once and makes the payment link unusable", async () => {
    const productId = await addProduct();
    const { orderId } = await buy(await addUser(), productId);
    expect(await releaseOverdueOrders({ limit: 10 })).toBe(0);
    await makeOverdue(orderId);
    const released = await Promise.all([1, 2, 3].map(() => releaseOverdueOrders({ limit: 10 })));
    expect(released.reduce((a, b) => a + b)).toBe(1);
    const order = await getOrder(orderId);
    expect(order.status).toBe("expired");
    expect(paymongo.sessions.get(order.checkoutSessionId!)!.status).toBe("expired");
    expect((await getProduct(productId)).stock).toBe(5);
  });

  it("recovers a payment whose notification never arrived", async () => {
    const productId = await addProduct();
    const { orderId } = await buy(await addUser(), productId);
    await pay(orderId);
    await makeOverdue(orderId);
    expect(await releaseOverdueOrders({ limit: 10 })).toBe(0);
    expect((await getOrder(orderId)).status).toBe("paid");
    expect((await getProduct(productId)).stock).toBe(4);
  });

  it("keeps the stock while a payment is still processing", async () => {
    const productId = await addProduct();
    const { orderId } = await buy(await addUser(), productId);
    paymongo.pay((await getOrder(orderId)).checkoutSessionId!, undefined, "processing");
    await makeOverdue(orderId);
    expect(await releaseOverdueOrders({ limit: 10 })).toBe(0);
    expect((await getOrder(orderId)).status).toBe("pending");
    expect((await getProduct(productId)).stock).toBe(4);
  });

  it("frees overdue stock for the next buyer straight away", async () => {
    const productId = await addProduct({ stock: 1 });
    const { orderId } = await buy(await addUser(), productId);
    await expect(buy(await addUser(), productId)).rejects.toMatchObject({ problem: "unavailable" });
    await makeOverdue(orderId);
    await expect(buy(await addUser(), productId)).resolves.toMatchObject({ soldOutSlugs: [expect.any(String)] });
  });

  it("flags money that arrives after the stock was released", async () => {
    const { orderId } = await buy(await addUser(), await addProduct());
    const { checkoutSessionId } = await getOrder(orderId);
    await makeOverdue(orderId);
    await releaseOverdueOrders({ limit: 10 });
    const session = paymongo.pay(checkoutSessionId!);
    expect(await settleOrder(session.id, orderId, findPaidPayment(session)!)).toBe("needs_attention");
  });
});
