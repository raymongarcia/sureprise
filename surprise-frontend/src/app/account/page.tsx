import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { RememberSignedIn } from "@/components/remember-signed-in";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { formatDate } from "@/lib/dates";
import { formatPeso } from "@/lib/money";
import { ORDER_STATUS } from "@/lib/order-status";
import { listOrders } from "@/server/orders";
import { findSellerByOwner, isAdmin } from "@/server/sellers";
import { requireUser } from "@/server/session";
import { NameForm, PasswordForm, SignOutButton } from "./account-forms";

// Prefetching a link to this page loads only its static shell. Without this, the links in the header and
// footer would run this page's queries for every visitor on every page, and could show outdated content.
export const ensureStatic = "prefetch";

export const metadata: Metadata = { title: "Account" };

export default function AccountPage() {
  return (
    <div className="page-container max-w-4xl py-10">
      <Suspense fallback={<p role="status">Loading your account…</p>}>
        <Account />
      </Suspense>
    </div>
  );
}

async function Account() {
  const user = await requireUser("/account");
  const [orders, seller, admin] = await Promise.all([listOrders(user.id), findSellerByOwner(user.id), isAdmin(user.id)]);
  return (
    <div className="space-y-6">
      <RememberSignedIn />
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Hi, {user.name}</h1>
          <p className="text-muted-foreground">{user.email}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {admin && (
            <Button variant="outline" asChild>
              <Link href="/admin/sellers">Admin</Link>
            </Button>
          )}
          <Button variant="outline" asChild>
            <Link href={seller ? "/seller" : "/sell"}>{seller ? "Your shop" : "Sell on Sureprise"}</Link>
          </Button>
          <SignOutButton />
        </div>
      </div>
      <Card className="p-6">
        <h2 className="mb-2 font-bold">Your orders</h2>
        {orders.length === 0 ? (
          <p className="text-sm text-muted-foreground">You have not ordered anything yet.</p>
        ) : (
          <ul className="divide-y">
            {orders.map((order) => (
              <li key={order.id}>
                <Link href={`/orders/${order.id}`} className="flex flex-wrap justify-between gap-x-6 gap-y-1 py-3 text-sm hover:underline">
                  <span>{formatDate(order.createdAt)}</span>
                  <span>{ORDER_STATUS[order.status].label}</span>
                  <span className="font-semibold tabular-nums">{formatPeso(order.totalCentavos)}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <div className="grid gap-6 md:grid-cols-2">
        <Card className="p-6">
          <h2 className="mb-4 font-bold">Account Settings</h2>
          <NameForm name={user.name} />
        </Card>
        <Card className="p-6">
          <h2 className="mb-4 font-bold">Password</h2>
          <PasswordForm />
        </Card>
      </div>
    </div>
  );
}
