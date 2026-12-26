# Checkout under contention

**CO-39 remains IN_PROGRESS. Production and staging are BLOCKED.** Reducing the number of database commands helped large carts. Contention still forced one retry in each same-stock buyer pair. The largest burst exceeded three existing limits. Do not size a launch from these runs.

## What changed at fad30b6

Guest and account checkout now use [the same stock helper](../../../ecommerce-backend/backend/services/inventoryStockService.js). Single lines retain the single update. For 2–50 lines the helper prepares one ordered list in the existing deterministic product order. Each debit matches the exact shop, product, visibility, active variant, balance, reservation and minimum stock. Repeated variants use the preceding planned balance. The helper uses the live transaction and its remaining time, requires every update to match and modify one row, and only then reflects the balances for alerts. Inventory movements retain receipt order and individual before and after balances.

The four-attempt budget, 4,000 ms cap, cart limits of 50 lines, 100 per line and 500 units, integer paisa rules, proof consumption, promotion limits, plan revision checks, 64 fence slots, receipts, queues and unknown-commit handling remain in force. No new database index, migration, cache, provider or parallel session use. Focused agreement and inventory cases passed 25/25, including both repeated-line paths, a partial match after a successful debit, and a concurrent reservation change.

The first diagnostic failed because the old conflict injector intercepted only a single update. The maximum cart committed without any injected failure and returned 201. This incomplete run is excluded and identified in the [ledger](checkout-results.json). The revised injector requires a real transaction, all 50 ordered operations and four injected conflicts. The test still demands 409, an unused proof and unchanged balances, promotions, orders, consent, jobs and attempts. Both meters now count command failures and embedded write conflicts. The capacity delay uses the prior 40 ms per stock line, 120 ms on each three-line cart, and checks that all four distinct carts experienced it. A separate reviewer checked the production write path, Mongoose hooks, reservation conditions, controller mappings and meters.

## Controlled comparison

The same Windows host ran three full controls from 96156c3 and three full rounds with the checkout change. Each used a fresh owned MongoDB 7.0.14 single-member replica, Node 22.23.5 and the existing guarded HTTP driver. Each round reconciled 280 purchases. Controls and candidates used the same cart mix and widths. The summary uses the median of the three per-run percentiles. Durations are milliseconds. The prior column is one earlier run from [Batch 8](../batch-08/verification-results.json).

| Scenario | Orders per run | Prior p95 | Control p95 | Changed p95 | Control → changed p99 | Commands per order | Transaction retries per run |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Single line | 100 | 851 | 72 | 64 | 98 → 79 | 40.01 → 40.01 | 0 |
| Maximum cart | 30 | 1,798 | 173 | 123 | 193 → 132 | 89 → 40 | 0 |
| Maximum with sale and coupon | 30 | 1,053 | 193 | 135 | 203 → 142 | 94 → 45 | 0 |
| Two buyers on the same maximum cart | 40 | 4,728 | 418 | 403 | 524 → 421 | 99.5 → 50.5 | 20 |
| Four buyers across two shops | 40 | 2,511 | 227 | 214 | 245 → 228 | 41.75 → 41.75 | 20 |
| One buyer per shop, separate stock | 40 | 237 | 110 | 72 | 133 → 82 | 36 → 36 | 0 |

The baseline already ran much faster than Batch 8 on a quieter host. Mean CPU busy per run ranged from 32.6% to 36.0% for controls and 18.8% to 40.1% for changed runs. Load was neither fixed nor randomized. Even the unchanged single-line path varied substantially. For maximum carts the observed 28.6% p95 reduction includes that variation. One changed round reached 184 ms, higher than the control median. The robust result is 49 fewer commands on every measured maximum cart. No run needed an HTTP retry. Observed conflicting writes in the paired workloads were product writes. The separate-stock pair had none. Every measured line command and commit retained a positive wire deadline within the existing cap. The suite checked session overlap, checkout and commit errors, attempts, proof use, stored movements, orders, discounts, consent and jobs.

## Capacity and remaining ceiling

The separate opt-in capacity diagnostic kept all existing stop rules, rate limiting and reconciliation. The largest inventory included 2,000 synthetic shops, 77,120 products and 33,130 orders before the last phases. Distinct shops can still share a plan slot. In 30 orders per scenario, different slots yielded zero conflicts and 53 ms p95. A forced slot match yielded 15 fence conflicts and 174 ms. One hot product yielded 15 product conflicts and 159 ms. First use hit one plan conflict. A plan edit at the fence forced the stale quote to be rejected. Slot collisions remain a genuine source of latency.

| Shops | Width | Completed | Submit p95 ms | Event loop p99 ms | Peak connections in use | Purchases per second |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 100 | 2 | 100 | 105 | 21 | 4 | 19.75 |
| 500 | 5 | 100 | 157 | 25 | 7 | 25.43 |
| 1,000 | 10 | 50 | 265 | 35 | 11 | 26.21 |
| 2,000 | 25 | 50 | 642 | 58 | 26 | 26.99 |
| 2,000 | 50 | 50 | 998 | 75 | 50 | 32.35 |
| 2,000 | 100 | 100 | 2,301 | 279 | 95 | 29.71 |

The last two rows were one burst each of single-line orders. At width 100 the first stop condition was event-loop p99 above 250 ms. Connections reached 95 against the 80 stop point and submission p95 exceeded 1,500 ms. Throughput fell. The low aggregate CPU reading does not exclude a saturated event loop. No increase in pool size, timeouts, retry limits or accepted load follows from this exercise.

The diagnostic reconciled 560 purchases out of 565 requests, 575,888,800 COD paisa, 1,652 stock movements, 686 touched products and 46 coupon uses. Five planned rejections covered foreign proof, reserved stock, exhausted coupon, expired subscription and changed quote. The deliberately lost acknowledgement recovered on one same-key retry. There were no unknown outcomes. No courier or funds were involved.

## Reproduction and release gate

From a clean, isolated backend directory with the approved MongoDB 7 binary set in SFA_TEST_MONGOD, run each workload alone.

```sh
node scripts/runIsolatedMongo.cjs --workload
node scripts/runIsolatedMongo.cjs --capacity
```

The [measurements](checkout-results.json) include original per-run percentiles, start times, host observations, command and retry counts, workload digests, phase inventories, pool and event-loop data. The capacity harness is diagnostic. Success means the effects reconciled and the stop decision was recorded. Production capacity remains unqualified. Before any traffic decision require approved budgets and a representative sustained mix at each lower stage on a dedicated target with real network, replica, queue, quota and storage costs. Repeat with measured slot skew, concurrent edits, large carts, worker drain and failover. Stop at any prior threshold or unexplained effect. Investigate event-loop stalls and pool occupancy before seeking a new upper bound.
