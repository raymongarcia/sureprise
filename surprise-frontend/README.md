# Sureprise

Marketplace for surprise boxes and gifts, where approved sellers have their own shops. Next.js 16, React 19, TypeScript, Tailwind 4, Postgres (Drizzle), Better Auth, Redis and PayMongo.

## Run it locally

Needs Node 22 or newer and PostgreSQL installed (it does not have to be running).

```sh
npm install
npm run db:start     # starts a private Postgres in .local/, separate from any other
npm run db:migrate   # creates the tables and the 16 categories
npm run db:seed      # adds 48 sample products
npm run dev          # http://localhost:3000
```

Without any keys, emails are printed in the terminal, Redis is replaced by an in-memory stand-in, and checkout
stops at the payment step. To test payments, put `PAYMONGO_SECRET_KEY` (an `sk_test_` key) in `.env.local`.
`.env.example` explains every setting.

## Check it

| Command | What it covers |
| --- | --- |
| `npm run lint`, `npm run typecheck` | Code quality and types |
| `npm run test:unit` | Cart, input validation, webhook signatures |
| `npm run test:integration` | Stock, orders, payments and queries on real Postgres (needs `db:start`) |
| `npm run test:e2e` | Whole journeys in a browser on the production build (needs `db:start`) |
| `k6 run -e VUS=1000 load/browse.js` | Load test against a running production server |

Set `TEST_REDIS_URL` to run the rate limit and browser tests with a real Redis.

## Sellers and admins

People apply at `/sell`. Once approved, they manage their products, orders and delivery
fees at `/seller`. An admin reviews applications at `/admin/sellers`, reached from the Account page. To make someone
an admin, have them register and confirm their email, then run:

```sh
npm run admin add you@example.com      # the first admin also becomes the owner of the "Sureprise" shop
npm run admin remove you@example.com
npm run admin                          # lists the admins
```

Approving, suspending and restoring a shop take effect at once. Suspending hides all of its products. The commands change
the database in `DATABASE_URL`.

## Refunds and payouts

Admins handle these at `/admin`:

- **Orders** lists everything that needs a decision: problems reported by buyers and sellers, payments that do not match,
  and refunds PayMongo did not confirm.
- **Payouts** shows what each shop is owed. Prepare the payouts, send the money by bank or GCash, then record each one.
- **Settings** holds the commission, the days before a seller is paid, and the tax withheld.

Refunds go through PayMongo, which needs enough balance to cover them. It accepts them for 30 days for QR Ph and 60 days for
cards, so decide quickly.

## Delivery fees

Each seller sets their own fees at `/seller/delivery`: one for Metro Manila, one for everywhere else. Sellers who have not
done so use the standard fees, which start as examples:

```sh
npm run delivery                                   # shows the current fees
npm run delivery metro-manila 120                  # sets a fee, in pesos
npm run delivery provinces 220 free-over 2000      # also makes delivery free from 2,000 pesos of products
npm run delivery provinces 220 free-over none      # stops offering free delivery
```

These change the database in `DATABASE_URL`. For the live shop, run them with its connection string set.

## Put it online

1. Create a Neon database, an Upstash Redis, a PayMongo account and a Resend account. In Vercel, add a Blob store for product photos.
2. In Vercel, import the repository with `surprise-frontend` as the root directory, in the region closest to the database.
3. Add the settings from `.env.example`. The build reads the catalog, so `DATABASE_URL` must be available to it.
4. Run `npm run db:migrate` with `DATABASE_URL_DIRECT` set to Neon's direct (not pooled) connection string.
5. In PayMongo, add the webhook `<APP_URL>/api/webhooks/paymongo` for `checkout_session.payment.paid` and `payment.refund.updated`, and put its secret in `PAYMONGO_WEBHOOK_SECRET`.
6. Register on the live site and make yourself an admin with `npm run admin`.
7. Set the real standard delivery fees with `npm run delivery`.
8. With a test key, buy something, refund part of it, and check both in PayMongo. Only then switch to live keys.

`vercel.json` runs maintenance once a day, the most the free plan allows. On a paid plan change the schedule to
`*/5 * * * *`, so unpaid orders are closed, and missed payment notifications and emails recovered, within minutes.

## Where things are

| Folder | Contents |
| --- | --- |
| `src/app` | Pages and API routes |
| `src/components` | Shared interface parts |
| `src/server` | Catalog, orders, payments, login. Never reaches the browser |
| `src/lib` | Small helpers used on both sides |
| `src/db`, `drizzle` | Database schema and migrations |

After changing `src/db/schema.ts`, run `npm run db:generate` and commit the new migration.
