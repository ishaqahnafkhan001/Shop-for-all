# CO-39 checkout performance · 14 December 2026

**Production BLOCKED. Staging BLOCKED. CO-39 remains IN_PROGRESS.** The unchanged submit p95 limit is 1,500 ms. The [measurements](checkout-results.json) separate assertions about order correctness from each performance stop. No single diagnostic or run average grants approval.

## 100 submissions

The first two rows use intake 72eca39. The other rows use 48f9716 after the legacy plan correction. Values are per-run milliseconds. Flow starts at quote and ends with the order response, including time waiting for all quotes in that wave. Proof generation precedes it. Peak shows maximum checked-out connections across the wave, then during submission alone.

| Version | Quote p95 | Submit p95 | Flow p95 | Loop p99 | Pool wait p99 | Peak / submit | Stops |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| control11 | 745.7 | 1911.83 | 2669.09 | 131.53 | 8 | 96 / 96 | connections, latency |
| control12 | 741.28 | 1908.32 | 2674.46 | 127.73 | 20 | 80 / 80 | connections, latency |
| cap15 | 656.95 | 1711.47 | 2378.52 | 58.95 | 15 | 77 / 48 | latency |
| cap16 | 668.57 | 1713.77 | 2394.15 | 58 | 15 | 77 / 48 | latency |

cap15 used 2260 submit commands. The proof, quote and submit phases peaked at 77, 48, 48 checked-out connections respectively. The measured burst used 26.44% host CPU. It recorded 0 HTTP retries, 0 exhausted retries and 0 unknown outcomes.

cap16 used 2260 submit commands. The proof, quote and submit phases peaked at 77, 48, 48 checked-out connections respectively. The measured burst used 29.1% host CPU. It recorded 0 HTTP retries, 0 exhausted retries and 0 unknown outcomes.

The final implementation uses 22.6 submit commands per completed single-line order in this wave, down from 25.6. There are 100 concurrent HTTP callers and up to 24 active purchase transactions. The client uses 100 distinct merchants out of 2,000 registered fixtures. In each wave, 1,450 pairs share a plan and none collide on its fence slot. The burst contains no maximum carts or coupons. Treat high-contention and large-cart performance as separate questions.

## Observations across steps

Submit p95 in milliseconds follows. Mixed traffic at 100, 500, 1,000 and 2,000 registered shops used widths 2, 5, 10 and 25. The 50 and 100 steps each used one synchronized burst. First use and plan edit are small functional probes. The three contention checks used 30 submissions each at width two.

| Scenario | control11 | control12 | cap15 | cap16 |
| --- | ---: | ---: | ---: | ---: |
| mix-100 | 135.85 | 78.5 | 81.22 | 84.31 |
| mix-500 | 173.71 | 130.95 | 117.77 | 126.41 |
| mix-1000 | 242.98 | 230.72 | 243.46 | 201.6 |
| mix-2000 | 631.36 | 511.3 | 455.49 | 458.87 |
| ramp-50 | 915.2 | 895.47 | 817.31 | 814.91 |
| ramp-100 | 1911.83 | 1908.32 | 1711.47 | 1713.77 |
| first-use | 196.4 | 209.66 | 195.23 | 191.74 |
| different-slot | 136.18 | 52.43 | 46.16 | 49.51 |
| same-slot | 217.99 | 164.11 | 151.62 | 161.74 |
| hot-product | 191.79 | 150.01 | 148.72 | 156.14 |
| edit-at-guard | 201.39 | 141.96 | 173.71 | 186.56 |

For the mixed and 50-wide stages, 8 of 10 paired p95 observations improved. The first pair at 1,000 shops rose 0.48 ms. The second pair at 100 shops rose 5.81 ms. In the second contention run the hot-product p95 rose from 150.01 to 156.14 ms and the single edit probe took 186.56 ms compared with 141.96 ms. Pool wait p99 at width 100 rose from 8 to 15 ms in the first pair and fell from 20 to 15 ms in the second. These runs used a shared host with the first intake compared to the first final run and the second intake to the second final run. They cannot isolate the effect of each change.

Each final run recorded 15 shared-slot conflicts, zero distinct-slot conflicts and 15 hot-product conflicts. The lost-response probes recovered in 12.99 and 12.52 ms. The edit at the guard correctly rejected the old quote. The first-use and contention probes cannot qualify a sustained 100-buyer collision workload.

Each completed ramp reconciled 565 attempts, 560 accepted orders, five expected rejections, 575,888,800 COD paisa, 1,652 inventory movements, 686 products, 46 coupon uses and zero unresolved receipts. The checks include stock, consent, proof consumption, jobs, prices, orders, attempts and receipts. The refusals covered foreign proof, reserved stock, coupon exhaustion, expired subscription and a changed quote. No worker drained the fixture queue during the ramp. A worker drain time cannot be inferred from queue age.

## Separate 280-order workload

The [workload](verification-results.json) exercised the normal HTTP and transaction paths. It includes different fixtures and instrumentation from the burst. Each p95 is in milliseconds. Commands and retries read from intake to final.

| Scenario | Orders | Width | Intake p95 | Final p95 | Commands per order | Transaction retries |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Single line | 100 | 1 | 79.212 | 57.916 | 36.01 → 34.01 | 0 → 0 |
| Maximum cart | 30 | 1 | 115.858 | 91.948 | 36 → 34 | 0 → 0 |
| Sale and coupon | 30 | 1 | 136.793 | 107.809 | 41 → 39 | 0 → 0 |
| Same stock | 40 | 2 | 428.885 | 339.227 | 46.5 → 43 | 20 → 20 |
| Two shops | 40 | 4 | 251.256 | 186.142 | 37.75 → 33.5 | 20 → 20 |
| Distinct stock | 40 | 2 | 125.593 | 63.98 | 32 → 29.5 | 0 → 0 |

All six scenarios had lower p95. Both versions had 40 transaction retries, all on product writes, and zero HTTP retries. Both runs retained the oversized cart, maximum-cart rollback and bounded retry cases. Compare against the fresh baseline on this workstation. [Batch 10](../batch-10/02-CHECKOUT-PERFORMANCE.md) reached the 95% host CPU stop at width two on both versions.

## Implementation and safeguards

- The [read and transaction windows](../../../ecommerce-backend/backend/services/checkout/checkoutWindow.js) independently admit up to 24 active requests and 96 waiters per process. Tenant and buyer lookups release their slot before transaction admission. Waiting time is charged across stages against the same four-second ceiling and the six-second quote or twelve-second purchase budget. Status and separate recovery routes stay outside these queues. Disconnect, expiry, overflow and abort handling remain bounded. A quote also checks the deadline after snapshot cleanup.
- A [shop read](../../../ecommerce-backend/backend/services/checkout/checkoutShop.js) can serve delivery and sale only inside the same transaction, session and tenant. A retry obtains a new snapshot. The [sale check](../../../ecommerce-backend/backend/services/billing/orderAccess.js) joins the subscription and plan by their indexed keys, and evaluates the two checkout features. Only canonical BSON identifiers and recognized matching slugs can reuse a result. Other representations take the original model lookup. Current term, restriction, approval, closure, stock and revision fences remain in force.
- Guest creation follows the stock claim within the same transaction. The prepared receipt and successful response share a sanitized snapshot. Proof, signed shipping, cart, consent, idempotency, replay, four-attempt limit, audit and independent recovery checks remain in scope. There is no cross-request cache, migration, privilege expansion or change to COD and integer paisa rules.
- The [diagnostic](../../../ecommerce-backend/backend/tests/database-indexes/capacity-diagnostic.cjs) counts peer and slot pairs incrementally. Each guarded stage records all exceeded limits or missing measurements. The baseline originally stopped on connections. Reapplying the same numerical limits to its captured fields also identifies latency. Preserve the original stops for memory, event-loop delay, pool wait, connection use, submit latency, retries, CPU and request budget.

## How to repeat and interpret

Run each command separately from a clean, locked backend fixture with Node 22.23.5 and the guarded MongoDB 7.0.14 binary. The runner owns its local replica and uses the existing public quota. No other batch suites overlapped these timing runs. Workstation background load, cold starts and random identifiers vary. Earlier controls ran before the last compatibility change. No pooled percentile, sustained throughput claim or hosted estimate is implied.

~~~sh
node scripts/runIsolatedMongo.cjs --capacity
node scripts/runIsolatedMongo.cjs --workload
~~~

For traceability the results retain earlier iterations. The first read window measured 1,870.64 ms, the coalesced guest lookup measured 1,887.51 ms and the first joined-plan runs measured 1,691.41 and 1,722.68 ms. An isolated CPU sampling trial at 1,941.60 ms is excluded from the comparison. Of 1,328 leaf samples, 396 were in Mongoose and 251 in the MongoDB driver. Sampling suggests where to investigate work per request and cannot establish elapsed time saved by a specific change.

Keep [operator qualification](05-OPERATOR-EVIDENCE.md) outstanding. Establish dedicated host repeatability, cross-tenant fairness, actual query and transaction behavior on the intended topology, traffic skew, plan edits, heavy carts, sustained throughput, bounded recovery and queue drain before requesting acceptance.
