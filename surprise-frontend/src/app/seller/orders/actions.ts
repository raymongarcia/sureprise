"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { env } from "@/lib/env";
import { sendEmail } from "@/server/email";
import { shipOrder } from "@/server/fulfilment";
import { requireShop } from "@/server/session";

export type ShipState = { message?: string; saved?: boolean };

const schema = z.object({
  orderId: z.uuid(),
  trackingNote: z.string().trim().max(500, "Keep the note under 500 characters"),
});

export async function shipAction(_previous: ShipState, form: FormData): Promise<ShipState> {
  const shop = await requireShop("/seller/orders");
  const parsed = schema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { message: parsed.error.issues[0]?.message ?? "Please try again." };
  const { orderId, trackingNote } = parsed.data;

  const shipped = await shipOrder(shop.id, orderId, trackingNote || null);
  if (!shipped) return { message: "This order can no longer be changed. Reload the page to see where it stands." };
  const { buyer } = shipped;
  if (buyer) {
    const text = `Hi ${buyer.name},\n\n${shop.name} has sent your order.${trackingNote ? `\n\n${trackingNote}` : ""}\n\nSee your order, and tell us when it arrives:\n${env().APP_URL}/orders/${orderId}`;
    after(() =>
      sendEmail({ to: buyer.email, subject: `${shop.name} has sent your order`, text }).catch((error) => console.error("Could not email the buyer of", orderId, error)),
    );
  }
  revalidatePath(`/seller/orders/${orderId}`);
  return { saved: true };
}
