import type { Metadata } from "next";
import { headers } from "next/headers";
import { connection } from "next/server";
import { Suspense } from "react";
import { ProductGrid } from "@/components/product-grid";
import { normalizeSearch } from "@/lib/catalog-params";
import { searchProducts } from "@/server/catalog";
import { clientIp, withinRateLimit } from "@/server/rate-limit";

// Prefetching a link to this page loads only its static shell. Without this, the links in the header and
// footer would run this page's queries for every visitor on every page, and could show outdated content.
export const ensureStatic = "prefetch";

export const metadata: Metadata = { title: "Search", robots: { index: false } };

export default function SearchPage({ searchParams }: PageProps<"/search">) {
  return (
    <div className="page-container min-h-96 py-10">
      <Suspense fallback={<p role="status">Searching…</p>}>
        <Results searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Results({ searchParams }: Pick<PageProps<"/search">, "searchParams">) {
  await connection(); // Searches run for real visits only, never while prerendering.
  const { q } = await searchParams;
  const search = normalizeSearch(Array.isArray(q) ? q[0] : q);
  if (!search) return <h1 className="text-2xl font-bold">Type something to search for</h1>;
  if (!(await withinRateLimit(`search:${clientIp(await headers())}`, 60, 60))) {
    return <h1 className="text-2xl font-bold">Too many searches. Please wait a minute and try again.</h1>;
  }
  const initial = await searchProducts(search, "popular");
  return (
    <>
      <h1 className="mb-4 text-2xl font-bold">Results for “{search}”</h1>
      <ProductGrid key={search} initial={initial} search={search} sortable emptyMessage="Nothing matched. Try a shorter or different word." />
    </>
  );
}
