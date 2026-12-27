import { productQuerySchema } from "@/lib/catalog-params";
import { getCategories, getProducts, getShop, searchProducts } from "@/server/catalog";
import { clientIp, withinRateLimit } from "@/server/rate-limit";

const NO_STORE = { "Cache-Control": "no-store" };

export async function GET(request: Request) {
  const query = productQuerySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!query.success) return Response.json({ error: "Invalid query" }, { status: 400, headers: NO_STORE });
  const { category: slug, shop, sort, q, cursor } = query.data;

  // The CDN answers repeats, so only cache misses count towards this.
  if (!(await withinRateLimit(`products:${clientIp(request.headers)}`, 120, 60))) {
    return Response.json({ error: "Too many requests" }, { status: 429, headers: { ...NO_STORE, "Retry-After": "60" } });
  }

  let categoryId: number | undefined;
  if (slug) {
    categoryId = (await getCategories()).find((category) => category.slug === slug)?.id;
    if (categoryId === undefined) return Response.json({ error: "Unknown category" }, { status: 404, headers: NO_STORE });
  }
  let sellerId: number | undefined;
  if (shop) {
    sellerId = (await getShop(shop))?.id;
    if (sellerId === undefined) return Response.json({ error: "Unknown shop" }, { status: 404, headers: NO_STORE });
  }
  const page = q ? await searchProducts(q, sort, cursor) : await getProducts({ categoryId, sellerId, sort, cursor });
  return Response.json(page, {
    headers: { "Cache-Control": "public, max-age=0, s-maxage=300, stale-while-revalidate=86400" },
  });
}
