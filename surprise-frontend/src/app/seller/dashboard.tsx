import Link from "next/link";
import { ProductImage } from "@/components/product-image";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { formatPeso } from "@/lib/money";
import { countOwnProducts, listOwnProducts } from "@/server/seller-products";
import { ShopHeader } from "./shop-header";

export async function Dashboard({ shop, before }: { shop: { id: number; slug: string; name: string }; before?: number }) {
  const [{ products, nextBefore }, total] = await Promise.all([listOwnProducts(shop.id, before), countOwnProducts(shop.id)]);
  return (
    <>
      <ShopHeader shop={shop} current="products" />
      <Card className="px-4 py-2 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-4 py-3">
          <h2 className="font-bold">Your products ({total})</h2>
          <Button variant="brand" asChild>
            <Link href="/seller/products/new">Add a product</Link>
          </Button>
        </div>
        {products.length === 0 ? (
          <p className="border-t py-10 text-center text-muted-foreground">Add your first product so buyers can find it.</p>
        ) : (
          <ul className="divide-y border-t">
            {products.map((product) => {
              const notes = [!product.active && "Hidden", product.stock === 0 && "Sold out", product.onSale && "On sale"].filter(Boolean);
              return (
                <li key={product.id}>
                  <Link href={`/seller/products/${product.id}`} className="flex items-center gap-4 py-3 hover:bg-accent">
                    <ProductImage imageUrl={product.imageUrl} name="" sizes="56px" className="w-14 shrink-0 rounded-md" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{product.name}</span>
                      <span className="block text-sm text-muted-foreground">
                        {product.stock} in stock, {product.salesCount} sold
                        {notes.length > 0 && <strong className="ml-2 font-medium text-foreground">{notes.join(", ")}</strong>}
                      </span>
                    </span>
                    <span className="font-semibold tabular-nums">{formatPeso(product.priceCentavos)}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
      <div className="mt-6 flex justify-between text-sm">
        {before === undefined ? <span /> : <Link href="/seller" className="underline">Newest products</Link>}
        {nextBefore !== null && <Link href={`/seller?before=${nextBefore}`} className="underline">Older products</Link>}
      </div>
    </>
  );
}
