---
title: How marketplaces pay sellers, charge commission and handle refunds
date: 2026-12-27
---

# How marketplaces pay sellers, charge commission and handle refunds

Research for step 4 of the marketplace (ADR 0006). **[P]** marks a page of the company itself, **[S]** a secondary source that
should be checked before relying on it. Rates change: check them again before launch.

## 1. When is a seller paid if the buyer never confirms?

| Marketplace | Rule |
| --- | --- |
| Shopee PH | Paid when the buyer confirms, or when the Shopee Guarantee period ends without a confirmation [P1]. Regular shops: 3 days to confirm and 7 days to ask for a return, counted from delivery. Mall shops: 7 and 15 days [P2]. |
| TikTok Shop PH | Counted in calendar days from delivery, since 9 June 2026: 8 for new shops, 3 for established ones, 15 for risky ones, 1 for the best Mall shops. Up to 30 for suspicious activity [P3]. |
| Amazon | 7 days after delivery, described by Amazon staff in its seller forum [P4]. |
| Etsy | Part of a new shop's money is held until tracking shows the parcel is moving, or a default time has passed. Bank deposits go out every Monday by default [P5, P6]. |
| Lazada PH | Weekly payouts. Sources disagree on the day [S1]. |

**Pattern:** silence never blocks the seller for good. The money is released a few days after **delivery**, and an open problem or
a risky shop makes it wait longer.

**What differs for us:** these companies see the courier's delivery scan. Sureprise only knows when the seller pressed "shipped",
so a short count from shipping could pay a seller before the parcel arrives.

## 2. How does the marketplace earn?

| Marketplace | Commission | Other fees | Charged on |
| --- | --- | --- | --- |
| TikTok Shop PH | 6.0 to 8.1% in the categories read, 6.7% by default. New sellers 0% for 90 days [P7] | 2.24% transaction fee [P8] | Commission: product price after the seller's discount, not shipping. Transaction fee: shipping too |
| Shopee PH | About 8.5 to 10.5% for regular shops [S2] | 2.24% transaction fee, and others [S2] | Transaction fee: total paid with shipping [S2] |
| Lazada PH | About 6 to 11%, sources disagree [S1] | 2.24% payment fee [S1] | Payment fee: total paid with shipping [S1] |
| Etsy | 6.5% [P9] | 3% + $0.25 payment fee in the US [P10] | Total with shipping and gift wrap [P9] |

**Pattern:** about 9 to 13% altogether. Commission is on products, and payment costs are usually charged separately.

**PayMongo's own fees**, before 12% VAT [P11]: cards 3.125% + ₱13.39, GCash 2.23%, Maya 1.79%, QR Ph 1.34%. They apply to the
whole payment, including delivery fees that belong to the seller. What a 10% commission on products leaves:

| Products + delivery | Card | GCash | Maya | QR Ph |
| --- | --- | --- | --- | --- |
| ₱300 + ₱100 | ₱1.00 | ₱20.01 | ₱21.98 | ₱24.00 |
| ₱500 + ₱100 | ₱14.00 | ₱35.01 | ₱37.97 | ₱41.00 |
| ₱1,000 + ₱100 | ₱46.50 | ₱72.53 | ₱77.95 | ₱83.49 |
| ₱2,000 + ₱150 | ₱109.75 | ₱146.30 | ₱156.90 | ₱167.73 |

## 3. How are refunds handled?

- **Time to ask.** Shopee PH: 7 days from delivery for regular shops, 15 for Mall shops [P2, P12].
- **Who decides.** The buyer asks, the seller may contest, and the marketplace decides. A seller who does not answer is treated as
  agreeing [P12].
- **Who pays.** The seller, when it is their fault (defective, incomplete, wrong, damaged), including the original shipping fee [P12].
- **Part of an order.** Shopee returns the shipping fee only when every item is returned [S3].
- **Perishables** such as food are refunded without a return [P13]. Flowers are not named on the Philippine page.
- **The marketplace's cut.** TikTok gives back the commission on refunded items, in full or in part [P7], but keeps the transaction
  fee once the order was delivered [P8]. Amazon keeps 20% of its fee, at most $5 [S4].
- **The law.** A "no return, no exchange" sign does not remove the right to repair, replacement or refund of a defective product,
  online purchases included [P14]. Under the Internet Transactions Act the marketplace can be liable if the seller fails to act [S5].

**What PayMongo allows** [P15, P16]:

- Full refunds, and several partial ones up to the amount paid.
- A time limit per method: **QR Ph 30 days, cards 60 days**, GCash 180 days, Maya 12 months.
- The refund waits until the PayMongo balance covers it, so withdrawing everything blocks refunds.
- PayMongo does not give its own fee back.
- With QR Ph the customer must open a link within 3 days to receive the money. If they do not, the refund fails.

## Recommendation for Sureprise

1. **Pay a seller when the buyer confirms, or 14 days after shipping without a confirmation**, unless a problem is open. That leaves
   about a week for delivery and a week to report a problem, and stays inside the 30 days QR Ph allows. Pay out once a week.
2. **10% of product sales, including payment costs**, and nothing on delivery. It is within the usual range and simple to explain.
   Adjustable per seller. Small orders paid by card earn almost nothing, so consider a minimum order or a small fixed fee later.
3. **Buyers report a problem per shop** until that part is paid out, which holds the payout. An admin refunds all of the part, some of
   it, or nothing. The refund comes out of what the seller is owed, and the commission on it is returned. Sellers who cannot ship use
   the same path.

## Not confirmed

- How long the Shopee Guarantee lasts in days as such, and TikTok's rules for payouts while a return is open: pages not readable.
- Shopee's and Lazada's commission rates come from secondary sources.
- The 1% tax on half of what sellers are paid (BIR RR 16-2023) needs an accountant.
- PayMongo's rules were read as search extracts of its own pages, not the full pages. Confirm them with a test refund.

## Sources

- [P1] https://seller.shopee.ph/edu/article/2861 (search extract)
- [P2] https://help.shopee.ph/portal/4/article/81231
- [P3] https://seller-ph.tiktok.com/university/essay?knowledge_id=1348211165366017&lang=en
- [P4] https://sellercentral.amazon.com/seller-forums/discussions/t/aac4b8e9-c776-418e-8373-9484fbf8baa1
- [P5] https://help.etsy.com/hc/articles/360058722214
- [P6] https://help.etsy.com/hc/articles/360046998234
- [P7] https://seller-ph.tiktok.com/university/essay?knowledge_id=3157977859229442&lang=en
- [P8] https://seller-ph.tiktok.com/university/essay?knowledge_id=3161439284496130&default_language=en
- [P9] https://help.etsy.com/hc/en-us/articles/115014483627 (search extract)
- [P10] https://www.etsy.com/sell (search extract)
- [P11] https://www.paymongo.com/en-ph/pricing (search extract)
- [P12] https://help.shopee.ph/portal/4/article/77279-Refunds-and-Return-Policy
- [P13] https://help.shopee.ph/4/article/136463-%5BReturn-Refund%5D-How-do-I-request-a-refund-for-perishable-goods
- [P14] https://dti.gov.ph/news/dti-warns-against-establishments-implementing-no-return-no-exchange-policy (search extract)
- [P15] https://docs.paymongo.com/docs/payment-acceptance-refunds (search extract)
- [P16] https://docs.paymongo.com/docs/qrph-refunds (search extract)
- [S1] https://upscalerank.com/how-to-sell-on-lazada-philippines/ and https://www.bigseller.com/blog/articleDetails/4356/lazada-auto-withdraw.htm
- [S2] https://sellura.io/tools/shopee-fee-calculator and https://paymongo-blog.ghost.io/shopee-lazada-tiktok-shop-seller-fees/
- [S3] Search extract of Shopee's help pages. The page read in full covers shipping on partial returns without this wording.
- [S4] https://taxomate.com/fees/amazon-refund-administration-fee
- [S5] https://business.inquirer.net/?p=436916
