import Link from "next/link";
import { cn } from "@/lib/utils";
import { countToShip } from "@/server/fulfilment";

/** The shop's name and the tabs shared by the seller's pages. */
export async function ShopHeader({ shop, current }: { shop: { id: number; slug: string; name: string }; current: "products" | "orders" | "delivery" | "payouts" }) {
  const toShip = await countToShip(shop.id);
  const tabs = [
    { id: "products", href: "/seller", label: "Products" },
    { id: "orders", href: "/seller/orders", label: toShip > 0 ? `Orders (${toShip} to ship)` : "Orders" },
    { id: "delivery", href: "/seller/delivery", label: "Delivery" },
    { id: "payouts", href: "/seller/payouts", label: "Payouts" },
  ];
  return (
    <div className="mb-6">
      <h1 className="text-2xl font-bold">{shop.name}</h1>
      <Link href={`/shops/${shop.slug}`} className="text-sm underline">
        See your shop page
      </Link>
      <nav aria-label="Your shop" className="mt-4 flex flex-wrap gap-2">
        {tabs.map((tab) => (
          <Link
            key={tab.id}
            href={tab.href}
            aria-current={tab.id === current ? "page" : undefined}
            className={cn("rounded-md px-3 py-1.5 text-sm hover:bg-white", tab.id === current && "bg-white font-semibold")}
          >
            {tab.label}
          </Link>
        ))}
      </nav>
    </div>
  );
}
