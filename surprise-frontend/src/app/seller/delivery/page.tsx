import type { Metadata } from "next";
import { Suspense } from "react";
import { Card } from "@/components/ui/card";
import { AREAS } from "@/lib/delivery";
import { toPesoInput } from "@/lib/product";
import { hasOwnDeliveryFees, loadDeliveryFees } from "@/server/delivery";
import { requireShop } from "@/server/session";
import { ShopHeader } from "../shop-header";
import { DeliveryForm } from "./delivery-form";

export const ensureStatic = "prefetch";
export const metadata: Metadata = { title: "Delivery" };

export default function SellerDeliveryPage() {
  return (
    <div className="page-container max-w-3xl py-10">
      <Suspense fallback={<p role="status">Loading your delivery fees…</p>}>
        <SellerDelivery />
      </Suspense>
    </div>
  );
}

async function SellerDelivery() {
  const shop = await requireShop("/seller/delivery");
  const [fees, own] = await Promise.all([loadDeliveryFees([shop.id]), hasOwnDeliveryFees(shop.id)]);
  const current: Record<string, string> = {};
  for (const { slug } of AREAS) {
    const area = fees.get(shop.id)![slug];
    if (!area) continue;
    current[`${slug}.delivers`] = "on";
    current[`${slug}.fee`] = toPesoInput(area.feeCentavos);
    if (area.freeOverCentavos !== null) current[`${slug}.freeOver`] = toPesoInput(area.freeOverCentavos);
  }
  return (
    <>
      <ShopHeader shop={shop} current="delivery" />
      <Card className="p-6">
        <h2 className="font-bold">What do you charge for delivery?</h2>
        <p className="mt-1 mb-6 text-sm text-muted-foreground">
          {own ? "Buyers pay this once per order from your shop." : "These are Sureprise's standard fees. Buyers pay them until you save your own."}
        </p>
        <DeliveryForm current={current} />
      </Card>
    </>
  );
}
