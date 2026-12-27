import "server-only";
import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { db, type Transaction } from "@/db";
import { orderProblems, orders, sellerOrders } from "@/db/schema";
import type { ProblemReason } from "@/lib/problem";

export function listProblems(orderId: string) {
  return db
    .select({
      id: orderProblems.id,
      sellerId: orderProblems.sellerId,
      reason: orderProblems.reason,
      message: orderProblems.message,
      createdAt: orderProblems.createdAt,
      resolvedAt: orderProblems.resolvedAt,
      resolution: orderProblems.resolution,
    })
    .from(orderProblems)
    .where(eq(orderProblems.orderId, orderId))
    .orderBy(asc(orderProblems.createdAt));
}

const partKey = (orderId: string, sellerId: number) => and(eq(sellerOrders.orderId, orderId), eq(sellerOrders.sellerId, sellerId));

/** Opens a problem unless one is open already. Returns whether it did. */
export async function openProblem(tx: Transaction, orderId: string, sellerId: number, reason: ProblemReason, message: string): Promise<boolean> {
  const added = await tx.insert(orderProblems).values({ orderId, sellerId, reason, message }).onConflictDoNothing().returning({ id: orderProblems.id });
  return added.length > 0;
}

export type ReportResult = "reported" | "already-open" | "too-late";

/** A buyer can report a problem until the shop's money is in a payout. After that they have to contact Sureprise. */
export function reportProblem(input: { userId: string; orderId: string; sellerId: number; reason: ProblemReason; message: string }): Promise<ReportResult> {
  return db.transaction(async (tx) => {
    // Locks the part, so a payout being prepared right now either sees this problem or is finished before it.
    const [part] = await tx
      .select({
        status: sellerOrders.status,
        paidOut: sellerOrders.paidOutCentavos,
        left: sql<number>`${sellerOrders.productsCentavos} - ${sellerOrders.refundedProductsCentavos} + ${sellerOrders.deliveryFeeCentavos} - ${sellerOrders.refundedDeliveryCentavos}`,
      })
      .from(sellerOrders)
      .innerJoin(orders, eq(orders.id, sellerOrders.orderId))
      .where(and(partKey(input.orderId, input.sellerId), eq(orders.userId, input.userId)))
      .for("update", { of: sellerOrders });
    if (!part || part.status === "unpaid" || part.status === "cancelled" || part.paidOut !== 0 || part.left === 0) return "too-late";
    if (input.reason === "cancel" && part.status !== "to_ship") return "too-late";
    return (await openProblem(tx, input.orderId, input.sellerId, input.reason, input.message)) ? "reported" : "already-open";
  });
}

/** For a seller who cannot send an order. An admin then refunds the buyer. */
export function reportCannotShip(sellerId: number, orderId: string, message: string): Promise<ReportResult> {
  return db.transaction(async (tx) => {
    const [part] = await tx.select({ status: sellerOrders.status }).from(sellerOrders).where(partKey(orderId, sellerId)).for("update");
    if (part?.status !== "to_ship") return "too-late";
    return (await openProblem(tx, orderId, sellerId, "cannot_ship", message)) ? "reported" : "already-open";
  });
}

/** Closes the open problem of a part, if there is one, and returns its id. */
export async function resolveProblem(from: typeof db | Transaction, orderId: string, sellerId: number, adminId: string, resolution: string) {
  const [closed] = await from
    .update(orderProblems)
    .set({ resolvedAt: sql`now()`, resolvedBy: adminId, resolution })
    .where(and(eq(orderProblems.orderId, orderId), eq(orderProblems.sellerId, sellerId), isNull(orderProblems.resolvedAt)))
    .returning({ id: orderProblems.id });
  return closed?.id ?? null;
}
