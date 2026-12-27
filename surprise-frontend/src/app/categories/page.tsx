import type { Metadata } from "next";
import { CategoryBrowser } from "@/components/category-browser";

export const ensureStatic = "navigation";
export const metadata: Metadata = { title: "All products" };

export default function AllProductsPage() {
  return <CategoryBrowser />;
}
