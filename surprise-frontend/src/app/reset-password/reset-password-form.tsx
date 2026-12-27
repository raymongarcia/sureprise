"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AuthForm } from "@/components/auth-form";
import { Field } from "@/components/ui/field";
import { authRequest } from "@/lib/auth-request";

export function ResetPasswordForm() {
  const token = useSearchParams().get("token");
  if (!token) {
    return (
      <p className="text-center text-sm">
        This link has expired or was already used.{" "}
        <Link href="/forgot-password" className="underline">
          Ask for a new one
        </Link>
      </p>
    );
  }
  return (
    <>
      <AuthForm
        submitLabel="Save new password"
        onSubmit={async ({ password }) => {
          const result = await authRequest("reset-password", { newPassword: password, token });
          return result.ok ? { ok: true, done: "Your password is changed. You can log in now." } : result;
        }}
      >
        <Field label="New password" name="password" type="password" autoComplete="new-password" hint="At least 10 characters" minLength={10} maxLength={128} required />
      </AuthForm>
      <p className="text-center text-sm">
        <Link href="/login" className="underline">
          Login
        </Link>
      </p>
    </>
  );
}
