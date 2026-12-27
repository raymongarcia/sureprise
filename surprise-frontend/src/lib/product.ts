import { z } from "zod";
import { textLine } from "./fields";

/**
 * Highest price, in centavos: 100,000 pesos. The largest possible cart (20 products, 10 of each) then still fits
 * the integer columns that hold order totals.
 */
export const MAX_PRICE_CENTAVOS = 10_000_000;
export const MAX_STOCK = 100_000;

/** Reads "1,499.50" as 149950. Works on the text, because decimals like 1.005 are not exact as numbers. */
export function parsePesos(raw: string): number | null {
  const match = /^(\d{1,3}(?:,\d{3})+|\d{1,9})(?:\.(\d{1,2}))?$/.exec(raw.trim());
  if (!match) return null;
  return Number(match[1]!.replaceAll(",", "")) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
}

export const toPesoInput = (centavos: number) => (centavos % 100 === 0 ? String(centavos / 100) : (centavos / 100).toFixed(2));

/** A sale lasts through its last day in the Philippines. */
export const endOfDayInManila = (day: string) => new Date(`${day}T24:00:00+08:00`);

/** The last day of a sale, as a date input expects it. */
export const lastSaleDay = (endsAt: Date) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(new Date(endsAt.getTime() - 1));

const price = z.string().transform((raw, ctx) => {
  const centavos = parsePesos(raw);
  if (centavos === null || centavos < 100 || centavos > MAX_PRICE_CENTAVOS) {
    ctx.addIssue({ code: "custom", message: "Enter a price from 1 to 100,000 pesos, such as 1499 or 1499.50" });
    return z.NEVER;
  }
  return centavos;
});
const blank = z.literal("").transform(() => null);

export const productSchema = z
  .object({
    name: textLine("Name", 100).refine((name) => /[\p{L}\p{N}]/u.test(name), "Use letters or numbers in the name"),
    description: z.string().trim().max(5000, "Keep the description under 5,000 characters").default(""),
    categoryId: z.string().regex(/^[1-9]\d{0,8}$/, "Choose a category").transform(Number),
    price,
    salePrice: z.union([blank, price]).default(null),
    saleEndsOn: z.union([blank, z.iso.date("Choose the last day of the sale")]).default(null),
    stock: z
      .string()
      .trim()
      .regex(/^\d{1,6}$/, "Enter a whole number")
      .transform(Number)
      .refine((stock) => stock <= MAX_STOCK, "Enter 100,000 or less"),
    active: z.literal("on").optional(),
  })
  .superRefine(({ price, salePrice, saleEndsOn }, ctx) => {
    const problem = (path: string, message: string) => ctx.addIssue({ code: "custom", path: [path], message });
    if (salePrice !== null && salePrice >= price) problem("salePrice", "Make the sale price lower than the regular price");
    if (salePrice !== null && saleEndsOn === null) problem("saleEndsOn", "Choose the last day of the sale");
    if (salePrice === null && saleEndsOn !== null) problem("salePrice", "Enter the sale price, or clear the last day");
    if (saleEndsOn !== null && endOfDayInManila(saleEndsOn).getTime() <= Date.now()) problem("saleEndsOn", "Choose today or a later day");
  })
  .transform(({ name, description, categoryId, price, salePrice, saleEndsOn, stock, active }) => ({
    name,
    description,
    categoryId,
    stock,
    active: active === "on",
    // During a sale the selling price is the sale price, and the regular price waits beside it.
    ...(salePrice !== null && saleEndsOn !== null
      ? { priceCentavos: salePrice, wasPriceCentavos: price, saleEndsAt: endOfDayInManila(saleEndsOn) }
      : { priceCentavos: price, wasPriceCentavos: null, saleEndsAt: null }),
  }));
export type ProductInput = z.output<typeof productSchema>;
export type ProductField = keyof z.input<typeof productSchema>;

export const MAX_PHOTO_BYTES = 3 * 1024 * 1024;
export const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];
/** Longest side of a stored photo, in pixels. */
export const PHOTO_SIZE = 1600;
