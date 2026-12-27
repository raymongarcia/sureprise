import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import type { Cursor, Sort } from "@/lib/catalog-params";
import * as queries from "./catalog-queries";
import { loadDeliveryFees } from "./delivery";
import { findShop } from "./sellers";

// Every public page reads the catalog through these cached functions. Prices and stock shown on public pages
// may be up to five minutes old. The cart and checkout never use them.
// Keep "stale" at 300 or more: below that, Next.js cannot show the page instantly when a link is clicked.
const CATALOG_LIFE = { stale: 300, revalidate: 300, expire: 86_400 };

export const productTag = (slug: string) => `product:${slug}`;
export const shopTag = (sellerId: number) => `shop:${sellerId}`;
/** Separate from shopTag, because every product page of the shop shows the fees. */
export const deliveryTag = (sellerId: number) => `delivery:${sellerId}`;

export async function getCategories() {
  "use cache";
  cacheLife("hours");
  cacheTag("categories");
  return queries.listCategories();
}

export async function getProducts(options: { categoryId?: number; sellerId?: number; sort: Sort; cursor?: Cursor }) {
  "use cache";
  cacheLife(CATALOG_LIFE);
  cacheTag("catalog");
  if (options.sellerId !== undefined) cacheTag(shopTag(options.sellerId));
  return queries.listProducts(options);
}

export async function searchProducts(search: string, sort: Sort, cursor?: Cursor) {
  "use cache";
  cacheLife(CATALOG_LIFE);
  cacheTag("catalog");
  return queries.listProducts({ search, sort, cursor });
}

export async function getSaleProducts() {
  "use cache";
  cacheLife(CATALOG_LIFE);
  cacheTag("catalog");
  return queries.listSaleProducts(4);
}

export async function getProduct(slug: string) {
  "use cache";
  cacheLife(CATALOG_LIFE);
  cacheTag("catalog", productTag(slug));
  return queries.findProduct(slug);
}

export async function getShop(slug: string) {
  "use cache";
  cacheLife(CATALOG_LIFE);
  cacheTag("catalog");
  return findShop(slug);
}

export async function getDeliveryFees(sellerId: number) {
  "use cache";
  cacheLife(CATALOG_LIFE);
  cacheTag("catalog", deliveryTag(sellerId));
  return (await loadDeliveryFees([sellerId])).get(sellerId)!;
}
