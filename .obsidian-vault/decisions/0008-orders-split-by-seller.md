---
title: A buyer pays once, and the order splits into a part for each seller
date: 2026-12-27
status: accepted
---

# ADR: A buyer pays once, and the order splits into a part for each seller

## Context

Step 3 of the marketplace (ADR 0006). A cart can hold products from several shops. Each shop ships separately and charges
its own delivery fee, while the buyer should pay only once.

## Decision

- `orders` stays the payment: one total, one PayMongo session. `seller_orders` holds each seller's part, with its delivery
  fee and shipping status, identified by order and seller together. Items belong to a part.
- A part goes from **unpaid** to **to ship** when the money arrives, to **shipped** when the seller says so, and to
  **received** when the buyer says so. Only the buyer can confirm, because step 4 will pay sellers based on it.
- **Sellers see a part only once it is paid**: their own items and the recipient's name, phone, address and gift message.
  Never the other shops, the order total or the buyer's account.
- **Each seller sets their own delivery fees**, or says they do not deliver to an area. Until they do, the standard fees
  from ADR 0005 apply. Free delivery is judged on that shop's products alone.
- `quoteDelivery` works out delivery for both the checkout page and the server. If any shop does not deliver to the
  province, the whole order is refused and no stock is taken.
- **Emails to sellers come from the database, not from the payment event.** `emailNewOrders` looks for paid parts nobody
  was told about, after each payment and during maintenance. A failed email is sent on the next run.

## Consequences

- There is no way to cancel or refund a part yet. If a seller cannot ship, someone has to refund it at PayMongo by hand.
- If a buyer never confirms, a part stays "shipped". Step 4 has to decide when such a seller is paid.
- A suspended seller cannot open their orders, which protects buyers' addresses. An admin has to handle those orders, and
  has no page for it until step 4.
- Orders from before this change were split by the migration. Their single delivery fee went to the first seller.
