"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import type { FormState } from "@/components/simple-form";
import { env } from "@/lib/env";
import { textValues } from "@/lib/form";
import { problemMessage } from "@/lib/problem";
import { tryEmail } from "@/server/email";
import { shipOrder } from "@/server/fulfilment";
import { reportCannotShip } from "@/server/problems";
import { listAdminEmails } from "@/server/sellers";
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
    after(() => tryEmail({ to: buyer.email, subject: `${shop.name} has sent your order`, text }));
  }
  revalidatePath(`/seller/orders/${orderId}`);
  return { saved: true };
}

export async function cannotShipAction(_previous: FormState, form: FormData): Promise<FormState> {
  const shop = await requireShop("/seller/orders");
  const values = textValues(form);
  const parsed = z.object({ orderId: z.uuid(), message: problemMessage }).safeParse(values);
  if (!parsed.success) return { message: parsed.error.issues[0]?.message, values };
  const { orderId, message } = parsed.data;
  const result = await reportCannotShip(shop.id, orderId, message);
  if (result === "too-late") return { message: "This order can no longer be cancelled. Reload the page to see where it stands.", values };
  if (result === "reported") {
    after(async () => {
      const text = `${shop.name} cannot send an order:\n${message}\n\nRefund the buyer here: ${env().APP_URL}/admin/orders/${orderId}`;
      await Promise.all((await listAdminEmails()).map((to) => tryEmail({ to, subject: `${shop.name} cannot send an order`, text })));
    });
  }
  revalidatePath(`/seller/orders/${orderId}`);
  return {};
}
