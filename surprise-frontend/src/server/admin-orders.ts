import "server-only";
import { asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { orderItems, orderProblems, orders, refunds, sellerOrders, sellers, users } from "@/db/schema";
import { listProblems } from "./problems";

const LIMIT = 100;

/** Everything an admin has to act on, oldest first. */
export async function listNeedsAttention() {
  const problems = await db
    .select({ orderId: orderProblems.orderId, shop: sellers.name, reason: orderProblems.reason, message: orderProblems.message, createdAt: orderProblems.createdAt })
    .from(orderProblems)
    .innerJoin(sellers, eq(sellers.id, orderProblems.sellerId))
    .where(isNull(orderProblems.resolvedAt))
    .orderBy(asc(orderProblems.createdAt))
    .limit(LIMIT);
  const payments = await db
    .select({ orderId: orders.id, reason: orders.attentionReason, totalCentavos: orders.totalCentavos, paidCentavos: orders.paidCentavos, paidAt: orders.paidAt })
    .from(orders)
    .where(eq(orders.status, "needs_attention"))
    .orderBy(asc(orders.paidAt))
    .limit(LIMIT);
  const unfinished = await db
    .select({
      orderId: refunds.orderId,
      status: refunds.status,
      amountCentavos: sql<number>`${refunds.productsCentavos} + ${refunds.deliveryCentavos}`,
      createdAt: refunds.createdAt,
    })
    .from(refunds)
    .where(inArray(refunds.status, ["sending", "manual"]))
    .orderBy(asc(refunds.createdAt))
    .limit(LIMIT);
  return { problems, payments, refunds: unfinished };
}

/** The latest orders, or those matching an order number or a buyer's email. */
export function searchOrders(search: string) {
  const isOrderId = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(search);
  return db
    .select({ id: orders.id, status: orders.status, totalCentavos: orders.totalCentavos, createdAt: orders.createdAt, buyer: users.email })
    .from(orders)
    .innerJoin(users, eq(users.id, orders.userId))
    .where(search === "" ? undefined : isOrderId ? eq(orders.id, search.toLowerCase()) : eq(users.email, search.toLowerCase()))
    .orderBy(desc(orders.createdAt))
    .limit(50);
}

export async function findOrderForAdmin(orderId: string) {
  const [order] = await db
    .select({ order: orders, buyer: { name: users.name, email: users.email } })
    .from(orders)
    .innerJoin(users, eq(users.id, orders.userId))
    .where(eq(orders.id, orderId));
  if (!order) return null;
  const parts = await db
    .select({ part: sellerOrders, shop: { id: sellers.id, name: sellers.name } })
    .from(sellerOrders)
    .innerJoin(sellers, eq(sellers.id, sellerOrders.sellerId))
    .where(eq(sellerOrders.orderId, orderId))
    .orderBy(asc(sellerOrders.sellerId));
  const items = await db.select().from(orderItems).where(eq(orderItems.orderId, orderId)).orderBy(asc(orderItems.productId));
  const problems = await listProblems(orderId);
  const refundRows = await db.select().from(refunds).where(eq(refunds.orderId, orderId)).orderBy(asc(refunds.createdAt));
  return {
    ...order.order,
    buyer: order.buyer,
    refunds: refundRows,
    parts: parts.map(({ part, shop }) => ({
      ...part,
      shop,
      items: items.filter((item) => item.sellerId === shop.id),
      problems: problems.filter((problem) => problem.sellerId === shop.id),
      refunds: refundRows.filter((refund) => refund.sellerId === shop.id),
    })),
  };
}

/** Who to tell about news on a seller's part. */
export async function findPartContacts(orderId: string, sellerId: number) {
  const [row] = await db
    .select({
      shop: sellers.name,
      buyer: { name: users.name, email: users.email },
      seller: { name: sql<string | null>`owner.name`, email: sql<string | null>`owner.email` },
    })
    .from(sellerOrders)
    .innerJoin(sellers, eq(sellers.id, sellerOrders.sellerId))
    .innerJoin(orders, eq(orders.id, sellerOrders.orderId))
    .innerJoin(users, eq(users.id, orders.userId))
    .leftJoin(sql`${users} as owner`, sql`owner.id = ${sellers.ownerId}`)
    .where(sql`${sellerOrders.orderId} = ${orderId} and ${sellerOrders.sellerId} = ${sellerId}`);
  return row ?? null;
}
