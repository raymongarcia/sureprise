"use client";

import { useActionState, type HTMLInputTypeAttribute } from "react";
import { cn } from "@/lib/utils";
import { Button } from "./ui/button";
import { Field, SelectField } from "./ui/field";

export type FormState = { message?: string; done?: string; errors?: Record<string, string>; values?: Record<string, string> };
export type FormAction = (previous: FormState, form: FormData) => Promise<FormState>;

export type SimpleField = {
  name: string;
  label: string;
  type?: HTMLInputTypeAttribute | "textarea" | "select";
  options?: { value: string; label: string }[];
  defaultValue?: string;
  hint?: string;
  required?: boolean;
  maxLength?: number;
  inputMode?: "decimal" | "numeric";
};

type Props = {
  action: FormAction;
  submitLabel: string;
  fields?: SimpleField[];
  /** Sent along without being shown. The server checks them like any other input. */
  hidden?: Record<string, string | number>;
  variant?: "default" | "brand" | "outline";
  /** Asks this before sending, for things that cannot be undone. */
  confirm?: string;
  className?: string;
};

/** A form described by its fields, with errors, a result message and values kept after a mistake. */
export function SimpleForm({ action, submitLabel, fields = [], hidden = {}, variant = "outline", confirm, className }: Props) {
  const [state, submit, pending] = useActionState<FormState, FormData>(action, {});
  return (
    <form
      action={submit}
      className={cn("space-y-4", className)}
      onSubmit={(event) => {
        if (confirm && !window.confirm(confirm)) event.preventDefault();
      }}
    >
      {Object.entries(hidden).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      {fields.map(({ name, type, options, defaultValue, ...field }) => {
        const value = state.values ? state.values[name] : defaultValue;
        const shared = { ...field, name, error: state.errors?.[name] };
        if (type === "checkbox") {
          return (
            <label key={name} className="flex items-center gap-2 text-sm">
              <input type="checkbox" name={name} defaultChecked={value === "on"} /> {field.label}
            </label>
          );
        }
        if (type === "select") {
          return (
            <SelectField key={`${name}-${value}`} label={field.label} name={name} required={field.required} error={shared.error} defaultValue={value ?? ""}>
              <option value="">Choose one</option>
              {options?.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </SelectField>
          );
        }
        return type === "textarea" ? (
          <Field key={name} {...shared} multiline defaultValue={value} />
        ) : (
          <Field key={name} {...shared} type={type} defaultValue={value} />
        );
      })}
      {state.message && (
        <p role="alert" className="text-sm text-destructive">
          {state.message}
        </p>
      )}
      {state.done && !pending && (
        <p role="status" className="rounded-md bg-green-50 p-3 text-sm text-green-900">
          {state.done}
        </p>
      )}
      <Button variant={variant} disabled={pending}>
        {pending ? "Please wait…" : submitLabel}
      </Button>
    </form>
  );
}
