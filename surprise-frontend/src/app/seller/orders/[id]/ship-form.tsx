"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { shipAction, type ShipState } from "../actions";

export function ShipForm({ orderId, shipped, trackingNote }: { orderId: string; shipped: boolean; trackingNote: string | null }) {
  const [state, submit, pending] = useActionState<ShipState, FormData>(shipAction, {});
  return (
    <form action={submit} className="space-y-4">
      <input type="hidden" name="orderId" value={orderId} />
      <Field
        label="How are you sending it? (optional)"
        name="trackingNote"
        multiline
        maxLength={500}
        defaultValue={trackingNote ?? ""}
        hint="For example the courier and tracking number. The buyer will see this."
      />
      {state.message && (
        <p role="alert" className="text-sm text-destructive">
          {state.message}
        </p>
      )}
      {state.saved && !pending && (
        <p role="status" className="rounded-md bg-green-50 p-3 text-sm text-green-900">
          Saved. The buyer can see it on their order.
        </p>
      )}
      <Button variant={shipped ? "outline" : "brand"} disabled={pending}>
        {pending ? "Saving…" : shipped ? "Update note" : "Mark as shipped"}
      </Button>
    </form>
  );
}
