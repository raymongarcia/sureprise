import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Client } from "pg";

/** Rebuilds the test database from the migrations, so the migrations are tested too. */
export default async function setup() {
  const connectionString =
    process.env.TEST_DATABASE_URL ?? "postgres://postgres@127.0.0.1:54329/sureprise_test";
  if (!new URL(connectionString).pathname.endsWith("_test")) {
    throw new Error("Refusing to erase a database whose name does not end in _test");
  }
  const client = new Client({ connectionString });
  await client.connect().catch(() => {
    throw new Error("The test database is not running. Start it with: npm run db:start");
  });
  await client.query("DROP SCHEMA IF EXISTS drizzle CASCADE; DROP SCHEMA public CASCADE; CREATE SCHEMA public");
  await migrate(drizzle(client), { migrationsFolder: "./drizzle" });
  await client.end();
}
