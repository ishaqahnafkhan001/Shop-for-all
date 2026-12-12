# Batch 6B · Promotion correctness

Implementation evidence for CO-01, CO-07, CO-08, CO-09 and CO-28. These findings still require independent acceptance. The separate [sale report](05-SCHEDULED-SALE-CONSISTENCY.md) covers CO-22 and CO-23.

## Agreed policy

* Every accepted purchase in the same shop counts against a first-order benefit, including orders later cancelled or refunded. A different code or a purchase without a coupon counts equally.
* Retired codes remain reserved in that shop. Reuse and historical reconciliation require a separate approved policy.
* Each complete group of X + Y eligible units earns the configured percentage off Y units. Choose the cheapest eligible units across the basket. Cap discounts at the eligible amount. New calculations use integer paisa, reject fractional-paisa results and distribute exact totals by largest remainder.

## Authority and concurrency

The public preview in `controllers/promotionController.js` calls the checkout catalog and sale pricing code in a read transaction. It ignores supplied prices, totals, eligibility labels and email. An unverified contact cannot preview a first-order benefit. Other previews flag identity checks as pending. Delivery costs and final eligibility are confirmed with the checkout quote. Preview and quote consume no redemptions.

`services/promotionService.js` reads tenant order history against trusted customer and account IDs and a tenant-specific digest of the phone authenticated in checkout. Buyer checks use the verified contact supplied by the checkout service. A typed email never joins a guest to another purchase. Historical anonymous orders with no trusted link cannot be attributed automatically. Phone ownership changes and two people sharing one verified number remain identity limitations.

The transaction prices each option, computes eligibility and reads history. The shop write shared by order transactions serializes competing snapshots, including a competing purchase using a different coupon. A write conflict forces re-evaluation. The late redemption update checks tenant, promotion ID, code, revision, activity, plan, dates and remaining capacity inside that same transaction. The order records promotion ID and revision alongside the applied terms. Recovery of a committed checkout uses its existing receipt. Failed transactions roll back capacity with order, stock and phone-proof writes.

## Terms, scope and allocation

`validations/promotionValidation.js` limits request fields. `services/promotionManagementService.js` merges partial edits, verifies target ownership and validates the whole offer before saving. Clients cannot write counters, version, plan state, ownership or archive state. `services/promotionRules.js` checks stored terms again at evaluation. Only explicit valid scopes qualify. Category selection binds tenant category IDs. If only a product category name exists, an explicit merchant selection can register metadata for that name. The existing transactional rename changes the category and product names together. Evaluation and listings resolve the current name from the original ID. Name-only legacy offers remain unavailable until a merchant explicitly reselects categories via PATCH. No historical mapping was inferred.

Evaluation uses the server's complete subtotal for the minimum and only qualifying lines for the discount. Fixed discounts are capped at eligible gross. Percentages apply to eligible gross. Free shipping applies to the verified delivery charge. Buy X Get Y sorts eligible lines by unit price and original position, then takes the reward quantities without expanding an unbounded unit array. Only the reward weights receive allocation. For example, buying one and earning two at 50% on six eligible units of BDT 1,200 awards four half-price units, or BDT 2,400. Missing reward percentage on a new offer keeps the existing 100% default. Explicit zero, over 100, insufficient groups, a zero benefit or an unresolved stored rate cannot redeem.

Archival keeps the original row and unique shop/code key. Creation checks older orders for a deleted code. Renaming a redeemed offer is denied. New managed offers carry server-owned identity version 1. For older offers a tenant/code count stops at the first order beyond the recorded usage counter. Such a discrepancy holds the coupon for review. This adds a read for legacy coupons and can scan many index entries on heavily used codes. Legacy same-code orders without a stable ID still count against buyer limits. Historical records and counters remain unchanged.

## Local evidence and acceptance

Ran against an isolated archive of `a1ed0be` with changes overlaid, Node 22 and a disposable loopback MongoDB 7 replica. No merchant data or live services were used.

* `node --test tests/promotion-policy.test.js` passed 4/4. It exercises exact mixed quantities, repeated positions, remainder ties, caps, unsupported rates, malformed selectors and competing option prices.
* The focused management and scheduled-sale integration run passed 9/9. The prior delete/recreate test now explicitly checks the approved retirement behavior, blocked reuse and retained history. The previous observation of a reset counter was superseded by the owner's decision.
* `node scripts/runIsolatedMongo.cjs promotion-policy.integration.test.js` initially passed 7/7. Racing two verified requests for distinct first-order offers produced one 201 and one 400. Racing two buyers for the last redemption also produced one 201 and one 400. Both races left one matching accepted order and one counter increment. The aborted-redemption test read the increment in the transaction, induced an abort and read zero afterwards. Other cases cover a prior acceptance, email isolation, an unqualified basket, a committed repeated reward, category rename, missing historical IDs and invalid sale selectors.
* The expanded suite initially passed 8/9. See the sale report for the fixture correction. The final run must include the additional historical-counter guard and the revised tests. Use the integrated Batch 6 verification evidence for the final revision.

## Deployment and reversal

Check the tenant history indexes and conflicting historical codes before enabling writes. Review missing category bindings and mismatched usage totals with the merchant. Do not assign prior redemptions to a replacement automatically. To reverse a rollout, suspend affected coupon writes and redemption until a compatible build is deployed. Preserve archived rows, reserved keys, category IDs, order snapshots and checkout receipts. An older delete/recreate path can violate the new reservation rule.
