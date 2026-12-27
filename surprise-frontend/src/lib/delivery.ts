import { z } from "zod";
import { phoneNumber, provinceName, textLine } from "./fields";
import { METRO_MANILA } from "./provinces";

export type DeliveryZone = { slug: string; name: string; feeCentavos: number; freeOverCentavos: number | null };

/** The zone a province belongs to. The slugs match the rows in the delivery_zones table. */
export function zoneSlugFor(province: string): "metro-manila" | "provinces" {
  return province === METRO_MANILA ? "metro-manila" : "provinces";
}

/** Used by the checkout page to show the fee and by the server to charge it, so the two cannot disagree. */
export function deliveryFee(zone: DeliveryZone, productsCentavos: number): number {
  return zone.freeOverCentavos !== null && productsCentavos >= zone.freeOverCentavos ? 0 : zone.feeCentavos;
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
