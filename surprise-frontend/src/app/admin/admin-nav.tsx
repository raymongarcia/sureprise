import Link from "next/link";
import { cn } from "@/lib/utils";

const TABS = { orders: "Orders", payouts: "Payouts", sellers: "Sellers", settings: "Settings" };

export function AdminNav({ current }: { current: keyof typeof TABS }) {
  return (
    <nav aria-label="Admin" className="mb-6 flex flex-wrap gap-2">
      {Object.entries(TABS).map(([id, label]) => (
        <Link
          key={id}
          href={`/admin/${id}`}
          aria-current={id === current ? "page" : undefined}
          className={cn("rounded-md px-3 py-1.5 text-sm hover:bg-white", id === current && "bg-white font-semibold")}
        >
          {label}
        </Link>
      ))}
    </nav>
  );
}
