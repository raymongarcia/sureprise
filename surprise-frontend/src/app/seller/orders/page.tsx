import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Card } from "@/components/ui/card";
import { formatDate } from "@/lib/dates";
import { formatPeso } from "@/lib/money";
import { FULFILMENT, type VisibleFulfilment } from "@/lib/order-status";
import { cn } from "@/lib/utils";
import { LIST_LIMIT, listSellerOrders } from "@/server/fulfilment";
import { requireShop } from "@/server/session";
import { ShopHeader } from "../shop-header";

export const ensureStatic = "prefetch";
export const metadata: Metadata = { title: "Orders" };

type Props = PageProps<"/seller/orders">;

export default function SellerOrdersPage({ searchParams }: Props) {
  return (
    <div className="page-container max-w-3xl py-10">
      <Suspense fallback={<p role="status">Loading your orders…</p>}>
        <SellerOrders searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function SellerOrders({ searchParams }: Pick<Props, "searchParams">) {
  const shop = await requireShop("/seller/orders");
  const requested = (await searchParams).status;
  const status = typeof requested === "string" && Object.hasOwn(FULFILMENT, requested) ? (requested as VisibleFulfilment) : "to_ship";
  const orders = await listSellerOrders(shop.id, status);
  return (
    <>
      <ShopHeader shop={shop} current="orders" />
      <Card className="px-4 py-2 sm:px-6">
        <nav aria-label="Order status" className="flex gap-4 py-4 text-sm">
          {(Object.entries(FULFILMENT) as [VisibleFulfilment, { seller: string }][]).map(([value, { seller }]) => (
            <Link
              key={value}
              href={`/seller/orders?status=${value}`}
              aria-current={value === status ? "page" : undefined}
              className={cn("hover:underline", value === status && "font-bold")}
            >
              {seller}
            </Link>
          ))}
        </nav>
        {orders.length === 0 ? (
          <p className="border-t py-10 text-center text-muted-foreground">{status === "to_ship" ? "Nothing to ship right now." : "No orders here yet."}</p>
        ) : (
          <ul className="divide-y border-t">
            {orders.map((order) => (
              <li key={order.orderId}>
                <Link href={`/seller/orders/${order.orderId}`} className="flex items-start justify-between gap-4 py-4 hover:bg-accent">
                  <span className="min-w-0">
                    <span className="block font-medium">{order.items}</span>
                    <span className="block text-sm text-muted-foreground">
                      {order.city}, {order.province}
                      {order.paidAt && `. Paid ${formatDate(order.paidAt)}`}
                    </span>
                  </span>
                  <span className="font-semibold tabular-nums">{formatPeso(order.productsCentavos + order.deliveryFeeCentavos)}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
      {orders.length === LIST_LIMIT && (
        <p className="mt-4 text-sm text-muted-foreground">
          {status === "to_ship" ? `Showing the ${LIST_LIMIT} that have waited longest.` : `Showing the latest ${LIST_LIMIT}.`}
        </p>
      )}
    </>
  );
}
