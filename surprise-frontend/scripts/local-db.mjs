// Runs a private Postgres for development and tests, separate from any Postgres service on this machine.
// Data lives in .local/postgres. Usage: node scripts/local-db.mjs start|stop
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync } from "node:fs";
import path from "node:path";

const PORT = "54329";
const DATABASES = ["sureprise_dev", "sureprise_test", "sureprise_e2e"];
const root = path.resolve(import.meta.dirname, "..", ".local");
const data = path.join(root, "postgres");
const exe = process.platform === "win32" ? ".exe" : "";

function findBin() {
  const windowsRoot = "C:/Program Files/PostgreSQL";
  const installed = existsSync(windowsRoot)
    ? readdirSync(windowsRoot)
        .filter((version) => /^\d+$/.test(version))
        .sort((a, b) => b - a)
        .map((version) => `${windowsRoot}/${version}/bin`)
    : [];
  const candidates = [process.env.PG_BIN, ...installed, ...(process.env.PATH ?? "").split(path.delimiter)];
  const found = candidates.find((dir) => dir && existsSync(path.join(dir, `pg_ctl${exe}`)));
  if (!found) {
    console.error("PostgreSQL was not found. Install it, set PG_BIN to its bin folder, or set DATABASE_URL in .env.local.");
    process.exit(1);
  }
  return found;
}

const bin = findBin();
const run = (tool, args, options = {}) =>
  execFileSync(path.join(bin, tool + exe), args, { stdio: ["ignore", "ignore", "inherit"], ...options });
const isRunning = () => spawnSync(path.join(bin, `pg_ctl${exe}`), ["status", "-D", data]).status === 0;

const command = process.argv[2];
if (command === "start") {
  if (!existsSync(path.join(data, "PG_VERSION"))) {
    mkdirSync(root, { recursive: true });
    // "trust" is acceptable only because the server listens on this machine alone.
    run("initdb", ["-D", data, "-U", "postgres", "--auth=trust", "--encoding=UTF8", "--locale=C"]);
  }
  if (!isRunning()) {
    const options = `-p ${PORT} -c listen_addresses=127.0.0.1`;
    run("pg_ctl", ["start", "-w", "-D", data, "-l", path.join(root, "postgres.log"), "-o", options], { stdio: "ignore" });
  }
  const connection = ["-h", "127.0.0.1", "-p", PORT, "-U", "postgres"];
  const existing = execFileSync(path.join(bin, `psql${exe}`), [...connection, "-Atc", "select datname from pg_database"])
    .toString()
    .split(/\r?\n/);
  for (const name of DATABASES) if (!existing.includes(name)) run("createdb", [...connection, name]);
  console.log(`Postgres is ready on 127.0.0.1:${PORT} (${DATABASES.join(", ")})`);
} else if (command === "stop") {
  if (isRunning()) run("pg_ctl", ["stop", "-w", "-m", "fast", "-D", data]);
  console.log("Postgres is stopped");
} else {
  console.error("Usage: node scripts/local-db.mjs start|stop");
  process.exit(1);
}
