import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db, pool } from "@/db";
import { sellers } from "@/db/schema";
import type { ProductInput } from "@/lib/product";
import { findProduct, findProductsById, listProducts } from "@/server/catalog-queries";
import { countOwnProducts, createProduct, findOwnProduct, listOwnProducts, updateProduct } from "@/server/seller-products";
import { addProduct, addShop, emptyDatabase, getProduct } from "./helpers";

let shop: number;
let rival: number;
beforeEach(async () => {
  await emptyDatabase();
  shop = await addShop("Rosa Gifts");
  rival = await addShop("Ben Boxes");
});
afterAll(() => pool.end());

const input: ProductInput = {
  name: "Rose Box",
  description: "Twelve roses",
  categoryId: 1,
  stock: 5,
  active: true,
  priceCentavos: 150_000,
  wasPriceCentavos: null,
  saleEndsAt: null,
};
const suspend = (sellerId: number) => db.update(sellers).set({ status: "suspended", approved: false }).where(eq(sellers.id, sellerId));

describe("adding a product", () => {
  it("puts it in the seller's own shop, where buyers can find it", async () => {
    const { slug } = await createProduct(shop, input, "/photos/a.webp");
    expect(slug).toMatch(/^rose-box-[0-9a-f]{6}$/);
    expect(await findProduct(slug)).toMatchObject({ name: "Rose Box", imageUrl: "/photos/a.webp", shop: { name: "Rosa Gifts" } });
    expect(await countOwnProducts(shop)).toBe(1);
    expect(await countOwnProducts(rival)).toBe(0);
  });

  it("allows the same name twice", async () => {
    const [first, second] = [await createProduct(shop, input, null), await createProduct(rival, input, null)];
    expect(first.slug).not.toBe(second.slug);
  });

  it("is impossible for a suspended seller", async () => {
    await suspend(shop);
    await expect(createProduct(shop, input, null)).rejects.toMatchObject({ cause: { constraint: "products_seller_fk" } });
  });
});

describe("changing a product", () => {
  it("is impossible for another seller", async () => {
    const id = await addProduct({ sellerId: shop, name: "Original", imageUrl: "/photos/a.webp" });
    expect(await findOwnProduct(rival, id)).toBeNull();
    expect(await updateProduct(rival, id, { ...input, name: "Stolen" }, { stockSeen: 5, imageUrl: null })).toBeNull();
    expect(await getProduct(id)).toMatchObject({ name: "Original", sellerId: shop, stock: 5, imageUrl: "/photos/a.webp" });
  });

  it("is impossible while suspended", async () => {
    const id = await addProduct({ sellerId: shop, name: "Original" });
    await suspend(shop);
    expect(await updateProduct(shop, id, input, { stockSeen: 5 })).toBeNull();
    expect((await getProduct(id)).name).toBe("Original");
  });

  it("keeps its address and sales when it is renamed", async () => {
    const id = await addProduct({ sellerId: shop, salesCount: 9 });
    const { slug } = await getProduct(id);
    await updateProduct(shop, id, { ...input, name: "New name" }, { stockSeen: 5 });
    expect(await getProduct(id)).toMatchObject({ name: "New name", slug, salesCount: 9 });
  });

  it.each([
    ["adds a delivery to what is left", 10, 7, 15, 12],
    ["leaves stock alone when the seller did not touch it", 10, 7, 10, 7],
    ["never goes below zero", 10, 7, 0, 0],
  ])("%s", async (_name, seen, soldDownTo, typed, result) => {
    const id = await addProduct({ sellerId: shop, stock: soldDownTo });
    expect(await updateProduct(shop, id, { ...input, stock: typed }, { stockSeen: seen })).toMatchObject({ stock: result });
    expect((await getProduct(id)).stock).toBe(result);
  });

  it("counts every sale that happens while the seller is saving", async () => {
    const id = await addProduct({ sellerId: shop, stock: 20 });
    await Promise.all([
      ...Array.from({ length: 10 }, () => pool.query("update products set stock = stock - 1 where id = $1 and stock >= 1", [id])),
      updateProduct(shop, id, { ...input, stock: 25 }, { stockSeen: 20 }),
    ]);
    expect((await getProduct(id)).stock).toBe(15);
  });

  it("reports the photo that is no longer used", async () => {
    const id = await addProduct({ sellerId: shop, imageUrl: "/photos/old.webp" });
    expect(await updateProduct(shop, id, input, { stockSeen: 5 })).toMatchObject({ replacedImageUrl: null });
    expect(await updateProduct(shop, id, input, { stockSeen: 5, imageUrl: "/photos/new.webp" })).toMatchObject({ replacedImageUrl: "/photos/old.webp" });
    expect(await updateProduct(shop, id, input, { stockSeen: 5, imageUrl: null })).toMatchObject({ replacedImageUrl: "/photos/new.webp" });
    expect((await getProduct(id)).imageUrl).toBeNull();
  });
});

describe("showing products", () => {
  it("hides a product from buyers but not from its seller", async () => {
    const id = await addProduct({ sellerId: shop, active: false });
    expect(await findProductsById([id])).toEqual([]);
    expect((await listProducts({ sort: "newest", sellerId: shop })).products).toEqual([]);
    expect((await listOwnProducts(shop)).products).toMatchObject([{ id, active: false }]);
    expect(await findOwnProduct(shop, id)).toMatchObject({ active: false });
  });

  it("shows the regular price and forgets a finished sale", async () => {
    const sale = { priceCentavos: 90_000, wasPriceCentavos: 150_000 };
    const running = await addProduct({ sellerId: shop, ...sale, saleEndsAt: new Date(Date.now() + 60_000) });
    const finished = await addProduct({ sellerId: shop, ...sale, saleEndsAt: new Date(Date.now() - 60_000) });
    expect(await findOwnProduct(shop, running)).toMatchObject({ regularPriceCentavos: 150_000, sale: { priceCentavos: 90_000 } });
    expect(await findOwnProduct(shop, finished)).toMatchObject({ regularPriceCentavos: 150_000, sale: null });
    expect((await listOwnProducts(shop)).products.map(({ priceCentavos, onSale }) => [priceCentavos, onSale])).toEqual([[150_000, false], [90_000, true]]);
  });

  it("lists every product once, a page at a time", async () => {
    for (let i = 0; i < 53; i++) await addProduct({ sellerId: i % 53 === 0 ? rival : shop });
    const first = await listOwnProducts(shop);
    const second = await listOwnProducts(shop, first.nextBefore!);
    expect([first.products.length, second.products.length, second.nextBefore]).toEqual([50, 2, null]);
    expect(new Set([...first.products, ...second.products].map((product) => product.id)).size).toBe(52);
  });
});
