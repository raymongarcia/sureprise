import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { env } from "@/lib/env";
import * as schema from "./schema";

function createPool() {
  const pool = new Pool({
    connectionString: env().DATABASE_URL,
    max: env().DB_POOL_MAX,
    // Fail fast under overload instead of queueing requests until everything times out.
    connectionTimeoutMillis: 5_000,
    query_timeout: 10_000,
    // Give connections back quickly: serverless instances go idle without shutting down.
    idleTimeoutMillis: 5_000,
  });
  // An idle connection dropped by the server must not crash the process.
  pool.on("error", (error) => console.error("Postgres idle connection error:", error.message));
  return pool;
}

// Reused across hot reloads in development, which would otherwise leak a pool per edit.
const globals = globalThis as typeof globalThis & { __surepriseDbPool?: Pool };
export const pool = (globals.__surepriseDbPool ??= createPool());

export const db = drizzle(pool, { schema });
export type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
