---
title: Orders hold stock before payment, and only PayMongo's webhook marks them paid
date: 2026-12-27
status: accepted
---

# ADR: Orders hold stock before payment, and only PayMongo's webhook marks them paid

## Context

Many people may buy the last item at once, close the payment page, click twice, or pay late. PayMongo may repeat a
notification or fail to deliver it, and its checkout sessions never expire on their own.

## Decision

- Placing an order takes the stock in the same transaction, for 30 minutes. A database constraint forbids negative stock.
- The server decides the price. The total the buyer saw is only compared, and a difference sends them back to the cart.
- An order becomes paid only through the signed webhook, or when maintenance finds the payment at PayMongo.
- Stock is returned only after the PayMongo session is closed, so a released item can no longer be paid for.
- Money that does not match its order sets `needs_attention`. The code never guesses or refunds by itself.
- Buyers need an account with a confirmed email, and can hold three unpaid orders at most.

## Consequences

- Someone has to look for `needs_attention` orders. There is no admin page yet.
- No delivery fee is charged. The rules for one have not been decided.
- The tests use a fake PayMongo. Its real behaviour must be confirmed with test keys before launch.
