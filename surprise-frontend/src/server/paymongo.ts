import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { env } from "@/lib/env";

const paymentSchema = z.object({
  id: z.string(),
  attributes: z.object({
    amount: z.int(),
    currency: z.string(),
    status: z.string(),
    source: z.object({ type: z.string() }).nullish(),
  }),
});

const sessionSchema = z.object({
  id: z.string(),
  attributes: z.object({
    checkout_url: z.string().optional(),
    status: z.string().optional(),
    reference_number: z.string().nullish(),
    payments: z.array(paymentSchema).nullish(),
  }),
});
export type CheckoutSession = z.infer<typeof sessionSchema>;

export type Payment = { id: string; amountCentavos: number; currency: string; method: string | null };

export class PayMongoError extends Error {
  constructor(readonly status: number) {
    super(`PayMongo answered ${status}`);
  }
}

async function request<T>(schema: z.ZodType<T>, method: "GET" | "POST", path: string, body?: unknown, idempotencyKey?: string): Promise<T> {
  const { PAYMONGO_API_BASE, PAYMONGO_SECRET_KEY } = env();
  if (!PAYMONGO_SECRET_KEY) throw new Error("PAYMONGO_SECRET_KEY is not set");
  const response = await fetch(`${PAYMONGO_API_BASE}/v1/${path}`, {
    method,
    headers: {
      Authorization: `Basic ${Buffer.from(`${PAYMONGO_SECRET_KEY}:`).toString("base64")}`,
      Accept: "application/json",
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(8_000),
  });
  if (!response.ok) throw new PayMongoError(response.status);
  return z.object({ data: schema }).parse(await response.json()).data;
}

export type PaymentLine = { name: string; unitPriceCentavos: number; quantity: number };

export function createCheckoutSession(order: { id: string; lines: PaymentLine[] }): Promise<CheckoutSession> {
  const { APP_URL, PAYMONGO_METHODS } = env();
  const attributes = {
    line_items: order.lines.map((item) => ({
      name: item.name,
      amount: item.unitPriceCentavos,
      currency: "PHP",
      quantity: item.quantity,
    })),
    payment_method_types: PAYMONGO_METHODS,
    reference_number: order.id,
    send_email_receipt: true,
    success_url: `${APP_URL}/orders/${order.id}?placed=1`,
    cancel_url: `${APP_URL}/cart`,
  };
  return request(sessionSchema, "POST", "checkout_sessions", { data: { attributes } }, order.id);
}

export function findPaidPayment(session: CheckoutSession): Payment | null {
  const paid = session.attributes.payments?.find((payment) => payment.attributes.status === "paid");
  if (!paid) return null;
  const { amount, currency, source } = paid.attributes;
  return { id: paid.id, amountCentavos: amount, currency, method: source?.type ?? null };
}

export type CloseResult = { state: "closed" } | { state: "paid"; payment: Payment } | { state: "open" };

/**
 * Closes a session so it can no longer be paid. PayMongo sessions never expire on their own, so stock
 * may only be released after this returns "closed".
 */
export async function closeCheckoutSession(sessionId: string): Promise<CloseResult> {
  const path = `checkout_sessions/${encodeURIComponent(sessionId)}`;
  try {
    await request(sessionSchema, "POST", `${path}/expire`);
    return { state: "closed" };
  } catch (error) {
    // 400 means already expired, already paid, or a payment is still processing. Look to find out which.
    if (!(error instanceof PayMongoError) || error.status !== 400) throw error;
  }
  const session = await request(sessionSchema, "GET", path);
  const payment = findPaidPayment(session);
  if (payment) return { state: "paid", payment };
  return { state: session.attributes.status === "expired" ? "closed" : "open" };
}

const refundSchema = z.object({ id: z.string(), attributes: z.object({ status: z.string() }) });
export type ProviderRefund = { id: string; status: "pending" | "succeeded" | "failed" };

const toRefund = ({ id, attributes }: z.infer<typeof refundSchema>): ProviderRefund => ({
  id,
  // Anything else PayMongo may answer, such as "refunding", means it is still on its way.
  status: attributes.status === "succeeded" || attributes.status === "failed" ? attributes.status : "pending",
});

/** `id` is our own id of the refund. Asking again with the same one does not refund twice. */
export async function createRefund(refund: { id: string; paymentId: string; amountCentavos: number }): Promise<ProviderRefund> {
  const attributes = {
    amount: refund.amountCentavos,
    payment_id: refund.paymentId,
    reason: "requested_by_customer",
    notes: `Sureprise refund ${refund.id}`,
  };
  return toRefund(await request(refundSchema, "POST", "refunds", { data: { attributes } }, refund.id));
}

export async function retrieveRefund(providerId: string): Promise<ProviderRefund> {
  return toRefund(await request(refundSchema, "GET", `refunds/${encodeURIComponent(providerId)}`));
}

/**
 * QR Ph refunds go through a separate process, where the customer has to open a link to receive the money. An admin makes
 * them in PayMongo's dashboard.
 */
export const REFUND_BY_HAND = ["qrph"];

/** Days in which PayMongo accepts a refund, by payment method. */
export const REFUND_DAYS: Record<string, number> = { qrph: 30, card: 60, gcash: 180, paymaya: 365 };

/** Checks the Paymongo-Signature header: "t=<timestamp>,te=<test signature>,li=<live signature>". */
export function isValidSignature(rawBody: string, header: string | null): boolean {
  const { PAYMONGO_WEBHOOK_SECRET, PAYMONGO_SECRET_KEY } = env();
  if (!header || !PAYMONGO_WEBHOOK_SECRET) return false;
  const parts = new Map(header.split(",").map((part) => part.trim().split("=", 2) as [string, string | undefined]));
  // With live keys only the live signature counts, so a test-mode event can never mark a real order paid.
  const signature = parts.get(PAYMONGO_SECRET_KEY?.startsWith("sk_live_") ? "li" : "te");
  const timestamp = parts.get("t");
  if (!signature || !timestamp) return false;
  const expected = createHmac("sha256", PAYMONGO_WEBHOOK_SECRET).update(`${timestamp}.${rawBody}`).digest();
  const received = Buffer.from(signature, "hex");
  return received.length === expected.length && timingSafeEqual(received, expected);
}

const PAID_EVENT = "checkout_session.payment.paid";

// PayMongo documents two envelopes: { data: { type, data: session } } and the older
// { data: { attributes: { type, data: session } } }.
const eventSchema = z.object({
  data: z.object({
    type: z.string().optional(),
    data: z.unknown().optional(),
    attributes: z.object({ type: z.string().optional(), data: z.unknown().optional() }).optional(),
  }),
});

/** True for news about a refund. Its contents are not used: the refund is looked up at PayMongo instead. */
export function isRefundEvent(rawBody: string): boolean {
  const { data } = eventSchema.parse(JSON.parse(rawBody));
  return [data.type, data.attributes?.type].some((type) => type?.startsWith("payment.refund"));
}

/** Returns the paid session, or null for events this shop does not use. Throws if a paid event is malformed. */
export function readPaidEvent(rawBody: string): { session: CheckoutSession; payment: Payment } | null {
  const { data } = eventSchema.parse(JSON.parse(rawBody));
  const event = data.type === PAID_EVENT ? data : data.attributes;
  if (event?.type !== PAID_EVENT) return null;
  const session = sessionSchema.parse(event.data);
  const payment = findPaidPayment(session);
  if (!payment) throw new Error(`Paid event for ${session.id} has no paid payment`);
  return { session, payment };
}
