---
title: Public pages are static and identical for every visitor
date: 2026-12-27
status: accepted
---

# ADR: Public pages are static and identical for every visitor

## Context

Most traffic is people browsing. If each view ran queries, the database would limit how many people could visit.

## Decision

- Home, category, product and login pages export `ensureStatic = "navigation"`. The build fails if one starts doing
  work per request. They refresh every five minutes, and the 1,000 best sellers are built ahead of time.
- The cart is a cookie of product ids and quantities. The cart count and login link are filled in by the browser.
- Cart, checkout, account, order and search pages export `ensureStatic = "prefetch"`. Without it, Next.js ran the cart
  query for every visitor on every page, because the header links to it, and showed outdated carts.
- Lists use keyset paging and one plain index per sort order. Do not use `.desc()` in Drizzle indexes: it adds
  `NULLS LAST`, which `ORDER BY x DESC` cannot use. A test checks the query plans.

## Consequences

- Prices and stock on public pages can be five minutes old. The cart and checkout always read the database.
- Carts do not follow a person to another device.
- Caching the header and footer separately was tried and measured. It did not help.
- Measured on one development PC, with one server process, 50,000 products and 1,000 visitors clicking every three
  seconds on average: no failed requests, 95% answered within 60 ms. Pages nobody has opened yet are the limit, at
  about 70 per second per process. More processes raise it.
