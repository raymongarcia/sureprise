---
title: Charge delivery by area, with amounts the seller sets
date: 2026-12-27
status: accepted
---

# ADR: Charge delivery by area, with amounts the seller sets

## Context

Orders need a delivery fee. It should be right for the address without asking the buyer to work anything out, and the
seller has to be able to change it. Whether large orders get free delivery is also the seller's choice.

## Decision

- Two areas: Metro Manila, and all other provinces. The buyer picks a province from a list, which decides the area.
- Fees live in the `delivery_zones` table. `npm run delivery` shows and changes them, without a deployment.
- Each area can have an amount from which delivery is free. It counts products only and is off by default.
- One function, `deliveryFee`, works out the fee for both the checkout page and the server. The server decides, and
  refuses the order if the buyer saw a different total.
- The fee is stored on the order and appears as its own line at PayMongo.

## Consequences

- The starting fees (100 and 200 pesos) are examples. The server warns when it starts until real ones are set.
- "The seller" here means Sureprise. Since ADR 0008 each seller has their own fees, and the fees described
  here are the standard ones for sellers who have not set any.
- Splitting provinces into more areas means adding rows and extending `zoneSlugFor`.
