import { z } from "zod";
import { phoneNumber, provinceName, textLine } from "./fields";
import { parsePesos } from "./product";
import { METRO_MANILA } from "./provinces";

/** The slugs match the rows in the delivery_zones table. */
export const AREAS = [
  { slug: "metro-manila", name: "Metro Manila" },
  { slug: "provinces", name: "Other provinces" },
] as const;
export type AreaSlug = (typeof AREAS)[number]["slug"];

export type AreaFee = { feeCentavos: number; freeOverCentavos: number | null };
/** Null for an area the shop does not deliver to. */
export type DeliveryFees = Record<AreaSlug, AreaFee | null>;

export function areaFor(province: string): AreaSlug {
  return province === METRO_MANILA ? "metro-manila" : "provinces";
}

export function deliveryFee(area: AreaFee, productsCentavos: number): number {
  return area.freeOverCentavos !== null && productsCentavos >= area.freeOverCentavos ? 0 : area.feeCentavos;
}

export type ShopPart = { sellerId: number; productsCentavos: number; delivery: DeliveryFees };

/**
 * Works out delivery for a cart with products from one or more shops. The checkout page uses this to show the fees and
 * the server to charge them, so the two cannot disagree. A shop's fee is null when it does not deliver there.
 */
export function quoteDelivery(shops: ShopPart[], province: string) {
  const area = areaFor(province);
  const fees = new Map(
    shops.map(({ sellerId, productsCentavos, delivery }) => {
      const fee = delivery[area];
      return [sellerId, fee && deliveryFee(fee, productsCentavos)];
    }),
  );
  return { fees, deliveryCentavos: [...fees.values()].reduce<number>((sum, fee) => sum + (fee ?? 0), 0) };
}

/** 10,000 pesos. Keeps the largest possible order within the columns that hold totals. */
export const MAX_FEE_CENTAVOS = 1_000_000;

/** Reads the seller's delivery form. Its fields are named after the area, such as "provinces.fee". */
export function parseDeliveryForm(values: Record<string, string | undefined>): { fees: DeliveryFees; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const fees = Object.fromEntries(
    AREAS.map(({ slug }): [AreaSlug, AreaFee | null] => {
      if (values[`${slug}.delivers`] !== "on") return [slug, null];
      const feeCentavos = parsePesos(values[`${slug}.fee`] ?? "");
      if (feeCentavos === null || feeCentavos > MAX_FEE_CENTAVOS) errors[`${slug}.fee`] = "Enter a fee from 0 to 10,000 pesos";
      const freeOver = values[`${slug}.freeOver`]?.trim() ?? "";
      const freeOverCentavos = freeOver === "" ? null : parsePesos(freeOver);
      if (freeOver !== "" && !freeOverCentavos) errors[`${slug}.freeOver`] = "Enter an amount in pesos, or leave it empty";
      return [slug, { feeCentavos: feeCentavos ?? 0, freeOverCentavos }];
    }),
  ) as DeliveryFees;
  if (AREAS.every(({ slug }) => fees[slug] === null)) errors.form = "Choose at least one area you deliver to.";
  return { fees, errors };
}

export const deliverySchema = z.object({
  recipientName: textLine("Recipient name", 100),
  recipientPhone: phoneNumber,
  addressLine: textLine("Address", 200),
  city: textLine("City", 100),
  // The fee depends on this, so it must be one of the listed places.
  province: provinceName,
  giftMessage: z.string().trim().max(500, "Keep the message under 500 characters").default(""),
});
export type Delivery = z.infer<typeof deliverySchema>;
