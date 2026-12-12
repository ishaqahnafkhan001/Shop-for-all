# Batch 6B · Scheduled-sale consistency

CO-22 and CO-23 are implemented for independent review. The [promotion report](04-PROMOTION-CORRECTNESS.md) documents coupon eligibility and allocation.

## Pricing decision

`services/sales/scheduledSaleService.js` computes the ordinary discounted price from the actual variant price, legacy override or product price, preserving an explicit zero. It evaluates each applicable active campaign on that base. Fixed reductions stop at zero. Percentage results must resolve to whole paisa. The greatest price reduction wins. Ties go to higher priority, earlier creation time and then ascending sale ID. A product's cheaper and more expensive options can therefore have different winners. The existing ordinary product discount, one winning automatic sale and any eligible checkout coupon remain in their existing order.

* Public cards use an internal aggregate projection of the option prices and whether stock is available above reservations. The first available active option supplies the headline price. If all are unavailable, the first active option provides display context. The serializer removes the internal projection and private costs.
* Product detail supplies the per-option final price, winning terms or an explicit empty winner, and flags unsupported calculations for review. The shared renderer must respect the selected option, including a zero price or a pricing hold. Both the Store Builder card picker and its detailed preview use the same sale helper. Preview selection includes product collection membership.
* Popups describe campaigns, scope and dates. A general announcement cannot quote a specific option. An individual option may qualify for another campaign with a larger reduction. Cached cards or announcements can briefly lag a change. Only an accepted checkout quote can authorize the purchase.
* The cart's checkout quote and submission use the same transaction-local sale context. An option snapshot includes the winning sale ID, revision, terms and window. Applicable sales start inclusively and end exclusively. Quote lifetime is bounded by the winning ends, the next possible start, coupon expiry and verification lifetime. Upcoming collection campaigns conservatively shorten the window even if current membership would exclude a product.

## Write and transaction boundaries

The merchant API requires an explicit supported scope. Missing, malformed, duplicate, foreign or contradictory selections are rejected. Partial edits validate the merged configuration. Date, percentage, fixed amount and priority checks occur before saving. Sale creation, modification and cancellation share a transaction with a shop write to conflict with a concurrent checkout. Cancellation clears worker ownership. Queries use dates as well as state so worker delay cannot extend a sale. The checkout performs a final time check after marking the attempt ready to commit and before issuing the commit. A lost acknowledgement still requires recovery of the original purchase.

For early feedback, percentage campaigns test current active options in a sample of up to 50 published products. A collection sample also bounds the reverse membership IDs. The sample cannot certify every product or future catalog change. A later unsupported calculation is held at the option and checkout boundaries. Active sale and collection reads are shared across the transaction's lines. An additional sequential lookup finds the earliest upcoming start. Active campaign volume and collection fan-out still affect transaction cost.

## Local evidence and limits

Node 22 tests ran in a separate archive with a private MongoDB 7 replica for integration tests. The initial focused scheduling, accepted-pricing, subscription, promotion-management and preview unit run passed 32/32. The promotion-policy unit run passed 4/4, including fixed BDT 30 versus 20% on BDT 100 and BDT 400 options, a zero option and an inexact result. The management and scheduled-sale integration run passed 9/9, including public surfaces, worker retries, tenant boundaries and popups.

The expanded `promotion-policy.integration.test.js` run passed 8/9 on its first attempt. Invalid selectors, malformed patches and a fractional-paisa campaign were rejected. A controlled clock change immediately after the real checkout reservation entered the committing phase produced `QUOTE_EXPIRED`. The order remained absent, stock and the coupon count were unchanged, the phone proof was unspent and the known failed reservation was recorded.

The competing-option case correctly showed BDT 600 and BDT 1,600 on detail and quote, BDT 600 on the projected card and an expiry equal to the next scheduled start. The initial raw fixture omitted an attribute ID, causing a different Mongoose-generated ID on each read and a 409 at purchase. The test now persists the attribute ID. The accepted-order assertions remain in place. Re-run `node scripts/runIsolatedMongo.cjs promotion-policy.integration.test.js scheduled-sales-launch.integration.test.js` with the final integrated checkout changes. Consult the Batch 6 verification report for the final result. Browser behavior, staging latency and independent acceptance require separate evidence.

## Rollout and reversal

Review unsupported sale terms and category or collection mappings before activation. Keep scheduling permissions and plan checks intact. If a regression occurs, suspend the affected campaign and refresh public caches. Preserve accepted terms, redemptions and receipts. Deploy compatible renderer and checkout versions together and require a fresh quote when a previously displayed price changes.
