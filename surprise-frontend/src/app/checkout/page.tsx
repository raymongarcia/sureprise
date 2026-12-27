import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { RememberSignedIn } from "@/components/remember-signed-in";
import { loadCart } from "@/server/cart";
import { loadDeliveryFees } from "@/server/delivery";
import { requireUser } from "@/server/session";
import { CheckoutForm } from "./checkout-form";

// Prefetching a link to this page loads only its static shell. Without this, the links in the header and
// footer would run this page's queries for every visitor on every page, and could show outdated content.
export const ensureStatic = "prefetch";

export const metadata: Metadata = { title: "Checkout" };

export default function CheckoutPage() {
  return (
    <div className="page-container max-w-4xl py-10">
      <h1 className="mb-6 text-2xl font-bold">Checkout</h1>
      <Suspense fallback={<p role="status">Loading checkout…</p>}>
        <Checkout />
      </Suspense>
    </div>
  );
}

async function Checkout() {
  await requireUser("/checkout");
  const { shops, ready } = await loadCart();
  if (!ready) redirect("/cart");
  const delivery = await loadDeliveryFees(shops.map(({ shop }) => shop.id));
  return (
    <>
      <RememberSignedIn />
      <CheckoutForm
        formKey={crypto.randomUUID()}
        shops={shops.map(({ shop, items, productsCentavos }) => ({
          sellerId: shop.id,
          name: shop.name,
          productsCentavos,
          delivery: delivery.get(shop.id)!,
          items: items.map(({ productId, quantity, product }) => ({
            productId,
            quantity,
            name: product.name,
            totalCentavos: product.priceCentavos * quantity,
          })),
        }))}
      />
    </>
  );
}
