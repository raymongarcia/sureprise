"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { confirmReceived } from "@/server/fulfilment";
import { requireUser } from "@/server/session";

const schema = z.object({ orderId: z.uuid(), sellerId: z.coerce.number().int().positive() });

export async function confirmReceivedAction(form: FormData): Promise<void> {
  const user = await requireUser("/account");
  const { orderId, sellerId } = schema.parse(Object.fromEntries(form));
  await confirmReceived(user.id, orderId, sellerId);
  revalidatePath(`/orders/${orderId}`);
}
