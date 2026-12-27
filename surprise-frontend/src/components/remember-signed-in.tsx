"use client";

import { useEffect } from "react";
import { setSignedInHint } from "./browser-state";

/** Rendered on signed-in pages, to cover people who arrive already signed in, such as from an email link. */
export function RememberSignedIn() {
  useEffect(() => setSignedInHint(true), []);
  return null;
}
