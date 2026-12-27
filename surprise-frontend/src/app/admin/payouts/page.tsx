import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { SimpleForm } from "@/components/simple-form";
import { Card } from "@/components/ui/card";
import { formatDate } from "@/lib/dates";
import { formatPeso } from "@/lib/money";
import { listBalances, listPreparedPayouts, listSentPayouts } from "@/server/payouts";
import { requireAdmin } from "@/server/session";
import { AdminNav } from "../admin-nav";
import { cancelPayoutAction, markSentAction, preparePayoutsAction } from "./actions";

export const ensureStatic = "prefetch";
export const metadata: Metadata = { title: "Payouts", robots: { index: false } };

export default function AdminPayoutsPage() {
  return (
    <div className="page-container max-w-4xl py-10">
      <Suspense fallback={<p role="status">Loading payouts…</p>}>
        <AdminPayouts />
      </Suspense>
    </div>
  );
}

async function AdminPayouts() {
  await requireAdmin("/admin/payouts");
  const [prepared, balances, sent] = await Promise.all([listPreparedPayouts(), listBalances(), listSentPayouts(20)]);
  const ready = balances.filter((seller) => seller.dueCentavos > 0 && seller.hasAccount && !seller.suspended);
  return (
    <>
      <AdminNav current="payouts" />
      <h1 className="text-2xl font-bold">Payouts</h1>
      <Card className="mt-6 p-6">
        <h2 className="font-bold">To send ({prepared.length})</h2>
        {prepared.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">Prepare payouts below. Their amounts are then fixed, so you can send the money and record it here.</p>
        ) : (
          <ul className="divide-y">
            {prepared.map((payout) => (
              <li key={payout.id} className="space-y-4 py-5">
                <div className="flex flex-wrap items-baseline justify-between gap-x-6">
                  <h3 className="font-medium">{payout.shop}</h3>
                  <p className="text-xl font-bold tabular-nums">{formatPeso(payout.amountCentavos)}</p>
                </div>
                <p className="text-sm">
                  {payout.provider}, {payout.accountName}, <strong className="tabular-nums">{payout.accountNumber}</strong>
                  {payout.withheldCentavos > 0 && ` (${formatPeso(payout.earnedCentavos)} minus ${formatPeso(payout.withheldCentavos)} tax)`}
                </p>
                {payout.accountIsNew && (
                  <p className="rounded-md bg-amber-50 p-3 text-sm text-amber-950">This shop set or changed its account in the last five days. Call them before you send money.</p>
                )}
                <div className="flex flex-wrap items-end gap-3">
                  <SimpleForm
                    action={markSentAction}
                    hidden={{ payoutId: payout.id }}
                    submitLabel="I sent this"
                    variant="brand"
                    className="flex flex-wrap items-end gap-3 space-y-0"
                    fields={[{ name: "reference", label: "Reference number", required: true, maxLength: 100 }]}
                  />
                  <SimpleForm action={cancelPayoutAction} hidden={{ payoutId: payout.id }} submitLabel="Cancel" confirm="Cancel this payout? Only do this if you have not sent the money." />
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <Card className="mt-6 p-6">
        <h2 className="font-bold">What you owe</h2>
        {balances.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">You do not owe any seller right now.</p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-sm tabular-nums">
              <thead>
                <tr className="border-b text-left text-muted-foreground">
                  <th className="py-2 pr-4 font-normal">Shop</th>
                  <th className="py-2 pr-4 text-right font-normal">Due now</th>
                  <th className="py-2 pr-4 text-right font-normal">Not due yet</th>
                  <th className="py-2 text-right font-normal">On hold</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {balances.map((seller) => (
                  <tr key={seller.sellerId}>
                    <td className="py-3 pr-4">
                      <Link href={`/admin/sellers/${seller.sellerId}`} className="hover:underline">
                        {seller.name}
                      </Link>
                      {seller.suspended && <span className="block text-destructive">Suspended, not paid</span>}
                      {!seller.hasAccount && <span className="block text-destructive">No payout account yet</span>}
                    </td>
                    <td className="py-3 pr-4 text-right font-semibold">{formatPeso(seller.dueCentavos)}</td>
                    <td className="py-3 pr-4 text-right">{formatPeso(seller.waitingCentavos)}</td>
                    <td className="py-3 text-right">{formatPeso(seller.heldCentavos)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <SimpleForm
          action={preparePayoutsAction}
          submitLabel={ready.length === 0 ? "Prepare payouts" : ready.length === 1 ? "Prepare 1 payout" : `Prepare ${ready.length} payouts`}
          variant={ready.length > 0 ? "default" : "outline"}
          className="mt-6"
        />
      </Card>
      {sent.length > 0 && (
        <Card className="mt-6 p-6">
          <h2 className="font-bold">Recently sent</h2>
          <ul className="mt-2 divide-y text-sm">
            {sent.map((payout) => (
              <li key={payout.id} className="flex flex-wrap justify-between gap-x-6 gap-y-1 py-3">
                <span>{payout.sentAt && formatDate(payout.sentAt)}</span>
                <span>{payout.shop}</span>
                <span className="text-muted-foreground">Reference {payout.reference}</span>
                <span className="font-semibold tabular-nums">{formatPeso(payout.amountCentavos)}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}
