// Chooses who may approve sellers. The person must have registered and confirmed their email first.
//   npm run admin                            lists the admins
//   npm run admin add you@example.com
//   npm run admin remove you@example.com
import "./load-env";
import { Client } from "pg";

async function main() {
  const [command, email] = process.argv.slice(2);
  if (command && (!["add", "remove"].includes(command) || !email)) throw new Error("Use: npm run admin add you@example.com");
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set");
  const client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    if (command && email) {
      const { rows } = await client.query("SELECT id, email_verified FROM users WHERE email = lower($1)", [email]);
      const user = rows[0];
      if (!user) throw new Error(`Nobody has registered with ${email}`);
      if (command === "add" && !user.email_verified) throw new Error(`${email} has not confirmed their email yet`);
      await client.query("UPDATE users SET is_admin = $2 WHERE id = $1", [user.id, command === "add"]);
      if (command === "add") {
        // The first admin also becomes the owner of the Sureprise shop.
        const claimed = await client.query(
          `UPDATE sellers SET owner_id = $1
           WHERE slug = 'sureprise' AND owner_id IS NULL AND NOT EXISTS (SELECT 1 FROM sellers WHERE owner_id = $1)`,
          [user.id],
        );
        if (claimed.rowCount) console.log(`${email} now owns the Sureprise shop`);
      }
    }
    const { rows: admins } = await client.query("SELECT email FROM users WHERE is_admin ORDER BY email");
    console.log(admins.length ? `Admins:\n${admins.map((admin) => `  ${admin.email}`).join("\n")}` : "There are no admins yet");
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
