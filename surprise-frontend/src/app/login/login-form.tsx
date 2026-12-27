"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AuthForm } from "@/components/auth-form";
import { setSignedInHint } from "@/components/browser-state";
import { Field } from "@/components/ui/field";
import { authRequest } from "@/lib/auth-request";
import { safeReturnPath } from "@/lib/site";

export function LoginForm() {
  const next = useSearchParams().get("next");
  return (
    <>
      <AuthForm
        submitLabel="Login"
        onSubmit={async ({ email, password }) => {
          const result = await authRequest("sign-in/email", { email, password, callbackURL: "/account" });
          if (result.ok) {
            setSignedInHint(true);
            // A full page load, so nothing remembered from before signing in can be reused.
            window.location.replace(safeReturnPath(next));
          }
          return result;
        }}
      >
        <Field label="Email" name="email" type="email" autoComplete="email" required />
        <Field label="Password" name="password" type="password" autoComplete="current-password" required />
      </AuthForm>
      <p className="text-center text-sm">
        <Link href="/forgot-password" className="underline">
          Forgot your password?
        </Link>
      </p>
      <p className="text-center text-sm text-muted-foreground">
        New here?{" "}
        <Link href={next ? `/register?next=${encodeURIComponent(next)}` : "/register"} className="text-foreground underline">
          Create an account
        </Link>
      </p>
    </>
  );
}
