import Link from "next/link";
import type { ProductCard as Product } from "@/lib/catalog-params";
import { Price } from "./price";
import { ProductImage } from "./product-image";
import { Card } from "./ui/card";

export function ProductCard({ product, eager }: { product: Product; eager?: boolean }) {
  return (
    <Card className="relative h-full overflow-hidden transition-shadow focus-within:ring-[3px] focus-within:ring-ring/50 hover:shadow-md">
      <ProductImage imageUrl={product.imageUrl} name={product.name} eager={eager} sizes="(min-width: 1024px) 300px, (min-width: 640px) 33vw, 50vw" />
      <div className="space-y-1 p-3">
        <h3 className="text-sm">
          <Link href={`/products/${product.slug}`} className="outline-none after:absolute after:inset-0">
            {product.name}
          </Link>
        </h3>
        <Price now={product.priceCentavos} was={product.wasPriceCentavos} />
        {product.soldOut && <p className="text-sm text-muted-foreground">Sold out</p>}
      </div>
    </Card>
  );
}
