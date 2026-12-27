import type { orderStatus } from "@/db/schema";

export type OrderStatus = (typeof orderStatus.enumValues)[number];

export const ORDER_STATUS: Record<OrderStatus, { label: string; explanation: string }> = {
  pending: { label: "Waiting for payment", explanation: "We are waiting for PayMongo to confirm your payment. This page updates by itself." },
  paid: { label: "Paid", explanation: "Thank you! We have your payment and your order is confirmed." },
  expired: { label: "Not paid", explanation: "This order was not paid in time, so we released the items. Nothing was charged." },
  needs_attention: { label: "Being checked", explanation: "We received your payment but need to check this order. We will contact you." },
};
