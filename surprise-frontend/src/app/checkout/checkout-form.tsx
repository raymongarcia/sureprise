"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, SelectField } from "@/components/ui/field";
import { areaFor, quoteDelivery, type ShopPart } from "@/lib/delivery";
import { formatPeso } from "@/lib/money";
import { PROVINCES } from "@/lib/provinces";
import { placeOrderAction, type CheckoutState } from "./actions";

type Props = {
  formKey: string;
  shops: (ShopPart & {
    name: string;
    items: { productId: number; name: string; quantity: number; totalCentavos: number }[];
  })[];
};

export function CheckoutForm({ formKey, shops }: Props) {
  const [state, submit, pending] = useActionState<CheckoutState, FormData>(placeOrderAction, {});
  const [province, setProvince] = useState("");
  const quote = province ? quoteDelivery(shops, province) : undefined;
  const notDelivering = shops.filter(({ sellerId }) => quote?.fees.get(sellerId) === null).map(({ name }) => name);
  const productsCentavos = shops.reduce((sum, shop) => sum + shop.productsCentavos, 0);
  const total = quote && notDelivering.length === 0 ? productsCentavos + quote.deliveryCentavos : undefined;
  const field = (name: keyof NonNullable<CheckoutState["values"]>) => ({
    name,
    defaultValue: state.values?.[name],
    error: state.errors?.[name],
  });

  return (
    <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_18rem]">
      <Card className="p-6">
        <h2 className="mb-4 font-bold">Where should we send it?</h2>
        <form action={submit} className="space-y-4">
          <input type="hidden" name="formKey" value={formKey} />
          <input type="hidden" name="expectedTotal" value={total ?? ""} />
          <Field label="Recipient name" autoComplete="name" required maxLength={100} {...field("recipientName")} />
          <Field label="Recipient phone" type="tel" autoComplete="tel" required {...field("recipientPhone")} />
          <Field label="Address" autoComplete="street-address" hint="House number, street and barangay" required maxLength={200} {...field("addressLine")} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="City or municipality" autoComplete="address-level2" required maxLength={100} {...field("city")} />
            <SelectField
              // React empties the form after each submission, so start it again from what the buyer chose.
              key={state.values?.province}
              label="Province"
              autoComplete="address-level1"
              required
              {...field("province")}
              onChange={(event) => setProvince(event.target.value)}
            >
              <option value="">Choose a province</option>
              {PROVINCES.map((name) => (
                <option key={name}>{name}</option>
              ))}
            </SelectField>
          </div>
          <Field label="Gift message (optional)" multiline maxLength={500} {...field("giftMessage")} />
          {notDelivering.length > 0 && (
            <p role="alert" className="text-sm text-destructive">
              {new Intl.ListFormat("en").format(notDelivering)} {notDelivering.length === 1 ? "does" : "do"} not deliver to {province}. Choose another
              address, or remove {notDelivering.length === 1 ? "its" : "their"} products from{" "}
              <Link href="/cart" className="underline">
                your cart
              </Link>
              .
            </p>
          )}
          {state.message && (
            <p role="alert" className="text-sm text-destructive">
              {state.message}{" "}
              {state.reviewCart && (
                <Link href="/cart" className="underline">
                  Go to cart
                </Link>
              )}
            </p>
          )}
          <Button variant="brand" size="lg" className="w-full" disabled={pending || notDelivering.length > 0}>
            {pending ? "Starting payment…" : total === undefined ? "Pay" : `Pay ${formatPeso(total)}`}
          </Button>
          <p className="text-center text-sm text-muted-foreground">You will pay on PayMongo. We hold your items for 30 minutes.</p>
        </form>
      </Card>
      <Card className="h-fit p-6">
        <h2 className="mb-4 font-bold">Your order</h2>
        <div aria-live="polite" className="space-y-5 text-sm">
          {shops.map((shop) => {
            const fee = quote?.fees.get(shop.sellerId);
            const freeOver = province ? shop.delivery[areaFor(province)]?.freeOverCentavos : undefined;
            return (
              <section key={shop.sellerId} className="space-y-2">
                <h3 className="font-medium">{shop.name}</h3>
                <ul className="space-y-2">
                  {shop.items.map((item) => (
                    <li key={item.productId} className="flex justify-between gap-4">
                      <span>
                        {item.quantity} × {item.name}
                      </span>
                      <span className="tabular-nums">{formatPeso(item.totalCentavos)}</span>
                    </li>
                  ))}
                </ul>
                <p className="flex justify-between gap-4 text-muted-foreground">
                  <span>Delivery</span>
                  <span className="text-right tabular-nums">
                    {fee === undefined ? "Choose a province" : fee === null ? "Not available" : fee === 0 ? "Free" : formatPeso(fee)}
                  </span>
                </p>
                {freeOver != null && !!fee && (
                  <p className="text-muted-foreground">Add {formatPeso(freeOver - shop.productsCentavos)} more from this shop for free delivery.</p>
                )}
              </section>
            );
          })}
        </div>
        <div className="mt-4 border-t pt-4">
          <p className="flex justify-between gap-4 text-base font-bold">
            <span>Total</span>
            <span className="tabular-nums">{total === undefined ? "–" : formatPeso(total)}</span>
          </p>
        </div>
      </Card>
    </div>
  );
}
