import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db, pool } from "@/db";
import { decodeCursor, type Cursor, type Sort } from "@/lib/catalog-params";
import { findProduct, listProducts, listProductsQuery, type ListOptions } from "@/server/catalog-queries";
import { addShop, emptyDatabase } from "./helpers";

const TOTAL = 8000;
const PER_CATEGORY = TOTAL / 16;
const SMALL_SHOP = TOTAL / 10;
let smallShop: number;

beforeAll(async () => {
  await emptyDatabase();
  const bigShop = await addShop("Big shop");
  smallShop = await addShop("Small shop");
  // Many equal prices and sales counts, because ties are where paging usually breaks.
  await db.execute(sql`
    insert into products (slug, name, description, category_id, seller_id, seller_approved, price_centavos, sales_count, stock)
    select 'p-' || n, (array['Rose Box','Teddy Bag','Candle Set'])[1 + n % 3] || ' ' || n, 'Gift',
           1 + n % 16, case when n % 10 = 0 then ${smallShop}::int else ${bigShop}::int end, true, 1000 + n % 7, n % 5, 1
    from generate_series(1, ${sql.raw(String(TOTAL))}) n`);
  await db.execute(sql`analyze products`);
});
afterAll(() => pool.end());

const sorts: Sort[] = ["popular", "newest", "price-asc", "price-desc"];

describe.each(sorts)("sorted by %s", (sort) => {
  it.each([
    ["a category", () => ({ categoryId: 3 }), PER_CATEGORY],
    ["a shop", () => ({ sellerId: smallShop }), SMALL_SHOP],
  ])("pages through %s without gaps or repeats", async (_name, filter, expected) => {
    const seen: number[] = [];
    const prices: number[] = [];
    let cursor: Cursor | undefined;
    do {
      const page = await listProducts({ ...filter(), sort, cursor });
      seen.push(...page.products.map((product) => product.id));
      prices.push(...page.products.map((product) => product.priceCentavos));
      cursor = page.nextCursor ? decodeCursor(page.nextCursor)! : undefined;
    } while (cursor);
    expect(seen).toHaveLength(expected);
    expect(new Set(seen).size).toBe(expected);
    if (sort === "price-asc") expect(prices).toEqual([...prices].sort((a, b) => a - b));
    if (sort === "price-desc") expect(prices).toEqual([...prices].sort((a, b) => b - a));
  });

  // Guards the point of the indexes: showing a page must never read or sort the whole table.
  const deep: Cursor = [sort.startsWith("price") ? 1003 : 2, 4000];
  it.each<[string, () => Omit<ListOptions, "sort">]>([
    ["everything", () => ({})],
    ["everything, deep page", () => ({ cursor: deep })],
    ["one category", () => ({ categoryId: 3 })],
    ["one category, deep page", () => ({ categoryId: 3, cursor: deep })],
    ["one shop", () => ({ sellerId: smallShop })],
    ["one shop, deep page", () => ({ sellerId: smallShop, cursor: deep })],
  ])("reads only a slice of an index for %s", async (_name, options) => {
    const { rows } = await db.execute<{ "QUERY PLAN": string }>(
      sql`explain ${listProductsQuery({ ...options(), sort })}`,
    );
    const plan = rows.map((row) => row["QUERY PLAN"]).join("\n");
    expect(plan).toMatch(/Index Scan/);
    expect(plan).not.toMatch(/Seq Scan|Sort/);
  });
});

describe("search", () => {
  const names = async (search: string) =>
    (await listProducts({ search, sort: "popular" })).products.map((product) => product.name);

  it.each(["rose", "roses", "ros"])("finds rose products for %s", async (search) => {
    const found = await names(search);
    expect(found.length).toBeGreaterThan(0);
    expect(found.every((name) => name.startsWith("Rose"))).toBe(true);
  });

  it.each(["%", "_", "'", "\\", "a & | b", "'; drop table products; --", '"unclosed'])(
    "treats %s as plain text",
    async (search) => expect(await names(search)).toEqual([]),
  );
});

it("returns null for a product that does not exist", async () => {
  expect(await findProduct("nope")).toBeNull();
});
