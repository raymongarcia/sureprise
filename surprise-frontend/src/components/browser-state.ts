"use client";

import { useSyncExternalStore } from "react";
import { CART_COOKIE, countCart, parseCart, serializeCart, setCartQuantity, type CartLine } from "@/lib/cart";

// The cart badge and login link read cookies in the browser. That keeps every public page identical for all
// visitors, so the CDN can serve it.
const SIGNED_IN_COOKIE = "signed_in";
const CHANGE_EVENT = "browser-state-change";
const DAY = 86_400;

function readCookie(name: string): string {
  const prefix = `${name}=`;
  const entry = document.cookie.split("; ").find((part) => part.startsWith(prefix));
  return entry ? entry.slice(prefix.length) : "";
}

function writeCookie(name: string, value: string, maxAge: number) {
  const secure = location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${name}=${value}; Path=/; Max-Age=${value ? maxAge : 0}; SameSite=Lax${secure}`;
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

function subscribe(onChange: () => void) {
  window.addEventListener(CHANGE_EVENT, onChange);
  // Picks up changes made in another tab.
  window.addEventListener("focus", onChange);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener("focus", onChange);
  };
}

const useCookie = (name: string) => useSyncExternalStore(subscribe, () => readCookie(name), () => "");

export const readCart = (): CartLine[] => parseCart(readCookie(CART_COOKIE));
const writeCart = (lines: CartLine[]) => writeCookie(CART_COOKIE, serializeCart(lines), 30 * DAY);

export const useCartCount = () => countCart(parseCart(useCookie(CART_COOKIE)));

/** Sets a product's quantity and returns what is in the cart for it afterwards. */
export function updateCart(productId: number, quantity: number): number {
  writeCart(setCartQuantity(readCart(), productId, quantity));
  return quantityInCart(productId);
}

export const quantityInCart = (productId: number) =>
  readCart().find((line) => line.productId === productId)?.quantity ?? 0;

export const clearCart = () => writeCart([]);

/** Only decides which link the header shows. Real access checks happen on the server. */
export const useSignedInHint = () => useCookie(SIGNED_IN_COOKIE) === "1";
export const setSignedInHint = (signedIn: boolean) => writeCookie(SIGNED_IN_COOKIE, signedIn ? "1" : "", 7 * DAY);
