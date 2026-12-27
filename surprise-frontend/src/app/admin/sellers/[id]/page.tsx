import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Card } from "@/components/ui/card";
import { formatDate } from "@/lib/dates";
import { SELLER_STATUS } from "@/lib/seller";
import { findSellerForAdmin } from "@/server/sellers";
import { requireAdmin } from "@/server/session";
import { SimpleForm } from "@/components/simple-form";
import { toPercentInput } from "@/lib/form";
import { loadSettings } from "@/server/settings";
import { saveCommissionAction } from "../actions";
import { DecisionForm } from "./decision-form";

export const ensureStatic = "prefetch";
export const metadata: Metadata = { title: "Seller", robots: { index: false } };

type Props = PageProps<"/admin/sellers/[id]">;

export default function SellerReviewPage({ params }: Props) {
  return (
    <div className="page-container max-w-3xl py-10">
      <Link href="/admin/sellers" className="text-sm underline">
        All sellers
      </Link>
      <Suspense fallback={<p role="status">Loading seller…</p>}>
        <SellerReview params={params} />
      </Suspense>
    </div>
  );
}

async function SellerReview({ params }: Pick<Props, "params">) {
  await requireAdmin("/admin/sellers");
  const { id } = await params;
  const seller = /^[1-9]\d{0,8}$/.test(id) ? await findSellerForAdmin(Number(id)) : null;
  if (!seller) notFound();
  const { details, owner } = seller;
  const { commissionBps } = await loadSettings();
  const rows: [string, string][] = [
    ["Status", SELLER_STATUS[seller.status]],
    ...(seller.statusReason ? ([["Reason given", seller.statusReason]] satisfies [string, string][]) : []),
    ["Applied", formatDate(seller.submittedAt)],
    ["Shop description", seller.description || "None"],
    ["Products", String(seller.productCount)],
    ["Account", owner ? `${owner.name}, ${owner.email}` : "No owner yet"],
    ...(details
      ? ([
          ["Registered business name", details.legalName],
          ["TIN", details.tin.replace(/^(\d{3})(\d{3})(\d{3})(\d*)$/, (_, a, b, c, branch) => [a, b, c, branch].filter(Boolean).join("-"))],
          ["Phone", details.phone],
          ["Address", `${details.addressLine}, ${details.city}, ${details.province}`],
        ] satisfies [string, string][])
      : []),
  ];
  return (
    <>
      <h1 className="mt-4 text-2xl font-bold">{seller.name}</h1>
      <Card className="mt-6 p-6">
        <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-[12rem_minmax(0,1fr)]">
          {rows.map(([label, value]) => (
            <div key={label} className="contents">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="whitespace-pre-line break-words">{value}</dd>
            </div>
          ))}
        </dl>
        {details && (
          <a href={`/admin/sellers/${seller.id}/document`} className="mt-6 inline-block text-sm font-medium underline">
            Download BIR certificate
          </a>
        )}
      </Card>
      <Card className="mt-6 p-6">
        <h2 className="mb-4 font-bold">Decision</h2>
        <DecisionForm key={`${seller.status}-${seller.revision}`} sellerId={seller.id} revision={seller.revision} status={seller.status} />
      </Card>
      <Card className="mt-6 p-6">
        <h2 className="mb-4 font-bold">Commission</h2>
        <SimpleForm
          action={saveCommissionAction}
          hidden={{ sellerId: seller.id }}
          submitLabel="Save commission"
          fields={[
            {
              name: "commission",
              label: "Percent for this shop",
              inputMode: "decimal",
              defaultValue: seller.commissionBps === null ? "" : toPercentInput(seller.commissionBps),
              hint: `Leave empty for the standard ${toPercentInput(commissionBps)}%.`,
            },
          ]}
        />
      </Card>
    </>
  );
}
