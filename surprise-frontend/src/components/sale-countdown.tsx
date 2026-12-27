"use client";

import { useSyncExternalStore } from "react";

function subscribe(onTick: () => void) {
  const timer = setInterval(onTick, 1000);
  return () => clearInterval(timer);
}

const pad = (value: number) => String(value).padStart(2, "0");

/** Counts down to a real sale end. Checkout uses the database clock, not this one. */
export function SaleCountdown({ endsAt }: { endsAt: string }) {
  const now = useSyncExternalStore(subscribe, () => Math.floor(Date.now() / 1000), () => null);
  if (now === null) return <span className="invisible">Sale ends in: 00:00:00</span>;
  const left = Math.max(0, Math.floor(new Date(endsAt).getTime() / 1000) - now);
  if (left === 0) return <span>Sale ended</span>;
  const days = Math.floor(left / 86_400);
  const clock = `${pad(Math.floor((left % 86_400) / 3600))}:${pad(Math.floor((left % 3600) / 60))}:${pad(left % 60)}`;
  return (
    <span role="timer" className="tabular-nums">
      Sale ends in: {days > 0 && `${days}d `}
      {clock}
    </span>
  );
}
