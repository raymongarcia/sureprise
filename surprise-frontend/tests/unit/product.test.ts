import { describe, expect, it } from "vitest";
import { endOfDayInManila, lastSaleDay, MAX_PRICE_CENTAVOS, parsePesos, productSchema, toPesoInput } from "@/lib/product";
import { MAX_CART_LINES, MAX_LINE_QUANTITY } from "@/lib/cart";

describe("prices", () => {
  it.each([
    ["1499", 149_900],
    ["1,499.5", 149_950],
    ["0.29", 29],
    ["1.005", null], // More than two decimals is a typo, not something to round.
    ["19.99", 1999],
    ["1,49", null],
    ["-5", null],
    ["1e3", null],
    ["₱100", null],
    ["", null],
  ])("reads %s as %s centavos", (raw, centavos) => expect(parsePesos(raw)).toBe(centavos));

  it("shows a price the way it is typed", () => {
    for (const centavos of [100, 149_900, 149_950, 29]) expect(parsePesos(toPesoInput(centavos))).toBe(centavos);
  });

  it("keeps the largest possible order within the database column", () => {
    expect(MAX_PRICE_CENTAVOS * MAX_CART_LINES * MAX_LINE_QUANTITY).toBeLessThan(2_147_483_647);
  });
});

it("ends a sale at midnight in the Philippines, whatever the server's time zone", () => {
  const end = endOfDayInManila("2027-02-28");
  expect(end.toISOString()).toBe("2027-02-28T16:00:00.000Z");
  expect(lastSaleDay(end)).toBe("2027-02-28");
});

describe("product form", () => {
  const form = { name: "Rose Box", description: "", categoryId: "3", price: "1,500", salePrice: "", saleEndsOn: "", stock: "5", active: "on" };
  const problems = (changes: Record<string, string>) =>
    productSchema.safeParse({ ...form, ...changes }).error?.issues.map((issue) => issue.path[0]) ?? [];

  it("reads a regular product", () => {
    expect(productSchema.parse(form)).toEqual({
      name: "Rose Box",
      description: "",
      categoryId: 3,
      stock: 5,
      active: true,
      priceCentavos: 150_000,
      wasPriceCentavos: null,
      saleEndsAt: null,
    });
  });

  it("hides a product when the box is not ticked", () => {
    // Browsers leave an unticked box out of the form entirely.
    expect(productSchema.parse({ ...form, active: undefined }).active).toBe(false);
  });

  it("sells at the sale price and keeps the regular one", () => {
    expect(productSchema.parse({ ...form, salePrice: "999", saleEndsOn: "2099-12-31" })).toMatchObject({
      priceCentavos: 99_900,
      wasPriceCentavos: 150_000,
      saleEndsAt: new Date("2099-12-31T16:00:00Z"),
    });
  });

  it.each([
    ["a sale that is not cheaper", { salePrice: "1500", saleEndsOn: "2099-12-31" }, "salePrice"],
    ["a sale without an end", { salePrice: "999" }, "saleEndsOn"],
    ["an end without a sale", { saleEndsOn: "2099-12-31" }, "salePrice"],
    ["a sale that is over", { salePrice: "999", saleEndsOn: "2020-01-01" }, "saleEndsOn"],
    ["a day that does not exist", { salePrice: "999", saleEndsOn: "2099-02-30" }, "saleEndsOn"],
    ["a free product", { price: "0" }, "price"],
    ["a price above the limit", { price: "100000.01" }, "price"],
    ["negative stock", { stock: "-1" }, "stock"],
    ["half an item", { stock: "1.5" }, "stock"],
    ["no category", { categoryId: "" }, "categoryId"],
    ["a name without letters", { name: "!!!" }, "name"],
  ])("refuses %s", (_name, changes, field) => expect(problems(changes)).toContain(field));

  it("ignores fields a seller may not set", () => {
    const parsed = productSchema.parse({ ...form, sellerId: "1", sellerApproved: "true", salesCount: "999", slug: "x", imageUrl: "https://evil.test/x.png" });
    for (const key of ["sellerId", "sellerApproved", "salesCount", "slug", "imageUrl"]) expect(parsed).not.toHaveProperty(key);
  });
});
