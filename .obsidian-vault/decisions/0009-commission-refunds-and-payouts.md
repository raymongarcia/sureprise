---
title: Commission, refunds and payouts
date: 2026-12-27
status: accepted
---

# ADR: Commission, refunds and payouts

## Context

Step 4 of the marketplace (ADR 0006). Sureprise collects every payment, so it has to know what each seller is owed, give
money back when something goes wrong, and never pay or refund the same money twice. The rules follow the research in
`.obsidian-vault/research/marketplace-payouts-commission-refunds.md`.

## Decision

**Rules**, which an admin can change at `/admin/settings`:

- **10% of product sales**, nothing on delivery. An order keeps the rate it was placed with. A shop can have its own rate.
- A seller is paid when the buyer confirms, or **14 days after shipping**. An open problem holds the money.
- A buyer reports a problem per shop until that part is in a payout. An admin refunds all, some or none of it. The refund
  comes out of what the seller earns, and the commission on it is given back.
- Tax withholding exists but is 0% until an accountant confirms the rate.

**How the money is kept right:**

- **Postgres works out what a part earns**, in the generated column `earned_centavos`. Nothing else calculates it.
- `paid_out_centavos` is how much of it is in payouts. The difference is what is owed. After a late refund it is negative,
  and the next payout takes it back.
- **A payout is prepared, then sent.** Preparing fixes the amount and the account, so nothing changes while an admin makes
  the transfer.
- **A refund is saved before PayMongo is asked**, and its id is the idempotency key. A refusal undoes it and opens a problem.
  No answer leaves it open: nothing is assumed, trying again is allowed for 24 hours, and after that an admin records what
  PayMongo's dashboard shows.
- **QR Ph refunds are made by hand** in PayMongo's dashboard and recorded on the site. They use a separate process, in which
  the customer has to open a link.
- Reporting a problem and preparing a payout lock the same row, so one of them always sees the other.

## Consequences

- An admin sends the money by bank or GCash. The site only records it.
- PayMongo keeps its own fee on a refund, so each refund costs Sureprise that fee.
- PayMongo must hold enough balance for refunds. Do not withdraw everything.
- Sellers who are suspended are left out of payouts until an admin restores them.
- Accepted refunds are followed up during maintenance, which runs once a day on Vercel's free plan.
