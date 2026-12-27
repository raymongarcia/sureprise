import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { CartQuantity } from "@/components/cart-quantity";
import { ProductImage } from "@/components/product-image";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { formatPeso } from "@/lib/money";
import { loadCart, type CartItem } from "@/server/cart";

// Prefetching a link to this page loads only its static shell. Without this, the links in the header and
// footer would run this page's queries for every visitor on every page, and could show outdated content.
export const ensureStatic = "prefetch";

export const metadata: Metadata = { title: "My Cart" };

export default function CartPage() {
  return (
    <div className="page-container max-w-3xl py-10">
      <Card className="p-6">
        <h1 className="mb-6 text-2xl font-bold">My Cart</h1>
        <Suspense fallback={<p role="status">Loading your cart…</p>}>
          <Cart />
        </Suspense>
      </Card>
    </div>
  );
}

async function Cart() {
  const { shops, gone, totalCentavos, ready } = await loadCart();
  if (shops.length === 0 && gone.length === 0) {
    return (
      <div className="space-y-4 py-8 text-center">
        <p>Your cart is empty.</p>
        <Button asChild>
          <Link href="/categories">Find a surprise</Link>
        </Button>
      </div>
    );
  }
  return (
    <>
      <div className="space-y-8">
        {shops.map(({ shop, items }) => (
          <section key={shop.id} aria-labelledby={`shop-${shop.id}`}>
            <h2 id={`shop-${shop.id}`} className="border-b pb-2 font-bold">
              <Link href={`/shops/${shop.slug}`} className="hover:underline">
                {shop.name}
              </Link>
            </h2>
            <ul className="divide-y">
              {items.map((item) => (
                <CartRow key={item.productId} item={item} />
              ))}
            </ul>
          </section>
        ))}
        {gone.length > 0 && (
          <ul className="divide-y border-t">
            {gone.map((item) => (
              <CartRow key={item.productId} item={item} />
            ))}
          </ul>
        )}
      </div>
      <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t pt-6">
        <div>
          <p className="text-xl font-bold">Total: {formatPeso(totalCentavos)}</p>
          <p className="text-sm text-muted-foreground">
            {shops.length > 1 ? "Each shop's delivery fee is added at checkout." : "Delivery is added at checkout."}
          </p>
        </div>
        {ready ? (
          <Button variant="brand" size="lg" asChild>
            <Link href="/checkout">Proceed to Checkout</Link>
          </Button>
        ) : (
          <p className="text-sm text-destructive">Fix the items marked above to check out.</p>
        )}
      </div>
    </>
  );
}

function CartRow({ item: { productId, quantity, product, problem } }: { item: CartItem }) {
  const name = product?.name ?? "This product";
  return (
    <li className="flex flex-wrap items-center gap-4 py-4">
      <ProductImage imageUrl={product?.imageUrl ?? null} name={name} sizes="64px" className="w-16 rounded-md" />
      <div className="min-w-40 flex-1">
        {product ? (
          <Link href={`/products/${product.slug}`} className="font-medium hover:underline">
            {name}
          </Link>
        ) : (
          <span className="font-medium">{name}</span>
        )}
        {product && <p className="text-sm text-muted-foreground">{formatPeso(product.priceCentavos)} each</p>}
        {problem && <p className="text-sm text-destructive">{problem}</p>}
      </div>
      <CartQuantity productId={productId} name={name} quantity={quantity} stock={product?.stock ?? 0} />
      <p className="w-28 text-right font-semibold tabular-nums">{product ? formatPeso(product.priceCentavos * quantity) : "–"}</p>
    </li>
  );
}
