import { describe, expect, it } from "vitest";
import { MAX_CART_LINES, MAX_LINE_QUANTITY } from "@/lib/cart";
import { areaFor, MAX_FEE_CENTAVOS, parseDeliveryForm, quoteDelivery, type DeliveryFees } from "@/lib/delivery";
import { MAX_PRICE_CENTAVOS } from "@/lib/product";
import { PROVINCES } from "@/lib/provinces";

const fees = (feeCentavos: number, freeOverCentavos: number | null = null): DeliveryFees => ({
  "metro-manila": { feeCentavos, freeOverCentavos },
  provinces: { feeCentavos: feeCentavos * 2, freeOverCentavos },
});

describe("delivery quote", () => {
  it("charges each shop's own fee, by area", () => {
    const shops = [
      { sellerId: 1, productsCentavos: 50_000, delivery: fees(10_000) },
      { sellerId: 2, productsCentavos: 50_000, delivery: fees(7_000) },
    ];
    expect(quoteDelivery(shops, "Metro Manila").deliveryCentavos).toBe(17_000);
    expect(quoteDelivery(shops, "Cebu").deliveryCentavos).toBe(34_000);
  });

  it("judges free delivery on each shop's products, not on the whole cart", () => {
    const shops = [
      { sellerId: 1, productsCentavos: 200_000, delivery: fees(10_000, 200_000) },
      { sellerId: 2, productsCentavos: 199_999, delivery: fees(10_000, 200_000) },
    ];
    expect([...quoteDelivery(shops, "Metro Manila").fees]).toEqual([
      [1, 0],
      [2, 10_000],
    ]);
  });

  it("tells a shop that does not deliver apart from one that delivers for free", () => {
    const delivery = { ...fees(0), provinces: null };
    const shops = [{ sellerId: 1, productsCentavos: 1, delivery }];
    expect(quoteDelivery(shops, "Metro Manila").fees.get(1)).toBe(0);
    expect(quoteDelivery(shops, "Cebu").fees.get(1)).toBeNull();
  });
});

describe("delivery form", () => {
  const form = { "metro-manila.delivers": "on", "metro-manila.fee": "120", "metro-manila.freeOver": "2,000", "provinces.delivers": "on", "provinces.fee": "0", "provinces.freeOver": "" };

  it("reads both areas", () => {
    expect(parseDeliveryForm(form)).toEqual({
      errors: {},
      fees: { "metro-manila": { feeCentavos: 12_000, freeOverCentavos: 200_000 }, provinces: { feeCentavos: 0, freeOverCentavos: null } },
    });
  });

  it("ignores the amounts of an area without delivery", () => {
    const { fees, errors } = parseDeliveryForm({ ...form, "provinces.delivers": undefined, "provinces.fee": "nonsense" });
    expect(errors).toEqual({});
    expect(fees.provinces).toBeNull();
  });

  it.each([
    ["a missing fee", { "provinces.fee": "" }, "provinces.fee"],
    ["a negative fee", { "provinces.fee": "-1" }, "provinces.fee"],
    ["a fee above the limit", { "provinces.fee": "10000.01" }, "provinces.fee"],
    ["free delivery from nothing", { "provinces.freeOver": "0" }, "provinces.freeOver"],
    ["no areas at all", { "metro-manila.delivers": undefined, "provinces.delivers": undefined }, "form"],
  ])("refuses %s", (_name, changes, field) => expect(Object.keys(parseDeliveryForm({ ...form, ...changes }).errors)).toEqual([field]));
});

it("keeps the largest possible order within the database column", () => {
  const products = MAX_PRICE_CENTAVOS * MAX_CART_LINES * MAX_LINE_QUANTITY;
  expect(products + MAX_FEE_CENTAVOS * MAX_CART_LINES).toBeLessThan(2_147_483_647);
});

it("lists Metro Manila first, then the 82 provinces once each", () => {
  expect(PROVINCES[0]).toBe("Metro Manila");
  expect(new Set(PROVINCES).size).toBe(83);
  expect(PROVINCES.filter((name) => areaFor(name) === "metro-manila")).toEqual(["Metro Manila"]);
});
