/** Runs once when a server starts, so missing settings show up at deploy time instead of at checkout. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NODE_ENV !== "production") return;
  const { DEV_AUTH_SECRET, env, missingForProduction } = await import("@/lib/env");
  const current = env();
  if (current.BETTER_AUTH_SECRET === DEV_AUTH_SECRET) {
    throw new Error("BETTER_AUTH_SECRET still has the public development value. Anyone could forge a login.");
  }
  const missing = missingForProduction(current);
  if (missing.length > 0) console.error(`Not ready for customers. Missing settings: ${missing.join(", ")}`);
}
