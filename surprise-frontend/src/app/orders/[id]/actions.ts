"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import type { FormState } from "@/components/simple-form";
import { env } from "@/lib/env";
import { CHECK_FIELDS, fieldErrors, textValues } from "@/lib/form";
import { buyerProblemSchema, REASON_LABEL } from "@/lib/problem";
import { findPartContacts } from "@/server/admin-orders";
import { tryEmail } from "@/server/email";
import { confirmReceived } from "@/server/fulfilment";
import { reportProblem } from "@/server/problems";
import { withinRateLimit } from "@/server/rate-limit";
import { listAdminEmails } from "@/server/sellers";
import { requireUser } from "@/server/session";

const schema = z.object({ orderId: z.uuid(), sellerId: z.coerce.number().int().positive() });

export async function confirmReceivedAction(form: FormData): Promise<void> {
  const user = await requireUser("/account");
  const { orderId, sellerId } = schema.parse(Object.fromEntries(form));
  await confirmReceived(user.id, orderId, sellerId);
  revalidatePath(`/orders/${orderId}`);
}

export async function reportProblemAction(_previous: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser("/account");
  const values = textValues(form);
  const parsed = buyerProblemSchema.safeParse(values);
  if (!parsed.success) return { message: CHECK_FIELDS, errors: fieldErrors(parsed.error), values };
  if (!(await withinRateLimit(`problem:${user.id}`, 20, 3600))) return { message: "Too many reports. Please wait an hour and try again.", values };

  const { orderId, sellerId, reason, message } = parsed.data;
  const result = await reportProblem({ userId: user.id, ...parsed.data });
  if (result === "too-late") return { message: "This can no longer be reported here. Please call Sureprise.", values };
  if (result === "reported") {
    after(async () => {
      const contacts = await findPartContacts(orderId, sellerId);
      if (!contacts) return;
      const { shop, seller } = contacts;
      const news = `${REASON_LABEL[reason]}:\n${message}`;
      const mails = (await listAdminEmails()).map((to) => ({ to, subject: `Problem with an order from ${shop}`, text: `${news}\n\nDecide here: ${env().APP_URL}/admin/orders/${orderId}` }));
      if (seller.email) {
        const text = `Hi ${seller.name},\n\nA buyer reported a problem with an order from ${shop}.\n\n${news}\n\nSureprise is looking into it. You are not paid for this order until it is solved.\n${env().APP_URL}/seller/orders/${orderId}`;
        mails.push({ to: seller.email, subject: `Problem with an order from ${shop}`, text });
      }
      await Promise.all(mails.map(tryEmail));
    });
  }
  revalidatePath(`/orders/${orderId}`);
  return {};
}
