"use client";

import Link from "next/link";
import { useState } from "react";
import { MAX_CART_LINES, MAX_LINE_QUANTITY } from "@/lib/cart";
import { quantityInCart, updateCart } from "./browser-state";
import { Button } from "./ui/button";

export function AddToCart({ productId, stock }: { productId: number; stock: number }) {
  const [message, setMessage] = useState<string | null>(null);

  function add() {
    const before = quantityInCart(productId);
    const limit = Math.min(MAX_LINE_QUANTITY, stock);
    if (before >= limit) {
      setMessage(`You already have the maximum of ${limit} in your cart.`);
      return;
    }
    const after = updateCart(productId, before + 1);
    setMessage(after > before ? `Added. You have ${after} in your cart.` : `Your cart is full (${MAX_CART_LINES} different products).`);
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-3">
        <Button variant="brand" size="lg" onClick={add} disabled={stock === 0}>
          {stock === 0 ? "Sold out" : "Add to Cart"}
        </Button>
        <Button variant="outline" size="lg" asChild>
          <Link href="/cart">View cart</Link>
        </Button>
      </div>
      <p role="status" className="min-h-5 text-sm">
        {message}
      </p>
    </div>
  );
}
