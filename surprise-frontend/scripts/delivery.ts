// Shows or changes the standard delivery fees, which apply to sellers who have not set their own. Amounts are in pesos.
//   npm run delivery                                   shows the current fees
//   npm run delivery metro-manila 120                  sets the fee
//   npm run delivery metro-manila 120 free-over 2000   also makes delivery free from 2,000 pesos of products
//   npm run delivery metro-manila 120 free-over none   stops offering free delivery
// Plain words instead of --options, because npm in PowerShell does not pass those on.
import "./load-env";
import { Client } from "pg";

function toCentavos(raw: string | undefined): number {
  if (!raw || !/^\d{1,6}(\.\d{1,2})?$/.test(raw)) throw new Error(`"${raw ?? ""}" is not an amount in pesos, such as 120 or 99.50`);
  return Math.round(Number(raw) * 100);
}

async function main() {
  const [slug, fee, option, freeOver] = process.argv.slice(2);
  if (option && option !== "free-over") throw new Error(`Unknown word "${option}". Did you mean free-over?`);
  // Read every value before connecting, so a typo changes nothing.
  const change = slug
    ? { fee: toCentavos(fee), setFreeOver: Boolean(option), freeOver: option && freeOver !== "none" ? toCentavos(freeOver) : null }
    : null;

  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set");
  const client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    if (change) {
      const { rowCount } = await client.query(
        `UPDATE delivery_zones
         SET fee_centavos = $2,
             free_over_centavos = CASE WHEN $3::boolean THEN $4::int ELSE free_over_centavos END,
             is_placeholder = false
         WHERE slug = $1`,
        [slug, change.fee, change.setFreeOver, change.freeOver],
      );
      if (rowCount === 0) throw new Error(`There is no area called "${slug}". Run "npm run delivery" to see them.`);
    }
    const { rows } = await client.query("SELECT * FROM delivery_zones ORDER BY fee_centavos");
    console.log(`Standard delivery fees in ${new URL(process.env.DATABASE_URL).hostname}:`);
    for (const row of rows) {
      const free = row.free_over_centavos === null ? "never free" : `free from ${row.free_over_centavos / 100} pesos`;
      const note = row.is_placeholder ? "  <- example, not a real price yet" : "";
      console.log(`  ${row.slug.padEnd(14)} ${String(row.fee_centavos / 100).padStart(7)} pesos, ${free}${note}`);
    }
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
