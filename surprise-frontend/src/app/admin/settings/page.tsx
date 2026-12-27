import type { Metadata } from "next";
import { Suspense } from "react";
import { SimpleForm } from "@/components/simple-form";
import { Card } from "@/components/ui/card";
import { toPercentInput } from "@/lib/form";
import { requireAdmin } from "@/server/session";
import { loadSettings } from "@/server/settings";
import { AdminNav } from "../admin-nav";
import { saveSettingsAction } from "./actions";

export const ensureStatic = "prefetch";
export const metadata: Metadata = { title: "Settings", robots: { index: false } };

export default function AdminSettingsPage() {
  return (
    <div className="page-container max-w-4xl py-10">
      <Suspense fallback={<p role="status">Loading settings…</p>}>
        <AdminSettings />
      </Suspense>
    </div>
  );
}

async function AdminSettings() {
  await requireAdmin("/admin/settings");
  const settings = await loadSettings();
  return (
    <>
      <AdminNav current="settings" />
      <h1 className="text-2xl font-bold">Settings</h1>
      <Card className="mt-6 max-w-xl p-6">
        <SimpleForm
          action={saveSettingsAction}
          submitLabel="Save settings"
          variant="brand"
          fields={[
            {
              name: "commission",
              label: "Commission, in percent",
              inputMode: "decimal",
              required: true,
              defaultValue: toPercentInput(settings.commissionBps),
              hint: "Taken from products, not from delivery. New orders use it. Earlier orders keep their rate.",
            },
            {
              name: "days",
              label: "Pay sellers this many days after shipping",
              inputMode: "numeric",
              required: true,
              defaultValue: String(settings.payoutAfterDays),
              hint: "Used when the buyer never confirms. Keep it well under 30: QR Ph payments cannot be refunded after that.",
            },
            {
              name: "withholding",
              label: "Tax withheld from payouts, in percent",
              inputMode: "decimal",
              required: true,
              defaultValue: toPercentInput(settings.withholdingBps),
              hint: "Ask your accountant. Leave it at 0 until then.",
            },
          ]}
        />
      </Card>
    </>
  );
}
