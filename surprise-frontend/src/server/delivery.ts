import "server-only";
import { eq, inArray } from "drizzle-orm";
import { db, type Transaction } from "@/db";
import { deliveryZones, sellerDeliveryFees } from "@/db/schema";
import { AREAS, type AreaFee, type AreaSlug, type DeliveryFees } from "@/lib/delivery";

/** The fees each seller charges: their own if they set them, the standard ones otherwise. */
export async function loadDeliveryFees(sellerIds: number[], from: typeof db | Transaction = db): Promise<Map<number, DeliveryFees>> {
  if (sellerIds.length === 0) return new Map();
  const standardRows = await from.select().from(deliveryZones);
  const ownRows = await from.select().from(sellerDeliveryFees).where(inArray(sellerDeliveryFees.sellerId, sellerIds));

  const standard = (slug: AreaSlug): AreaFee => {
    const row = standardRows.find((zone) => zone.slug === slug);
    if (!row) throw new Error(`Delivery zone ${slug} is missing from the database`);
    return { feeCentavos: row.feeCentavos, freeOverCentavos: row.freeOverCentavos };
  };
  return new Map(
    sellerIds.map((sellerId) => {
      const fees = AREAS.map(({ slug }): [AreaSlug, AreaFee | null] => {
        const own = ownRows.find((row) => row.sellerId === sellerId && row.zoneSlug === slug);
        if (!own) return [slug, standard(slug)];
        return [slug, own.feeCentavos === null ? null : { feeCentavos: own.feeCentavos, freeOverCentavos: own.freeOverCentavos }];
      });
      return [sellerId, Object.fromEntries(fees) as DeliveryFees];
    }),
  );
}

export async function hasOwnDeliveryFees(sellerId: number): Promise<boolean> {
  return (await db.$count(sellerDeliveryFees, eq(sellerDeliveryFees.sellerId, sellerId))) > 0;
}

export async function saveDeliveryFees(sellerId: number, fees: DeliveryFees): Promise<void> {
  await db.transaction(async (tx) => {
    for (const { slug } of AREAS) {
      const row = { feeCentavos: fees[slug]?.feeCentavos ?? null, freeOverCentavos: fees[slug]?.freeOverCentavos ?? null };
      await tx
        .insert(sellerDeliveryFees)
        .values({ sellerId, zoneSlug: slug, ...row })
        .onConflictDoUpdate({ target: [sellerDeliveryFees.sellerId, sellerDeliveryFees.zoneSlug], set: row });
    }
  });
}

export async function listPlaceholderZones(): Promise<string[]> {
  const zones = await db.select({ name: deliveryZones.name }).from(deliveryZones).where(eq(deliveryZones.isPlaceholder, true));
  return zones.map((zone) => zone.name);
}
