"use client";

import { useRef, useState } from "react";
import { SORTS, type ProductPage, type Sort } from "@/lib/catalog-params";
import { ProductCard } from "./product-card";
import { Button } from "./ui/button";

type Props = {
  /** First page, rendered on the server in the "popular" order. */
  initial: ProductPage;
  category?: string;
  shop?: string;
  search?: string;
  sortable?: boolean;
  emptyMessage?: string;
};

export function ProductGrid({ initial, category, shop, search, sortable = false, emptyMessage = "No products here yet." }: Props) {
  const [page, setPage] = useState(initial);
  const [sort, setSort] = useState<Sort>("popular");
  const [status, setStatus] = useState<"idle" | "loading" | "error">("idle");
  const request = useRef<AbortController>(null);

  async function load(nextSort: Sort, cursor: string | null) {
    request.current?.abort();
    const controller = (request.current = new AbortController());
    setStatus("loading");
    const params = new URLSearchParams();
    if (category) params.set("category", category);
    if (shop) params.set("shop", shop);
    if (search) params.set("q", search);
    params.set("sort", nextSort);
    if (cursor) params.set("cursor", cursor);
    try {
      const response = await fetch(`/api/products?${params}`, { signal: controller.signal });
      if (!response.ok) throw new Error(`Products answered ${response.status}`);
      const next = (await response.json()) as ProductPage;
      setPage((current) => {
        if (!cursor) return next;
        // Popularity can shift between requests, so the same product may appear on two pages.
        const seen = new Set(current.products.map((product) => product.id));
        return { ...next, products: [...current.products, ...next.products.filter((product) => !seen.has(product.id))] };
      });
      setStatus("idle");
    } catch {
      if (!controller.signal.aborted) setStatus("error");
    }
  }

  if (initial.products.length === 0) return <p className="py-12 text-center text-muted-foreground">{emptyMessage}</p>;

  return (
    <div>
      {sortable && (
        <label className="mb-4 flex items-center justify-end gap-2 text-sm">
          Sort by
          <select
            value={sort}
            onChange={(event) => {
              const nextSort = event.target.value as Sort;
              setSort(nextSort);
              void load(nextSort, null);
            }}
            className="rounded-md border border-input bg-background px-2 py-1.5"
          >
            {Object.entries(SORTS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
      )}
      <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4" aria-busy={status === "loading"}>
        {page.products.map((product, i) => (
          <li key={product.id}>
            {/* On the pages that offer sorting, the first row is visible straight away. */}
            <ProductCard product={product} eager={sortable && i < 4} />
          </li>
        ))}
      </ul>
      <div className="mt-8 flex flex-col items-center gap-3">
        {status === "error" && (
          <p role="alert" className="text-sm text-destructive">
            Could not load products. Check your connection and try again.
          </p>
        )}
        {page.nextCursor && (
          <Button variant="brand" size="lg" className="w-80 max-w-full" disabled={status === "loading"} onClick={() => load(sort, page.nextCursor)}>
            {status === "loading" ? "Loading…" : "Load More"}
          </Button>
        )}
      </div>
    </div>
  );
}
