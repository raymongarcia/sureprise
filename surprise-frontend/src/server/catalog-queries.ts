import "server-only";
import { and, asc, desc, eq, gt, inArray, or, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { categories, products, sellers } from "@/db/schema";
import { encodeCursor, PAGE_SIZE, type Cursor, type ProductCard, type ProductPage, type Sort } from "@/lib/catalog-params";

const onSale = sql<boolean>`coalesce(${products.saleEndsAt} > now(), false)`;

/** The price to charge right now. A finished sale reverts here even before maintenance tidies the row. */
export const currentPrice = sql<number>`case when ${products.saleEndsAt} <= now() then ${products.wasPriceCentavos} else ${products.priceCentavos} end`;

/**
 * What buyers may see and buy: offered by the seller, and the seller is approved. Every query for buyers must use
 * this. The columns are written as constants, not parameters, so the partial indexes apply.
 */
export const visible = sql`(${products.active} and ${products.sellerApproved})`;

const cardColumns = {
  id: products.id,
  slug: products.slug,
  name: products.name,
  priceCentavos: currentPrice,
  wasPriceCentavos: sql<number | null>`case when ${onSale} then ${products.wasPriceCentavos} end`,
  saleEndsAt: sql<Date | null>`case when ${onSale} then ${products.saleEndsAt} end`.mapWith(products.saleEndsAt),
  soldOut: sql<boolean>`${products.stock} = 0`,
  imageUrl: products.imageUrl,
};

type CardRow = Omit<ProductCard, "saleEndsAt"> & { saleEndsAt: Date | null };
const toCard = ({ id, slug, name, priceCentavos, wasPriceCentavos, saleEndsAt, soldOut, imageUrl }: CardRow): ProductCard => ({
  id,
  slug,
  name,
  priceCentavos,
  wasPriceCentavos,
  saleEndsAt: saleEndsAt?.toISOString() ?? null,
  soldOut,
  imageUrl,
});

// `after` continues from the last row of the previous page. Unlike OFFSET, page 1,000 costs the same as page 1.
const sorts: Record<Sort, { orderBy: SQL[]; after: (cursor: Cursor) => SQL; key: SQL<number> }> = {
  popular: {
    orderBy: [desc(products.salesCount), desc(products.id)],
    after: ([value, id]) => sql`(${products.salesCount}, ${products.id}) < (${value}, ${id})`,
    key: sql<number>`${products.salesCount}`,
  },
  newest: {
    orderBy: [desc(products.id)],
    after: ([, id]) => sql`${products.id} < ${id}`,
    key: sql<number>`0`,
  },
  "price-asc": {
    orderBy: [asc(products.priceCentavos), asc(products.id)],
    after: ([value, id]) => sql`(${products.priceCentavos}, ${products.id}) > (${value}, ${id})`,
    key: sql<number>`${products.priceCentavos}`,
  },
  "price-desc": {
    orderBy: [desc(products.priceCentavos), desc(products.id)],
    after: ([value, id]) => sql`(${products.priceCentavos}, ${products.id}) < (${value}, ${id})`,
    key: sql<number>`${products.priceCentavos}`,
  },
};

const escapeLike = (text: string) => text.replace(/[\\%_]/g, "\\$&");

export type ListOptions = { categoryId?: number; sellerId?: number; search?: string; sort: Sort; cursor?: Cursor };

export function listProductsQuery({ categoryId, sellerId, search, sort, cursor }: ListOptions) {
  const { orderBy, after, key } = sorts[sort];
  const filters = [
    visible,
    categoryId === undefined ? undefined : eq(products.categoryId, categoryId),
    sellerId === undefined ? undefined : eq(products.sellerId, sellerId),
    search
      ? or(
          sql`${products.search} @@ websearch_to_tsquery('english', ${search})`,
          // Finds partial words such as "birth" while someone is still typing. Needs 3 letters to use its index.
          search.length >= 3 ? sql`lower(${products.name}) like ${`%${escapeLike(search)}%`}` : undefined,
        )
      : undefined,
    cursor && after(cursor),
  ];
  return db
    .select({ ...cardColumns, sortKey: key })
    .from(products)
    .where(and(...filters))
    .orderBy(...orderBy)
    .limit(PAGE_SIZE + 1);
}

export async function listProducts(options: ListOptions): Promise<ProductPage> {
  const rows = await listProductsQuery(options);
  const page = rows.slice(0, PAGE_SIZE);
  const last = page.at(-1);
  return {
    products: page.map(toCard),
    nextCursor: rows.length > PAGE_SIZE && last ? encodeCursor([last.sortKey, last.id]) : null,
  };
}

export async function listSaleProducts(limit: number): Promise<ProductCard[]> {
  const rows = await db
    .select(cardColumns)
    .from(products)
    .where(and(visible, gt(products.saleEndsAt, sql`now()`)))
    .orderBy(asc(products.saleEndsAt), asc(products.id))
    .limit(limit);
  return rows.map(toCard);
}

export type ProductDetail = ProductCard & {
  description: string;
  stock: number;
  category: { slug: string; name: string };
  shop: { id: number; slug: string; name: string };
};

export async function findProduct(slug: string): Promise<ProductDetail | null> {
  const [row] = await db
    .select({
      ...cardColumns,
      description: products.description,
      stock: products.stock,
      category: { slug: categories.slug, name: categories.name },
      shop: { id: sellers.id, slug: sellers.slug, name: sellers.name },
    })
    .from(products)
    .innerJoin(categories, eq(categories.id, products.categoryId))
    .innerJoin(sellers, eq(sellers.id, products.sellerId))
    .where(and(eq(products.slug, slug), visible));
  if (!row) return null;
  const { description, stock, category, shop } = row;
  return { ...toCard(row), description, stock, category, shop };
}

export type CartProduct = ProductCard & { stock: number; shop: { id: number; slug: string; name: string } };

export async function findProductsById(ids: number[]): Promise<CartProduct[]> {
  if (ids.length === 0) return [];
  const rows = await db
    .select({ ...cardColumns, stock: products.stock, shop: { id: sellers.id, slug: sellers.slug, name: sellers.name } })
    .from(products)
    .innerJoin(sellers, eq(sellers.id, products.sellerId))
    .where(and(inArray(products.id, ids), visible));
  return rows.map((row) => ({ ...toCard(row), stock: row.stock, shop: row.shop }));
}

export async function listPopularSlugs(limit: number): Promise<string[]> {
  const rows = await db
    .select({ slug: products.slug })
    .from(products)
    .where(visible)
    .orderBy(desc(products.salesCount), desc(products.id))
    .limit(limit);
  return rows.map((row) => row.slug);
}

export type Category = { id: number; slug: string; name: string };

export function listCategories(): Promise<Category[]> {
  return db
    .select({ id: categories.id, slug: categories.slug, name: categories.name })
    .from(categories)
    .orderBy(asc(categories.position), asc(categories.id));
}
