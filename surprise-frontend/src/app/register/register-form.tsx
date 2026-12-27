"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AuthForm } from "@/components/auth-form";
import { Field } from "@/components/ui/field";
import { authRequest } from "@/lib/auth-request";
import { safeReturnPath } from "@/lib/site";

export function RegisterForm() {
  const next = useSearchParams().get("next");
  return (
    <>
      <AuthForm
        submitLabel="Register"
        onSubmit={async ({ name, email, password }) => {
          const result = await authRequest("sign-up/email", { name, email, password, callbackURL: safeReturnPath(next) });
          return result.ok ? { ok: true, done: `Check ${email} for a link to finish creating your account.` } : result;
        }}
      >
        <Field label="Name" name="name" autoComplete="name" required maxLength={100} />
        <Field label="Email" name="email" type="email" autoComplete="email" required />
        <Field label="Password" name="password" type="password" autoComplete="new-password" hint="At least 10 characters" minLength={10} maxLength={128} required />
      </AuthForm>
      <p className="text-center text-sm text-muted-foreground">
        Already have an account?{" "}
        <Link href={next ? `/login?next=${encodeURIComponent(next)}` : "/login"} className="text-foreground underline">
          Login
        </Link>
      </p>
    </>
  );
}
