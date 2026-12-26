# Checkout workload and inventory reconciliation

**CO-39 remains in progress.** The largest and most contended carts took fewer commands. The same-stock median and p99 increased, as did latency in the two-shop case. One local pair cannot establish a production limit.

## Method

Use two isolated, environment-file-free checkouts and identical locked dependencies. Put the [extended test](../../../ecommerce-backend/backend/tests/database-indexes/checkout-workload.cjs) in both, including the f85ae4d checkout. From each backend run `node scripts/runIsolatedMongo.cjs --workload` with SFA_TEST_MONGOD pointing to the trusted local binary. Run baseline first and then the candidate, sequentially on the same machine. Each fresh process starts a private loopback MongoDB 7.0.14 replica, seeds its own catalog, opens a monitored client and runs the phases in the same order. Both use Node 22.23.5, driver 7.1.1, maximum pool 100, Windows x64, i7-9700, eight logical CPUs and 24,518 MiB RAM. The opening 100 purchases are measured, with no separate discarded warm-up. Wider tests inherit the earlier warm phases. Neither result was selected from a series by speed.

The earlier published 200-purchase sample had 19 HTTP retries, 78 aborts in 118 attempts and a same-stock p95 near 1,468 ms. A preliminary extended baseline had 17 retries and 77 aborts. The tables use a fresh pair with the same five phases and 240 completed purchases per revision. The after run includes the checkout corrections through the shared plan default and transaction-scoped promotion lookup. Subsequent plan editor, governance and test setup changes do not alter the measured adapters.

- one uses one line. max uses 50 lines totaling 500 units, including one line of 100. saleCoupon adds an active collection sale and coupon. sameStock runs two concurrent maximum carts on those items for 20 waves.
- twoShops runs four simultaneous buyers in ten waves. Two compete for one item in each shop. It does not measure four maximum carts at one shop, disjoint products in one tenant, sustained traffic or external round trips.
- The harness allows one same-key HTTP retry after a contended wave. Purchase latency includes retries. Commands span the monitored request and its drained follow-ups. Verification queries and initial fixture preparation are outside the measurement.

## Completed purchases and latency in milliseconds

|Phase|Purchases|Width|Commands per purchase|Purchase p50|p95|p99|HTTP p95|Commit p95|
|---|---:|---:|---:|---:|---:|---:|---:|---:|
|one before|100|1|41.01|56|69.967|84.918|69.961|45.699|
|max before|30|1|384|195.344|269.844|1181.158|269.839|249.405|
|saleCoupon before|30|1|391|224.696|267.209|487.752|267.204|246.536|
|sameStock before|40|2|446.85|240.882|940.201|1055.953|779.75|215.701|
|twoShops before|40|4|40|89.058|186.073|190.76|185.516|63.098|
|one after|100|1|38.01|55.479|67.434|78.983|67.43|46.419|
|max after|30|1|87|149.287|210.633|1139.658|210.624|182.202|
|saleCoupon after|30|1|94|161.923|184.959|197.27|184.954|164.152|
|sameStock after|40|2|96.85|359.467|419.413|1629.582|419.41|176.523|
|twoShops after|40|4|38.5|96.585|197.043|201.468|196.574|66.425|

## Contention, memory and connection pressure

|Phase|Attempts|Aborts|Write conflicts per attempt|Internal retries|HTTP retries|Peak in use|Pool wait p99 ms|Peak Node RSS MiB|Peak heap MiB|Mongo resident MiB start / end|
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
|one before|100|0|0.0%|0|0|2|1|194.293|118.324|190 / 194|
|max before|30|0|0.0%|0|0|2|1|283.605|197.463|196 / 206|
|saleCoupon before|30|0|0.0%|0|0|2|1|323.293|232.985|207 / 218|
|sameStock before|112|72|64.3%|60|12|2|1|313.914|213.986|218 / 229|
|twoShops before|60|20|33.3%|20|0|4|0|323.324|228.186|231 / 231|
|one after|100|0|0.0%|0|0|1|1|189.738|107.515|191 / 196|
|max after|30|0|0.0%|0|0|1|1|267.559|179.897|197 / 207|
|saleCoupon after|30|0|0.0%|0|0|1|1|344.91|251.035|211 / 215|
|sameStock after|61|21|34.4%|21|0|2|1|351.395|243.093|216 / 224|
|twoShops after|60|20|33.3%|20|0|4|0|350.094|240.695|224 / 227|

All recorded aborts were write conflicts. There were zero pool failures and zero overlapping commands on a transaction session. The same-stock p95 dropped about 55%, while the slower median and single longest completion warrant further sampling. The wider p95 increased by 11 ms. Peak process RSS rose to 351 MiB. This run cannot distinguish scheduling and garbage collection effects from an enduring change in memory use.

## Changes and preserved checks

Both checkout adapters fetch tenant-bound products in one bounded query per attempt. They acquire stock in product order, retain original positions for allocation and receipts, and share a sale and collection snapshot per attempt. The feature decision uses the linked plan and canonical defaults. Conditional writes remain sequential. A shop and subscription write checks for concurrent restrictions before committing. Those two records, stock, and promotion counters can still become points of contention. Larger carts have a longer randomized retry delay. The alert path reuses the catalog map and skips unchanged above-threshold latches. A crash before a post-commit alert has been enqueued still needs operational recovery.

Each side reconciled 240 confirmed purchases, 5,140 ordered lines and 5,140 matching inventory debits. The checks cover product and variant stock projections, sale snapshots, discounts, COD liability, coupon use, checkout receipts, proof consumption, consent, one receipt job and one shop notification per order. Tests rejected 51 lines, 101 units per line and 501 units total. Coupon rollback and forced exhaustion of four transaction attempts left business counts unchanged. The harness checked bounded line commands, majority transaction handling in the application, commit limits and zero failed commits. Elections and ambiguous acknowledgement recovery run separately. No new limit, delivery promise or production throughput estimate is inferred.

See [raw metrics and test identities](verification-results.json) for distributions, counts and fixture identity. Require a repeated controlled series, realistic tenant and product skew, management of long-tail retries, replica latency and an approved service objective before sizing production.
