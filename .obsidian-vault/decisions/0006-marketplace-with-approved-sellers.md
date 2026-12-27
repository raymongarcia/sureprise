---
title: Sureprise is a marketplace where an admin approves each seller
date: 2026-12-27
status: accepted
---

# ADR: Sureprise is a marketplace where an admin approves each seller

## Context

Many sellers will list products, not only Sureprise. According to tax firm summaries, a marketplace in the Philippines
has to check that its sellers are registered with the BIR, withhold tax from what it pays them, and may be liable when
a seller fails a buyer. An accountant still has to confirm this.

## Decision

The marketplace is built in five steps: (1) applications, approval and products owned by sellers, (2) seller dashboard,
(3) cart, delivery fees and orders split by seller, (4) admin page, commission and payout report, (5) security and load
tests. To start, Sureprise collects all payments and pays sellers itself. This record covers step 1.

- Anyone with a confirmed account may apply. An admin approves before the shop exists for buyers. One account has one shop.
- **Private details have their own table.** `sellers` holds only what buyers may see. The TIN, address and BIR certificate
  are in `seller_details`.
- **An application cannot change while it is being reviewed.** Each time it is sent its `revision` goes up, and a decision
  only counts for the revision the admin was looking at.
- **Postgres hides suspended sellers.** `products.seller_approved` follows `sellers.approved` through a foreign key with
  `ON UPDATE CASCADE`. Every query for buyers uses the `visible` condition, which the indexes are built for.
- **Admin rights are read from the database on every request**, never from the session. Only `npm run admin` grants them.
- **BIR certificates are stored in Postgres**, up to 3 MB each. They are private, few, and read once or twice, so a file
  service was not worth another way to leak them. Product photos will use Vercel Blob in step 2.

## Consequences

- Products that existed before belong to the shop "Sureprise". The first admin becomes its owner.
- Until step 2, sellers can be approved but cannot add products. Until step 3, an order is not split by seller and one
  set of delivery fees covers every shop.
- Orders placed before a suspension stay valid. Someone has to decide what happens to them.
- The database grows by up to 3 MB per seller. Move the certificates to private file storage if that becomes a burden.
