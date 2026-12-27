"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { clearCart } from "@/components/browser-state";

const POLL_MS = 3_000;
const MAX_POLLS = 40;

/** Checks for the payment confirmation for two minutes, then stops. */
export function RefreshWhilePending() {
  const router = useRouter();
  useEffect(() => {
    let polls = 0;
    const timer = setInterval(() => {
      if (++polls > MAX_POLLS) clearInterval(timer);
      else if (!document.hidden) router.refresh();
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [router]);
  return null;
}

/** Empties the cart once per order, so revisiting an old order never clears a newer cart. */
export function ClearCartOnce({ orderId }: { orderId: string }) {
  useEffect(() => {
    const key = `cart-cleared:${orderId}`;
    if (localStorage.getItem(key)) return;
    localStorage.setItem(key, "1");
    clearCart();
  }, [orderId]);
  return null;
}
