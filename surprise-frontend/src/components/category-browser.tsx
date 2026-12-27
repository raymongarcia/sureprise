import Link from "next/link";
import { cn } from "@/lib/utils";
import type { Category } from "@/server/catalog-queries";
import { getCategories, getProducts } from "@/server/catalog";
import { ProductGrid } from "./product-grid";

/** Category list on the side, products beside it. */
export async function CategoryBrowser({ category }: { category?: Category }) {
  const [categories, initial] = await Promise.all([getCategories(), getProducts({ categoryId: category?.id, sort: "popular" })]);
  const links = [{ id: 0, name: "All products", href: "/categories" }, ...categories.map(({ id, name, slug }) => ({ id, name, href: `/categories/${slug}` }))];
  return (
    <div className="page-container grid gap-8 grid-cols-[minmax(0,1fr)] py-10 md:grid-cols-[14rem_minmax(0,1fr)]">
      <nav aria-labelledby="category-list">
        <h2 id="category-list" className="font-bold">
          Categories
        </h2>
        <ul className="mt-3 flex gap-1 overflow-x-auto pb-2 md:flex-col md:pb-0">
          {links.map((link) => {
            const current = link.id === (category?.id ?? 0);
            return (
              <li key={link.id}>
                <Link
                  href={link.href}
                  aria-current={current ? "page" : undefined}
                  className={cn("block rounded-md px-3 py-1.5 text-sm whitespace-nowrap hover:bg-white", current && "bg-white font-semibold")}
                >
                  {link.name}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      <div>
        <h1 className="mb-4 text-2xl font-bold">{category?.name ?? "All products"}</h1>
        <ProductGrid key={category?.slug} initial={initial} category={category?.slug} sortable />
      </div>
    </div>
  );
}
