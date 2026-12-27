"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { placeOrderAction, type CheckoutState } from "./actions";

export function CheckoutForm({ formKey, totalCentavos, totalLabel }: { formKey: string; totalCentavos: number; totalLabel: string }) {
  const [state, submit, pending] = useActionState<CheckoutState, FormData>(placeOrderAction, {});
  const field = (name: keyof NonNullable<CheckoutState["values"]>) => ({
    name,
    defaultValue: state.values?.[name],
    error: state.errors?.[name],
  });
  return (
    <form action={submit} className="space-y-4">
      <input type="hidden" name="formKey" value={formKey} />
      <input type="hidden" name="expectedTotal" value={totalCentavos} />
      <Field label="Recipient name" autoComplete="name" required maxLength={100} {...field("recipientName")} />
      <Field label="Recipient phone" type="tel" autoComplete="tel" required {...field("recipientPhone")} />
      <Field label="Address" autoComplete="street-address" hint="House number, street and barangay" required maxLength={200} {...field("addressLine")} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="City or municipality" autoComplete="address-level2" required maxLength={100} {...field("city")} />
        <Field label="Province" autoComplete="address-level1" required maxLength={100} {...field("province")} />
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
        {pending ? "Starting payment…" : `Pay ${totalLabel}`}
      </Button>
      <p className="text-center text-sm text-muted-foreground">You will pay on PayMongo. We hold your items for 30 minutes.</p>
    </form>
  );
}
