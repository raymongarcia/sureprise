import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ProductGrid } from "@/components/product-grid";
import { getProducts, getShop } from "@/server/catalog";
import { listShopSlugs } from "@/server/sellers";

export const ensureStatic = "navigation";

type Props = PageProps<"/shops/[slug]">;

const PRERENDERED_SHOPS = 200;

async function loadShop(params: Props["params"]) {
  return (await getShop((await params).slug)) ?? notFound();
}

export async function generateStaticParams() {
  const slugs = await listShopSlugs(PRERENDERED_SHOPS);
  // Next.js needs at least one entry.
  return (slugs.length > 0 ? slugs : ["none"]).map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const shop = await loadShop(params);
  return { title: shop.name, description: shop.description.slice(0, 160) || undefined };
}

export default async function ShopPage({ params }: Props) {
  const shop = await loadShop(params);
  const initial = await getProducts({ sellerId: shop.id, sort: "popular" });
  return (
    <div className="page-container py-10">
      <h1 className="text-3xl font-bold">{shop.name}</h1>
      {shop.description && <p className="mt-2 max-w-2xl whitespace-pre-line">{shop.description}</p>}
      <div className="mt-8">
        <ProductGrid initial={initial} shop={shop.slug} sortable emptyMessage="This shop has not added any products yet." />
      </div>
    </div>
  );
}
