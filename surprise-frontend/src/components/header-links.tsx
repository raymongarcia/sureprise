"use client";

import { ChevronDown, ShoppingCart } from "lucide-react";
import Link from "next/link";
import { useRef, type ReactNode } from "react";
import { useCartCount, useSignedInHint } from "./browser-state";
import { Button } from "./ui/button";

export function AccountLink() {
  const signedIn = useSignedInHint();
  return (
    <Button variant="outline" asChild>
      <Link href={signedIn ? "/account" : "/login"}>{signedIn ? "Account" : "Login"}</Link>
    </Button>
  );
}

export function CartLink() {
  const count = useCartCount();
  return (
    <Button variant="ghost" asChild>
      <Link href="/cart">
        <ShoppingCart aria-hidden />
        My Cart
        {count > 0 && (
          <span className="min-w-5 rounded-full bg-pink-300 px-1.5 text-center text-xs leading-5 text-slate-900">
            {count}
            <span className="sr-only"> items</span>
          </span>
        )}
      </Link>
    </Button>
  );
}

export function Menu({ id, label, variant, children }: { id: string; label: string; variant: "ghost" | "outline"; children: ReactNode }) {
  const menu = useRef<HTMLDivElement>(null);
  return (
    <>
      <Button variant={variant} type="button" popoverTarget={id}>
        {label}
        <ChevronDown aria-hidden />
      </Button>
      <div
        ref={menu}
        id={id}
        popover="auto"
        className="menu-popover overflow-y-auto rounded-md border bg-background p-2 shadow-lg"
        // The header stays mounted between pages, so close the menu when one of its links is followed.
        onClick={(event) => {
          if ((event.target as Element).closest("a")) menu.current?.hidePopover();
        }}
      >
        {children}
      </div>
    </>
  );
}
