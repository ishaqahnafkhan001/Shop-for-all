# Batch 6 summary

**Production remains BLOCKED.** Local implementation `060666f`, starting at `a1ed0be`. No push, deployment, production or staging access, live provider calls, paid AI, financial transfer or historical repair. The documentation-only closing commit follows this implementation.

## What changed

* [6A](02-CHECKOUT-QUOTE-IMPLEMENTATION.md) binds both buyer flows to exact, expiring terms. In the browser an offer of BDT 1,280 changed to BDT 1,430.25. The first confirmation produced a conflict and no stock or order effect. Explicit reconfirmation created one order for 143,025 paisa, with one debit and one OTP send. Both adapters also tested price reductions to zero, catalog deletion and exact recovery.
* [6B](04-PROMOTION-CORRECTNESS.md) counts all previously accepted same-shop purchases under verified identities, reserves retired codes and applies the approved cheapest eligible rewards per complete group. Concurrent first and last uses each had one winner. Invalid scopes are rejected. Competing sale fixtures selected BDT 600 on one option and BDT 1,600 on another. Expiry just before commit rolled back the purchase.
* [6C](06-FINANCIAL-REPORTING-CONTRACT.md) separates booked, delivered, collected, remitted, refunded and platform amounts. The fixture retained 10,197 paisa booked, including 8,000 shipping and 100 tax. From 2,097 paisa delivered merchandise after discount, a 1,049 refund left 1,048 revenue, 642 cost and 406 gross profit. Inventory, dashboard and CSV agreed. The separately approved synthetic [correction](07-FINANCIAL-CORRECTIONS.md) restored 2,097 without changing custody. Separate subscription fixtures recognized 12,345 paisa in January and two February refunds of 521 and 631 paisa, totaling 1,152. Real approval stays disabled.
* [6D](08-RETURN-LIFECYCLE.md) serialized an overlapping merchant and customer claim into one creation and one conflict. Exact replay returned the original request. Distinct partial claims retained their available quantities. The [privacy inbox](09-PRIVACY-AND-SHOP-CLOSURE.md) exercised 22 same-shop requests plus foreign, stale and revoked access. Shop intervention pauses new orders reversibly. The [recovery view](10-OPERATIONAL-RECOVERY.md) separates review from sensitive actions.

## Checkpoints

* `bc4daae` Batch 6A bind exact COD quotes to verified checkout, catalog, delivery and current plan terms
* `4f193e7` Batch 6B reserve retired codes, validate discount eligibility and resolve each sale variant
* `440f1f2` Batch 6C reconcile dated ledger reports, record authorized corrections and index commerce history
* `3a6551f` Batch 6D reserve partial returns and scope privacy, shop closure and recovery controls
* `eacdff3` Batch 6 review: cap agreement by delivery expiry, test stale cart inputs and separate commit wire time
* `b500277` Batch 6 regression follow-up: retain stock-only projections and use accepted quote in closure replay
* `060666f` Clear obsolete coupon estimates on rejected or changed checkout terms

## Register

| Register state | Before | Current | Mandatory now |
| --- | ---: | ---: | ---: |
| VERIFIED | 0 | 0 | 0 |
| FIXED_PENDING_REVIEW | 71 | 98 | 85 |
| CONTAINED | 1 | 1 | 1 |
| IN_PROGRESS | 10 | 9 | 8 |
| OPEN | 60 | 34 | 9 |
| BLOCKED | 11 | 11 | 5 |

* OPEN to FIXED_PENDING_REVIEW — CO-06, CO-07, CO-08, CO-09, CO-16, CO-18, CO-21, CO-22, CO-23, CO-25, CO-28, CO-46, CO-47, CO-49, EA-18, FE-01, FE-02, FE-03, FE-12, FE-13, FE-18, FE-21, FE-22, PL-23, PL-32.
* IN_PROGRESS to FIXED_PENDING_REVIEW — CO-20, EA-19.
* OPEN to IN_PROGRESS — CO-37.
* CO-01 retains FIXED_PENDING_REVIEW, PL-24 retains BLOCKED and CO-05 retains CONTAINED. The register preserves all 153 IDs, 108 original flags, severity, effort and previous records. No new observation was added to the original population.

The [matrix](12-INDEPENDENT-ACCEPTANCE-MATRIX.md) covers all 98 pending records and three nonacceptances. The [separate engineering review](12A-ENGINEERING-REVIEW.md) identified and rechecked a final rejection that could leave an obsolete delivery discount visible. The correction preserves the typed code and cart. The review conferred no formal acceptance.

## Verification and performance

| Gate | Batch 5 | Batch 6 |
| --- | ---: | ---: |
| Backend | 886/886 | 897/897 |
| Admin | 68/68 | 68/68 |
| MongoDB integration | 330/330 | 358/358 |
| Browser journeys | 21/21 | 23/23 |
| Initialized models | 79/79 | 79/79 |
| Replica scenarios | 2/2 | 2/2 |
| P0 regressions, subset of integration | 13/13 | 13/13 |
| Secondary indexes | 440 | 447 |
| Restricted roles and expected denials | 4 and 22 | 4 and 22 |
| Frontend lint checks | 2/2 | 2/2 |
| Production builds | 3/3 | 3/3 |
| Disposable development bootstrap | 008 ready | 009 ready |

[Full test evidence](13-REGRESSION-VERIFICATION.md) and [machine ledger](verification-results.json) preserve intermediate failures. [Three paired comparisons](11-CHECKOUT-PERFORMANCE.md) used 240 purchases and 5,140 debited lines each. Same-stock submissions used 102.5–111.98 commands against 100.9–102.45 in the fresh baseline pairs. Candidate aborts were 26–45 versus 33–37, HTTP retries 0–1 versus zero, and p95 1052.08–4562.14 ms versus 1015.67–3734.28 ms. On the final pair, the candidate same-stock transaction p99 was 453.89 ms and the commit-command p99 was 28 ms. Two shops sharing a plan recorded 58–61 aborts versus 20–25. Quote overhead is separate. Shared-plan conflict rates and a busy workstation prevent capacity sign-off.

## Stop decision

Follow the [release blockers](14-REMAINING-RELEASE-BLOCKERS.md). Before any rollout, qualify migration 009-commerce, restore and history checks, large-period reports, operational supervision and evidence custody. Still needed are staff-overage and cancelled-subscription fulfillment decisions, retention and closure authority, and a disposition for unsupported zero-value refunds. No online customer payments, live dispatch, paid AI or unqualified finance approval.

Recommended next batch, subject to separate authorization, is independent acceptance and operational qualification. Start with identity and tenancy, transaction recovery, financial evidence and shared-plan contention. Then address the outstanding mandatory editor, privacy, provider, capacity and hosted release gates. Work stops at Batch 6.
