import "server-only";
import { randomBytes } from "node:crypto";
import { and, asc, count, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { products, sellerDetails, sellers, users } from "@/db/schema";
import { slugify, type Application, type DocumentType, type SellerStatus } from "@/lib/seller";

export class ApplicationError extends Error {
  constructor(readonly problem: "name-taken" | "not-open") {
    super(problem);
  }
}

const publicColumns = { id: sellers.id, slug: sellers.slug, name: sellers.name, description: sellers.description };

/** An approved shop, or null. Never returns private details. */
export async function findShop(slug: string) {
  const [shop] = await db.select(publicColumns).from(sellers).where(and(eq(sellers.slug, slug), eq(sellers.approved, true)));
  return shop ?? null;
}
export type Shop = NonNullable<Awaited<ReturnType<typeof findShop>>>;

export async function listShopSlugs(limit: number): Promise<string[]> {
  const rows = await db.select({ slug: sellers.slug }).from(sellers).where(eq(sellers.approved, true)).orderBy(asc(sellers.id)).limit(limit);
  return rows.map((row) => row.slug);
}

// Lists each column so the document is never loaded by accident.
const detailColumns = {
  legalName: sellerDetails.legalName,
  tin: sellerDetails.tin,
  phone: sellerDetails.phone,
  addressLine: sellerDetails.addressLine,
  city: sellerDetails.city,
  province: sellerDetails.province,
  documentType: sellerDetails.documentType,
};

const statusColumns = {
  ...publicColumns,
  status: sellers.status,
  statusReason: sellers.statusReason,
  revision: sellers.revision,
  submittedAt: sellers.submittedAt,
};

export async function findSellerByOwner(userId: string) {
  const [row] = await db
    .select({ ...statusColumns, details: detailColumns })
    .from(sellers)
    .leftJoin(sellerDetails, eq(sellerDetails.sellerId, sellers.id))
    .where(eq(sellers.ownerId, userId));
  return row ?? null;
}

type Document = { type: DocumentType; bytes: Buffer };

/**
 * Files an application, or files it again after a rejection. An application that is waiting cannot be changed,
 * so what an admin approves is always what they read.
 */
export async function submitApplication(userId: string, application: Application, document: Document): Promise<void> {
  const { shopName, description, ...details } = application;
  const base = slugify(shopName);
  try {
    await db.transaction(async (tx) => {
      const [current] = await tx
        .select({ id: sellers.id, status: sellers.status, slug: sellers.slug })
        .from(sellers)
        .where(eq(sellers.ownerId, userId))
        .for("update");
      if (current && current.status !== "rejected") throw new ApplicationError("not-open");

      const [taken] = await tx.select({ id: sellers.id }).from(sellers).where(eq(sellers.slug, base));
      const slug = taken && taken.id !== current?.id ? `${base}-${randomBytes(3).toString("hex")}` : base;
      const values = { name: shopName, description, slug, status: "pending" as const, statusReason: null, submittedAt: sql`now()` };

      let sellerId = current?.id;
      if (sellerId === undefined) {
        const [created] = await tx.insert(sellers).values({ ownerId: userId, ...values }).returning({ id: sellers.id });
        sellerId = created!.id;
      } else {
        await tx.update(sellers).set({ ...values, revision: sql`${sellers.revision} + 1` }).where(eq(sellers.id, sellerId));
      }
      const row = { ...details, documentType: document.type, document: document.bytes };
      await tx
        .insert(sellerDetails)
        .values({ sellerId, ...row })
        .onConflictDoUpdate({ target: sellerDetails.sellerId, set: row });
    });
  } catch (error) {
    const constraint = (error as { cause?: { constraint?: string } }).cause?.constraint;
    if (constraint === "sellers_name_idx") throw new ApplicationError("name-taken");
    // Two submissions at once: the first one counts.
    if (constraint === "sellers_owner_id_unique") throw new ApplicationError("not-open");
    throw error;
  }
}

// --- For admins ---

export const DECISIONS = {
  approve: { from: ["pending"], to: "approved" },
  reject: { from: ["pending"], to: "rejected" },
  suspend: { from: ["approved"], to: "suspended" },
  restore: { from: ["suspended"], to: "approved" },
} as const satisfies Record<string, { from: SellerStatus[]; to: SellerStatus }>;
export type Decision = keyof typeof DECISIONS;

export function countSellers(): Promise<{ status: SellerStatus; total: number }[]> {
  return db.select({ status: sellers.status, total: count() }).from(sellers).groupBy(sellers.status);
}

export function listSellers(status: SellerStatus) {
  return db
    .select({ id: sellers.id, name: sellers.name, submittedAt: sellers.submittedAt, ownerEmail: users.email })
    .from(sellers)
    .leftJoin(users, eq(users.id, sellers.ownerId))
    .where(eq(sellers.status, status))
    // Whoever has waited longest comes first. Everything else is newest first.
    .orderBy(status === "pending" ? asc(sellers.submittedAt) : desc(sellers.submittedAt))
    .limit(100);
}

export async function findSellerForAdmin(sellerId: number) {
  const [row] = await db
    .select({
      ...statusColumns,
      reviewedAt: sellers.reviewedAt,
      commissionBps: sellers.commissionBps,
      owner: { name: users.name, email: users.email },
      details: detailColumns,
      productCount: db.$count(products, eq(products.sellerId, sellers.id)),
    })
    .from(sellers)
    .leftJoin(users, eq(users.id, sellers.ownerId))
    .leftJoin(sellerDetails, eq(sellerDetails.sellerId, sellers.id))
    .where(eq(sellers.id, sellerId));
  return row ?? null;
}

export async function findSellerDocument(sellerId: number) {
  const [row] = await db
    .select({ type: sellerDetails.documentType, bytes: sellerDetails.document })
    .from(sellerDetails)
    .where(eq(sellerDetails.sellerId, sellerId));
  return row ?? null;
}

/**
 * Applies an admin's decision. Returns null when the seller changed since the admin opened the page.
 * Suspending also hides every product of the seller, in the same statement (see products.sellerApproved).
 */
export async function decideSeller(input: { sellerId: number; revision: number; adminId: string; decision: Decision; reason: string | null }) {
  const { from, to } = DECISIONS[input.decision];
  const [updated] = await db
    .update(sellers)
    .set({
      status: to,
      approved: to === "approved",
      statusReason: to === "approved" ? null : input.reason,
      reviewedBy: input.adminId,
      reviewedAt: sql`now()`,
    })
    .where(and(eq(sellers.id, input.sellerId), eq(sellers.revision, input.revision), inArray(sellers.status, [...from])))
    .returning({ slug: sellers.slug, name: sellers.name, ownerId: sellers.ownerId });
  if (!updated) return null;
  const [owner] = updated.ownerId ? await db.select({ name: users.name, email: users.email }).from(users).where(eq(users.id, updated.ownerId)) : [];
  return { slug: updated.slug, name: updated.name, owner: owner ?? null };
}

/** Null goes back to the marketplace's standard rate. */
export async function saveCommission(sellerId: number, commissionBps: number | null): Promise<void> {
  await db.update(sellers).set({ commissionBps }).where(eq(sellers.id, sellerId));
}

export async function isAdmin(userId: string): Promise<boolean> {
  const [row] = await db.select({ isAdmin: users.isAdmin }).from(users).where(eq(users.id, userId));
  return row?.isAdmin ?? false;
}

export async function listAdminEmails(): Promise<string[]> {
  const rows = await db.select({ email: users.email }).from(users).where(eq(users.isAdmin, true));
  return rows.map((row) => row.email);
}
