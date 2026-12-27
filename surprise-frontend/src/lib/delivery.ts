import { z } from "zod";

const METRO_MANILA = "Metro Manila";

/** Metro Manila and the 82 provinces. */
export const PROVINCES = [
  METRO_MANILA,
  ...[
    // Luzon
    "Abra", "Albay", "Apayao", "Aurora", "Bataan", "Batanes", "Batangas", "Benguet", "Bulacan", "Cagayan",
    "Camarines Norte", "Camarines Sur", "Catanduanes", "Cavite", "Ifugao", "Ilocos Norte", "Ilocos Sur", "Isabela",
    "Kalinga", "La Union", "Laguna", "Marinduque", "Masbate", "Mountain Province", "Nueva Ecija", "Nueva Vizcaya",
    "Occidental Mindoro", "Oriental Mindoro", "Palawan", "Pampanga", "Pangasinan", "Quezon", "Quirino", "Rizal",
    "Romblon", "Sorsogon", "Tarlac", "Zambales",
    // Visayas
    "Aklan", "Antique", "Biliran", "Bohol", "Capiz", "Cebu", "Eastern Samar", "Guimaras", "Iloilo", "Leyte",
    "Negros Occidental", "Negros Oriental", "Northern Samar", "Samar", "Siquijor", "Southern Leyte",
    // Mindanao
    "Agusan del Norte", "Agusan del Sur", "Basilan", "Bukidnon", "Camiguin", "Cotabato", "Davao de Oro",
    "Davao del Norte", "Davao del Sur", "Davao Occidental", "Davao Oriental", "Dinagat Islands", "Lanao del Norte",
    "Lanao del Sur", "Maguindanao del Norte", "Maguindanao del Sur", "Misamis Occidental", "Misamis Oriental",
    "Sarangani", "South Cotabato", "Sultan Kudarat", "Sulu", "Surigao del Norte", "Surigao del Sur", "Tawi-Tawi",
    "Zamboanga del Norte", "Zamboanga del Sur", "Zamboanga Sibugay",
  ].sort((a, b) => a.localeCompare(b)),
] as const;

export type DeliveryZone = { slug: string; name: string; feeCentavos: number; freeOverCentavos: number | null };

/** The zone a province belongs to. The slugs match the rows in the delivery_zones table. */
export function zoneSlugFor(province: string): "metro-manila" | "provinces" {
  return province === METRO_MANILA ? "metro-manila" : "provinces";
}

/** Used by the checkout page to show the fee and by the server to charge it, so the two cannot disagree. */
export function deliveryFee(zone: DeliveryZone, productsCentavos: number): number {
  return zone.freeOverCentavos !== null && productsCentavos >= zone.freeOverCentavos ? 0 : zone.feeCentavos;
}

const line = (label: string, max: number) =>
  z.string().trim().min(1, `${label} is required`).max(max, `${label} is too long`);

export const deliverySchema = z.object({
  recipientName: line("Recipient name", 100),
  recipientPhone: z
    .string()
    .trim()
    .regex(/^\+?[\d\s()-]{7,20}$/, "Enter a valid phone number"),
  addressLine: line("Address", 200),
  city: line("City", 100),
  // The fee depends on this, so it must be one of the listed places.
  province: z.string().refine((value) => (PROVINCES as readonly string[]).includes(value), "Choose a province"),
  giftMessage: z.string().trim().max(500, "Keep the message under 500 characters").default(""),
});
export type Delivery = z.infer<typeof deliverySchema>;
