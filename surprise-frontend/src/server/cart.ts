import "server-only";
import { cookies } from "next/headers";
import { CART_COOKIE, parseCart } from "@/lib/cart";
import type { ProductCard } from "@/lib/catalog-params";
import { findProductsById } from "./catalog-queries";

export type CartItem = {
  productId: number;
  quantity: number;
  product: (ProductCard & { stock: number }) | null;
  /** Why this line cannot be bought as it is, if so. */
  problem: string | null;
};

/** The visitor's cart with prices and stock read from the database right now, never from the cache. */
export async function loadCart() {
  const lines = parseCart((await cookies()).get(CART_COOKIE)?.value);
  const products = new Map((await findProductsById(lines.map((line) => line.productId))).map((product) => [product.id, product]));
  const items: CartItem[] = lines.map(({ productId, quantity }) => {
    const product = products.get(productId) ?? null;
    const stock = product?.stock ?? 0;
    const problem = !product ? "No longer available" : stock === 0 ? "Sold out" : stock < quantity ? `Only ${stock} left` : null;
    return { productId, quantity, product, problem };
  });
  return {
    lines,
    items,
    totalCentavos: items.reduce((sum, { product, quantity }) => sum + (product?.priceCentavos ?? 0) * quantity, 0),
    ready: items.length > 0 && items.every((item) => !item.problem),
  };
}
