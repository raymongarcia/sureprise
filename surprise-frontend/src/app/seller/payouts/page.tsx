import type { Metadata } from "next";
import { Suspense } from "react";
import { SimpleForm } from "@/components/simple-form";
import { Card } from "@/components/ui/card";
import { formatDate } from "@/lib/dates";
import { formatPeso } from "@/lib/money";
import { findPayoutAccount, listOwnPayouts, sellerBalance } from "@/server/payouts";
import { requireShop } from "@/server/session";
import { loadSettings } from "@/server/settings";
import { ShopHeader } from "../shop-header";
import { savePayoutAccountAction } from "./actions";

export const ensureStatic = "prefetch";
export const metadata: Metadata = { title: "Payouts" };

export default function SellerPayoutsPage() {
  return (
    <div className="page-container max-w-3xl py-10">
      <Suspense fallback={<p role="status">Loading your payouts…</p>}>
        <SellerPayouts />
      </Suspense>
    </div>
  );
}

async function SellerPayouts() {
  const shop = await requireShop("/seller/payouts");
  const [balance, account, payouts, { payoutAfterDays }] = await Promise.all([sellerBalance(shop.id), findPayoutAccount(shop.id), listOwnPayouts(shop.id), loadSettings()]);
  const amounts = [
    { label: "In your next payout", centavos: balance.dueCentavos },
    { label: "On the way", centavos: balance.waitingCentavos },
    { label: "On hold because of a problem", centavos: balance.heldCentavos },
  ];
  return (
    <>
      <ShopHeader shop={shop} current="payouts" />
      <div className="space-y-6">
        <Card className="p-6">
          <dl className="grid gap-4 sm:grid-cols-3">
            {amounts.map(({ label, centavos }) => (
              <div key={label}>
                <dt className="text-sm text-muted-foreground">{label}</dt>
                <dd className="text-xl font-bold tabular-nums">{formatPeso(centavos)}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-4 text-sm text-muted-foreground">
            You are paid for an order after the buyer confirms it arrived, or {payoutAfterDays} days after you ship it. Commission is already taken off.
          </p>
        </Card>
        <Card className="p-6">
          <h2 className="mb-4 font-bold">{account ? "Where we send your money" : "Where should we send your money?"}</h2>
          <SimpleForm
            action={savePayoutAccountAction}
            submitLabel="Save account"
            variant={account ? "outline" : "brand"}
            fields={[
              { name: "provider", label: "GCash, Maya or bank", required: true, maxLength: 60, defaultValue: account?.provider },
              { name: "accountName", label: "Account name", required: true, maxLength: 100, defaultValue: account?.accountName },
              { name: "accountNumber", label: "Account number", required: true, maxLength: 30, inputMode: "numeric", defaultValue: account?.accountNumber },
            ]}
          />
        </Card>
        <Card className="p-6">
          <h2 className="font-bold">Payouts</h2>
          {payouts.length === 0 ? (
            <p className="mt-2 text-sm text-muted-foreground">Nothing has been paid out yet.</p>
          ) : (
            <ul className="mt-2 divide-y text-sm">
              {payouts.map((payout) => (
                <li key={payout.id} className="flex flex-wrap justify-between gap-x-6 gap-y-1 py-3">
                  <span>{payout.sentAt && formatDate(payout.sentAt)}</span>
                  <span className="text-muted-foreground">
                    {payout.provider}, reference {payout.reference}
                    {payout.withheldCentavos > 0 && `, ${formatPeso(payout.withheldCentavos)} tax withheld`}
                  </span>
                  <span className="font-semibold tabular-nums">{formatPeso(payout.amountCentavos)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
