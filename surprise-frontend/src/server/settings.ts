import "server-only";
import { db, type Transaction } from "@/db";
import { marketplaceSettings } from "@/db/schema";

export type Settings = { commissionBps: number; payoutAfterDays: number; withholdingBps: number };

export async function loadSettings(from: typeof db | Transaction = db): Promise<Settings> {
  const [row] = await from
    .select({
      commissionBps: marketplaceSettings.commissionBps,
      payoutAfterDays: marketplaceSettings.payoutAfterDays,
      withholdingBps: marketplaceSettings.withholdingBps,
    })
    .from(marketplaceSettings);
  if (!row) throw new Error("The marketplace_settings row is missing from the database");
  return row;
}

export async function saveSettings(settings: Settings): Promise<void> {
  await db.update(marketplaceSettings).set(settings);
}
