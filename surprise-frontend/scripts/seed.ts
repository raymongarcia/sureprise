// Fills an empty local database with SAMPLE products. Usage: npm run db:seed [-- --count 50000]
import "./load-env";
import { Client } from "pg";

const countFlag = process.argv.indexOf("--count");
const extra = countFlag > 0 ? Number(process.argv[countFlag + 1]) : 0;

async function main() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is not set");
  const { hostname } = new URL(connectionString);
  if (!["localhost", "127.0.0.1"].includes(hostname) && !process.argv.includes("--allow-remote")) {
    throw new Error(`Refusing to add sample products to ${hostname}. Pass --allow-remote if you mean it.`);
  }
  const client = new Client({ connectionString });
  await client.connect();
  try {
    // Three samples per category, using the product names and price steps from the original site.
    await client.query(`
      INSERT INTO products (slug, name, description, category_id, seller_id, seller_approved, price_centavos, was_price_centavos, sale_ends_at, stock, sales_count)
      SELECT c.slug || '-' || kind.slug,
             c.name || ' ' || kind.name,
             'Sample product. Replace this text with what is inside the ' || lower(kind.name) || ' and when it arrives.',
             c.id, shop.id, shop.approved,
             CASE WHEN c.position <= 4 AND kind.slug = 'surprise-box' THEN 99900 ELSE kind.price END,
             CASE WHEN c.position <= 4 AND kind.slug = 'surprise-box' THEN kind.price END,
             CASE WHEN c.position <= 4 AND kind.slug = 'surprise-box' THEN now() + interval '14 days' END,
             25,
             100 - c.position * 3 - kind.step
      FROM categories c
      JOIN sellers shop ON shop.slug = 'sureprise'
      CROSS JOIN (VALUES ('surprise-box', 'Surprise Box', 149900, 0),
                         ('mystery-bag', 'Mystery Bag', 99900, 1),
                         ('secret-envelope', 'Secret Envelope', 49900, 2)) AS kind(slug, name, price, step)
      ON CONFLICT (slug) DO NOTHING`);
    if (Number.isInteger(extra) && extra > 0) {
      await client.query(
        `INSERT INTO products (slug, name, description, category_id, seller_id, seller_approved, price_centavos, stock, sales_count)
         SELECT 'load-test-' || n,
                (ARRAY['Rose','Chocolate','Balloon','Teddy','Candle','Coffee','Wine','Spa','Photo','Music'])[1 + n % 10] || ' ' ||
                (ARRAY['Surprise Box','Mystery Bag','Secret Envelope','Gift Set','Hamper'])[1 + (n / 10) % 5] || ' ' || n,
                'Load test product number ' || n,
                (SELECT id FROM categories ORDER BY id OFFSET n % 16 LIMIT 1),
                shop.id, shop.approved,
                10000 + (n::bigint * 7919) % 490000,
                1000,
                (n::bigint * 104729) % 5000
         FROM generate_series(1, $1::int) AS n
         JOIN sellers shop ON shop.slug = 'sureprise'
         ON CONFLICT (slug) DO NOTHING`,
        [extra],
      );
    }
    await client.query("ANALYZE products");
    const { rows } = await client.query("SELECT count(*)::int AS total FROM products");
    console.log(`The database now has ${rows[0].total} products`);
  } finally {
    await client.end();
  }
}

void main();
