import { describe, expect, it } from "vitest";
import { countCart, MAX_CART_LINES, MAX_LINE_QUANTITY, parseCart, serializeCart, setCartQuantity } from "@/lib/cart";

describe("cart cookie", () => {
  it("survives a round trip", () => {
    const lines = [
      { productId: 12, quantity: 2 },
      { productId: 45, quantity: 1 },
    ];
    expect(parseCart(serializeCart(lines))).toEqual(lines);
  });

  it.each([undefined, "", "junk", "0.1", "5.0", "-", "1.1e3", "99999999999.1", "3000000000.1", "1;DROP TABLE.1"])(
    "ignores malformed value %s",
    (raw) => expect(parseCart(raw)).toEqual([]),
  );

  it("keeps the valid parts of a partly broken cookie", () => {
    expect(parseCart("junk-7.2-0.1")).toEqual([{ productId: 7, quantity: 2 }]);
  });

  it("merges repeats and caps the quantity", () => {
    expect(parseCart("7.6-7.9")).toEqual([{ productId: 7, quantity: MAX_LINE_QUANTITY }]);
  });

  it("caps the number of different products", () => {
    const lines = parseCart(Array.from({ length: 50 }, (_, i) => `${i + 1}.1`).join("-"));
    expect(lines).toHaveLength(MAX_CART_LINES);
    expect(setCartQuantity(lines, 999, 1)).toEqual(lines);
  });

  it("adds, changes and removes lines", () => {
    let lines = setCartQuantity([], 1, 2);
    lines = setCartQuantity(lines, 2, 1);
    expect(countCart(lines)).toBe(3);
    lines = setCartQuantity(lines, 1, 50);
    expect(lines[0]).toEqual({ productId: 1, quantity: MAX_LINE_QUANTITY });
    expect(setCartQuantity(lines, 1, 0)).toEqual([{ productId: 2, quantity: 1 }]);
  });
});
