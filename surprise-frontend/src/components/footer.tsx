import Link from "next/link";
import { FOOTER, PHONE } from "@/lib/site";
import { Button } from "./ui/button";

export function Footer() {
  return (
    <footer className="bg-white py-12">
      <div className="page-container">
        <div className="grid gap-4 sm:grid-cols-3">
          <Button className="h-20 text-base" asChild>
            <Link href="/categories">Shop all surprises</Link>
          </Button>
          <Button className="h-20 text-base" asChild>
            <Link href="/account">Track your orders</Link>
          </Button>
          <Button className="h-20 text-base" asChild>
            <a href={PHONE.href}>Call {PHONE.display}</a>
          </Button>
        </div>
        <div className="mt-12 flex flex-wrap gap-x-20 gap-y-8 text-sm">
          {FOOTER.map((column) => (
            <section key={column.title}>
              <h2 className="font-semibold">{column.title}</h2>
              <ul className="mt-3 space-y-2 text-muted-foreground">
                {column.entries.map(({ label, href }) => (
                  <li key={label}>
                    {href?.startsWith("/") ? (
                      <Link href={href} className="hover:underline">
                        {label}
                      </Link>
                    ) : href ? (
                      <a href={href} className="hover:underline">
                        {label}
                      </a>
                    ) : (
                      label
                    )}
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </div>
    </footer>
  );
}
