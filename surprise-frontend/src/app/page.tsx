import Image from "next/image";
import Link from "next/link";
import box from "@/assets/surprise-box.png";
import { HeroVideo } from "@/components/hero-video";
import { ProductCard } from "@/components/product-card";
import { ProductGrid } from "@/components/product-grid";
import { SaleCountdown } from "@/components/sale-countdown";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { getCategories, getProducts, getSaleProducts } from "@/server/catalog";

// Fails the build if this page ever starts doing work on every request.
export const ensureStatic = "navigation";

const heroVideo = process.env.NEXT_PUBLIC_HERO_VIDEO_URL;

export default function HomePage() {
  return (
    <>
      <Hero />
      <Trending />
      <Categories />
      <JustForYou />
    </>
  );
}

function Hero() {
  return (
    <section className={cn("relative overflow-hidden", heroVideo ? "bg-slate-900 text-white" : "bg-pink-300 text-slate-900")}>
      {heroVideo && (
        <>
          <HeroVideo src={heroVideo} />
          <div className="absolute inset-0 bg-black/40" />
        </>
      )}
      <div className="page-container relative flex min-h-[24rem] items-center justify-between gap-8 py-12">
        <div className="max-w-xl">
          <h1 className="text-5xl font-bold tracking-tight sm:text-6xl">Sureprise</h1>
          <p className="mt-4 text-lg">Surprise boxes and gifts for birthdays, anniversaries, weddings and every occasion in between.</p>
          <Button size="lg" className="mt-8" asChild>
            <Link href="/categories">Find a surprise</Link>
          </Button>
        </div>
        {!heroVideo && <Image src={box} alt="" preload sizes="288px" className="hidden w-72 md:block" />}
      </div>
    </section>
  );
}

async function Trending() {
  const products = await getSaleProducts();
  const endsAt = products[0]?.saleEndsAt;
  if (!endsAt) return null;
  return (
    <section aria-labelledby="trending" className="page-container py-14">
      <h2 id="trending" className="text-2xl font-bold">
        Trending Surprises!
      </h2>
      <div className="flex flex-wrap gap-x-10">
        <p>On Sale Now</p>
        <p className="font-bold text-red-700">
          <SaleCountdown endsAt={endsAt} />
        </p>
      </div>
      <ul className="mt-6 grid grid-cols-2 gap-4 rounded-xl bg-slate-600 p-4 sm:p-8 lg:grid-cols-4">
        {products.map((product) => (
          <li key={product.id}>
            <ProductCard product={product} />
          </li>
        ))}
      </ul>
    </section>
  );
}

async function Categories() {
  const categories = await getCategories();
  return (
    <section aria-labelledby="categories" className="page-container pb-14">
      <h2 id="categories" className="text-2xl font-bold">
        Categories
      </h2>
      <ul className="mt-6 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8">
        {categories.map((category) => (
          <li key={category.id}>
            <Link
              href={`/categories/${category.slug}`}
              className="flex h-32 items-center justify-center border border-white/60 bg-pink-300 p-2 text-center text-sm font-medium text-slate-800 transition-colors hover:bg-slate-300 lg:h-40"
            >
              {category.name}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

async function JustForYou() {
  const initial = await getProducts({ sort: "popular" });
  return (
    <section aria-labelledby="just-for-you" className="page-container pb-14">
      <h2 id="just-for-you" className="mb-6 text-2xl font-bold">
        Just For You
      </h2>
      <ProductGrid initial={initial} />
    </section>
  );
}
