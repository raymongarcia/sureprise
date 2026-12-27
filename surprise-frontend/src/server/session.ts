import "server-only";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "./auth";

export type CurrentUser = { id: string; name: string; email: string };

export async function getCurrentUser(): Promise<CurrentUser | null> {
  const session = await auth.api.getSession({ headers: await headers() });
  return session ? { id: session.user.id, name: session.user.name, email: session.user.email } : null;
}

export async function requireUser(returnTo: string): Promise<CurrentUser> {
  return (await getCurrentUser()) ?? redirect(`/login?next=${encodeURIComponent(returnTo)}`);
}
