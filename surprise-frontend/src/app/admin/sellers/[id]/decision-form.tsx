"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import type { SellerStatus } from "@/lib/seller";
import { decideAction, type DecisionState } from "../actions";

const CHOICES: Partial<Record<SellerStatus, { yes?: [string, string]; no?: [string, string] }>> = {
  pending: { yes: ["approve", "Approve"], no: ["reject", "Do not approve"] },
  approved: { no: ["suspend", "Suspend shop"] },
  suspended: { yes: ["restore", "Open shop again"] },
};

export function DecisionForm({ sellerId, revision, status }: { sellerId: number; revision: number; status: SellerStatus }) {
  const [state, submit, pending] = useActionState<DecisionState, FormData>(decideAction, {});
  const choices = CHOICES[status];
  if (!choices) return <p className="text-sm text-muted-foreground">Waiting for the seller to correct and resend the application.</p>;
  const { yes, no } = choices;
  return (
    <form action={submit} className="space-y-4">
      <input type="hidden" name="sellerId" value={sellerId} />
      <input type="hidden" name="revision" value={revision} />
      {no && <Field label={`Reason, if you choose "${no[1]}"`} name="reason" multiline maxLength={1000} hint="The seller will see this." />}
      {state.message && (
        <p role="alert" className="text-sm text-destructive">
          {state.message}
        </p>
      )}
      <div className="flex flex-wrap gap-3">
        {yes && (
          <Button name="decision" value={yes[0]} disabled={pending}>
            {yes[1]}
          </Button>
        )}
        {no && (
          <Button name="decision" value={no[0]} variant="outline" disabled={pending}>
            {no[1]}
          </Button>
        )}
      </div>
    </form>
  );
}
