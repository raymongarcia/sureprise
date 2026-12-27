import { describe, expect, it } from "vitest";
import { deliveryFee, zoneSlugFor } from "@/lib/delivery";
import { PROVINCES } from "@/lib/provinces";

const zone = { slug: "provinces", name: "Provinces", feeCentavos: 20_000, freeOverCentavos: 200_000 };

describe("delivery fee", () => {
  it.each([
    ["just under the free amount", 199_999, 20_000],
    ["exactly the free amount", 200_000, 0],
    ["over the free amount", 200_001, 0],
  ])("handles %s", (_name, products, fee) => expect(deliveryFee(zone, products)).toBe(fee));

  it("is never free when the seller has not set an amount", () => {
    expect(deliveryFee({ ...zone, freeOverCentavos: null }, 99_999_999)).toBe(20_000);
  });
});

it("lists Metro Manila first, then the 82 provinces once each", () => {
  expect(PROVINCES[0]).toBe("Metro Manila");
  expect(new Set(PROVINCES).size).toBe(83);
  expect(PROVINCES.filter((name) => zoneSlugFor(name) === "metro-manila")).toEqual(["Metro Manila"]);
});
