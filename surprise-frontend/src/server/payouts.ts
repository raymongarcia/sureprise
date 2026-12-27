import "server-only";
import { and, desc, eq, inArray, isNotNull, isNull, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { orderProblems, payoutAccounts, payoutItems, payouts, sellerOrders, sellers, users } from "@/db/schema";
import { loadSettings } from "./settings";

const owed = sql<number>`(${sellerOrders.earnedCentavos} - ${sellerOrders.paidOutCentavos})`;
const isOwed = sql`${sellerOrders.status} <> 'unpaid' and ${sellerOrders.earnedCentavos} <> ${sellerOrders.paidOutCentavos}`;
const hasOpenProblem = sql`exists (
  select 1 from ${orderProblems}
  where ${orderProblems.orderId} = ${sellerOrders.orderId} and ${orderProblems.sellerId} = ${sellerOrders.sellerId} and ${orderProblems.resolvedAt} is null
)`;

/**
 * When a part's money is due: the buyer confirmed, or enough days have passed since shipping. Money to take back after a
 * late refund is always due. A cancelled part never earns anything.
 */
const isDue = (payoutAfterDays: number): SQL => sql`(
  ${sellerOrders.status} = 'received'
  or (${sellerOrders.status} = 'shipped' and ${sellerOrders.shippedAt} <= now() - make_interval(days => ${payoutAfterDays}))
  or ${sellerOrders.earnedCentavos} < ${sellerOrders.paidOutCentavos}
)`;

const sumWhere = (condition: SQL) => sql<number>`coalesce(sum(${owed}) filter (where ${condition}), 0)`.mapWith(Number);

const balanceColumns = (days: number) => ({
  /** Goes into the next payout. */
  dueCentavos: sumWhere(sql`${isDue(days)} and not ${hasOpenProblem}`),
  /** Paid by the buyer, but not due yet. */
  waitingCentavos: sumWhere(sql`not ${isDue(days)} and ${sellerOrders.status} <> 'cancelled' and not ${hasOpenProblem}`),
  /** Held until a problem is solved. */
  heldCentavos: sumWhere(sql`${hasOpenProblem}`),
});

export async function sellerBalance(sellerId: number) {
  const { payoutAfterDays } = await loadSettings();
  const [row] = await db.select(balanceColumns(payoutAfterDays)).from(sellerOrders).where(and(eq(sellerOrders.sellerId, sellerId), isOwed));
  return row!;
}

/** Every seller with money due, waiting or held. */
export async function listBalances() {
  const { payoutAfterDays } = await loadSettings();
  return db
    .select({
      sellerId: sellers.id,
      name: sellers.name,
      suspended: sql<boolean>`${sellers.status} = 'suspended'`,
      hasAccount: isNotNull(payoutAccounts.sellerId).mapWith(Boolean),
      ...balanceColumns(payoutAfterDays),
    })
    .from(sellerOrders)
    .innerJoin(sellers, eq(sellers.id, sellerOrders.sellerId))
    .leftJoin(payoutAccounts, eq(payoutAccounts.sellerId, sellers.id))
    .where(isOwed)
    .groupBy(sellers.id, payoutAccounts.sellerId)
    .orderBy(sellers.name)
    .limit(500);
}

/**
 * Prepares one payout for each seller with money due. Suspended sellers are left out, and so are sellers without a payout
 * account or with a payout that is still waiting to be sent.
 */
export async function preparePayouts(): Promise<number> {
  const balances = await listBalances();
  let prepared = 0;
  for (const { sellerId, dueCentavos, hasAccount, suspended } of balances) {
    if (dueCentavos > 0 && hasAccount && !suspended && (await preparePayout(sellerId))) prepared++;
  }
  return prepared;
}

function preparePayout(sellerId: number): Promise<boolean> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended('payout', ${sellerId}))`);
    const [waiting] = await tx.select({ id: payouts.id }).from(payouts).where(and(eq(payouts.sellerId, sellerId), isNull(payouts.sentAt)));
    const [account] = await tx.select().from(payoutAccounts).where(eq(payoutAccounts.sellerId, sellerId));
    if (waiting || !account) return false;

    const { payoutAfterDays, withholdingBps } = await loadSettings(tx);
    const parts = await tx
      .select({ orderId: sellerOrders.orderId, amountCentavos: owed })
      .from(sellerOrders)
      .where(and(eq(sellerOrders.sellerId, sellerId), isOwed, isDue(payoutAfterDays)))
      .for("update");
    if (parts.length === 0) return false;
    // Looked up only now that the parts are locked, so a problem reported a moment ago still counts.
    const held = await tx
      .select({ orderId: orderProblems.orderId })
      .from(orderProblems)
      .where(and(eq(orderProblems.sellerId, sellerId), isNull(orderProblems.resolvedAt)));
    const items = parts.filter((part) => !held.some(({ orderId }) => orderId === part.orderId));
    const earnedCentavos = items.reduce((sum, item) => sum + item.amountCentavos, 0);
    const withheldCentavos = Math.round((earnedCentavos * withholdingBps) / 10_000);
    // When refunds outweigh sales there is nothing to send. The difference stays and is taken from a later payout.
    if (earnedCentavos - withheldCentavos <= 0) return false;

    const { provider, accountName, accountNumber } = account;
    const [payout] = await tx
      .insert(payouts)
      .values({ sellerId, earnedCentavos, withheldCentavos, amountCentavos: earnedCentavos - withheldCentavos, provider, accountName, accountNumber })
      .returning({ id: payouts.id });
    await tx.insert(payoutItems).values(items.map((item) => ({ ...item, payoutId: payout!.id, sellerId })));
    await tx
      .update(sellerOrders)
      .set({ paidOutCentavos: sql`${sellerOrders.earnedCentavos}` })
      .where(and(eq(sellerOrders.sellerId, sellerId), inArray(sellerOrders.orderId, items.map((item) => item.orderId))));
    return true;
  });
}

/** Undoes a payout that was not sent. Its orders are due again. */
export function cancelPayout(payoutId: number): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [payout] = await tx.select().from(payouts).where(and(eq(payouts.id, payoutId), isNull(payouts.sentAt))).for("update");
    if (!payout) return false;
    await tx
      .update(sellerOrders)
      .set({ paidOutCentavos: sql`${sellerOrders.paidOutCentavos} - ${payoutItems.amountCentavos}` })
      .from(payoutItems)
      .where(and(eq(payoutItems.payoutId, payoutId), eq(payoutItems.orderId, sellerOrders.orderId), eq(payoutItems.sellerId, sellerOrders.sellerId)));
    await tx.delete(payouts).where(eq(payouts.id, payoutId));
    return true;
  });
}

/** Records that an admin made the transfer. Returns the seller to tell, or null if it was already recorded. */
export async function markPayoutSent(payoutId: number, adminId: string, reference: string) {
  const [payout] = await db
    .update(payouts)
    .set({ sentAt: sql`now()`, sentBy: adminId, reference })
    .where(and(eq(payouts.id, payoutId), isNull(payouts.sentAt)))
    .returning({ sellerId: payouts.sellerId, amountCentavos: payouts.amountCentavos });
  if (!payout) return null;
  const [owner] = await db
    .select({ name: users.name, email: users.email, shop: sellers.name })
    .from(sellers)
    .leftJoin(users, eq(users.id, sellers.ownerId))
    .where(eq(sellers.id, payout.sellerId));
  return { ...payout, owner: owner?.email ? { name: owner.name!, email: owner.email, shop: owner.shop } : null };
}

const payoutColumns = {
  id: payouts.id,
  earnedCentavos: payouts.earnedCentavos,
  withheldCentavos: payouts.withheldCentavos,
  amountCentavos: payouts.amountCentavos,
  provider: payouts.provider,
  accountName: payouts.accountName,
  accountNumber: payouts.accountNumber,
  preparedAt: payouts.preparedAt,
  sentAt: payouts.sentAt,
  reference: payouts.reference,
};

/** Payouts an admin still has to send. */
export function listPreparedPayouts() {
  return db
    .select({
      ...payoutColumns,
      shop: sellers.name,
      /** Changed in the last five days: worth a call before sending money. */
      accountIsNew: sql<boolean>`coalesce(${payoutAccounts.changedAt} > now() - interval '5 days', false)`,
    })
    .from(payouts)
    .innerJoin(sellers, eq(sellers.id, payouts.sellerId))
    .leftJoin(payoutAccounts, eq(payoutAccounts.sellerId, payouts.sellerId))
    .where(isNull(payouts.sentAt))
    .orderBy(payouts.id);
}

export function listSentPayouts(limit: number) {
  return db
    .select({ ...payoutColumns, shop: sellers.name })
    .from(payouts)
    .innerJoin(sellers, eq(sellers.id, payouts.sellerId))
    .where(isNotNull(payouts.sentAt))
    .orderBy(desc(payouts.sentAt))
    .limit(limit);
}

/** A seller sees a payout once the money was sent. */
export function listOwnPayouts(sellerId: number) {
  return db
    .select(payoutColumns)
    .from(payouts)
    .where(and(eq(payouts.sellerId, sellerId), isNotNull(payouts.sentAt)))
    .orderBy(desc(payouts.id))
    .limit(100);
}

export type PayoutAccount = { provider: string; accountName: string; accountNumber: string };

export async function findPayoutAccount(sellerId: number): Promise<PayoutAccount | null> {
  const [row] = await db
    .select({ provider: payoutAccounts.provider, accountName: payoutAccounts.accountName, accountNumber: payoutAccounts.accountNumber })
    .from(payoutAccounts)
    .where(eq(payoutAccounts.sellerId, sellerId));
  return row ?? null;
}

export async function savePayoutAccount(sellerId: number, account: PayoutAccount): Promise<void> {
  await db
    .insert(payoutAccounts)
    .values({ sellerId, ...account })
    .onConflictDoUpdate({ target: payoutAccounts.sellerId, set: { ...account, changedAt: sql`now()` } });
}
