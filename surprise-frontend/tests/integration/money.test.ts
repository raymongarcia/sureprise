import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { db, pool } from "@/db";
import { deliveryZones, orderProblems, orders, payouts, refunds, sellerOrders, sellers } from "@/db/schema";
import { findOrderForAdmin, listNeedsAttention } from "@/server/admin-orders";
import { confirmReceived, countToShip, shipOrder } from "@/server/fulfilment";
import { acceptLateOrder, placeOrder, releaseOverdueOrders, settleOrder } from "@/server/orders";
import { cancelPayout, listBalances, listOwnPayouts, listPreparedPayouts, markPayoutSent, preparePayouts, savePayoutAccount, sellerBalance } from "@/server/payouts";
import { findPaidPayment } from "@/server/paymongo";
import { reportCannotShip, reportProblem, resolveProblem } from "@/server/problems";
import { checkPendingRefunds, recordRefundOutcome, refundPart, refundWholeOrder, retryRefund } from "@/server/refunds";
import { saveSettings } from "@/server/settings";
import { startMockServices, type MockServices } from "../mock-services";
import { addProduct, addShop, addUser, emptyDatabase, getProduct } from "./helpers";

let mock: MockServices;
let buyer: string;
let admin: string;
let rosa: number;
let ben: number;
let roses: number;
let box: number;

beforeAll(async () => {
  mock = await startMockServices({ port: 54330 });
});
afterAll(async () => {
  await mock.close();
  await pool.end();
});
beforeEach(async () => {
  Object.assign(mock.state, { refunds: "pending", paymentMethod: "gcash" });
  mock.refunds.length = 0;
  await emptyDatabase();
  await db.update(deliveryZones).set({ feeCentavos: 10_000, freeOverCentavos: null });
  [buyer, admin] = [await addUser(), await addUser({ isAdmin: true })];
  [rosa, ben] = [await addShop("Rosa Gifts"), await addShop("Ben Boxes")];
  roses = await addProduct({ sellerId: rosa, name: "Roses", priceCentavos: 50_000, stock: 50 });
  box = await addProduct({ sellerId: ben, name: "Box", priceCentavos: 30_000, stock: 50 });
  for (const id of [rosa, ben]) await savePayoutAccount(id, { provider: "GCash", accountName: "Owner", accountNumber: `0917${id}` });
});

const delivery = { recipientName: "Juan", recipientPhone: "09171234567", addressLine: "1 St", city: "Cebu City", province: "Cebu", giftMessage: "" };

async function order(lines = [{ productId: roses, quantity: 1 }], total = 60_000) {
  const userId = await addUser(); // A new buyer each time, because one person may only have a few unpaid orders.
  const placed = await placeOrder({ userId, lines, delivery, formKey: randomUUID(), expectedTotalCentavos: total });
  await db.update(orders).set({ userId: buyer }).where(eq(orders.id, placed.orderId));
  return placed.orderId;
}

const findRow = async (orderId: string) => (await db.select().from(orders).where(eq(orders.id, orderId)))[0]!;

async function pay(orderId: string, amount?: number) {
  const session = mock.pay((await findRow(orderId)).checkoutSessionId!, amount);
  return settleOrder(session.id, orderId, findPaidPayment(session)!);
}

/** A paid order from Rosa: 500 pesos of roses and 100 of delivery. She earns 550. */
async function paid(lines?: Parameters<typeof order>[0], total?: number) {
  const orderId = await order(lines, total);
  expect(await pay(orderId)).toBe("paid");
  return orderId;
}
const both = () => paid([{ productId: roses, quantity: 1 }, { productId: box, quantity: 1 }], 100_000);

async function received() {
  const orderId = await paid();
  await shipOrder(rosa, orderId, null);
  expect(await confirmReceived(buyer, orderId, rosa)).toBe(true);
  return orderId;
}

const getPart = async (orderId: string, sellerId = rosa) =>
  (await db.select().from(sellerOrders).where(and(eq(sellerOrders.orderId, orderId), eq(sellerOrders.sellerId, sellerId))))[0]!;

const refund = (orderId: string, productsCentavos: number, deliveryCentavos: number, extra: Partial<Parameters<typeof refundPart>[0]> = {}) =>
  refundPart({ id: randomUUID(), orderId, sellerId: rosa, adminId: admin, productsCentavos, deliveryCentavos, message: "Sorry", restock: true, ...extra });

const shippedDaysAgo = (orderId: string, days: number) =>
  db.update(sellerOrders).set({ shippedAt: sql`now() - make_interval(days => ${days}, mins => 1)` }).where(eq(sellerOrders.orderId, orderId));

const report = (orderId: string, reason: Parameters<typeof reportProblem>[0]["reason"] = "damaged", sellerId = rosa, userId = buyer) =>
  reportProblem({ userId, orderId, sellerId, reason, message: "Help" });

describe("commission", () => {
  it("is taken from products only, at the rate of the day of the order", async () => {
    const first = await paid();
    await saveSettings({ commissionBps: 1500, payoutAfterDays: 14, withholdingBps: 0 });
    const second = await paid();
    await db.update(sellers).set({ commissionBps: 0 }).where(eq(sellers.id, rosa));
    const third = await paid();
    expect([(await getPart(first)).earnedCentavos, (await getPart(second)).earnedCentavos, (await getPart(third)).earnedCentavos]).toEqual([55_000, 52_500, 60_000]);
  });

  it("rounds to whole centavos without losing any", async () => {
    const odd = await addProduct({ sellerId: rosa, priceCentavos: 33_335 });
    const part = await getPart(await paid([{ productId: odd, quantity: 1 }], 43_335));
    expect(part.earnedCentavos).toBe(33_335 - 3_334 + 10_000);
  });
});

describe("when money is due", () => {
  it("is when the buyer confirms, or 14 days after shipping", async () => {
    const orderId = await paid();
    expect(await sellerBalance(rosa)).toEqual({ dueCentavos: 0, waitingCentavos: 55_000, heldCentavos: 0 });
    await shipOrder(rosa, orderId, null);
    await shippedDaysAgo(orderId, 13);
    expect((await sellerBalance(rosa)).dueCentavos).toBe(0);
    await shippedDaysAgo(orderId, 14);
    expect(await sellerBalance(rosa)).toEqual({ dueCentavos: 55_000, waitingCentavos: 0, heldCentavos: 0 });
    await saveSettings({ commissionBps: 1000, payoutAfterDays: 20, withholdingBps: 0 });
    expect((await sellerBalance(rosa)).dueCentavos).toBe(0);
    await confirmReceived(buyer, orderId, rosa);
    expect((await sellerBalance(rosa)).dueCentavos).toBe(55_000);
  });

  it("never for orders that were not paid or not shipped", async () => {
    await order();
    const notShipped = await paid();
    await db.update(sellerOrders).set({ paidAt: sql`now() - interval '90 days'` }).where(eq(sellerOrders.orderId, notShipped));
    expect(await sellerBalance(rosa)).toEqual({ dueCentavos: 0, waitingCentavos: 55_000, heldCentavos: 0 });
    expect(await preparePayouts()).toBe(0);
  });

  it("waits while a problem is open", async () => {
    const orderId = await received();
    expect(await report(orderId)).toBe("reported");
    expect(await sellerBalance(rosa)).toEqual({ dueCentavos: 0, waitingCentavos: 0, heldCentavos: 55_000 });
    expect(await preparePayouts()).toBe(0);
    await resolveProblem(db, orderId, rosa, admin, "All fine");
    expect(await preparePayouts()).toBe(1);
  });
});

describe("payouts", () => {
  it("include every due order once, even when prepared twice at the same time", async () => {
    await received();
    await received();
    const results = await Promise.all([preparePayouts(), preparePayouts(), preparePayouts()]);
    expect(results.reduce((a, b) => a + b)).toBe(1);
    const [payout, ...others] = await listPreparedPayouts();
    expect(others).toEqual([]);
    expect(payout).toMatchObject({ earnedCentavos: 110_000, withheldCentavos: 0, amountCentavos: 110_000, accountNumber: `0917${rosa}` });
    expect((await sellerBalance(rosa)).dueCentavos).toBe(0);
  });

  it("leave out sellers without an account and suspended ones", async () => {
    await received();
    await db.execute(sql`delete from payout_accounts where seller_id = ${rosa}`);
    expect(await preparePayouts()).toBe(0);
    await savePayoutAccount(rosa, { provider: "BPI", accountName: "Rosa", accountNumber: "1" });
    await db.update(sellers).set({ status: "suspended", approved: false }).where(eq(sellers.id, rosa));
    expect(await preparePayouts()).toBe(0);
    expect(await listBalances()).toMatchObject([{ sellerId: rosa, suspended: true, hasAccount: true, dueCentavos: 55_000 }]);
  });

  it("withhold tax when it is set", async () => {
    await saveSettings({ commissionBps: 1000, payoutAfterDays: 14, withholdingBps: 50 });
    await received();
    await preparePayouts();
    expect(await listPreparedPayouts()).toMatchObject([{ earnedCentavos: 55_000, withheldCentavos: 275, amountCentavos: 54_725 }]);
  });

  it("keep their amount and account when things change before they are sent", async () => {
    const orderId = await received();
    await preparePayouts();
    await refund(orderId, 50_000, 0);
    await savePayoutAccount(rosa, { provider: "BPI", accountName: "Someone else", accountNumber: "999" });
    expect(await listPreparedPayouts()).toMatchObject([{ amountCentavos: 55_000, accountName: "Owner", accountIsNew: true }]);
  });

  it("can be cancelled until they are sent, and only then recorded once", async () => {
    await received();
    await preparePayouts();
    const [first] = await listPreparedPayouts();
    expect(await cancelPayout(first!.id)).toBe(true);
    expect((await sellerBalance(rosa)).dueCentavos).toBe(55_000);
    await preparePayouts();
    const [second] = await listPreparedPayouts();
    const sent = await Promise.all([1, 2, 3].map(() => markPayoutSent(second!.id, admin, "REF 1")));
    expect(sent.filter(Boolean)).toHaveLength(1);
    expect(await cancelPayout(second!.id)).toBe(false);
    expect(await listOwnPayouts(rosa)).toMatchObject([{ amountCentavos: 55_000, reference: "REF 1" }]);
    expect(await listOwnPayouts(ben)).toEqual([]);
  });

  it("take back a refund made after the seller was paid", async () => {
    const orderId = await received();
    await preparePayouts();
    await markPayoutSent((await listPreparedPayouts())[0]!.id, admin, "1");
    await refund(orderId, 50_000, 10_000);
    expect((await sellerBalance(rosa)).dueCentavos).toBe(-55_000);
    expect(await preparePayouts()).toBe(0); // Nobody is asked to send a negative amount.
    await received();
    expect(await preparePayouts()).toBe(0); // 550 earned and 550 owed.
    await received();
    expect(await preparePayouts()).toBe(1);
    expect(await listPreparedPayouts()).toMatchObject([{ amountCentavos: 55_000 }]);
    expect((await sellerBalance(rosa)).dueCentavos).toBe(0);
  });

  it("never pay an order whose problem is reported at the same moment", async () => {
    for (let i = 0; i < 12; i++) {
      const orderId = await received();
      const [prepared, result] = await Promise.all([preparePayouts(), report(orderId)]);
      expect([prepared, result]).toEqual(prepared ? [1, "too-late"] : [0, "reported"]);
      if (prepared) await markPayoutSent((await listPreparedPayouts())[0]!.id, admin, String(i));
      else await refund(orderId, 50_000, 10_000);
    }
  });
});

describe("reporting a problem", () => {
  it("waits for a payout that is being prepared, and then comes too late", async () => {
    const orderId = await received();
    let result: string | undefined;
    let reporting: Promise<void>;
    await db.transaction(async (tx) => {
      // Stands in for preparePayouts, stopped halfway: the order is locked and about to be paid out.
      await tx.update(sellerOrders).set({ paidOutCentavos: 55_000 }).where(eq(sellerOrders.orderId, orderId));
      reporting = report(orderId).then((answer) => void (result = answer));
      await new Promise((resolve) => setTimeout(resolve, 200));
      expect(result).toBeUndefined();
    });
    await reporting!;
    expect(result).toBe("too-late");
  });

  it("is for the buyer, about their own order, one at a time", async () => {
    const orderId = await received();
    expect(await report(orderId, "damaged", rosa, await addUser())).toBe("too-late");
    expect(await report(orderId, "damaged", ben)).toBe("too-late");
    const results = await Promise.all([report(orderId), report(orderId), report(orderId)]);
    expect(results.sort()).toEqual(["already-open", "already-open", "reported"]);
  });

  it("allows cancelling only before the parcel is sent, and nothing before payment", async () => {
    expect(await report(await order(), "cancel")).toBe("too-late");
    const orderId = await paid();
    await shipOrder(rosa, orderId, null);
    expect(await report(orderId, "cancel")).toBe("too-late");
    expect(await report(orderId, "not_arrived")).toBe("reported");
  });

  it("lets a seller say they cannot send their own part", async () => {
    const orderId = await both();
    expect(await reportCannotShip(await addShop(), orderId, "x")).toBe("too-late");
    expect(await reportCannotShip(rosa, orderId, "Out of roses")).toBe("reported");
    expect((await listNeedsAttention()).problems).toMatchObject([{ orderId, shop: "Rosa Gifts", reason: "cannot_ship" }]);
    await shipOrder(ben, orderId, null);
    expect(await reportCannotShip(ben, orderId, "Too late")).toBe("too-late");
  });
});

describe("refunding a part", () => {
  it("gives back the exact amount, returns the commission, and closes the problem", async () => {
    const orderId = await received();
    await report(orderId);
    expect(await refund(orderId, 20_000, 0)).toBe("accepted");
    expect(mock.refunds).toMatchObject([{ amount: 20_000, payment_id: (await findRow(orderId)).paymentId }]);
    expect((await getPart(orderId)).earnedCentavos).toBe(30_000 - 3_000 + 10_000);
    const details = (await findOrderForAdmin(orderId))!.parts[0]!;
    expect(details.problems).toMatchObject([{ resolution: "Sorry", resolvedAt: expect.any(Date) }]);
    expect(details.refunds).toMatchObject([{ status: "pending", problemId: details.problems[0]!.id }]);
  });

  it("never gives back more than was paid, however many admins press the button", async () => {
    const orderId = await received();
    await expect(refund(orderId, 50_001, 0)).rejects.toMatchObject({ problem: "too-much" });
    await expect(refund(orderId, 0, 10_001)).rejects.toMatchObject({ problem: "too-much" });
    const results = await Promise.allSettled(Array.from({ length: 6 }, () => refund(orderId, 20_000, 0)));
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(2);
    expect(mock.refunds.reduce((sum, { amount }) => sum + amount, 0)).toBe(40_000);
  });

  it("treats the same form sent several times as one refund", async () => {
    const orderId = await received();
    const id = randomUUID();
    await Promise.all([1, 2, 3].map(() => refund(orderId, 10_000, 0, { id })));
    expect(mock.refunds).toHaveLength(1);
    expect((await getPart(orderId)).refundedProductsCentavos).toBe(10_000);
  });

  it("cancels a part that was not sent, returns its stock, and leaves the other shop alone", async () => {
    const orderId = await both();
    const before = (await getProduct(roses)).stock;
    await refund(orderId, 50_000, 10_000);
    expect(await getPart(orderId)).toMatchObject({ status: "cancelled", earnedCentavos: 0 });
    expect((await getProduct(roses)).stock).toBe(before + 1);
    expect(await shipOrder(rosa, orderId, null)).toBeNull();
    expect([await countToShip(rosa), await countToShip(ben)]).toEqual([0, 1]);
    expect((await getPart(orderId, ben)).earnedCentavos).toBe(37_000);
  });

  it("is impossible before payment", async () => {
    await expect(refund(await order(), 1_000, 0)).rejects.toMatchObject({ problem: "not-refundable" });
    expect(mock.refunds).toEqual([]);
  });
});

describe("when a refund goes wrong", () => {
  const onlyRefund = async () => (await db.select().from(refunds))[0]!;

  it("refused by PayMongo: the seller's money is restored but held, and an admin is told", async () => {
    const orderId = await received();
    mock.state.refunds = "refuse";
    expect(await refund(orderId, 50_000, 0)).toBe("failed");
    expect(await sellerBalance(rosa)).toEqual({ dueCentavos: 0, waitingCentavos: 0, heldCentavos: 55_000 });
    expect((await listNeedsAttention()).problems).toMatchObject([{ orderId, reason: "refund_failed" }]);
    mock.state.refunds = "succeeded";
    expect(await refund(orderId, 50_000, 0)).toBe("accepted");
    expect((await listNeedsAttention()).problems).toEqual([]);
  });

  it("no answer: nothing is assumed, and trying again does not refund twice", async () => {
    const orderId = await received();
    mock.state.refunds = "lose-answer";
    expect(await refund(orderId, 50_000, 10_000)).toBe("unknown");
    expect((await sellerBalance(rosa)).dueCentavos).toBe(0);
    expect((await listNeedsAttention()).refunds).toMatchObject([{ orderId, status: "sending" }]);
    mock.state.refunds = "pending";
    const { id } = await onlyRefund();
    expect(await Promise.all([retryRefund(id), retryRefund(id)])).toEqual(["accepted", "accepted"]);
    expect(mock.refunds).toHaveLength(1);
    expect((await listNeedsAttention()).refunds).toEqual([]);
  });

  it("no answer for a day: it is not sent again, and an admin records what happened", async () => {
    const orderId = await received();
    mock.state.refunds = "lose-answer";
    await refund(orderId, 50_000, 10_000);
    await db.update(refunds).set({ createdAt: sql`now() - interval '25 hours'` });
    mock.refunds.length = 0;
    const { id } = await onlyRefund();
    expect(await retryRefund(id)).toBe("unknown");
    expect(mock.refunds).toEqual([]);
    expect(await recordRefundOutcome(id, "succeeded")).toBe(true);
    expect(await recordRefundOutcome(id, "failed")).toBe(false);
    expect((await getPart(orderId)).earnedCentavos).toBe(0);
  });

  it("accepted, then failed days later: found by maintenance, once", async () => {
    const orderId = await received();
    await refund(orderId, 50_000, 0);
    expect(await checkPendingRefunds()).toBe(0);
    mock.refunds[0]!.status = "failed";
    const finished = await Promise.all([checkPendingRefunds(), checkPendingRefunds()]);
    expect(finished.reduce((a, b) => a + b)).toBe(1);
    expect(await getPart(orderId)).toMatchObject({ refundedProductsCentavos: 0, earnedCentavos: 55_000 });
    expect((await sellerBalance(rosa)).heldCentavos).toBe(55_000);
  });

  it("QR Ph: PayMongo is not asked, because an admin makes it by hand", async () => {
    mock.state.paymentMethod = "qrph";
    const orderId = await received();
    expect(await refund(orderId, 50_000, 0)).toBe("by-hand");
    expect(mock.refunds).toEqual([]);
    const { id, status } = await onlyRefund();
    expect(status).toBe("manual");
    expect(await retryRefund(id)).toBe("by-hand");
    expect(await recordRefundOutcome(id, "failed")).toBe(true);
    expect((await getPart(orderId)).earnedCentavos).toBe(55_000);
  });

  it("a cancelled part whose refund failed is never paid to the seller", async () => {
    const orderId = await paid();
    mock.state.refunds = "refuse";
    expect(await refund(orderId, 50_000, 10_000)).toBe("failed");
    expect((await getPart(orderId)).status).toBe("cancelled");
    await resolveProblem(db, orderId, rosa, admin, "Closed by mistake");
    expect((await sellerBalance(rosa)).dueCentavos).toBe(0);
    expect(await preparePayouts()).toBe(0);
  });
});

describe("payments that do not match", () => {
  const whole = (orderId: string, id = randomUUID()) => refundWholeOrder({ id, orderId, adminId: admin, message: "Sorry" });

  it("of the wrong amount: gives back what was paid and returns the stock once", async () => {
    const before = (await getProduct(roses)).stock;
    const orderId = await order();
    expect(await pay(orderId, 100)).toBe("needs_attention");
    expect((await listNeedsAttention()).payments).toMatchObject([{ orderId, reason: "wrong_amount", paidCentavos: 100 }]);
    expect(await acceptLateOrder(orderId)).toBe(false);
    const id = randomUUID();
    await Promise.all([whole(orderId, id), whole(orderId, id)]);
    await expect(whole(orderId)).rejects.toMatchObject({ problem: "not-refundable" });
    expect(mock.refunds).toMatchObject([{ amount: 100 }]);
    expect((await getProduct(roses)).stock).toBe(before);
    expect((await findRow(orderId)).status).toBe("refunded");
  });

  async function paidLate() {
    const orderId = await order();
    const session = (await findRow(orderId)).checkoutSessionId!;
    await db.update(orders).set({ expiresAt: sql`now() - interval '1 minute'` }).where(eq(orders.id, orderId));
    await releaseOverdueOrders({ limit: 5 });
    const payment = findPaidPayment(mock.pay(session))!;
    expect(await settleOrder(session, orderId, payment)).toBe("needs_attention");
    return orderId;
  }

  it("too late: goes ahead if the stock is still there, once", async () => {
    const orderId = await paidLate();
    const before = (await getProduct(roses)).stock;
    expect((await Promise.all([acceptLateOrder(orderId), acceptLateOrder(orderId)])).filter(Boolean)).toHaveLength(1);
    expect((await getProduct(roses)).stock).toBe(before - 1);
    expect(await countToShip(rosa)).toBe(1);
  });

  it("too late and sold out: can only be refunded, without touching stock", async () => {
    const orderId = await paidLate();
    await db.execute(sql`update products set stock = 0 where id = ${roses}`);
    expect(await acceptLateOrder(orderId)).toBe(false);
    mock.state.refunds = "refuse";
    expect(await whole(orderId)).toBe("failed");
    expect((await findRow(orderId)).status).toBe("needs_attention");
    mock.state.refunds = "succeeded";
    expect(await whole(orderId)).toBe("accepted");
    expect((await getProduct(roses)).stock).toBe(0);
  });
});

it("adds up to the centavo: what buyers paid equals sellers, commission and refunds", async () => {
  await saveSettings({ commissionBps: 1234, payoutAfterDays: 14, withholdingBps: 50 });
  const ids = [await both(), await both(), await both()];
  for (const orderId of ids) for (const sellerId of [rosa, ben]) {
    await shipOrder(sellerId, orderId, null);
    await confirmReceived(buyer, orderId, sellerId);
  }
  await refund(ids[0]!, 12_345, 6_789);
  await refund(ids[1]!, 7, 0, { sellerId: ben });
  await preparePayouts();
  await refund(ids[2]!, 50_000, 10_000);
  await preparePayouts();

  const rows = await db.select().from(sellerOrders);
  const sum = (pick: (row: (typeof rows)[number]) => number) => rows.reduce((total, row) => total + pick(row), 0);
  const paidByBuyers = sum((row) => row.productsCentavos + row.deliveryFeeCentavos);
  const refunded = sum((row) => row.refundedProductsCentavos + row.refundedDeliveryCentavos);
  const commission = sum((row) => Math.round(((row.productsCentavos - row.refundedProductsCentavos) * row.commissionBps) / 10_000));
  const balances = (await sellerBalance(rosa)).dueCentavos + (await sellerBalance(ben)).dueCentavos;
  const inPayouts = (await db.select().from(payouts)).reduce((total, payout) => total + payout.earnedCentavos, 0);
  expect(paidByBuyers).toBe(300_000);
  expect(refunded).toBe(mock.refunds.reduce((total, { amount }) => total + amount, 0));
  expect(inPayouts + balances + commission + refunded).toBe(paidByBuyers);
  expect(await db.$count(orderProblems)).toBe(0);
});
