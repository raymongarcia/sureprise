import "server-only";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { auth } from "./auth";
import { findSellerByOwner, isAdmin } from "./sellers";

export type CurrentUser = { id: string; name: string; email: string };

export async function getCurrentUser(): Promise<CurrentUser | null> {
  const session = await auth.api.getSession({ headers: await headers() });
  return session ? { id: session.user.id, name: session.user.name, email: session.user.email } : null;
}

export async function requireUser(returnTo: string): Promise<CurrentUser> {
  return (await getCurrentUser()) ?? redirect(`/login?next=${encodeURIComponent(returnTo)}`);
}

/** For everything under /admin. Asks the database each time, so removing an admin works at once. */
export async function requireAdmin(returnTo: string): Promise<CurrentUser> {
  const user = await requireUser(returnTo);
  return (await isAdmin(user.id)) ? user : notFound();
}

/** For the seller's own pages. Anyone without an open shop goes to /seller, which explains why. */
export async function requireShop(returnTo: string): Promise<{ id: number; slug: string; name: string }> {
  const user = await requireUser(returnTo);
  const seller = await findSellerByOwner(user.id);
  return seller?.status === "approved" ? { id: seller.id, slug: seller.slug, name: seller.name } : redirect("/seller");
}
