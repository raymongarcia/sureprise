"use client";

import { useState, useTransition, type ReactNode } from "react";
import type { AuthResult } from "@/lib/auth-request";
import { Button } from "./ui/button";

type Props = {
  submitLabel: string;
  /** Runs with the form's fields. Return a success message to show, or nothing when navigating away. */
  onSubmit: (fields: Record<string, string>) => Promise<AuthResult & { done?: string }>;
  children: ReactNode;
};

export function AuthForm({ submitLabel, onSubmit, children }: Props) {
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<{ error?: string; done?: string }>({});

  return (
    <form
      // POST matters if JavaScript fails to load: a GET would put the password in the address bar.
      method="post"
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        const form = event.currentTarget;
        const fields = Object.fromEntries([...new FormData(form)].map(([name, value]) => [name, String(value)]));
        startTransition(async () => {
          const outcome = await onSubmit(fields);
          setResult(outcome.ok ? { done: outcome.done } : { error: outcome.message });
          if (outcome.ok && outcome.done) form.reset();
        });
      }}
    >
      {children}
      {result.error && (
        <p role="alert" className="text-sm text-destructive">
          {result.error}
        </p>
      )}
      {result.done && (
        <p role="status" className="rounded-md bg-green-50 p-3 text-sm text-green-900">
          {result.done}
        </p>
      )}
      <Button className="w-full" disabled={pending}>
        {pending ? "Please wait…" : submitLabel}
      </Button>
    </form>
  );
}
