// The cart lives in a small cookie holding product ids and quantities only. Prices always come from
// the database, so nothing in the cookie needs to be trusted, and anonymous carts cost no writes.
export const CART_COOKIE = "cart";
export const MAX_CART_LINES = 20;
export const MAX_LINE_QUANTITY = 10;

export type CartLine = { productId: number; quantity: number };

const MAX_PRODUCT_ID = 2_147_483_647;

/** Reads "12.2-45.1" (product 12 twice, product 45 once). Malformed parts are ignored. */
export function parseCart(raw: string | undefined): CartLine[] {
  if (!raw) return [];
  const quantities = new Map<number, number>();
  for (const part of raw.split("-")) {
    const match = /^(\d{1,10})\.(\d{1,3})$/.exec(part);
    if (!match) continue;
    const productId = Number(match[1]);
    const quantity = Number(match[2]);
    if (productId < 1 || productId > MAX_PRODUCT_ID || quantity < 1) continue;
    if (!quantities.has(productId) && quantities.size >= MAX_CART_LINES) continue;
    quantities.set(productId, Math.min((quantities.get(productId) ?? 0) + quantity, MAX_LINE_QUANTITY));
  }
  return [...quantities].map(([productId, quantity]) => ({ productId, quantity }));
}

export function serializeCart(lines: CartLine[]): string {
  return lines.map((line) => `${line.productId}.${line.quantity}`).join("-");
}

/** Sets a product's quantity. Zero or less removes it. */
export function setCartQuantity(lines: CartLine[], productId: number, quantity: number): CartLine[] {
  const capped = Math.min(Math.trunc(quantity), MAX_LINE_QUANTITY);
  if (capped < 1) return lines.filter((line) => line.productId !== productId);
  if (lines.some((line) => line.productId === productId)) {
    return lines.map((line) => (line.productId === productId ? { productId, quantity: capped } : line));
  }
  return lines.length >= MAX_CART_LINES ? lines : [...lines, { productId, quantity: capped }];
}

export function countCart(lines: CartLine[]): number {
  return lines.reduce((total, line) => total + line.quantity, 0);
}
