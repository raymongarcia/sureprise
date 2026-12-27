import { z } from "zod";

export const SORTS = {
  popular: "Most popular",
  newest: "Newest",
  "price-asc": "Price: low to high",
  "price-desc": "Price: high to low",
} as const;

export type Sort = keyof typeof SORTS;

export const PAGE_SIZE = 12;
export const MAX_SEARCH_LENGTH = 64;

export type ProductCard = {
  id: number;
  slug: string;
  name: string;
  priceCentavos: number;
  wasPriceCentavos: number | null;
  saleEndsAt: string | null;
  soldOut: boolean;
  imageUrl: string | null;
};

export type ProductPage = { products: ProductCard[]; nextCursor: string | null };

/** Collapses case and spacing so equivalent searches share one cache entry. */
export function normalizeSearch(raw: string | null | undefined): string {
  return (raw ?? "").normalize("NFKC").replace(/\s+/g, " ").trim().toLowerCase().slice(0, MAX_SEARCH_LENGTH);
}

const cursorSchema = z.tuple([z.int().min(0), z.int().min(1)]);
export type Cursor = z.infer<typeof cursorSchema>;

export function encodeCursor(cursor: Cursor): string {
  return cursor.join("_");
}

export function decodeCursor(raw: string): Cursor | null {
  const parsed = cursorSchema.safeParse(raw.split("_").map((part) => (/^\d{1,10}$/.test(part) ? Number(part) : NaN)));
  return parsed.success ? parsed.data : null;
}

/** Query string accepted by GET /api/products. Unknown keys are rejected so they cannot bust the CDN cache. */
export const productQuerySchema = z.strictObject({
  category: z.string().regex(/^[a-z0-9-]{1,64}$/).optional(),
  shop: z.string().regex(/^[a-z0-9-]{1,64}$/).optional(),
  sort: z.enum(Object.keys(SORTS) as [Sort, ...Sort[]]).default("popular"),
  q: z.string().max(200).transform(normalizeSearch).optional(),
  cursor: z
    .string()
    .transform((raw, ctx) => {
      const cursor = decodeCursor(raw);
      if (!cursor) ctx.addIssue({ code: "custom", message: "Invalid cursor" });
      return cursor ?? z.NEVER;
    })
    .optional(),
});
export type ProductQuery = z.infer<typeof productQuerySchema>;
