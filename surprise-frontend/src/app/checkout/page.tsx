import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { RememberSignedIn } from "@/components/remember-signed-in";
import { Card } from "@/components/ui/card";
import { formatPeso } from "@/lib/money";
import { loadCart } from "@/server/cart";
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
  const { items, totalCentavos, ready } = await loadCart();
  if (!ready) redirect("/cart");
  return (
    <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_18rem]">
      <RememberSignedIn />
      <Card className="p-6">
        <h2 className="mb-4 font-bold">Where should we send it?</h2>
        <CheckoutForm formKey={crypto.randomUUID()} totalCentavos={totalCentavos} totalLabel={formatPeso(totalCentavos)} />
      </Card>
      <Card className="h-fit p-6">
        <h2 className="mb-4 font-bold">Your order</h2>
        <ul className="space-y-2 text-sm">
          {items.map(({ productId, quantity, product }) => (
            <li key={productId} className="flex justify-between gap-4">
              <span>
                {quantity} × {product?.name}
              </span>
              <span className="tabular-nums">{formatPeso((product?.priceCentavos ?? 0) * quantity)}</span>
            </li>
          ))}
        </ul>
        <p className="mt-4 flex justify-between border-t pt-4 font-bold">
          <span>Total</span>
          <span className="tabular-nums">{formatPeso(totalCentavos)}</span>
        </p>
      </Card>
    </div>
  );
}
