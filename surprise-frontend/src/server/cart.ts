import "server-only";
import { cookies } from "next/headers";
import { CART_COOKIE, parseCart } from "@/lib/cart";
import { findProductsById, type CartProduct } from "./catalog-queries";

export type CartItem = {
  productId: number;
  quantity: number;
  product: CartProduct | null;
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
  const shops = new Map<number, { shop: CartProduct["shop"]; items: (CartItem & { product: CartProduct })[]; productsCentavos: number }>();
  for (const item of items) {
    if (!item.product) continue;
    const { product, quantity } = item;
    const group = shops.get(product.shop.id) ?? { shop: product.shop, items: [], productsCentavos: 0 };
    group.items.push({ ...item, product });
    group.productsCentavos += product.priceCentavos * quantity;
    shops.set(product.shop.id, group);
  }
  return {
    /** One group per shop, because each shop ships and charges for delivery itself. */
    shops: [...shops.values()],
    /** Products that were removed, hidden, or belong to a suspended shop. */
    gone: items.filter((item) => !item.product),
    totalCentavos: [...shops.values()].reduce((sum, group) => sum + group.productsCentavos, 0),
    ready: items.length > 0 && items.every((item) => !item.problem),
  };
}
