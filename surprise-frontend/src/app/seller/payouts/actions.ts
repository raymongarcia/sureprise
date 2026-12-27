"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import type { FormState } from "@/components/simple-form";
import { textLine } from "@/lib/fields";
import { CHECK_FIELDS, fieldErrors, textValues } from "@/lib/form";
import { tryEmail } from "@/server/email";
import { savePayoutAccount } from "@/server/payouts";
import { requireShop, requireUser } from "@/server/session";

const schema = z.object({
  provider: textLine("GCash, Maya or bank", 60),
  accountName: textLine("Account name", 100),
  accountNumber: z.string().trim().regex(/^[\d -]{6,30}$/, "Enter the account number, using only digits"),
});

export async function savePayoutAccountAction(_previous: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser("/seller/payouts");
  const shop = await requireShop("/seller/payouts");
  const values = textValues(form);
  const parsed = schema.safeParse(values);
  if (!parsed.success) return { message: CHECK_FIELDS, errors: fieldErrors(parsed.error), values };
  await savePayoutAccount(shop.id, parsed.data);
  // Changing where the money goes is the first thing a thief would do, so the owner always hears about it.
  const text = `Hi ${user.name},\n\nThe account that ${shop.name} is paid to was changed to ${parsed.data.provider}, ending in ${parsed.data.accountNumber.slice(-4)}.\n\nIf this was not you, change your password and call Sureprise right away.`;
  after(() => tryEmail({ to: user.email, subject: `The payout account of ${shop.name} was changed`, text }));
  revalidatePath("/seller/payouts");
  return { done: "Saved. Your next payout goes to this account." };
}
