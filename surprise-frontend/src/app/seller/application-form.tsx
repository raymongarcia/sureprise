"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Field, SelectField } from "@/components/ui/field";
import { PROVINCES } from "@/lib/provinces";
import { DOCUMENT_TYPES, MAX_DOCUMENT_BYTES } from "@/lib/seller";
import { applyAction, type ApplicationState } from "./actions";

type Values = NonNullable<ApplicationState["values"]>;

/** `previous` holds a rejected application, so only what was wrong has to be corrected. */
export function ApplicationForm({ previous }: { previous?: Values }) {
  const [state, submit, pending] = useActionState<ApplicationState, FormData>(applyAction, {});
  const field = (name: keyof Values) => ({
    name,
    defaultValue: state.values?.[name] ?? previous?.[name],
    error: state.errors?.[name],
  });
  return (
    <form action={submit} className="space-y-8">
      <fieldset className="space-y-4">
        <legend className="mb-4 font-bold">Your shop, shown to buyers</legend>
        <Field label="Shop name" required maxLength={60} {...field("shopName")} />
        <Field label="Description (optional)" multiline maxLength={500} hint="What do you sell?" {...field("description")} />
      </fieldset>
      <fieldset className="space-y-4">
        <legend className="mb-1 font-bold">Your business, seen only by Sureprise</legend>
        <p className="text-sm text-muted-foreground">We use this to check your application and for tax records.</p>
        <Field label="Registered business name" autoComplete="organization" required maxLength={150} {...field("legalName")} />
        <Field label="TIN" hint="As written on your BIR certificate, such as 123-456-789-00000" required maxLength={20} {...field("tin")} />
        <Field label="Phone" type="tel" autoComplete="tel" required {...field("phone")} />
        <Field label="Address" autoComplete="street-address" required maxLength={200} {...field("addressLine")} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="City or municipality" autoComplete="address-level2" required maxLength={100} {...field("city")} />
          <SelectField key={state.values?.province ?? previous?.province} label="Province" autoComplete="address-level1" required {...field("province")}>
            <option value="">Choose a province</option>
            {PROVINCES.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </SelectField>
        </div>
        <Field
          label="BIR Certificate of Registration (Form 2303)"
          name="document"
          type="file"
          accept={DOCUMENT_TYPES.join(",")}
          required
          hint="PDF, JPG or PNG, up to 3 MB"
          error={state.errors?.document}
          // Larger files would be refused by the server before the form could explain why.
          onChange={(event) => {
            const size = event.currentTarget.files?.[0]?.size ?? 0;
            event.currentTarget.setCustomValidity(size > MAX_DOCUMENT_BYTES ? "Choose a file under 3 MB" : "");
          }}
        />
      </fieldset>
      {state.message && (
        <p role="alert" className="text-sm text-destructive">
          {state.message}
        </p>
      )}
      <Button variant="brand" size="lg" className="w-full" disabled={pending}>
        {pending ? "Sending…" : "Send application"}
      </Button>
    </form>
  );
}
