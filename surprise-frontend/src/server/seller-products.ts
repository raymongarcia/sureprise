import "server-only";
import { randomBytes } from "node:crypto";
import { and, count, desc, eq, lt, sql } from "drizzle-orm";
import { db } from "@/db";
import { products } from "@/db/schema";
import type { ProductInput } from "@/lib/product";
import { slugify } from "@/lib/seller";
import { currentPrice } from "./catalog-queries";

// Every function here takes the seller's id and uses it in the query itself, so another seller's product is simply
// not found.

const PAGE_SIZE = 50;

export async function listOwnProducts(sellerId: number, before?: number) {
  const rows = await db
    .select({
      id: products.id,
      name: products.name,
      priceCentavos: currentPrice,
      onSale: sql<boolean>`coalesce(${products.saleEndsAt} > now(), false)`,
      stock: products.stock,
      salesCount: products.salesCount,
      active: products.active,
      imageUrl: products.imageUrl,
    })
    .from(products)
    .where(and(eq(products.sellerId, sellerId), before === undefined ? undefined : lt(products.id, before)))
    .orderBy(desc(products.id))
    .limit(PAGE_SIZE + 1);
  const page = rows.slice(0, PAGE_SIZE);
  return { products: page, nextBefore: rows.length > PAGE_SIZE ? page.at(-1)!.id : null };
}

export async function countOwnProducts(sellerId: number): Promise<number> {
  const [row] = await db.select({ total: count() }).from(products).where(eq(products.sellerId, sellerId));
  return row!.total;
}

export async function findOwnProduct(sellerId: number, productId: number) {
  const [row] = await db
    .select({
      id: products.id,
      slug: products.slug,
      name: products.name,
      description: products.description,
      categoryId: products.categoryId,
      priceCentavos: products.priceCentavos,
      wasPriceCentavos: products.wasPriceCentavos,
      saleEndsAt: products.saleEndsAt,
      stock: products.stock,
      active: products.active,
      imageUrl: products.imageUrl,
    })
    .from(products)
    .where(and(eq(products.id, productId), eq(products.sellerId, sellerId)));
  if (!row) return null;
  const { wasPriceCentavos, saleEndsAt, priceCentavos, ...product } = row;
  // A finished sale is shown as if it had never been there, even before maintenance tidies the row.
  const onSale = saleEndsAt !== null && saleEndsAt.getTime() > Date.now();
  return {
    ...product,
    regularPriceCentavos: wasPriceCentavos ?? priceCentavos,
    sale: onSale ? { priceCentavos, endsAt: saleEndsAt } : null,
  };
}
export type OwnProduct = NonNullable<Awaited<ReturnType<typeof findOwnProduct>>>;

/** Fails on the products_seller_fk constraint if the seller is no longer approved. */
export async function createProduct(sellerId: number, input: ProductInput, imageUrl: string | null) {
  const [created] = await db
    .insert(products)
    .values({
      ...input,
      imageUrl,
      sellerId,
      sellerApproved: true,
      // The random part keeps equal names apart. The address never changes afterwards, so shared links keep working.
      slug: `${slugify(input.name)}-${randomBytes(3).toString("hex")}`,
    })
    .returning({ id: products.id, slug: products.slug });
  return created!;
}

type Change = {
  /** Stock shown when the seller opened the form. */
  stockSeen: number;
  /** Undefined keeps the current photo, null removes it. */
  imageUrl?: string | null;
};

/** Returns null when this seller has no such product, or is no longer approved. */
export function updateProduct(sellerId: number, productId: number, input: ProductInput, { stockSeen, imageUrl }: Change) {
  const { stock, ...fields } = input;
  return db.transaction(async (tx) => {
    const own = and(eq(products.id, productId), eq(products.sellerId, sellerId), eq(products.sellerApproved, true));
    const [before] = await tx.select({ imageUrl: products.imageUrl }).from(products).where(own).for("update");
    if (!before) return null;
    const [updated] = await tx
      .update(products)
      .set({
        ...fields,
        // Adds or removes the difference instead of writing the number, so sales made while the form was open count.
        stock: sql`greatest(0, ${products.stock} + ${stock - stockSeen}::int)`,
        ...(imageUrl === undefined ? {} : { imageUrl }),
      })
      .where(own)
      .returning({ slug: products.slug, stock: products.stock });
    const replaced = imageUrl !== undefined && before.imageUrl !== imageUrl ? before.imageUrl : null;
    return { ...updated!, replacedImageUrl: replaced };
  });
}
