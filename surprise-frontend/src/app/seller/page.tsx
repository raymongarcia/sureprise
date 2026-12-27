import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { RememberSignedIn } from "@/components/remember-signed-in";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { findSellerByOwner } from "@/server/sellers";
import { requireUser } from "@/server/session";
import { ApplicationForm } from "./application-form";

export const ensureStatic = "prefetch";
export const metadata: Metadata = { title: "Your shop" };

export default function SellerPage() {
  return (
    <div className="page-container max-w-2xl py-10">
      <Suspense fallback={<p role="status">Loading your shop…</p>}>
        <SellerHome />
      </Suspense>
    </div>
  );
}

async function SellerHome() {
  const user = await requireUser("/seller");
  const seller = await findSellerByOwner(user.id);
  return (
    <Card className="p-6 sm:p-8">
      <RememberSignedIn />
      <SellerStatus seller={seller} />
    </Card>
  );
}

function SellerStatus({ seller }: { seller: Awaited<ReturnType<typeof findSellerByOwner>> }) {
  if (!seller) {
    return (
      <>
        <h1 className="mb-6 text-2xl font-bold">Apply to sell on Sureprise</h1>
        <ApplicationForm />
      </>
    );
  }
  const { name, slug, description, status, statusReason, details } = seller;
  if (status === "rejected") {
    return (
      <>
        <h1 className="text-2xl font-bold">We could not approve {name} yet</h1>
        <p className="mt-4 whitespace-pre-line rounded-md bg-amber-50 p-4 text-sm text-amber-950">{statusReason}</p>
        <p className="my-6">Correct your application below and send it again.</p>
        <ApplicationForm previous={{ shopName: name, description, ...details }} />
      </>
    );
  }
  if (status === "approved") {
    return (
      <>
        <h1 className="text-2xl font-bold">{name} is open</h1>
        <p className="mt-4">Your shop is approved and buyers can visit its page.</p>
        <Button className="mt-6" asChild>
          <Link href={`/shops/${slug}`}>See your shop page</Link>
        </Button>
      </>
    );
  }
  if (status === "suspended") {
    return (
      <>
        <h1 className="text-2xl font-bold">{name} is suspended</h1>
        <p className="mt-4">Buyers cannot see your shop or your products.</p>
        <p className="mt-4 whitespace-pre-line rounded-md bg-amber-50 p-4 text-sm text-amber-950">{statusReason}</p>
      </>
    );
  }
  return (
    <>
      <h1 className="text-2xl font-bold">We are reviewing {name}</h1>
      <p className="mt-4">Thank you for applying. We will email you when we have an answer.</p>
    </>
  );
}
