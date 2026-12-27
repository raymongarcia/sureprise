import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { RememberSignedIn } from "@/components/remember-signed-in";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { formatDate } from "@/lib/dates";
import { formatPeso } from "@/lib/money";
import { FULFILMENT, ORDER_STATUS } from "@/lib/order-status";
import { findOrder } from "@/server/orders";
import { requireUser } from "@/server/session";
import { ProblemList, RefundList } from "@/components/problem-list";
import { SimpleForm } from "@/components/simple-form";
import { BUYER_REASONS } from "@/lib/problem";
import { loadSettings } from "@/server/settings";
import { confirmReceivedAction, reportProblemAction } from "./actions";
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
  const { payoutAfterDays } = await loadSettings();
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
      {order.parts.map((part) => (
        <OrderPart key={part.sellerId} orderId={order.id} part={part} payoutAfterDays={payoutAfterDays} />
      ))}
      <RefundList refunds={order.refunds} />
      <p className="flex justify-between gap-4 border-t pt-4 font-bold">
        <span>Total</span>
        <span className="tabular-nums">{formatPeso(order.totalCentavos)}</span>
      </p>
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

type Part = NonNullable<Awaited<ReturnType<typeof findOrder>>>["parts"][number];

function OrderPart({ orderId, part, payoutAfterDays }: { orderId: string; part: Part; payoutAfterDays: number }) {
  const total = part.items.reduce((sum, item) => sum + item.unitPriceCentavos * item.quantity, part.deliveryFeeCentavos);
  const hasOpenProblem = part.problems.some((problem) => !problem.resolvedAt);
  const canReport = part.status !== "unpaid" && part.status !== "cancelled" && !part.paidOut && !hasOpenProblem && part.refundedCentavos < total;
  const reasons = Object.entries(BUYER_REASONS).filter(([reason]) => (part.status === "to_ship" ? ["cancel", "other"].includes(reason) : reason !== "cancel"));
  return (
    <section aria-labelledby={`shop-${part.sellerId}`} className="rounded-md border p-4 text-sm">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <h2 id={`shop-${part.sellerId}`} className="font-bold">
          {part.shop.open ? (
            <Link href={`/shops/${part.shop.slug}`} className="hover:underline">
              {part.shop.name}
            </Link>
          ) : (
            part.shop.name
          )}
        </h2>
        {part.status !== "unpaid" && <p className="font-medium">{FULFILMENT[part.status].buyer}</p>}
      </div>
      <ul className="mt-3 space-y-2">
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
          <span className="tabular-nums">{part.deliveryFeeCentavos === 0 ? "Free" : formatPeso(part.deliveryFeeCentavos)}</span>
        </li>
      </ul>
      {part.shippedAt && (
        <div className="mt-4 border-t pt-4">
          <p>Sent on {formatDate(part.shippedAt)}</p>
          {part.trackingNote && <p className="mt-1 whitespace-pre-line break-words">{part.trackingNote}</p>}
          {part.status === "shipped" && (
            <form action={confirmReceivedAction} className="mt-3">
              <input type="hidden" name="orderId" value={orderId} />
              <input type="hidden" name="sellerId" value={part.sellerId} />
              <Button variant="outline">I received this</Button>
            </form>
          )}
          {part.status === "shipped" && !hasOpenProblem && (
            <p className="mt-3 text-muted-foreground">
              If it does not arrive or something is wrong, report it before {formatDate(new Date(part.shippedAt.getTime() + payoutAfterDays * 86_400_000))}. After that we pay
              the shop.
            </p>
          )}
        </div>
      )}
      <div className="mt-4 space-y-3 empty:hidden">
        <ProblemList problems={part.problems} />
        <RefundList refunds={part.refunds} />
      </div>
      {canReport && (
        <details className="mt-4 border-t pt-4">
          <summary className="cursor-pointer font-medium">{part.status === "to_ship" ? "Cancel or report a problem" : "Report a problem"}</summary>
          <SimpleForm
            className="mt-4"
            action={reportProblemAction}
            hidden={{ orderId, sellerId: part.sellerId }}
            submitLabel="Send to Sureprise"
            fields={[
              { name: "reason", label: "What happened?", type: "select", required: true, options: reasons.map(([value, label]) => ({ value, label })) },
              { name: "message", label: "Tell us more", type: "textarea", required: true, maxLength: 1000, hint: "The shop will see this too." },
            ]}
          />
        </details>
      )}
    </section>
  );
}
