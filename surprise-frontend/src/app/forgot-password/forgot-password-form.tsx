"use client";

import { AuthForm } from "@/components/auth-form";
import { Field } from "@/components/ui/field";
import { authRequest } from "@/lib/auth-request";

export function ForgotPasswordForm() {
  return (
    <AuthForm
      submitLabel="Send Reset Link"
      onSubmit={async ({ email }) => {
        const result = await authRequest("request-password-reset", { email, redirectTo: "/reset-password" });
        return result.ok ? { ok: true, done: "If that email has an account, a reset link is on its way." } : result;
      }}
    >
      <Field label="Email" name="email" type="email" autoComplete="email" required />
    </AuthForm>
  );
}
