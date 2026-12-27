---
title: Sellers manage their own products, and saving refreshes only their pages
date: 2026-12-27
status: accepted
---

# ADR: Sellers manage their own products, and saving refreshes only their pages

## Context

Step 2 of the marketplace (ADR 0006). Many sellers will change products all day, while buyers keep buying them and the
public pages have to stay fast.

## Decision

- **Each query carries the seller's id.** Another seller's product is not found, rather than found and then refused.
- **Stock is saved as a difference.** If the form showed 10 and the seller types 13, three are added to whatever is left.
  Writing 13 would bring back items sold while the form was open.
- **Photos are redrawn on the server** as WebP, at most 1600 pixels. This removes hidden data such as where a phone took
  the picture, and anything that only pretends to be a photo. The browser shrinks large photos before sending them.
- **Photos go to Vercel Blob** when `BLOB_READ_WRITE_TOKEN` is set, and to a folder on the server otherwise.
- **Saving refreshes the product and its shop at once**, not every page. The home, category and search pages follow within
  five minutes. Refreshing everything for each change by each seller would undo ADR 0003.
- **Prices stop at 100,000 pesos**, so the largest possible cart still fits the columns that hold totals.
- A sale ends at midnight Philippine time on its last day.

## Consequences

- A product has one photo. Several would need uploads sent straight to Blob, because hosts limit the size of a request.
- Products cannot be deleted, only hidden. Past orders refer to them.
- A hidden product may still show in lists for up to five minutes. Its page is gone at once and it cannot be bought.
- Form fields use generated ids. Next.js keeps earlier pages hidden in the document, so ids taken from field names were
  duplicated and labels pointed at the hidden form.
