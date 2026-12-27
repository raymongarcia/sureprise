import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CategoryBrowser } from "@/components/category-browser";
import { getCategories } from "@/server/catalog";

export const ensureStatic = "navigation";

type Props = PageProps<"/categories/[slug]">;

async function findCategory(params: Props["params"]) {
  const { slug } = await params;
  const categories = await getCategories();
  return categories.find((category) => category.slug === slug) ?? notFound();
}

export async function generateStaticParams() {
  return (await getCategories()).map(({ slug }) => ({ slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: (await findCategory(params)).name };
}

export default async function CategoryPage({ params }: Props) {
  return <CategoryBrowser category={await findCategory(params)} />;
}
