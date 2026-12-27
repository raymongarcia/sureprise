"use client";

import { Minus, Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { MAX_LINE_QUANTITY } from "@/lib/cart";
import { updateCart } from "./browser-state";
import { Button } from "./ui/button";

type Props = { productId: number; name: string; quantity: number; stock: number };

export function CartQuantity({ productId, name, quantity, stock }: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const change = (next: number) => {
    updateCart(productId, next);
    startTransition(() => router.refresh());
  };
  return (
    <div className="flex items-center gap-1" aria-busy={pending}>
      <Button variant="outline" size="icon" aria-label={`Remove one ${name}`} disabled={pending || quantity <= 1} onClick={() => change(Math.min(quantity - 1, Math.max(stock, 1)))}>
        <Minus aria-hidden />
      </Button>
      <span className="w-8 text-center tabular-nums" aria-label={`Quantity ${quantity}`}>
        {quantity}
      </span>
      <Button variant="outline" size="icon" aria-label={`Add one ${name}`} disabled={pending || quantity >= Math.min(stock, MAX_LINE_QUANTITY)} onClick={() => change(quantity + 1)}>
        <Plus aria-hidden />
      </Button>
      <Button variant="ghost" size="icon" aria-label={`Remove ${name} from cart`} disabled={pending} onClick={() => change(0)}>
        <Trash2 aria-hidden />
      </Button>
    </div>
  );
}
