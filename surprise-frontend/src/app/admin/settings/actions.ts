"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { FormState } from "@/components/simple-form";
import { CHECK_FIELDS, fieldErrors, percentage, textValues } from "@/lib/form";
import { requireAdmin } from "@/server/session";
import { saveSettings } from "@/server/settings";

const schema = z.object({
  commission: percentage(50),
  days: z.string().regex(/^([1-9]|[1-5]\d|60)$/, "Enter a number of days from 1 to 60").transform(Number),
  withholding: percentage(20),
});

export async function saveSettingsAction(_previous: FormState, form: FormData): Promise<FormState> {
  await requireAdmin("/admin/settings");
  const values = textValues(form);
  const parsed = schema.safeParse(values);
  if (!parsed.success) return { message: CHECK_FIELDS, errors: fieldErrors(parsed.error), values };
  const { commission, days, withholding } = parsed.data;
  await saveSettings({ commissionBps: commission, payoutAfterDays: days, withholdingBps: withholding });
  revalidatePath("/admin/settings");
  return { done: "Saved." };
}
