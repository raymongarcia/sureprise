import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { withinRateLimit } from "@/server/rate-limit";
import { redis } from "@/server/redis";

afterAll(async () => {
  await redis?.quit();
});

// Uses Redis when TEST_REDIS_URL is set, and the in-memory counter otherwise.
describe(`rate limit (${process.env.REDIS_URL ? "Redis" : "in memory"})`, () => {
  it("allows exactly the limit, even when requests arrive together", async () => {
    const key = randomUUID();
    const results = await Promise.all(Array.from({ length: 30 }, () => withinRateLimit(key, 10, 60)));
    expect(results.filter(Boolean)).toHaveLength(10);
  });

  it("starts again after the window", async () => {
    const key = randomUUID();
    expect(await withinRateLimit(key, 1, 1)).toBe(true);
    expect(await withinRateLimit(key, 1, 1)).toBe(false);
    await new Promise((resolve) => setTimeout(resolve, 1_100));
    expect(await withinRateLimit(key, 1, 1)).toBe(true);
  });
});
