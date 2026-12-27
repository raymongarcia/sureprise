"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import type { FormState } from "@/components/simple-form";
import { db } from "@/db";
import { env } from "@/lib/env";
import { CHECK_FIELDS, fieldErrors, pesos, textValues } from "@/lib/form";
import { formatPeso } from "@/lib/money";
import { findPartContacts } from "@/server/admin-orders";
import { tryEmail } from "@/server/email";
import { emailNewOrders } from "@/server/fulfilment";
import { acceptLateOrder } from "@/server/orders";
import { resolveProblem } from "@/server/problems";
import { recordRefundOutcome, RefundError, refundPart, refundWholeOrder, retryRefund, type RefundOutcome } from "@/server/refunds";
import { requireAdmin } from "@/server/session";

const message = z.string().trim().min(1, "Write a message").max(1000, "Keep it under 1,000 characters");
const part = { orderId: z.uuid(), sellerId: z.coerce.number().int().positive() };

const OUTCOME: Record<RefundOutcome, FormState> = {
  accepted: { done: "PayMongo accepted the refund. The buyer has been told." },
  "by-hand": { done: "Saved. Now make this refund in PayMongo's dashboard, then record it below." },
  unknown: { message: "PayMongo did not answer, so we do not know if this refund was made. Do not make a new one. Use Try again below." },
  failed: { message: "PayMongo refused this refund. Check that your balance there covers it and that the payment is not too old." },
};

const refusal = (error: unknown): FormState => {
  if (!(error instanceof RefundError)) throw error;
  return { message: error.problem === "too-much" ? "That is more than is left to refund." : "This order cannot be refunded. Reload the page to see where it stands." };
};

/** Tells the buyer and the seller what was decided. */
function tellBoth(orderId: string, sellerId: number, decision: string, refundCentavos: number) {
  after(async () => {
    const contacts = await findPartContacts(orderId, sellerId);
    if (!contacts) return;
    const { shop, buyer, seller } = contacts;
    const refund = refundCentavos > 0 ? `${formatPeso(refundCentavos)} is being refunded to the buyer.\n\n` : "";
    const subject = `About your order from ${shop}`;
    await tryEmail({ to: buyer.email, subject, text: `Hi ${buyer.name},\n\n${refund}${decision}\n\n${env().APP_URL}/orders/${orderId}` });
    if (seller.email) {
      const sellerSubject = `Decision about an order from ${shop}`;
      await tryEmail({ to: seller.email, subject: sellerSubject, text: `Hi ${seller.name},\n\n${refund}${decision}\n\n${env().APP_URL}/seller/orders/${orderId}` });
    }
  });
}

const refundSchema = z
  .object({ ...part, refundId: z.uuid(), products: pesos, delivery: pesos, message, restock: z.literal("on").optional() })
  .refine(({ products, delivery }) => products + delivery > 0, { path: ["products"], message: "Enter an amount to refund" });

export async function refundPartAction(_previous: FormState, form: FormData): Promise<FormState> {
  const admin = await requireAdmin("/admin/orders");
  const values = textValues(form);
  const parsed = refundSchema.safeParse(values);
  if (!parsed.success) return { message: CHECK_FIELDS, errors: fieldErrors(parsed.error), values };
  const { orderId, sellerId, refundId, products, delivery, message, restock } = parsed.data;
  let outcome: RefundOutcome;
  try {
    outcome = await refundPart({
      id: refundId,
      orderId,
      sellerId,
      adminId: admin.id,
      productsCentavos: products,
      deliveryCentavos: delivery,
      message,
      restock: restock === "on",
    });
  } catch (error) {
    return { ...refusal(error), values };
  }
  if (outcome === "accepted" || outcome === "by-hand") tellBoth(orderId, sellerId, message, products + delivery);
  revalidatePath(`/admin/orders/${orderId}`);
  return OUTCOME[outcome];
}

export async function closeProblemAction(_previous: FormState, form: FormData): Promise<FormState> {
  const admin = await requireAdmin("/admin/orders");
  const values = textValues(form);
  const parsed = z.object({ ...part, message }).safeParse(values);
  if (!parsed.success) return { message: CHECK_FIELDS, errors: fieldErrors(parsed.error), values };
  const { orderId, sellerId } = parsed.data;
  if (await resolveProblem(db, orderId, sellerId, admin.id, parsed.data.message)) tellBoth(orderId, sellerId, parsed.data.message, 0);
  revalidatePath(`/admin/orders/${orderId}`);
  return {};
}

export async function refundOrderAction(_previous: FormState, form: FormData): Promise<FormState> {
  const admin = await requireAdmin("/admin/orders");
  const values = textValues(form);
  const parsed = z.object({ orderId: z.uuid(), refundId: z.uuid(), message }).safeParse(values);
  if (!parsed.success) return { message: CHECK_FIELDS, errors: fieldErrors(parsed.error), values };
  const { orderId, refundId } = parsed.data;
  try {
    const outcome = await refundWholeOrder({ id: refundId, orderId, adminId: admin.id, message: parsed.data.message });
    revalidatePath(`/admin/orders/${orderId}`);
    return OUTCOME[outcome];
  } catch (error) {
    return { ...refusal(error), values };
  }
}

export async function acceptLateAction(_previous: FormState, form: FormData): Promise<FormState> {
  await requireAdmin("/admin/orders");
  const orderId = z.uuid().parse(form.get("orderId"));
  if (!(await acceptLateOrder(orderId))) return { message: "Something in this order has sold out since. Refund the buyer instead." };
  after(() => emailNewOrders());
  revalidatePath(`/admin/orders/${orderId}`);
  return {};
}

const unfinished = z.object({ orderId: z.uuid(), refundId: z.uuid() });

export async function retryRefundAction(_previous: FormState, form: FormData): Promise<FormState> {
  await requireAdmin("/admin/orders");
  const { orderId, refundId } = unfinished.parse(textValues(form));
  const outcome = await retryRefund(refundId);
  revalidatePath(`/admin/orders/${orderId}`);
  return OUTCOME[outcome];
}

export async function recordRefundAction(_previous: FormState, form: FormData): Promise<FormState> {
  await requireAdmin("/admin/orders");
  const { orderId, refundId, outcome } = unfinished.extend({ outcome: z.enum(["succeeded", "failed"]) }).parse(textValues(form));
  await recordRefundOutcome(refundId, outcome);
  revalidatePath(`/admin/orders/${orderId}`);
  return {};
}
