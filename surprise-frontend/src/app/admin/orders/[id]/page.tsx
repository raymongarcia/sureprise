import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { ProblemList, RefundList } from "@/components/problem-list";
import { SimpleForm } from "@/components/simple-form";
import { Card } from "@/components/ui/card";
import { formatDate } from "@/lib/dates";
import { toPercentInput } from "@/lib/form";
import { formatPeso } from "@/lib/money";
import { FULFILMENT, ORDER_STATUS } from "@/lib/order-status";
import { toPesoInput } from "@/lib/product";
import { findOrderForAdmin } from "@/server/admin-orders";
import { REFUND_BY_HAND, REFUND_DAYS } from "@/server/paymongo";
import { requireAdmin } from "@/server/session";
import { acceptLateAction, closeProblemAction, recordRefundAction, refundOrderAction, refundPartAction, retryRefundAction } from "../actions";

export const ensureStatic = "prefetch";
export const metadata: Metadata = { title: "Order", robots: { index: false } };

type Props = PageProps<"/admin/orders/[id]">;
type AdminOrder = NonNullable<Awaited<ReturnType<typeof findOrderForAdmin>>>;

export default function AdminOrderPage({ params }: Props) {
  return (
    <div className="page-container max-w-3xl py-10">
      <Link href="/admin/orders" className="text-sm underline">
        All orders
      </Link>
      <Suspense fallback={<p role="status">Loading the order…</p>}>
        <OrderDetails params={params} />
      </Suspense>
    </div>
  );
}

async function OrderDetails({ params }: Pick<Props, "params">) {
  await requireAdmin("/admin/orders");
  const { id } = await params;
  const order = z.uuid().safeParse(id).success ? await findOrderForAdmin(id) : null;
  if (!order) notFound();
  const refundDays = REFUND_DAYS[order.paymentMethod ?? ""];
  const rows: [string, string][] = [
    ["Buyer", `${order.buyer.name}, ${order.buyer.email}`],
    ["Sent to", `${order.recipientName}, ${order.recipientPhone}\n${order.addressLine}, ${order.city}, ${order.province}`],
    ["Total", formatPeso(order.totalCentavos)],
    ...(order.paidAt ? ([["Received", `${formatPeso(order.paidCentavos ?? 0)} on ${formatDate(order.paidAt)}, ${order.paymentMethod ?? "unknown method"}, ${order.paymentId}`]] satisfies [string, string][]) : []),
    ...(order.paidAt && refundDays
      ? ([["Refunds", `PayMongo accepts them until ${formatDate(new Date(order.paidAt.getTime() + refundDays * 86_400_000))}`]] satisfies [string, string][])
      : []),
  ];
  return (
    <div className="mt-4 space-y-6">
      <h1 className="text-2xl font-bold">{ORDER_STATUS[order.status].label}</h1>
      <Card className="p-6">
        <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-[8rem_minmax(0,1fr)]">
          {rows.map(([label, value]) => (
            <div key={label} className="contents">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="whitespace-pre-line break-words">{value}</dd>
            </div>
          ))}
        </dl>
      </Card>
      {order.status === "needs_attention" && <PaymentDecision order={order} />}
      {order.refunds.filter((refund) => refund.sellerId === null).length > 0 && (
        <Card className="p-6">
          <PartRefunds orderId={order.id} refunds={order.refunds.filter((refund) => refund.sellerId === null)} />
        </Card>
      )}
      {order.parts.map((part) => (
        <Part key={part.shop.id} order={order} part={part} />
      ))}
    </div>
  );
}

function PaymentDecision({ order }: { order: AdminOrder }) {
  const late = order.attentionReason === "late" && order.paidCentavos === order.totalCentavos;
  return (
    <Card className="space-y-6 p-6">
      <p className="text-sm">
        {late
          ? "The buyer paid after we had released the items. Accept the order if they are still in stock, or give the money back."
          : `We received ${formatPeso(order.paidCentavos ?? 0)} for an order of ${formatPeso(order.totalCentavos)}. Give the money back and ask the buyer to order again.`}
      </p>
      {late && <SimpleForm action={acceptLateAction} hidden={{ orderId: order.id }} submitLabel="Accept the order" variant="brand" />}
      <SimpleForm
        action={refundOrderAction}
        hidden={{ orderId: order.id, refundId: crypto.randomUUID() }}
        submitLabel={`Refund ${formatPeso(order.paidCentavos ?? 0)}`}
        confirm="Give the whole payment back? This cannot be undone."
        fields={[{ name: "message", label: "Message to the buyer", type: "textarea", required: true, maxLength: 1000 }]}
      />
    </Card>
  );
}

function Part({ order, part }: { order: AdminOrder; part: AdminOrder["parts"][number] }) {
  const productsLeft = part.productsCentavos - part.refundedProductsCentavos;
  const deliveryLeft = part.deliveryFeeCentavos - part.refundedDeliveryCentavos;
  const key = { orderId: order.id, sellerId: part.shop.id };
  const hasOpenProblem = part.problems.some((problem) => !problem.resolvedAt);
  return (
    <section aria-labelledby={`part-${part.shop.id}`}>
      <Card className="space-y-4 p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4">
          <h2 id={`part-${part.shop.id}`} className="font-bold">
            <Link href={`/admin/sellers/${part.shop.id}`} className="hover:underline">
              {part.shop.name}
            </Link>
          </h2>
          <p className="text-sm font-medium">
            {part.status === "unpaid" ? "Not paid" : FULFILMENT[part.status].seller}
            {part.shippedAt && ` (${formatDate(part.shippedAt)})`}
          </p>
        </div>
        <ul className="space-y-2 text-sm">
          {part.items.map((item) => (
            <li key={item.productId} className="flex justify-between gap-4">
              <span>
                {item.quantity} × {item.name}
              </span>
              <span className="tabular-nums">{formatPeso(item.unitPriceCentavos * item.quantity)}</span>
            </li>
          ))}
          <li className="flex justify-between gap-4 text-muted-foreground">
            <span>Delivery</span>
            <span className="tabular-nums">{formatPeso(part.deliveryFeeCentavos)}</span>
          </li>
          <li className="flex justify-between gap-4 border-t pt-2">
            <span>
              Seller earns, after {toPercentInput(part.commissionBps)}% commission
              {part.paidOutCentavos !== 0 && " (in a payout)"}
            </span>
            <span className="font-medium tabular-nums">{formatPeso(part.earnedCentavos)}</span>
          </li>
        </ul>
        {part.trackingNote && <p className="whitespace-pre-line break-words text-sm">{part.trackingNote}</p>}
        <ProblemList problems={part.problems} />
        <PartRefunds orderId={order.id} refunds={part.refunds} />
        {hasOpenProblem && (
          <SimpleForm
            action={closeProblemAction}
            hidden={key}
            submitLabel="Close without a refund"
            className="border-t pt-4"
            fields={[{ name: "message", label: "Your decision", type: "textarea", required: true, maxLength: 1000, hint: "The buyer and the shop will see this." }]}
          />
        )}
        {order.status === "paid" && productsLeft + deliveryLeft > 0 && (
          <details className="border-t pt-4" open={hasOpenProblem}>
            <summary className="cursor-pointer text-sm font-medium">Refund the buyer</summary>
            {REFUND_BY_HAND.includes(order.paymentMethod ?? "") && (
              <p className="mt-3 text-sm">
                This was paid with QR Ph. Save the refund here, then make it in PayMongo&apos;s dashboard and send the buyer the link it gives you. They have three days to open it.
              </p>
            )}
            {part.paidOutCentavos !== 0 && <p className="mt-3 text-sm">The shop was already paid. This refund is taken off their next payout.</p>}
            <SimpleForm
              className="mt-4"
              action={refundPartAction}
              hidden={{ ...key, refundId: crypto.randomUUID() }}
              submitLabel="Refund"
              confirm="Send this refund? It cannot be undone."
              fields={[
                { name: "products", label: "Products, in pesos", inputMode: "decimal", defaultValue: toPesoInput(productsLeft), hint: `Up to ${formatPeso(productsLeft)}` },
                { name: "delivery", label: "Delivery, in pesos", inputMode: "decimal", defaultValue: toPesoInput(deliveryLeft), hint: `Up to ${formatPeso(deliveryLeft)}` },
                { name: "message", label: "Message", type: "textarea", required: true, maxLength: 1000, hint: "The buyer and the shop will see this." },
                ...(part.status === "to_ship" ? [{ name: "restock", label: "Put the items back in stock if everything is refunded", type: "checkbox" as const, defaultValue: "on" }] : []),
              ]}
            />
          </details>
        )}
      </Card>
    </section>
  );
}

function PartRefunds({ orderId, refunds }: { orderId: string; refunds: AdminOrder["refunds"] }) {
  const open = refunds.filter((refund) => refund.status === "sending" || refund.status === "manual");
  return (
    <>
      <RefundList refunds={refunds} />
      {open.map((refund) => {
        const key = { orderId, refundId: refund.id };
        return (
          <div key={refund.id} className="space-y-3 rounded-md bg-amber-50 p-4 text-sm text-amber-950">
            <p>
              {refund.status === "manual"
                ? `Make this refund of ${formatPeso(refund.productsCentavos + refund.deliveryCentavos)} in PayMongo's dashboard. Record it here once the buyer has the money.`
                : `PayMongo did not answer about ${formatPeso(refund.productsCentavos + refund.deliveryCentavos)}. Trying again is safe for 24 hours. After that, look for "Sureprise refund ${refund.id}" in PayMongo and record what you see.`}
            </p>
            <div className="flex flex-wrap gap-3">
              {refund.status === "sending" && <SimpleForm action={retryRefundAction} hidden={key} submitLabel="Try again" />}
              <SimpleForm action={recordRefundAction} hidden={{ ...key, outcome: "succeeded" }} submitLabel="The buyer has the money" confirm="Did you check this in PayMongo?" />
              <SimpleForm action={recordRefundAction} hidden={{ ...key, outcome: "failed" }} submitLabel="It was not refunded" confirm="Did you check this in PayMongo?" />
            </div>
          </div>
        );
      })}
    </>
  );
}
