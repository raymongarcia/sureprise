import { Phone } from "lucide-react";
import Form from "next/form";
import Image from "next/image";
import Link from "next/link";
import logo from "@/assets/surprise-box.png";
import { FEATURED, PHONE } from "@/lib/site";
import { getCategories } from "@/server/catalog";
import { AccountLink, CartLink, Menu } from "./header-links";
import { Button } from "./ui/button";
import { Input } from "./ui/field";

export async function Header() {
  const categories = await getCategories();
  return (
    <header className="bg-white">
      <div className="page-container flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-3">
        <nav aria-label="Main" className="flex items-center max-sm:[&>*]:px-2">
          <Button variant="ghost" asChild>
            <Link href="/">Home</Link>
          </Button>
          <Menu id="featured-menu" label="Category" variant="ghost">
            <ul className="grid gap-1 md:w-[36rem] md:grid-cols-2">
              {FEATURED.map((item) => (
                <li key={item.title}>
                  <Link href={item.href} className="block rounded-md p-3 hover:bg-accent">
                    <span className="block text-sm font-medium">{item.title}</span>
                    <span className="mt-1 block text-sm text-muted-foreground">{item.description}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </Menu>
          <Button variant="ghost" asChild>
            <Link href="/categories">Products</Link>
          </Button>
        </nav>
        <div className="flex items-center gap-4">
          <Link href="/sell" className="hidden text-sm hover:underline lg:block">
            Sell on Sureprise
          </Link>
          <a href={PHONE.href} className="hidden items-center gap-2 text-sm hover:underline sm:flex">
            <Phone aria-hidden className="size-4" />
            {PHONE.display}
          </a>
          <AccountLink />
        </div>
      </div>
      <hr />
      <div className="page-container flex flex-wrap items-center justify-between gap-x-6 gap-y-3 py-4">
        <Link href="/" className="flex items-center gap-3 text-lg font-bold italic">
          <Image src={logo} alt="" width={24} height={24} />
          <span>
            <span className="text-purple-500">S</span>ureprise
          </span>
        </Link>
        <div className="order-last flex w-full gap-2 md:order-none md:w-auto md:flex-1 md:justify-start">
          <Form action="/search" role="search" className="flex-1 md:max-w-xs">
            <Input type="search" name="q" placeholder="Search" aria-label="Search products" maxLength={64} required />
          </Form>
          <Menu id="all-categories-menu" label="All Categories" variant="outline">
            <ul className="w-56">
              {categories.map((category) => (
                <li key={category.id}>
                  <Link href={`/categories/${category.slug}`} className="block rounded-sm px-2 py-1.5 text-sm hover:bg-accent">
                    {category.name}
                  </Link>
                </li>
              ))}
            </ul>
          </Menu>
        </div>
        <CartLink />
      </div>
    </header>
  );
}
