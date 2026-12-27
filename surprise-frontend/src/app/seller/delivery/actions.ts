"use server";

import { updateTag } from "next/cache";
import { parseDeliveryForm } from "@/lib/delivery";
import { deliveryTag } from "@/server/catalog";
import { saveDeliveryFees } from "@/server/delivery";
import { requireShop } from "@/server/session";

export type DeliveryState = { errors?: Record<string, string>; values?: Record<string, string>; saved?: boolean };

export async function saveDeliveryAction(_previous: DeliveryState, form: FormData): Promise<DeliveryState> {
  const shop = await requireShop("/seller/delivery");
  const values = Object.fromEntries([...form].filter((entry): entry is [string, string] => typeof entry[1] === "string"));
  const { fees, errors } = parseDeliveryForm(values);
  if (Object.keys(errors).length > 0) return { errors, values };
  await saveDeliveryFees(shop.id, fees);
  updateTag(deliveryTag(shop.id));
  return { saved: true };
}
