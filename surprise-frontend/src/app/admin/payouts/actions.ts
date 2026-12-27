"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import type { FormState } from "@/components/simple-form";
import { textLine } from "@/lib/fields";
import { env } from "@/lib/env";
import { textValues } from "@/lib/form";
import { formatPeso } from "@/lib/money";
import { tryEmail } from "@/server/email";
import { cancelPayout, markPayoutSent, preparePayouts } from "@/server/payouts";
import { requireAdmin } from "@/server/session";

const payoutId = z.coerce.number().int().positive();
const CHANGED = "This payout changed since you opened the page. Reload it and check again.";

export async function preparePayoutsAction(): Promise<FormState> {
  await requireAdmin("/admin/payouts");
  const prepared = await preparePayouts();
  revalidatePath("/admin/payouts");
  return prepared > 0 ? { done: `Prepared ${prepared}. Send the money, then record each one above.` } : { message: "There was nothing to prepare." };
}

export async function cancelPayoutAction(_previous: FormState, form: FormData): Promise<FormState> {
  await requireAdmin("/admin/payouts");
  if (!(await cancelPayout(payoutId.parse(form.get("payoutId"))))) return { message: CHANGED };
  revalidatePath("/admin/payouts");
  return {};
}

export async function markSentAction(_previous: FormState, form: FormData): Promise<FormState> {
  const admin = await requireAdmin("/admin/payouts");
  const values = textValues(form);
  const parsed = z.object({ payoutId, reference: textLine("The reference number", 100) }).safeParse(values);
  if (!parsed.success) return { errors: { reference: parsed.error.issues[0]!.message }, values };
  const { reference } = parsed.data;
  const sent = await markPayoutSent(parsed.data.payoutId, admin.id, reference);
  if (!sent) return { message: CHANGED };
  const { owner, amountCentavos } = sent;
  if (owner) {
    const text = `Hi ${owner.name},\n\nWe sent you ${formatPeso(amountCentavos)} for ${owner.shop}. Reference: ${reference}\n\nSee your payouts: ${env().APP_URL}/seller/payouts`;
    after(() => tryEmail({ to: owner.email, subject: `Your payout of ${formatPeso(amountCentavos)}`, text }));
  }
  revalidatePath("/admin/payouts");
  return {};
}
