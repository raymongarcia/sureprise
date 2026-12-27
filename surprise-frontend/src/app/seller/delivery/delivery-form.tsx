"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { AREAS } from "@/lib/delivery";
import { saveDeliveryAction, type DeliveryState } from "./actions";

/** `current` uses the same names as the form, such as "provinces.fee". */
export function DeliveryForm({ current }: { current: Record<string, string> }) {
  const [state, submit, pending] = useActionState<DeliveryState, FormData>(saveDeliveryAction, {});
  const values = state.values ?? current;
  return (
    <form action={submit} className="space-y-6">
      {AREAS.map(({ slug, name }) => (
        <fieldset key={slug} className="space-y-4 rounded-md border p-4">
          <legend className="px-1 font-medium">{name}</legend>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name={`${slug}.delivers`} defaultChecked={values[`${slug}.delivers`] === "on"} /> We deliver here
          </label>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Fee in pesos" name={`${slug}.fee`} inputMode="decimal" defaultValue={values[`${slug}.fee`]} error={state.errors?.[`${slug}.fee`]} />
            <Field
              label="Free from (optional)"
              name={`${slug}.freeOver`}
              inputMode="decimal"
              defaultValue={values[`${slug}.freeOver`]}
              hint="Pesos of products from your shop"
              error={state.errors?.[`${slug}.freeOver`]}
            />
          </div>
        </fieldset>
      ))}
      {state.errors && (
        <p role="alert" className="text-sm text-destructive">
          {state.errors.form ?? "Please check the highlighted fields."}
        </p>
      )}
      {state.saved && !pending && (
        <p role="status" className="rounded-md bg-green-50 p-3 text-sm text-green-900">
          Saved. New orders use these fees.
        </p>
      )}
      <Button variant="brand" size="lg" className="w-full" disabled={pending}>
        {pending ? "Saving…" : "Save delivery fees"}
      </Button>
    </form>
  );
}
