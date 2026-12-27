import { describe, expect, it } from "vitest";
import { decodeCursor, encodeCursor, normalizeSearch, productQuerySchema } from "@/lib/catalog-params";
import { deliverySchema } from "@/lib/delivery";
import { formatPeso } from "@/lib/money";
import { safeReturnPath } from "@/lib/site";

describe("product query", () => {
  it("round-trips a cursor", () => expect(decodeCursor(encodeCursor([149900, 7]))).toEqual([149900, 7]));

  it.each(["", "1", "1_2_3", "a_b", "-1_2", "1_0", "1.5_2", "1_2; select 1"])("rejects cursor %s", (raw) => {
    expect(decodeCursor(raw)).toBeNull();
    expect(productQuerySchema.safeParse({ cursor: raw }).success).toBe(false);
  });

  it("rejects unknown parameters, which would otherwise bypass the CDN cache", () => {
    expect(productQuerySchema.safeParse({ sort: "popular", bust: "123" }).success).toBe(false);
    expect(productQuerySchema.safeParse({ sort: "random" }).success).toBe(false);
  });

  it("gives equivalent searches one cache key", () => {
    expect(normalizeSearch("  Birthday   BOX ")).toBe("birthday box");
    expect(normalizeSearch("x".repeat(500))).toHaveLength(64);
  });
});

describe("safeReturnPath", () => {
  it("keeps paths on this site", () => expect(safeReturnPath("/orders/1?a=b")).toBe("/orders/1?a=b"));

  it.each(["https://evil.test", "//evil.test", "/\\evil.test", "javascript:alert(1)", "/a\\b", "", null])(
    "refuses %s",
    (raw) => expect(safeReturnPath(raw)).toBe("/account"),
  );
});

it("formats centavos as pesos", () => expect(formatPeso(149905)).toBe("₱1,499.05"));

it.each(["", "metro manila", "Narnia"])("does not deliver to %s", (province) => {
  const address = { recipientName: "Ana", recipientPhone: "09171234567", addressLine: "1 Mabini St", city: "Cebu City" };
  expect(deliverySchema.safeParse({ ...address, province }).success).toBe(false);
  expect(deliverySchema.safeParse({ ...address, province: "Cebu" }).success).toBe(true);
});

it("names each invalid delivery field", () => {
  const result = deliverySchema.safeParse({
    recipientName: " ",
    recipientPhone: "abc",
    addressLine: "1 Mabini St",
    city: "Cebu City",
    province: "Cebu",
  });
  expect(result.error?.issues.map((issue) => issue.path[0])).toEqual(["recipientName", "recipientPhone"]);
});
