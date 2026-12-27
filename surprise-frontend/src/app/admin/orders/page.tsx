import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { Suspense } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/field";
import { formatDate } from "@/lib/dates";
import { formatPeso } from "@/lib/money";
import { ORDER_STATUS } from "@/lib/order-status";
import { REASON_LABEL } from "@/lib/problem";
import { listNeedsAttention, searchOrders } from "@/server/admin-orders";
import { requireAdmin } from "@/server/session";
import { AdminNav } from "../admin-nav";

export const ensureStatic = "prefetch";
export const metadata: Metadata = { title: "Orders", robots: { index: false } };

type Props = PageProps<"/admin/orders">;

export default function AdminOrdersPage({ searchParams }: Props) {
  return (
    <div className="page-container max-w-4xl py-10">
      <Suspense fallback={<p role="status">Loading orders…</p>}>
        <AdminOrders searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function AdminOrders({ searchParams }: Pick<Props, "searchParams">) {
  await requireAdmin("/admin/orders");
  const { q } = await searchParams;
  const search = typeof q === "string" ? q.trim() : "";
  const [attention, found] = await Promise.all([listNeedsAttention(), searchOrders(search)]);
  const todo = [
    ...attention.problems.map((problem) => ({ orderId: problem.orderId, date: problem.createdAt, title: REASON_LABEL[problem.reason], text: `${problem.shop}: ${problem.message}` })),
    ...attention.payments.map((payment) => ({
      orderId: payment.orderId,
      date: payment.paidAt!,
      title: payment.reason === "late" ? "Paid after the stock was released" : "Paid the wrong amount",
      text: `Received ${formatPeso(payment.paidCentavos ?? 0)} for an order of ${formatPeso(payment.totalCentavos)}`,
    })),
    ...attention.refunds.map((refund) => ({
      orderId: refund.orderId,
      date: refund.createdAt,
      title: refund.status === "manual" ? "Refund to make in PayMongo" : "Refund without an answer from PayMongo",
      text: formatPeso(refund.amountCentavos),
    })),
  ].sort((a, b) => a.date.getTime() - b.date.getTime());
  return (
    <>
      <AdminNav current="orders" />
      <h1 className="text-2xl font-bold">Orders</h1>
      <Card className="mt-6 p-6">
        <h2 className="font-bold">Needs you ({todo.length})</h2>
        {todo.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">Nothing to decide right now.</p>
        ) : (
          <ul className="mt-2 divide-y">
            {todo.map((item) => (
              <li key={`${item.orderId}-${item.title}-${item.date.getTime()}`}>
                <Link href={`/admin/orders/${item.orderId}`} className="flex items-start justify-between gap-4 py-3 text-sm hover:bg-accent">
                  <span className="min-w-0">
                    <span className="block font-medium">{item.title}</span>
                    <span className="line-clamp-2 text-muted-foreground">{item.text}</span>
                  </span>
                  <span className="shrink-0 text-muted-foreground">{formatDate(item.date)}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <Card className="mt-6 p-6">
        <h2 className="font-bold">{search ? "Found orders" : "Latest orders"}</h2>
        <Form action="/admin/orders" role="search" className="mt-4 flex gap-2">
          <Input name="q" type="search" defaultValue={search} aria-label="Order number or email" placeholder="Order number or the buyer's email" />
          <Button variant="outline">Find</Button>
        </Form>
        {found.length === 0 ? (
          <p className="mt-4 text-sm text-muted-foreground">No orders found.</p>
        ) : (
          <ul className="mt-4 divide-y border-t text-sm">
            {found.map((order) => (
              <li key={order.id}>
                <Link href={`/admin/orders/${order.id}`} className="flex flex-wrap justify-between gap-x-6 gap-y-1 py-3 hover:bg-accent">
                  <span>{formatDate(order.createdAt)}</span>
                  <span className="text-muted-foreground">{order.buyer}</span>
                  <span>{ORDER_STATUS[order.status].label}</span>
                  <span className="font-semibold tabular-nums">{formatPeso(order.totalCentavos)}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
