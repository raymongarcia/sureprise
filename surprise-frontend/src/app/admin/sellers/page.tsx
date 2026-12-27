import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Card } from "@/components/ui/card";
import { formatDate } from "@/lib/dates";
import { SELLER_STATUS, type SellerStatus } from "@/lib/seller";
import { cn } from "@/lib/utils";
import { countSellers, listSellers } from "@/server/sellers";
import { requireAdmin } from "@/server/session";
import { AdminNav } from "../admin-nav";

export const ensureStatic = "prefetch";
export const metadata: Metadata = { title: "Sellers", robots: { index: false } };

type Props = PageProps<"/admin/sellers">;

export default function SellersPage({ searchParams }: Props) {
  return (
    <div className="page-container max-w-4xl py-10">
      <Suspense fallback={<p role="status">Loading sellers…</p>}>
        <Sellers searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Sellers({ searchParams }: Pick<Props, "searchParams">) {
  await requireAdmin("/admin/sellers");
  const requested = (await searchParams).status;
  const status = typeof requested === "string" && Object.hasOwn(SELLER_STATUS, requested) ? (requested as SellerStatus) : "pending";
  const [counts, sellers] = await Promise.all([countSellers(), listSellers(status)]);
  return (
    <>
      <AdminNav current="sellers" />
      <h1 className="text-2xl font-bold">Sellers</h1>
      <nav aria-label="Seller status" className="my-6 flex flex-wrap gap-2">
        {(Object.entries(SELLER_STATUS) as [SellerStatus, string][]).map(([value, label]) => (
          <Link
            key={value}
            href={`/admin/sellers?status=${value}`}
            aria-current={value === status ? "page" : undefined}
            className={cn("rounded-md px-3 py-1.5 text-sm hover:bg-white", value === status && "bg-white font-semibold")}
          >
            {label} ({counts.find((entry) => entry.status === value)?.total ?? 0})
          </Link>
        ))}
      </nav>
      <Card className="px-6 py-2">
        {sellers.length === 0 ? (
          <p className="py-6 text-center text-muted-foreground">Nobody here.</p>
        ) : (
          <ul className="divide-y">
            {sellers.map((seller) => (
              <li key={seller.id}>
                <Link href={`/admin/sellers/${seller.id}`} className="flex flex-wrap justify-between gap-x-6 gap-y-1 py-4 hover:underline">
                  <span className="font-medium">{seller.name}</span>
                  <span className="text-sm text-muted-foreground">{seller.ownerEmail ?? "No owner yet"}</span>
                  <span className="text-sm text-muted-foreground">{formatDate(seller.submittedAt)}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
