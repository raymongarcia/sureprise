import "server-only";
import { and, asc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { orders, refunds, sellerOrders } from "@/db/schema";
import { returnStock } from "./orders";
import { createRefund, PayMongoError, REFUND_BY_HAND, retrieveRefund, type ProviderRefund } from "./paymongo";
import { openProblem, resolveProblem } from "./problems";

export class RefundError extends Error {
  constructor(readonly problem: "too-much" | "not-refundable") {
    super(problem);
  }
}

/** "unknown" means PayMongo was asked but did not answer. Nobody may assume it did or did not work. */
export type RefundOutcome = "accepted" | "failed" | "unknown" | "by-hand";

type RefundInput = {
  /** Made when the form is shown, so sending the form twice is one refund. */
  id: string;
  orderId: string;
  adminId: string;
  /** Shown to the buyer and the seller. */
  message: string;
};

/**
 * Refunds one seller's part, fully or partly. The refund and its effect on what the seller earns are saved first, and only
 * then is PayMongo asked. If that fails for certain, finishRefund undoes the effect.
 */
export async function refundPart(
  input: RefundInput & { sellerId: number; productsCentavos: number; deliveryCentavos: number; restock: boolean },
): Promise<RefundOutcome> {
  const { id, orderId, sellerId, productsCentavos, deliveryCentavos } = input;
  const isNew = await db.transaction(async (tx) => {
    const own = and(eq(sellerOrders.orderId, orderId), eq(sellerOrders.sellerId, sellerId));
    const [part] = await tx.select().from(sellerOrders).where(own).for("update");
    const [earlier] = await tx.select({ id: refunds.id }).from(refunds).where(eq(refunds.id, id));
    if (earlier) return false;
    const [order] = await tx.select().from(orders).where(eq(orders.id, orderId));
    if (!part || order?.status !== "paid" || !order.paymentId) throw new RefundError("not-refundable");
    const productsLeft = part.productsCentavos - part.refundedProductsCentavos;
    const deliveryLeft = part.deliveryFeeCentavos - part.refundedDeliveryCentavos;
    if (productsCentavos > productsLeft || deliveryCentavos > deliveryLeft) throw new RefundError("too-much");

    // Nothing is left to ship once everything is given back.
    const cancelled = part.status === "to_ship" && productsCentavos === productsLeft && deliveryCentavos === deliveryLeft;
    if (cancelled && input.restock) await returnStock(tx, orderId, sellerId);
    await tx
      .update(sellerOrders)
      .set({
        refundedProductsCentavos: part.refundedProductsCentavos + productsCentavos,
        refundedDeliveryCentavos: part.refundedDeliveryCentavos + deliveryCentavos,
        ...(cancelled ? { status: "cancelled" as const } : {}),
      })
      .where(own);
    const problemId = await resolveProblem(tx, orderId, sellerId, input.adminId, input.message);
    await tx.insert(refunds).values({
      id,
      orderId,
      sellerId,
      problemId,
      message: input.message,
      productsCentavos,
      deliveryCentavos,
      createdBy: input.adminId,
      status: REFUND_BY_HAND.includes(order.paymentMethod ?? "") ? "manual" : "sending",
    });
    return true;
  });
  return isNew ? sendRefund(id) : currentOutcome(id);
}

/** Gives back the whole payment of an order that did not match, such as one paid too late. */
export async function refundWholeOrder({ id, orderId, adminId, message }: RefundInput): Promise<RefundOutcome> {
  const isNew = await db.transaction(async (tx) => {
    const [order] = await tx.select().from(orders).where(eq(orders.id, orderId)).for("update");
    const [earlier] = await tx.select({ id: refunds.id }).from(refunds).where(eq(refunds.id, id));
    if (earlier) return false;
    if (order?.status !== "needs_attention" || !order.paymentId || !order.paidCentavos) throw new RefundError("not-refundable");
    // A payment of the wrong amount arrives while the stock is still held. After a late one it is long released.
    if (order.attentionReason === "wrong_amount") await returnStock(tx, orderId);
    // "late" from here on, because the stock is released either way. If the refund fails, it must not be returned again.
    await tx.update(orders).set({ status: "refunded", attentionReason: "late" }).where(eq(orders.id, orderId));
    await tx.insert(refunds).values({
      id,
      orderId,
      message,
      productsCentavos: order.paidCentavos,
      deliveryCentavos: 0,
      createdBy: adminId,
      status: REFUND_BY_HAND.includes(order.paymentMethod ?? "") ? "manual" : "sending",
    });
    return true;
  });
  return isNew ? sendRefund(id) : currentOutcome(id);
}

async function currentOutcome(id: string): Promise<RefundOutcome> {
  const [refund] = await db.select({ status: refunds.status }).from(refunds).where(eq(refunds.id, id));
  if (refund?.status === "manual") return "by-hand";
  if (refund?.status === "sending") return "unknown";
  return refund?.status === "failed" ? "failed" : "accepted";
}

/** Answers that say the request itself was refused. Others, such as a timeout, leave the outcome open. */
const isRefusal = (error: unknown) =>
  error instanceof PayMongoError && error.status >= 400 && error.status < 500 && ![408, 409, 425, 429].includes(error.status);

async function sendRefund(id: string): Promise<RefundOutcome> {
  const [refund] = await db
    .select({
      status: refunds.status,
      amountCentavos: sql<number>`${refunds.productsCentavos} + ${refunds.deliveryCentavos}`,
      paymentId: orders.paymentId,
    })
    .from(refunds)
    .innerJoin(orders, eq(orders.id, refunds.orderId))
    .where(eq(refunds.id, id));
  if (refund?.status !== "sending") return currentOutcome(id);
  let answer: ProviderRefund;
  try {
    answer = await createRefund({ id, paymentId: refund.paymentId!, amountCentavos: refund.amountCentavos });
  } catch (error) {
    console.error("Refund", id, "was not confirmed:", error instanceof Error ? error.message : error);
    if (!isRefusal(error)) return "unknown";
    await finishRefund(id, "failed");
    return "failed";
  }
  if (answer.status === "pending") {
    await db
      .update(refunds)
      .set({ status: "pending", providerId: answer.id })
      .where(and(eq(refunds.id, id), eq(refunds.status, "sending")));
    return "accepted";
  }
  await finishRefund(id, answer.status, answer.id);
  return answer.status === "succeeded" ? "accepted" : "failed";
}

/** PayMongo remembers a request for a limited time, so asking again is only safe soon after the first try. */
const RETRY_HOURS = 24;

export async function retryRefund(id: string): Promise<RefundOutcome> {
  const [refund] = await db
    .select({ recent: sql<boolean>`${refunds.createdAt} > now() - make_interval(hours => ${RETRY_HOURS})` })
    .from(refunds)
    .where(eq(refunds.id, id));
  return refund?.recent ? sendRefund(id) : currentOutcome(id);
}

/** Records what an admin saw in PayMongo's dashboard, for refunds the site cannot follow itself. */
export async function recordRefundOutcome(id: string, status: "succeeded" | "failed"): Promise<boolean> {
  return finishRefund(id, status, undefined, ["sending", "manual"]);
}

/** Ends a refund once. A failed one gives the seller their money back on paper and opens a problem, which holds the payout. */
async function finishRefund(
  id: string,
  status: "succeeded" | "failed",
  providerId?: string,
  from: (typeof refunds.$inferSelect)["status"][] = ["sending", "manual", "pending"],
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [refund] = await tx
      .update(refunds)
      .set({ status, finishedAt: sql`now()`, ...(providerId ? { providerId } : {}) })
      .where(and(eq(refunds.id, id), inArray(refunds.status, from)))
      .returning();
    if (!refund) return false;
    if (status === "succeeded") return true;
    if (refund.sellerId === null) {
      await tx.update(orders).set({ status: "needs_attention" }).where(eq(orders.id, refund.orderId));
      return true;
    }
    await tx
      .update(sellerOrders)
      .set({
        refundedProductsCentavos: sql`${sellerOrders.refundedProductsCentavos} - ${refund.productsCentavos}`,
        refundedDeliveryCentavos: sql`${sellerOrders.refundedDeliveryCentavos} - ${refund.deliveryCentavos}`,
      })
      .where(and(eq(sellerOrders.orderId, refund.orderId), eq(sellerOrders.sellerId, refund.sellerId)));
    await openProblem(tx, refund.orderId, refund.sellerId, "refund_failed", "PayMongo could not make the refund. The buyer has not received it.");
    return true;
  });
}

/** Asks PayMongo how accepted refunds ended. Some take days, and some fail after being accepted. */
export async function checkPendingRefunds(): Promise<number> {
  const pending = await db
    .select({ id: refunds.id, providerId: refunds.providerId })
    .from(refunds)
    .where(and(eq(refunds.status, "pending"), isNotNull(refunds.providerId)))
    .orderBy(asc(refunds.createdAt))
    .limit(50);
  let finished = 0;
  const check = async ({ id, providerId }: (typeof pending)[number]) => {
    try {
      const { status } = await retrieveRefund(providerId!);
      if (status !== "pending" && (await finishRefund(id, status))) finished++;
    } catch (error) {
      console.error("Could not check refund", id, error instanceof Error ? error.message : error);
    }
  };
  for (let i = 0; i < pending.length; i += 5) await Promise.all(pending.slice(i, i + 5).map(check));
  return finished;
}
