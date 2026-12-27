import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Card } from "@/components/ui/card";
import { getCategories } from "@/server/catalog";
import { requireShop } from "@/server/session";
import { ProductForm } from "../product-form";

export const ensureStatic = "prefetch";
export const metadata: Metadata = { title: "Add a product" };

export default function NewProductPage() {
  return (
    <div className="page-container max-w-2xl py-10">
      <Link href="/seller" className="text-sm underline">
        Your products
      </Link>
      <Card className="mt-4 p-6 sm:p-8">
        <h1 className="mb-6 text-2xl font-bold">Add a product</h1>
        <Suspense fallback={<p role="status">Loading…</p>}>
          <NewProduct />
        </Suspense>
      </Card>
    </div>
  );
}

async function NewProduct() {
  await requireShop("/seller/products/new");
  return <ProductForm categories={await getCategories()} />;
}
