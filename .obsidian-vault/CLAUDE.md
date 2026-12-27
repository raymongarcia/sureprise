# CLAUDE.md — sureprise

## Project

Sureprise is a marketplace for surprise boxes and gifts in the Philippines, where approved sellers have their own shops.
The app is in `surprise-frontend/`. Its `README.md` explains how to run, test and deploy it.

## Tech Stack

| Layer           | Tool                                                      |
| --------------- | --------------------------------------------------------- |
| Language        | TypeScript 6                                              |
| Framework       | Next.js 16 (Cache Components), React 19, Tailwind 4       |
| Database        | Postgres with Drizzle, Redis for sessions and rate limits |
| Login, payments | Better Auth, PayMongo                                     |
| Tests           | Vitest, Playwright, k6                                    |
| Package manager | npm                                                       |

## Current State

Update this section every time you return after a break. Thirty seconds here saves five minutes of re-orientation.

Last updated: 2026-12-27 (rebuild and marketplace steps 1 to 4 done, step 5 not started)

### Built

- Home, category, product and search pages
- Accounts: register, confirm email, login, reset password, change name and password
- Cart, checkout, delivery fee by area, stock holds, PayMongo payment, order pages
- Marketplace step 1: seller applications, admin approval and suspension, shop pages, products owned by sellers
- Marketplace step 2: seller dashboard with products, photos, stock and sales
- Marketplace step 3: cart, delivery fees and orders split by seller, shipping status, emails to sellers and buyers
- Marketplace step 4: problems, refunds, commission, payouts, admin pages for orders, payouts and settings
- Scheduled maintenance: closes unpaid orders, recovers missed payments, ends sales

### In progress

Marketplace (ADR 0006), steps 1 to 4 of 5 done. A redesign of the buyer pages comes next, then step 5: security and load
tests. Load numbers in ADR 0003 are from before the marketplace.

### Broken / Blocked

- Needs accounts and keys for PayMongo, Neon, Upstash and Resend
- The home page video is gone from Mux. Host it again and set `NEXT_PUBLIC_HERO_VIDEO_URL`

### Not yet implemented or verified

- Not verified: the real PayMongo API, webhook and refunds, Vercel Blob and Redis (tests use stand-ins)
- Payouts are sent by hand and recorded on the site. QR Ph refunds are made in PayMongo's dashboard
- The tax and liability rules for marketplaces need checking with an accountant
- The standard delivery fees are examples (100 and 200 pesos). Set real ones with `npm run delivery`
- The sample products have no photos. No reviews, blog or map
- Footer pages (terms, privacy, FAQs and others) have no content

## Key Decisions Made

These are settled. Do not reopen them without a good reason. ADRs live in `.obsidian-vault/decisions/`.

- AI context file lives in the vault and is imported by the root `CLAUDE.md` (ADR 0001).
- Rebuilt on Next.js 16, Postgres, Better Auth, Redis and PayMongo (ADR 0002).
- Public pages are static and identical for every visitor (ADR 0003).
- Orders hold stock before payment, and only the webhook marks them paid (ADR 0004).
- Delivery is charged by area, with amounts the seller sets (ADR 0005).
- Marketplace where an admin approves each seller (ADR 0006).
- Sellers manage their own products, and saving refreshes only their pages (ADR 0007).
- A buyer pays once, and the order splits into a part for each seller (ADR 0008).
- Commission of 10%, payouts after 14 days, and refunds decided by an admin (ADR 0009).

## File Map

```
sureprise/
├── CLAUDE.md                     # Pointer that imports this file
├── .obsidian-vault/              # Obsidian knowledge base
│   ├── CLAUDE.md                 # ← you are here; AI context file
│   ├── 00-inbox.md               # Unprocessed notes and quick captures
│   ├── Dashboard.md              # Dataview: open bugs, open specs, recent decisions
│   ├── daily/                    # Daily notes, one file per session
│   ├── specs/                    # Feature specs before coding starts
│   ├── research/                 # Findings with their sources
│   ├── decisions/                # ADRs (NNNN-short-title.md) and _template-adr.md
│   ├── bugs/                     # Bug reports and investigation notes
│   └── retro/                    # Retrospectives and lessons learned
├── surprise-frontend/            # The shop
│   ├── src/app/                  # Pages and API routes
│   ├── src/components/           # Shared interface parts
│   ├── src/server/               # Catalog, orders, payments, login (server only)
│   ├── src/lib/                  # Helpers used on both sides
│   ├── src/db/, drizzle/         # Schema and migrations
│   ├── tests/                    # unit, integration, e2e
│   └── load/                     # k6 load test
├── docs/agents/                  # Config for the mattpocock engineering skills
└── graphify-out/                 # Code knowledge graph (graphify)
```

## How to Work on This Project

1. Inspect the existing code (use the graphify graph first) and the relevant ADRs.
2. Explain the plan, and wait for approval when a decision affects architecture, data structure or scope.
3. Implement in small increments, with tests alongside each feature.
4. Run the relevant tests and report the results. Never claim a feature is complete without testing it.
5. Record new decisions as ADRs, and update **Current State** before you stop.

## Do Not

- **Do not refactor a file just because it looks cleaner.** Only touch code related to the current task.
- **Do not commit secrets** (`.env`, keys, credentials).
- **Do not install Obsidian plugins that store data in a proprietary format.** Vault notes stay portable plain Markdown.
