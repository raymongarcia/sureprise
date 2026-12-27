import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { Card } from "@/components/ui/card";
import { formatDate } from "@/lib/dates";
import { formatPeso } from "@/lib/money";
import { FULFILMENT } from "@/lib/order-status";
import { findSellerOrder } from "@/server/fulfilment";
import { requireShop } from "@/server/session";
import { ProblemList, RefundList } from "@/components/problem-list";
import { SimpleForm } from "@/components/simple-form";
import { toPercentInput } from "@/lib/form";
import { loadSettings } from "@/server/settings";
import { cannotShipAction } from "../actions";
import { ShipForm } from "./ship-form";

export const ensureStatic = "prefetch";
export const metadata: Metadata = { title: "Order" };

type Props = PageProps<"/seller/orders/[id]">;

export default function SellerOrderPage({ params }: Props) {
  return (
    <div className="page-container max-w-2xl py-10">
      <Link href="/seller/orders" className="text-sm underline">
        Your orders
      </Link>
      <Suspense fallback={<p role="status">Loading the order…</p>}>
        <SellerOrder params={params} />
      </Suspense>
    </div>
  );
}

async function SellerOrder({ params }: Pick<Props, "params">) {
  const { id } = await params;
  const shop = await requireShop("/seller/orders");
  const order = z.uuid().safeParse(id).success ? await findSellerOrder(shop.id, id) : null;
  if (!order) notFound();
  const { payoutAfterDays } = await loadSettings();
  const hasOpenProblem = order.problems.some((problem) => !problem.resolvedAt);
  const commission = order.productsCentavos + order.deliveryFeeCentavos - order.refundedCentavos - order.earnedCentavos;
  const dates = [
    order.paidAt && `Paid ${formatDate(order.paidAt)}`,
    order.shippedAt && `shipped ${formatDate(order.shippedAt)}`,
    order.receivedAt && `received ${formatDate(order.receivedAt)}`,
  ].filter(Boolean);
  return (
    <div className="mt-4 space-y-6">
      <div>
        <h1 className="text-2xl font-bold">{FULFILMENT[order.status].seller}</h1>
        <p className="text-sm text-muted-foreground">{dates.join(", ")}</p>
      </div>
      <Card className="p-6 text-sm">
        <h2 className="text-base font-bold">What to send</h2>
        <ul className="mt-3 space-y-2">
          {order.items.map((item) => (
            <li key={item.productId} className="flex justify-between gap-4">
              <span>
                <strong>{item.quantity}</strong> × {item.name}
              </span>
              <span className="tabular-nums">{formatPeso(item.unitPriceCentavos * item.quantity)}</span>
            </li>
          ))}
          <li className="flex justify-between gap-4 text-muted-foreground">
            <span>Delivery</span>
            <span className="tabular-nums">{order.deliveryFeeCentavos === 0 ? "Free" : formatPeso(order.deliveryFeeCentavos)}</span>
          </li>
        </ul>
        {order.giftMessage && (
          <>
            <h3 className="mt-4 font-medium">Gift message to include</h3>
            <p className="mt-1 whitespace-pre-line break-words italic">“{order.giftMessage}”</p>
          </>
        )}
      </Card>
      <Card className="p-6 text-sm">
        <h2 className="text-base font-bold">Where to send it</h2>
        <address className="mt-3 break-words not-italic">
          {order.recipientName}
          <br />
          {order.recipientPhone}
          <br />
          {order.addressLine}
          <br />
          {order.city}, {order.province}
        </address>
      </Card>
      <ProblemList problems={order.problems} />
      <RefundList refunds={order.refunds} />
      <Card className="p-6 text-sm">
        <h2 className="text-base font-bold">What you earn</h2>
        <dl className="mt-3 grid grid-cols-[1fr_auto] gap-x-4 gap-y-2 tabular-nums">
          <dt>Products and delivery</dt>
          <dd className="text-right">{formatPeso(order.productsCentavos + order.deliveryFeeCentavos)}</dd>
          {order.refundedCentavos > 0 && (
            <>
              <dt>Refunded to the buyer</dt>
              <dd className="text-right">−{formatPeso(order.refundedCentavos)}</dd>
            </>
          )}
          <dt>Commission, {toPercentInput(order.commissionBps)}% of products</dt>
          <dd className="text-right">−{formatPeso(commission)}</dd>
          <dt className="font-bold">You earn</dt>
          <dd className="text-right font-bold">{formatPeso(order.earnedCentavos)}</dd>
        </dl>
        <p className="mt-3 text-muted-foreground">
          {order.status === "cancelled"
            ? "This order was cancelled."
            : order.paidOutCentavos !== 0
              ? "This is included in a payout."
              : hasOpenProblem
                ? "On hold until the problem is solved."
                : `Paid out after the buyer confirms, or ${payoutAfterDays} days after you ship it.`}
        </p>
      </Card>
      {order.status === "cancelled" ? null : order.status === "received" ? (
        order.trackingNote && <p className="whitespace-pre-line break-words text-sm">{order.trackingNote}</p>
      ) : (
        <Card className="p-6">
          <ShipForm orderId={order.orderId} shipped={order.status === "shipped"} trackingNote={order.trackingNote} />
        </Card>
      )}
      {order.status === "to_ship" && !hasOpenProblem && (
        <details className="text-sm">
          <summary className="cursor-pointer font-medium">I cannot send this order</summary>
          <SimpleForm
            className="mt-4"
            action={cannotShipAction}
            hidden={{ orderId: order.orderId }}
            submitLabel="Ask Sureprise to refund the buyer"
            fields={[{ name: "message", label: "Why not?", type: "textarea", required: true, maxLength: 1000, hint: "The buyer will see this." }]}
          />
        </details>
      )}
      <p className="text-xs text-muted-foreground">Order {order.orderId}</p>
    </div>
  );
}
