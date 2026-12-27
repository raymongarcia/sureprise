import "server-only";
import { createHash } from "node:crypto";
import { and, asc, count, desc, eq, gt, inArray, isNull, lte, sql } from "drizzle-orm";
import { db, type Transaction } from "@/db";
import { orderItems, orders, products, refunds, sellerOrders, sellers } from "@/db/schema";
import type { CartLine } from "@/lib/cart";
import { quoteDelivery, type Delivery } from "@/lib/delivery";
import { currentPrice, visible } from "./catalog-queries";
import { loadDeliveryFees } from "./delivery";
import { listProblems } from "./problems";
import { loadSettings } from "./settings";
import { closeCheckoutSession, createCheckoutSession, type Payment, type PaymentLine } from "./paymongo";

const HOLD_MINUTES = 30;
const MAX_PENDING_ORDERS = 3;

export type CheckoutProblem = "empty" | "unavailable" | "no-delivery" | "price-changed" | "too-many-pending" | "payment-provider";

export class CheckoutError extends Error {
  constructor(
    readonly problem: CheckoutProblem,
    message: string,
    /** Set when the problem is that these products are out of stock. */
    readonly productId?: number,
  ) {
    super(message);
  }
}

export type PlacedOrder = {
  orderId: string;
  /** Where to send the buyer next: the payment page, or the order itself if it is already paid. */
  nextUrl: string;
  soldOutSlugs: string[];
};

type PlaceOrderInput = {
  userId: string;
  lines: CartLine[];
  delivery: Delivery;
  /** Random value rendered into the checkout form. */
  formKey: string;
  /** Total the buyer saw, with delivery. Only compared, never charged. */
  expectedTotalCentavos: number;
};

// Every transaction that touches several products locks them in this order, which rules out deadlocks.
const byProductId = <T extends { productId: number }>(rows: T[]) =>
  [...rows].sort((a, b) => a.productId - b.productId);

/** The same form submitted twice with the same contents is one order. Any change makes it a new one. */
function submissionKey({ formKey, lines, delivery }: PlaceOrderInput): string {
  return createHash("sha256")
    .update(JSON.stringify([formKey, byProductId(lines), delivery]))
    .digest("hex");
}

type HeldOrder = {
  id: string;
  nextUrl: string | null;
  lines: PaymentLine[];
  soldOutSlugs: string[];
};

/** What PayMongo shows the buyer: every product, then delivery for each shop that charges for it. */
async function paymentLines(tx: Transaction, orderId: string): Promise<PaymentLine[]> {
  const items = await tx
    .select({ name: orderItems.name, unitPriceCentavos: orderItems.unitPriceCentavos, quantity: orderItems.quantity })
    .from(orderItems)
    .where(eq(orderItems.orderId, orderId))
    .orderBy(asc(orderItems.sellerId), asc(orderItems.productId));
  const deliveries = await tx
    .select({ shop: sellers.name, fee: sellerOrders.deliveryFeeCentavos })
    .from(sellerOrders)
    .innerJoin(sellers, eq(sellers.id, sellerOrders.sellerId))
    .where(and(eq(sellerOrders.orderId, orderId), gt(sellerOrders.deliveryFeeCentavos, 0)))
    .orderBy(asc(sellerOrders.sellerId));
  return [...items, ...deliveries.map(({ shop, fee }) => ({ name: `Delivery by ${shop}`, unitPriceCentavos: fee, quantity: 1 }))];
}

/** Creates a pending order and takes its stock, or changes nothing. */
function holdStock(input: PlaceOrderInput): Promise<HeldOrder> {
  const key = submissionKey(input);
  return db.transaction(async (tx) => {
    // One checkout at a time per buyer, so a double click waits here and then finds the first order.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${input.userId}, 0))`);

    const [existing] = await tx
      .select({ id: orders.id, status: orders.status, checkoutUrl: orders.checkoutUrl })
      .from(orders)
      .where(and(eq(orders.userId, input.userId), eq(orders.submissionKey, key)));
    if (existing) {
      const nextUrl = existing.status === "pending" ? existing.checkoutUrl : `/orders/${existing.id}`;
      return { id: existing.id, nextUrl, lines: await paymentLines(tx, existing.id), soldOutSlugs: [] };
    }

    const [pending] = await tx
      .select({ total: count() })
      .from(orders)
      .where(and(eq(orders.userId, input.userId), eq(orders.status, "pending")));
    if ((pending?.total ?? 0) >= MAX_PENDING_ORDERS) {
      throw new CheckoutError(
        "too-many-pending",
        "You have unpaid orders already. Pay for one of them from your account, or try again in 30 minutes.",
      );
    }

    const items: (typeof orderItems.$inferInsert)[] = [];
    const soldOutSlugs: string[] = [];
    const orderId = crypto.randomUUID();
    for (const { productId, quantity } of byProductId(input.lines)) {
      // Checks and takes the stock in one statement, so two buyers can never both get the last one.
      const [taken] = await tx
        .update(products)
        .set({ stock: sql`${products.stock} - ${quantity}` })
        .where(and(eq(products.id, productId), visible, sql`${products.stock} >= ${quantity}`))
        .returning({
          slug: products.slug,
          name: products.name,
          sellerId: products.sellerId,
          unitPriceCentavos: currentPrice,
          stock: products.stock,
        });
      if (!taken) {
        throw new CheckoutError(
          "unavailable",
          "Something in your cart sold out or has fewer left than you want. Please review your cart.",
          productId,
        );
      }
      if (taken.stock === 0) soldOutSlugs.push(taken.slug);
      const { name, sellerId, unitPriceCentavos } = taken;
      items.push({ orderId, productId, quantity, name, sellerId, unitPriceCentavos });
    }

    const productsBySeller = new Map<number, number>();
    for (const { sellerId, unitPriceCentavos, quantity } of items) {
      productsBySeller.set(sellerId, (productsBySeller.get(sellerId) ?? 0) + unitPriceCentavos * quantity);
    }
    const sellerIds = [...productsBySeller.keys()];
    const deliveryFees = await loadDeliveryFees(sellerIds, tx);
    const { commissionBps } = await loadSettings(tx);
    const ownRates = await tx.select({ id: sellers.id, bps: sellers.commissionBps }).from(sellers).where(inArray(sellers.id, sellerIds));
    const shops = [...productsBySeller].map(([sellerId, productsCentavos]) => ({
      sellerId,
      productsCentavos,
      delivery: deliveryFees.get(sellerId)!,
    }));
    const { fees, deliveryCentavos } = quoteDelivery(shops, input.delivery.province);
    const parts = shops.map(({ sellerId, productsCentavos }) => {
      const deliveryFeeCentavos = fees.get(sellerId);
      if (deliveryFeeCentavos == null) {
        throw new CheckoutError("no-delivery", "One of the shops does not deliver to this province. Choose another address or change your cart.");
      }
      const ownRate = ownRates.find((seller) => seller.id === sellerId)?.bps;
      return { orderId, sellerId, productsCentavos, deliveryFeeCentavos, commissionBps: ownRate ?? commissionBps };
    });
    const totalCentavos = parts.reduce((sum, part) => sum + part.productsCentavos, 0) + deliveryCentavos;
    if (totalCentavos !== input.expectedTotalCentavos) {
      throw new CheckoutError(
        "price-changed",
        "A price or a delivery fee changed while you were checking out. Please review your cart.",
      );
    }

    await tx.insert(orders).values({
      id: orderId,
      userId: input.userId,
      submissionKey: key,
      totalCentavos,
      deliveryFeeCentavos: deliveryCentavos,
      ...input.delivery,
      giftMessage: input.delivery.giftMessage || null,
      expiresAt: sql`now() + make_interval(mins => ${HOLD_MINUTES})`,
    });
    await tx.insert(sellerOrders).values(parts);
    await tx.insert(orderItems).values(items);
    return { id: orderId, nextUrl: null, lines: await paymentLines(tx, orderId), soldOutSlugs };
  });
}

export async function placeOrder(input: PlaceOrderInput): Promise<PlacedOrder> {
  if (input.lines.length === 0) throw new CheckoutError("empty", "Your cart is empty.");

  let held: HeldOrder;
  try {
    held = await holdStock(input);
  } catch (error) {
    if (!(error instanceof CheckoutError) || error.productId === undefined) throw error;
    // The missing stock may be held by someone who never paid. Release overdue holds and try once more.
    const released = await releaseOverdueOrders({ limit: 5, productId: error.productId });
    if (released === 0) throw error;
    held = await holdStock(input);
  }
  if (held.nextUrl) return { orderId: held.id, nextUrl: held.nextUrl, soldOutSlugs: [] };

  // Deliberately outside the transaction: no database locks are held while waiting for PayMongo.
  const providerProblem = new CheckoutError(
    "payment-provider",
    "We could not reach the payment provider. Nothing was charged. Please try again.",
  );
  let session: { id: string; checkoutUrl: string };
  try {
    const created = await createCheckoutSession(held);
    if (!created.attributes.checkout_url) throw new Error("PayMongo returned no checkout_url");
    session = { id: created.id, checkoutUrl: created.attributes.checkout_url };
  } catch (error) {
    console.error("Could not start payment for order", held.id, error instanceof Error ? error.message : error);
    await expireOrder(held.id, { onlyWithoutSession: true });
    throw providerProblem;
  }

  // A double click can bring two requests here for one order. The first to save its session wins, and the
  // buyer is only ever sent to the saved session.
  await db
    .update(orders)
    .set({ checkoutSessionId: session.id, checkoutUrl: session.checkoutUrl })
    .where(and(eq(orders.id, held.id), eq(orders.status, "pending"), isNull(orders.checkoutSessionId)));
  const [saved] = await db
    .select({ status: orders.status, checkoutUrl: orders.checkoutUrl })
    .from(orders)
    .where(eq(orders.id, held.id));
  if (saved?.status !== "pending" || !saved.checkoutUrl) throw providerProblem;
  return { orderId: held.id, nextUrl: saved.checkoutUrl, soldOutSlugs: held.soldOutSlugs };
}

async function addToProducts(tx: Transaction, orderId: string, column: "stock" | "salesCount", sellerId?: number) {
  const items = await tx
    .select()
    .from(orderItems)
    .where(and(eq(orderItems.orderId, orderId), sellerId === undefined ? undefined : eq(orderItems.sellerId, sellerId)));
  for (const { productId, quantity } of byProductId(items)) {
    await tx
      .update(products)
      .set({ [column]: sql`${products[column]} + ${quantity}` })
      .where(eq(products.id, productId));
  }
}

/** Puts an order's items back in stock, or only one seller's. The caller makes sure it happens once. */
export const returnStock = (tx: Transaction, orderId: string, sellerId?: number) => addToProducts(tx, orderId, "stock", sellerId);

/** Gives an unpaid order's stock back. Safe to call twice: only the call that changes the status does it. */
async function expireOrder(orderId: string, { onlyWithoutSession = false } = {}): Promise<boolean> {
  return db.transaction(async (tx) => {
    const changed = await tx
      .update(orders)
      .set({ status: "expired", submissionKey: null })
      .where(
        and(
          eq(orders.id, orderId),
          eq(orders.status, "pending"),
          onlyWithoutSession ? isNull(orders.checkoutSessionId) : undefined,
        ),
      )
      .returning({ id: orders.id });
    if (changed.length === 0) return false;
    await addToProducts(tx, orderId, "stock");
    return true;
  });
}

export type SettleResult = "paid" | "already-settled" | "needs_attention" | "unknown-order";

/** Records a payment. PayMongo may deliver the same event many times, and only the first has any effect. */
export async function settleOrder(
  sessionId: string,
  referenceNumber: string | null | undefined,
  payment: Payment,
): Promise<SettleResult> {
  return db.transaction(async (tx) => {
    const isUuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(referenceNumber ?? "");
    const [order] = await tx
      .select()
      .from(orders)
      // The reference covers a payment that arrives before the session id has been saved.
      .where(
        isUuid
          ? and(eq(orders.id, referenceNumber!), sql`coalesce(${orders.checkoutSessionId}, ${sessionId}) = ${sessionId}`)
          : eq(orders.checkoutSessionId, sessionId),
      )
      .for("update");
    if (!order) return "unknown-order";
    if (order.paymentId) return "already-settled";

    const matches =
      order.status === "pending" && payment.currency === "PHP" && payment.amountCentavos === order.totalCentavos;
    const status = matches ? "paid" : "needs_attention";
    await tx
      .update(orders)
      .set({
        status,
        checkoutSessionId: sessionId,
        paymentId: payment.id,
        paymentMethod: payment.method,
        paidCentavos: payment.amountCentavos,
        paidAt: sql`now()`,
        attentionReason: matches ? null : order.status === "pending" ? "wrong_amount" : "late",
      })
      .where(eq(orders.id, order.id));
    if (matches) {
      await addToProducts(tx, order.id, "salesCount");
      // From here on each seller can see their part and ship it.
      await tx.update(sellerOrders).set({ status: "to_ship", paidAt: sql`now()` }).where(eq(sellerOrders.orderId, order.id));
    } else console.error(`Order ${order.id} needs attention: was ${order.status}, received ${payment.amountCentavos}`);
    return status;
  });
}

/**
 * Lets an order through that was paid after its stock had been released, by taking the stock again. Returns false when
 * something has sold out since, or the order is not in that situation.
 */
export async function acceptLateOrder(orderId: string): Promise<boolean> {
  class SoldOut extends Error {}
  try {
    return await db.transaction(async (tx) => {
      const [order] = await tx.select().from(orders).where(eq(orders.id, orderId)).for("update");
      if (order?.status !== "needs_attention" || order.attentionReason !== "late" || order.paidCentavos !== order.totalCentavos) return false;
      const items = await tx.select().from(orderItems).where(eq(orderItems.orderId, orderId));
      for (const { productId, quantity } of byProductId(items)) {
        const taken = await tx
          .update(products)
          .set({ stock: sql`${products.stock} - ${quantity}` })
          .where(and(eq(products.id, productId), sql`${products.stock} >= ${quantity}`))
          .returning({ id: products.id });
        if (taken.length === 0) throw new SoldOut();
      }
      await tx.update(orders).set({ status: "paid", attentionReason: null }).where(eq(orders.id, orderId));
      await tx.update(sellerOrders).set({ status: "to_ship", paidAt: sql`now()` }).where(eq(sellerOrders.orderId, orderId));
      await addToProducts(tx, orderId, "salesCount");
      return true;
    });
  } catch (error) {
    if (error instanceof SoldOut) return false;
    throw error;
  }
}

/**
 * Closes unpaid orders whose hold has run out. The payment session is closed first, so stock is never given
 * back while the buyer can still pay. Also settles orders whose payment notification was lost.
 */
export async function releaseOverdueOrders({ limit, productId }: { limit: number; productId?: number }): Promise<number> {
  const overdue = db
    .select({ id: orders.id })
    .from(orders)
    .where(
      and(
        eq(orders.status, "pending"),
        lte(orders.expiresAt, sql`now()`),
        productId === undefined
          ? undefined
          : inArray(
              orders.id,
              db.select({ id: orderItems.orderId }).from(orderItems).where(eq(orderItems.productId, productId)),
            ),
      ),
    )
    .orderBy(orders.expiresAt)
    .limit(limit)
    .for("update", { skipLocked: true });

  // Pushing the deadline back claims these orders, so parallel runs do not process them twice. If this run
  // crashes, they come up again in five minutes.
  const claimed = await db
    .update(orders)
    .set({ expiresAt: sql`now() + interval '5 minutes'` })
    .where(inArray(orders.id, overdue))
    .returning({ id: orders.id, sessionId: orders.checkoutSessionId });

  let released = 0;
  const release = async ({ id, sessionId }: (typeof claimed)[number]) => {
    try {
      const result = sessionId ? await closeCheckoutSession(sessionId) : ({ state: "closed" } as const);
      if (result.state === "paid") await settleOrder(sessionId!, id, result.payment);
      if (result.state === "closed" && (await expireOrder(id))) released++;
    } catch (error) {
      console.error("Could not release order", id, error instanceof Error ? error.message : error);
    }
  };
  for (let i = 0; i < claimed.length; i += 5) await Promise.all(claimed.slice(i, i + 5).map(release));
  return released;
}

/** Turns finished sales back into regular prices so price sorting stays correct. */
export async function endFinishedSales(): Promise<number> {
  const ended = await db
    .update(products)
    .set({ priceCentavos: sql`${products.wasPriceCentavos}`, wasPriceCentavos: null, saleEndsAt: null })
    .where(lte(products.saleEndsAt, sql`now()`))
    .returning({ id: products.id });
  return ended.length;
}

const summaryColumns = {
  id: orders.id,
  status: orders.status,
  totalCentavos: orders.totalCentavos,
  createdAt: orders.createdAt,
};

export function listOrders(userId: string) {
  return db
    .select(summaryColumns)
    .from(orders)
    .where(eq(orders.userId, userId))
    .orderBy(desc(orders.createdAt))
    .limit(50);
}

/** Refunds without who made them, for buyers and sellers. */
export function listRefunds(orderId: string) {
  return db
    .select({
      id: refunds.id,
      sellerId: refunds.sellerId,
      productsCentavos: refunds.productsCentavos,
      deliveryCentavos: refunds.deliveryCentavos,
      message: refunds.message,
      status: refunds.status,
      createdAt: refunds.createdAt,
    })
    .from(refunds)
    .where(eq(refunds.orderId, orderId))
    .orderBy(asc(refunds.createdAt));
}

/** Returns the order, with a part for each shop, only if it belongs to this user. */
export async function findOrder(userId: string, orderId: string) {
  const [order] = await db
    .select({
      ...summaryColumns,
      checkoutUrl: orders.checkoutUrl,
      recipientName: orders.recipientName,
      addressLine: orders.addressLine,
      city: orders.city,
      province: orders.province,
      giftMessage: orders.giftMessage,
    })
    .from(orders)
    .where(and(eq(orders.id, orderId), eq(orders.userId, userId)));
  if (!order) return null;
  const parts = await db
    .select({
      sellerId: sellerOrders.sellerId,
      shop: { name: sellers.name, slug: sellers.slug, open: sellers.approved },
      status: sellerOrders.status,
      deliveryFeeCentavos: sellerOrders.deliveryFeeCentavos,
      trackingNote: sellerOrders.trackingNote,
      shippedAt: sellerOrders.shippedAt,
      refundedCentavos: sql<number>`${sellerOrders.refundedProductsCentavos} + ${sellerOrders.refundedDeliveryCentavos}`,
      paidOut: sql<boolean>`${sellerOrders.paidOutCentavos} <> 0`,
    })
    .from(sellerOrders)
    .innerJoin(sellers, eq(sellers.id, sellerOrders.sellerId))
    .where(eq(sellerOrders.orderId, orderId))
    .orderBy(asc(sellerOrders.sellerId));
  const items = await db.select().from(orderItems).where(eq(orderItems.orderId, orderId)).orderBy(asc(orderItems.productId));
  const problems = await listProblems(orderId);
  const refundRows = await listRefunds(orderId);
  return {
    ...order,
    /** Only for a payment that was given back as a whole. */
    refunds: refundRows.filter((refund) => refund.sellerId === null),
    parts: parts.map((part) => ({
      ...part,
      items: items.filter((item) => item.sellerId === part.sellerId),
      problems: problems.filter((problem) => problem.sellerId === part.sellerId),
      refunds: refundRows.filter((refund) => refund.sellerId === part.sellerId),
    })),
  };
}
