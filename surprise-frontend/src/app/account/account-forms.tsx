"use client";

import { useRouter } from "next/navigation";
import { AuthForm } from "@/components/auth-form";
import { setSignedInHint } from "@/components/browser-state";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { authRequest } from "@/lib/auth-request";

export function SignOutButton() {
  return (
    <Button
      variant="outline"
      onClick={async () => {
        const result = await authRequest("sign-out");
        if (!result.ok) return;
        setSignedInHint(false);
        // A full page load drops every private page the browser was keeping in memory.
        // eslint-disable-next-line @next/next/no-location-assign-relative-destination
        window.location.assign("/");
      }}
    >
      Log out
    </Button>
  );
}

export function NameForm({ name }: { name: string }) {
  const router = useRouter();
  return (
    <AuthForm
      submitLabel="Save name"
      onSubmit={async (fields) => {
        const result = await authRequest("update-user", { name: fields.name });
        if (result.ok) router.refresh();
        return result.ok ? { ok: true, done: "Your name is saved." } : result;
      }}
    >
      <Field key={name} label="Name" name="name" autoComplete="name" defaultValue={name} required maxLength={100} />
    </AuthForm>
  );
}

export function PasswordForm() {
  return (
    <AuthForm
      submitLabel="Change password"
      onSubmit={async ({ currentPassword, newPassword }) => {
        const result = await authRequest("change-password", { currentPassword, newPassword, revokeOtherSessions: true });
        return result.ok ? { ok: true, done: "Your password is changed. Other devices were logged out." } : result;
      }}
    >
      <Field label="Current password" name="currentPassword" type="password" autoComplete="current-password" required />
      <Field label="New password" name="newPassword" type="password" autoComplete="new-password" hint="At least 10 characters" minLength={10} maxLength={128} required />
    </AuthForm>
  );
}
