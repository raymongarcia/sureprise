import "server-only";
import { increment, redis } from "./redis";

const local = new Map<string, { count: number; resetsAt: number }>();

/** Per-process counter, used only when no Redis is configured (local development). */
function incrementLocally(key: string, windowSeconds: number): number {
  const now = Date.now();
  if (local.size > 10_000) {
    for (const [name, entry] of local) if (entry.resetsAt <= now) local.delete(name);
  }
  const entry = local.get(key);
  if (!entry || entry.resetsAt <= now) {
    local.set(key, { count: 1, resetsAt: now + windowSeconds * 1000 });
    return 1;
  }
  return ++entry.count;
}

/**
 * Returns true while `key` is within `limit` hits per window. If Redis goes down requests are allowed:
 * a shop that stops selling is worse than a limiter that pauses.
 */
export async function withinRateLimit(key: string, limit: number, windowSeconds: number): Promise<boolean> {
  const count = redis ? await increment(`rate:${key}`, windowSeconds) : incrementLocally(key, windowSeconds);
  return count <= limit;
}

/** The host's proxy sets x-forwarded-for. Its first entry is the visitor. */
export function clientIp(headers: Headers): string {
  return headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
}
