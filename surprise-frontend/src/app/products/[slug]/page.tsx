import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AddToCart } from "@/components/add-to-cart";
import { Price } from "@/components/price";
import { ProductImage } from "@/components/product-image";
import { SaleCountdown } from "@/components/sale-countdown";
import { Card } from "@/components/ui/card";
import { AREAS } from "@/lib/delivery";
import { formatPeso } from "@/lib/money";
import { getDeliveryFees, getProduct } from "@/server/catalog";
import { listPopularSlugs } from "@/server/catalog-queries";

export const ensureStatic = "navigation";

type Props = PageProps<"/products/[slug]">;

// Building a page costs a few milliseconds now and saves a slower first visit later.
const PRERENDERED_PRODUCTS = 1000;
const LOW_STOCK = 5;

async function loadProduct(params: Props["params"]) {
  return (await getProduct((await params).slug)) ?? notFound();
}

/** Best sellers are built ahead of time. Every other product is built on its first visit, then cached. */
export async function generateStaticParams() {
  const slugs = await listPopularSlugs(PRERENDERED_PRODUCTS);
  // Next.js needs at least one entry, even when the shop has no products yet.
  return (slugs.length > 0 ? slugs : ["none"]).map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const product = await loadProduct(params);
  return { title: product.name, description: product.description.slice(0, 160) };
}

export default async function ProductPage({ params }: Props) {
  const product = await loadProduct(params);
  const delivery = await getDeliveryFees(product.shop.id);
  return (
    <div className="page-container py-10">
      <Card className="grid gap-8 overflow-hidden md:grid-cols-2">
        <ProductImage imageUrl={product.imageUrl} name={product.name} sizes="(min-width: 768px) 600px, 100vw" priority />
        <div className="space-y-4 p-6 md:py-10">
          <Link href={`/categories/${product.category.slug}`} className="text-sm text-muted-foreground hover:underline">
            {product.category.name}
          </Link>
          <h1 className="text-3xl font-bold">{product.name}</h1>
          <p className="text-sm">
            Sold by{" "}
            <Link href={`/shops/${product.shop.slug}`} className="font-medium underline">
              {product.shop.name}
            </Link>
          </p>
          <Price now={product.priceCentavos} was={product.wasPriceCentavos} className="text-2xl" />
          {product.saleEndsAt && (
            <p className="text-sm font-bold text-red-700">
              <SaleCountdown endsAt={product.saleEndsAt} />
            </p>
          )}
          <p className="whitespace-pre-line">{product.description}</p>
          {product.stock > 0 && product.stock <= LOW_STOCK && <p className="text-sm">Only {product.stock} left</p>}
          <AddToCart productId={product.id} stock={product.stock} />
          <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1 border-t pt-4 text-sm">
            {AREAS.map(({ slug, name }) => {
              const fee = delivery[slug];
              return (
                <div key={slug} className="contents">
                  <dt className="text-muted-foreground">Delivery to {slug === "provinces" ? "other provinces" : name}</dt>
                  <dd>
                    {fee === null ? "Not available" : fee.feeCentavos === 0 ? "Free" : formatPeso(fee.feeCentavos)}
                    {fee && fee.feeCentavos > 0 && fee.freeOverCentavos !== null && `, free from ${formatPeso(fee.freeOverCentavos)}`}
                  </dd>
                </div>
              );
            })}
          </dl>
        </div>
      </Card>
    </div>
  );
}
