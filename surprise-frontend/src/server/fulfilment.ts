import "server-only";
import { and, asc, count, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { orderItems, orders, sellerOrders, sellers, users } from "@/db/schema";
import { env } from "@/lib/env";
import type { VisibleFulfilment } from "@/lib/order-status";
import { sendEmail } from "./email";
import { listRefunds } from "./orders";
import { listProblems } from "./problems";

// A seller's part of an order is always looked up by order AND seller, so nobody reaches another seller's part. A part
// is "unpaid" until the money has arrived, and none of these functions return an unpaid one.

export async function countToShip(sellerId: number): Promise<number> {
  const [row] = await db
    .select({ total: count() })
    .from(sellerOrders)
    .where(and(eq(sellerOrders.sellerId, sellerId), eq(sellerOrders.status, "to_ship")));
  return row!.total;
}

export const LIST_LIMIT = 100;

export function listSellerOrders(sellerId: number, status: VisibleFulfilment) {
  return db
    .select({
      orderId: sellerOrders.orderId,
      paidAt: sellerOrders.paidAt,
      productsCentavos: sellerOrders.productsCentavos,
      deliveryFeeCentavos: sellerOrders.deliveryFeeCentavos,
      city: orders.city,
      province: orders.province,
      items: sql<string>`(
        select string_agg(${orderItems.quantity} || ' × ' || ${orderItems.name}, ', ' order by ${orderItems.productId})
        from ${orderItems}
        where ${orderItems.orderId} = ${sellerOrders.orderId} and ${orderItems.sellerId} = ${sellerOrders.sellerId}
      )`,
    })
    .from(sellerOrders)
    .innerJoin(orders, eq(orders.id, sellerOrders.orderId))
    .where(and(eq(sellerOrders.sellerId, sellerId), eq(sellerOrders.status, status)))
    // Whoever has waited longest is shipped first. Finished orders are newest first.
    .orderBy(status === "to_ship" ? asc(sellerOrders.paidAt) : desc(sellerOrders.paidAt))
    .limit(LIST_LIMIT);
}

/** Only what this seller needs to ship: their own items and the recipient. Not the buyer, or the rest of the order. */
export async function findSellerOrder(sellerId: number, orderId: string) {
  const [part] = await db
    .select({
      orderId: sellerOrders.orderId,
      status: sellerOrders.status,
      productsCentavos: sellerOrders.productsCentavos,
      deliveryFeeCentavos: sellerOrders.deliveryFeeCentavos,
      commissionBps: sellerOrders.commissionBps,
      refundedCentavos: sql<number>`${sellerOrders.refundedProductsCentavos} + ${sellerOrders.refundedDeliveryCentavos}`,
      earnedCentavos: sellerOrders.earnedCentavos,
      paidOutCentavos: sellerOrders.paidOutCentavos,
      trackingNote: sellerOrders.trackingNote,
      paidAt: sellerOrders.paidAt,
      shippedAt: sellerOrders.shippedAt,
      receivedAt: sellerOrders.receivedAt,
      recipientName: orders.recipientName,
      recipientPhone: orders.recipientPhone,
      addressLine: orders.addressLine,
      city: orders.city,
      province: orders.province,
      giftMessage: orders.giftMessage,
    })
    .from(sellerOrders)
    .innerJoin(orders, eq(orders.id, sellerOrders.orderId))
    .where(and(eq(sellerOrders.orderId, orderId), eq(sellerOrders.sellerId, sellerId)));
  if (!part || part.status === "unpaid") return null;
  const items = await db
    .select({
      productId: orderItems.productId,
      name: orderItems.name,
      quantity: orderItems.quantity,
      unitPriceCentavos: orderItems.unitPriceCentavos,
    })
    .from(orderItems)
    .where(and(eq(orderItems.orderId, orderId), eq(orderItems.sellerId, sellerId)))
    .orderBy(asc(orderItems.productId));
  const mine = <T extends { sellerId: number | null }>(rows: T[]) => rows.filter((row) => row.sellerId === sellerId);
  const [problems, refunds] = [mine(await listProblems(orderId)), mine(await listRefunds(orderId))];
  return { ...part, status: part.status, items, problems, refunds };
}

/**
 * Marks a part as shipped, or corrects the tracking note of one that already is. Returns null when there is nothing to
 * ship, and the buyer to tell the first time only.
 */
export async function shipOrder(sellerId: number, orderId: string, trackingNote: string | null) {
  return db.transaction(async (tx) => {
    const own = and(eq(sellerOrders.orderId, orderId), eq(sellerOrders.sellerId, sellerId));
    const [part] = await tx.select({ status: sellerOrders.status }).from(sellerOrders).where(own).for("update");
    if (part?.status !== "to_ship" && part?.status !== "shipped") return null;
    const first = part.status === "to_ship";
    await tx
      .update(sellerOrders)
      .set({ trackingNote, ...(first ? { status: "shipped", shippedAt: sql`now()` } : {}) })
      .where(own);
    if (!first) return { buyer: null };
    const [buyer] = await tx
      .select({ name: users.name, email: users.email })
      .from(orders)
      .innerJoin(users, eq(users.id, orders.userId))
      .where(eq(orders.id, orderId));
    return { buyer: buyer! };
  });
}

/** Records that the buyer has one shop's part. Only the person who placed the order can say so, once it is shipped. */
export async function confirmReceived(userId: string, orderId: string, sellerId: number): Promise<boolean> {
  const updated = await db
    .update(sellerOrders)
    .set({ status: "received", receivedAt: sql`now()` })
    .from(orders)
    .where(
      and(
        eq(orders.id, sellerOrders.orderId),
        eq(orders.userId, userId),
        eq(sellerOrders.orderId, orderId),
        eq(sellerOrders.sellerId, sellerId),
        eq(sellerOrders.status, "shipped"),
      ),
    )
    .returning({ sellerId: sellerOrders.sellerId });
  return updated.length > 0;
}

/**
 * Emails sellers about paid orders they have not been told about. It looks for them in the database instead of being
 * handed one, so an order counts however its payment was discovered, and a failed email is tried again next time.
 */
export async function emailNewOrders(): Promise<number> {
  const claimed = await db.execute<{ order_id: string; seller_id: number }>(sql`
    update seller_orders set notified_at = now()
    where (order_id, seller_id) in (
      select order_id, seller_id from seller_orders
      where status = 'to_ship' and notified_at is null
      order by paid_at limit 50
      for update skip locked
    )
    returning order_id, seller_id`);
  const results = await Promise.all(
    claimed.rows.map(async ({ order_id: orderId, seller_id: sellerId }) => {
      const part = and(eq(sellerOrders.orderId, orderId), eq(sellerOrders.sellerId, sellerId));
      try {
        const [owner] = await db
          .select({ name: users.name, email: users.email, shop: sellers.name })
          .from(sellers)
          .innerJoin(users, eq(users.id, sellers.ownerId))
          .where(eq(sellers.id, sellerId));
        if (!owner) return false; // The Sureprise shop has no owner until the first admin exists.
        await sendEmail({
          to: owner.email,
          subject: `New order for ${owner.shop}`,
          text: `Hi ${owner.name},\n\nSomeone bought from ${owner.shop} and has paid. See what to send and where:\n${env().APP_URL}/seller/orders/${orderId}`,
        });
        return true;
      } catch (error) {
        console.error("Could not email seller", sellerId, "about order", orderId, error instanceof Error ? error.message : error);
        await db.update(sellerOrders).set({ notifiedAt: null }).where(part);
        return false;
      }
    }),
  );
  return results.filter(Boolean).length;
}
