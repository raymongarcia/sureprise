"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, SelectField } from "@/components/ui/field";
import { deliveryFee, zoneSlugFor, type DeliveryZone } from "@/lib/delivery";
import { formatPeso } from "@/lib/money";
import { PROVINCES } from "@/lib/provinces";
import { placeOrderAction, type CheckoutState } from "./actions";

type Props = {
  formKey: string;
  items: { productId: number; name: string; quantity: number; totalCentavos: number }[];
  productsCentavos: number;
  zones: DeliveryZone[];
};

export function CheckoutForm({ formKey, items, productsCentavos, zones }: Props) {
  const [state, submit, pending] = useActionState<CheckoutState, FormData>(placeOrderAction, {});
  const [province, setProvince] = useState("");
  const zone = province ? zones.find(({ slug }) => slug === zoneSlugFor(province)) : undefined;
  const fee = zone && deliveryFee(zone, productsCentavos);
  const total = fee === undefined ? undefined : productsCentavos + fee;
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
          <Button variant="brand" size="lg" className="w-full" disabled={pending}>
            {pending ? "Starting payment…" : total === undefined ? "Pay" : `Pay ${formatPeso(total)}`}
          </Button>
          <p className="text-center text-sm text-muted-foreground">You will pay on PayMongo. We hold your items for 30 minutes.</p>
        </form>
      </Card>
      <Card className="h-fit p-6">
        <h2 className="mb-4 font-bold">Your order</h2>
        <ul className="space-y-2 text-sm">
          {items.map((item) => (
            <li key={item.productId} className="flex justify-between gap-4">
              <span>
                {item.quantity} × {item.name}
              </span>
              <span className="tabular-nums">{formatPeso(item.totalCentavos)}</span>
            </li>
          ))}
        </ul>
        <div aria-live="polite" className="mt-4 space-y-2 border-t pt-4 text-sm">
          <p className="flex justify-between gap-4">
            <span>Delivery</span>
            <span className="text-right tabular-nums">{fee === undefined ? "Choose a province" : fee === 0 ? "Free" : formatPeso(fee)}</span>
          </p>
          {zone?.freeOverCentavos != null && fee !== 0 && (
            <p className="text-muted-foreground">Add {formatPeso(zone.freeOverCentavos - productsCentavos)} more for free delivery.</p>
          )}
          <p className="flex justify-between gap-4 text-base font-bold">
            <span>Total</span>
            <span className="tabular-nums">{total === undefined ? "–" : formatPeso(total)}</span>
          </p>
        </div>
      </Card>
    </div>
  );
}
