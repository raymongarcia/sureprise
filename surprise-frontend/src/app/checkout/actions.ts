"use server";

import { revalidateTag } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { CART_COOKIE, parseCart } from "@/lib/cart";
import { deliverySchema, type Delivery } from "@/lib/delivery";
import { productTag } from "@/server/catalog";
import { CheckoutError, placeOrder, type PlacedOrder } from "@/server/orders";
import { withinRateLimit } from "@/server/rate-limit";
import { requireUser } from "@/server/session";

export type CheckoutState = {
  message?: string;
  /** True when the buyer has to go back to the cart to fix the problem. */
  reviewCart?: boolean;
  errors?: Partial<Record<keyof Delivery, string>>;
  values?: Partial<Record<keyof Delivery, string>>;
};

const hiddenSchema = z.object({ formKey: z.uuid(), expectedTotal: z.coerce.number().int().positive() });

export async function placeOrderAction(_previous: CheckoutState, form: FormData): Promise<CheckoutState> {
  const user = await requireUser("/checkout");
  const values = Object.fromEntries([...form].filter((entry): entry is [string, string] => typeof entry[1] === "string"));

  const delivery = deliverySchema.safeParse(values);
  if (!delivery.success) {
    const fields = z.flattenError(delivery.error).fieldErrors;
    const errors = Object.fromEntries(Object.entries(fields).map(([name, messages]) => [name, messages?.[0]]));
    return { message: "Please check the highlighted fields.", errors, values };
  }
  const hidden = hiddenSchema.safeParse(values);
  if (!hidden.success) return { message: "This form is out of date. Reload the page and try again.", values };
  if (!(await withinRateLimit(`checkout:${user.id}`, 10, 600))) {
    return { message: "Too many attempts. Please wait a few minutes and try again.", values };
  }

  let order: PlacedOrder;
  try {
    order = await placeOrder({
      userId: user.id,
      lines: parseCart((await cookies()).get(CART_COOKIE)?.value),
      delivery: delivery.data,
      formKey: hidden.data.formKey,
      expectedTotalCentavos: hidden.data.expectedTotal,
    });
  } catch (error) {
    if (!(error instanceof CheckoutError)) throw error;
    return { message: error.message, reviewCart: ["empty", "unavailable", "no-delivery", "price-changed"].includes(error.problem), values };
  }
  // Public pages normally refresh every five minutes. Selling the last one should show sooner.
  for (const slug of order.soldOutSlugs) revalidateTag(productTag(slug), "max");
  redirect(order.nextUrl);
}
