import { after } from "next/server";
import { emailNewOrders } from "@/server/fulfilment";
import { settleOrder } from "@/server/orders";
import { isRefundEvent, isValidSignature, readPaidEvent } from "@/server/paymongo";
import { checkPendingRefunds } from "@/server/refunds";

export async function POST(request: Request) {
  const body = await request.text();
  // The signed timestamp is not checked for age: settling twice has no effect, so a replayed event is
  // harmless, while rejecting a late retry would lose a real payment.
  if (!isValidSignature(body, request.headers.get("paymongo-signature"))) {
    return Response.json({ error: "Invalid signature" }, { status: 401 });
  }
  // Anything thrown from here becomes a 500, which makes PayMongo retry.
  if (isRefundEvent(body)) {
    after(() => checkPendingRefunds());
    return Response.json({ result: "checking" });
  }
  const event = readPaidEvent(body);
  if (!event) return Response.json({ result: "ignored" });
  const { session, payment } = event;
  const result = await settleOrder(session.id, session.attributes.reference_number, payment);
  if (result === "paid") after(() => emailNewOrders());
  if (result === "unknown-order") console.error("Payment received for an unknown order. Session:", session.id);
  return Response.json({ result });
}
