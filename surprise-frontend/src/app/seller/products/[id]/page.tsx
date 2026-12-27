import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Card } from "@/components/ui/card";
import { lastSaleDay, toPesoInput } from "@/lib/product";
import { getCategories } from "@/server/catalog";
import { findOwnProduct } from "@/server/seller-products";
import { requireShop } from "@/server/session";
import { ProductForm } from "../product-form";

export const ensureStatic = "prefetch";
export const metadata: Metadata = { title: "Change a product" };

type Props = PageProps<"/seller/products/[id]">;

export default function EditProductPage({ params }: Props) {
  return (
    <div className="page-container max-w-2xl py-10">
      <Link href="/seller" className="text-sm underline">
        Your products
      </Link>
      <Card className="mt-4 p-6 sm:p-8">
        <Suspense fallback={<p role="status">Loading your product…</p>}>
          <EditProduct params={params} />
        </Suspense>
      </Card>
    </div>
  );
}

async function EditProduct({ params }: Pick<Props, "params">) {
  const { id } = await params;
  const shop = await requireShop("/seller");
  const product = /^[1-9]\d{0,8}$/.test(id) ? await findOwnProduct(shop.id, Number(id)) : null;
  if (!product) notFound();
  return (
    <>
      <div className="mb-6 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
        <h1 className="text-2xl font-bold">{product.name}</h1>
        {product.active && (
          <Link href={`/products/${product.slug}`} className="text-sm underline">
            See it as a buyer
          </Link>
        )}
      </div>
      <ProductForm
        categories={await getCategories()}
        product={{
          id: product.id,
          stock: product.stock,
          imageUrl: product.imageUrl,
          values: {
            name: product.name,
            description: product.description,
            categoryId: String(product.categoryId),
            price: toPesoInput(product.regularPriceCentavos),
            salePrice: product.sale ? toPesoInput(product.sale.priceCentavos) : "",
            saleEndsOn: product.sale ? lastSaleDay(product.sale.endsAt) : "",
            stock: String(product.stock),
            active: product.active ? "on" : undefined,
          },
        }}
      />
    </>
  );
}
