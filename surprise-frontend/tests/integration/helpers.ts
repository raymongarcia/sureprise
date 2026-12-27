import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { marketplaceSettings, products, sellers, users } from "@/db/schema";

/** Empties everything except the categories, delivery areas and settings, which come from the migrations. */
export async function emptyDatabase() {
  await db.execute(sql`truncate order_items, orders, products, seller_details, sellers, users cascade`);
  await db.update(marketplaceSettings).set({ commissionBps: 1000, payoutAfterDays: 14, withholdingBps: 0 });
}

export async function addUser(values: Partial<typeof users.$inferInsert> = {}) {
  const id = randomUUID();
  await db.insert(users).values({ id, name: "Buyer", email: `${id}@example.test`, ...values });
  return id;
}

/** An approved shop without an owner, for tests that only need products to belong to someone. */
export async function addShop(name = `Shop ${randomUUID()}`) {
  const [row] = await db
    .insert(sellers)
    .values({ slug: randomUUID(), name, status: "approved", approved: true })
    .returning({ id: sellers.id });
  return row!.id;
}

/** Adds a product to the given shop, or to a new shop of its own. */
export async function addProduct({ sellerId, ...values }: Partial<typeof products.$inferInsert> = {}) {
  const [row] = await db
    .insert(products)
    .values({
      slug: randomUUID(),
      name: "Box",
      categoryId: 1,
      priceCentavos: 50_000,
      stock: 5,
      ...values,
      sellerId: sellerId ?? (await addShop()),
      sellerApproved: true,
    })
    .returning({ id: products.id });
  return row!.id;
}

export async function getProduct(id: number) {
  const [row] = await db.select().from(products).where(eq(products.id, id));
  return row!;
}
