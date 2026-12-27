import { formatPeso } from "@/lib/money";
import { cn } from "@/lib/utils";

export function Price({ now, was, className }: { now: number; was: number | null; className?: string }) {
  if (was === null) return <p className={cn("font-semibold", className)}>{formatPeso(now)}</p>;
  return (
    <p className={cn("font-semibold", className)}>
      <span className="sr-only">Sale price </span>
      <span className="text-red-700">{formatPeso(now)}</span>
      <span className="sr-only">, regular price </span>
      <s className="ml-2 text-[0.8em] font-normal text-muted-foreground">{formatPeso(was)}</s>
    </p>
  );
}
