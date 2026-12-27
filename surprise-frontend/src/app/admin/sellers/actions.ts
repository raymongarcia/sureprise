"use server";

import { revalidatePath, updateTag } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import type { FormState } from "@/components/simple-form";
import { env } from "@/lib/env";
import { percentage, textValues } from "@/lib/form";
import { sendEmail } from "@/server/email";
import { DECISIONS, decideSeller, saveCommission, type Decision } from "@/server/sellers";
import { requireAdmin } from "@/server/session";

export type DecisionState = { message?: string };

const schema = z
  .object({
    sellerId: z.coerce.number().int().positive(),
    revision: z.coerce.number().int().positive(),
    decision: z.enum(Object.keys(DECISIONS) as [Decision, ...Decision[]]),
    reason: z.string().trim().max(1000).default(""),
  })
  .refine(({ decision, reason }) => reason || decision === "approve" || decision === "restore", { message: "Write a reason. The seller will see it." });

function describe(decision: Decision, shop: string, slug: string, reason: string) {
  const base = env().APP_URL;
  const shopLink = `${base}/shops/${slug}`;
  return {
    approve: { subject: `${shop} is approved`, text: `Your shop is now open on Sureprise:\n${shopLink}\n\nAdd your first product and set your delivery fees here:\n${base}/seller` },
    reject: { subject: `About your application for ${shop}`, text: `We could not approve your shop yet.\n\n${reason}\n\nCorrect your application and send it again here:\n${base}/seller` },
    suspend: { subject: `${shop} is suspended`, text: `Buyers can no longer see your shop or products.\n\n${reason}` },
    restore: { subject: `${shop} is open again`, text: `Buyers can see your shop and products again:\n${shopLink}` },
  }[decision];
}

export async function decideAction(_previous: DecisionState, form: FormData): Promise<DecisionState> {
  const admin = await requireAdmin("/admin/sellers");
  const parsed = schema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { message: parsed.error.issues[0]?.message ?? "Please try again." };
  const { sellerId, revision, decision, reason } = parsed.data;

  const seller = await decideSeller({ sellerId, revision, adminId: admin.id, decision, reason: reason || null });
  if (!seller) return { message: "This seller changed since you opened the page. Reload it and check again." };

  // Shops open or disappear at once, not at the next five-minute refresh.
  updateTag("catalog");
  const { owner } = seller;
  if (owner) {
    const { subject, text } = describe(decision, seller.name, seller.slug, reason);
    after(() =>
      sendEmail({ to: owner.email, subject, text: `Hi ${owner.name},\n\n${text}` }).catch((error) => console.error("Could not email seller", sellerId, error)),
    );
  }
  return {};
}

export async function saveCommissionAction(_previous: FormState, form: FormData): Promise<FormState> {
  await requireAdmin("/admin/sellers");
  const values = textValues(form);
  const sellerId = z.coerce.number().int().positive().parse(values.sellerId);
  const rate = values.commission?.trim() ? percentage(50).safeParse(values.commission) : { success: true as const, data: null };
  if (!rate.success) return { errors: { commission: rate.error.issues[0]!.message }, values };
  await saveCommission(sellerId, rate.data);
  revalidatePath(`/admin/sellers/${sellerId}`);
  return { done: "Saved. New orders use this rate." };
}
