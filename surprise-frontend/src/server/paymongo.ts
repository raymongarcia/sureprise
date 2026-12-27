import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { env } from "@/lib/env";

const paymentSchema = z.object({
  id: z.string(),
  attributes: z.object({ amount: z.int(), currency: z.string(), status: z.string() }),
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

export type Payment = { id: string; amountCentavos: number; currency: string };

export class PayMongoError extends Error {
  constructor(readonly status: number) {
    super(`PayMongo answered ${status}`);
  }
}

async function request(method: "GET" | "POST", path: string, body?: unknown, idempotencyKey?: string) {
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
  return z.object({ data: sessionSchema }).parse(await response.json()).data;
}

export function createCheckoutSession(order: {
  id: string;
  items: { name: string; unitPriceCentavos: number; quantity: number }[];
  deliveryFeeCentavos: number;
}): Promise<CheckoutSession> {
  const { APP_URL, PAYMONGO_METHODS } = env();
  const lines = [...order.items];
  if (order.deliveryFeeCentavos > 0) lines.push({ name: "Delivery", unitPriceCentavos: order.deliveryFeeCentavos, quantity: 1 });
  const attributes = {
    line_items: lines.map((item) => ({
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
  return request("POST", "checkout_sessions", { data: { attributes } }, order.id);
}

export function findPaidPayment(session: CheckoutSession): Payment | null {
  const paid = session.attributes.payments?.find((payment) => payment.attributes.status === "paid");
  return paid ? { id: paid.id, amountCentavos: paid.attributes.amount, currency: paid.attributes.currency } : null;
}

export type CloseResult = { state: "closed" } | { state: "paid"; payment: Payment } | { state: "open" };

/**
 * Closes a session so it can no longer be paid. PayMongo sessions never expire on their own, so stock
 * may only be released after this returns "closed".
 */
export async function closeCheckoutSession(sessionId: string): Promise<CloseResult> {
  const path = `checkout_sessions/${encodeURIComponent(sessionId)}`;
  try {
    await request("POST", `${path}/expire`);
    return { state: "closed" };
  } catch (error) {
    // 400 means already expired, already paid, or a payment is still processing. Look to find out which.
    if (!(error instanceof PayMongoError) || error.status !== 400) throw error;
  }
  const session = await request("GET", path);
  const payment = findPaidPayment(session);
  if (payment) return { state: "paid", payment };
  return { state: session.attributes.status === "expired" ? "closed" : "open" };
}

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
