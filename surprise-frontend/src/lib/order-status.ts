import type { fulfilmentStatus, orderStatus } from "@/db/schema";

export type OrderStatus = (typeof orderStatus.enumValues)[number];

export const ORDER_STATUS: Record<OrderStatus, { label: string; explanation: string }> = {
  pending: { label: "Waiting for payment", explanation: "We are waiting for PayMongo to confirm your payment. This page updates by itself." },
  paid: { label: "Paid", explanation: "Thank you! We have your payment and your order is confirmed." },
  expired: { label: "Not paid", explanation: "This order was not paid in time, so we released the items. Nothing was charged." },
  refunded: { label: "Refunded", explanation: "We gave your payment back. It can take a while to arrive, depending on how you paid." },
  needs_attention: { label: "Being checked", explanation: "We received your payment but need to check this order. We will contact you." },
};

/** A seller's part of a paid order. "unpaid" parts are never shown to anyone. */
export type VisibleFulfilment = Exclude<(typeof fulfilmentStatus.enumValues)[number], "unpaid">;

export const FULFILMENT: Record<VisibleFulfilment, { seller: string; buyer: string }> = {
  to_ship: { seller: "To ship", buyer: "The shop is preparing this" },
  shipped: { seller: "Shipped", buyer: "On its way" },
  received: { seller: "Received", buyer: "You received this" },
  cancelled: { seller: "Cancelled", buyer: "Cancelled and refunded" },
};
