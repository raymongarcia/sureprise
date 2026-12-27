import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { RememberSignedIn } from "@/components/remember-signed-in";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { formatPeso } from "@/lib/money";
import { ORDER_STATUS } from "@/lib/order-status";
import { findOrder } from "@/server/orders";
import { requireUser } from "@/server/session";
import { ClearCartOnce, RefreshWhilePending } from "./order-effects";

// Prefetching a link to this page loads only its static shell. Without this, the links in the header and
// footer would run this page's queries for every visitor on every page, and could show outdated content.
export const ensureStatic = "prefetch";

export const metadata: Metadata = { title: "Your order" };

type Props = PageProps<"/orders/[id]">;

export default function OrderPage(props: Props) {
  return (
    <div className="page-container max-w-2xl py-10">
      <Card className="p-6">
        <Suspense fallback={<p role="status">Loading your order…</p>}>
          <Order {...props} />
        </Suspense>
      </Card>
    </div>
  );
}

async function Order({ params, searchParams }: Props) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const user = await requireUser(`/orders/${id}`);
  const order = (await findOrder(user.id, id)) ?? notFound();
  const returnedFromPayment = (await searchParams).placed === "1";
  const status = ORDER_STATUS[order.status];
  return (
    <div className="space-y-6">
      <RememberSignedIn />
      {(returnedFromPayment || order.status === "paid") && <ClearCartOnce orderId={order.id} />}
      {order.status === "pending" && <RefreshWhilePending />}
      <div role="status">
        <h1 className="text-2xl font-bold">{status.label}</h1>
        <p className="mt-2">{status.explanation}</p>
      </div>
      {order.status === "pending" && order.checkoutUrl && (
        <Button variant="outline" asChild>
          <a href={order.checkoutUrl}>{returnedFromPayment ? "Payment did not go through? Try again" : "Pay now"}</a>
        </Button>
      )}
      <ul className="divide-y border-y text-sm">
        {order.items.map((item) => (
          <li key={item.productId} className="flex justify-between gap-4 py-3">
            <span>
              {item.quantity} × {item.name}
            </span>
            <span className="tabular-nums">{formatPeso(item.unitPriceCentavos * item.quantity)}</span>
          </li>
        ))}
        <li className="flex justify-between gap-4 py-3">
          <span>Delivery</span>
          <span className="tabular-nums">{order.deliveryFeeCentavos === 0 ? "Free" : formatPeso(order.deliveryFeeCentavos)}</span>
        </li>
        <li className="flex justify-between gap-4 py-3 text-base font-bold">
          <span>Total</span>
          <span className="tabular-nums">{formatPeso(order.totalCentavos)}</span>
        </li>
      </ul>
      <div className="text-sm">
        <h2 className="font-bold">Delivering to</h2>
        <p className="mt-1">
          {order.recipientName}, {order.addressLine}, {order.city}, {order.province}
        </p>
        {order.giftMessage && <p className="mt-2 whitespace-pre-line italic">“{order.giftMessage}”</p>}
      </div>
      <p className="text-xs text-muted-foreground">Order {order.id}</p>
    </div>
  );
}
