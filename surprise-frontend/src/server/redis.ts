import "server-only";
import Redis from "ioredis";
import { env } from "@/lib/env";

function connect(): Redis | null {
  const url = env().REDIS_URL;
  if (!url) return null;
  const client = new Redis(url, {
    connectTimeout: 2_000,
    // Redis only ever speeds things up here, so give up quickly and use the fallback.
    commandTimeout: 500,
    maxRetriesPerRequest: 1,
  });
  client.on("error", (error) => console.error("Redis error:", error.message));
  return client;
}

const globals = globalThis as typeof globalThis & { __surepriseRedis?: Redis | null };
export const redis = globals.__surepriseRedis === undefined ? (globals.__surepriseRedis = connect()) : globals.__surepriseRedis;

/** Runs a Redis command, returning `fallback` when Redis is absent, down or slow. */
export async function withRedis<T>(command: (client: Redis) => Promise<T>, fallback: T): Promise<T> {
  if (!redis || !["ready", "connect", "connecting", "wait"].includes(redis.status)) return fallback;
  try {
    return await command(redis);
  } catch (error) {
    console.error("Redis command failed:", error instanceof Error ? error.message : error);
    return fallback;
  }
}

// One script so a crash between the two commands can never leave a counter that never expires.
const INCREMENT = `
local count = redis.call('INCR', KEYS[1])
if count == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end
return count`;

/** Counts hits on `key` in a fixed window. Returns 0 when Redis is unavailable. */
export function increment(key: string, ttlSeconds: number): Promise<number> {
  return withRedis(async (client) => Number(await client.eval(INCREMENT, 1, key, ttlSeconds)), 0);
}
