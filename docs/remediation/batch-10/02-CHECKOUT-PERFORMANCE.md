# Checkout performance and correctness

**CO-39 remains IN_PROGRESS. Production and staging are BLOCKED.** Reducing database commands has not established capacity at 100 concurrent submissions. The [measurements](checkout-results.json) preserve the baseline, candidate, stop reasons and reconciliation.

## Changes in 1bdf954

- The [checkout window](../../../ecommerce-backend/backend/services/checkout/checkoutWindow.js) shares 24 active slots and at most 96 queued requests between quote and purchase in each API process. Admission follows input validation and initial purchase recovery. Waiting callers have no open checkout session. A queued disconnect or timeout removes the waiter. Pressure returns the existing retryable response. A disconnected active request retains its slot through cleanup. Receipt status stays available outside the window.
- These local limits are provisional. A width of 24 is below the earlier 25-wide mixed step and leaves room for independent receipt writes and other work. The queue can accommodate 100 arrivals when otherwise idle. It cannot cap aggregate concurrency across replicas, shared proof issuance or early tenant reads. One busy shop can delay others. Qualify fairness and upstream pool pressure separately.
- The four-second queue ceiling fits inside the existing budgets. The six-second quote session allowance is reduced by time waiting. Purchase retains its twelve-second transaction budget, four attempts, bounded operations, expiry checks, subscription fences, majority decisions and recovery for uncertain commits.
- The [catalog query](../../../ecommerce-backend/backend/services/checkout/checkoutCatalog.js) projects checkout fields and keeps all sibling variants. Canonical rows skip document construction. Older rows use schema hydration where casts can affect identity, collection membership, pricing or oversell. Missing reservations and duplicate variants still block purchase. Recovery digests are reused within a request and replacement quotes are signed on demand.
- The [notification writer](../../../ecommerce-backend/backend/services/checkout/checkoutNotifications.js) uses the admission's transaction-bound entitlement version, one scoped read and one ordered insert. Existing keys, input fingerprints, payloads, retry counts, validation and delivery decisions remain. The rollback fixture writes the first job and then throws. Both the job and the purchase roll back.
- [Phase diagnostics](../../../ecommerce-backend/backend/tests/database-indexes/capacity-metrics.cjs) separate proof, quote, submission and adjacent work. They measure commands, connection peaks and process CPU. Totals can include overlapping background activity. The instrumentation itself also has a cost. The existing aggregate stop conditions remain in force.

## The 100-submission gate

The [in-memory tests](../../../ecommerce-backend/backend/tests/checkout-window.test.js) include 100 simultaneous submissions through the checkout execution loop with substituted persistence. Peak open sessions reached 24. One queued caller disconnected, one purchase was rejected, one commit remained pending after two attempts on the same session and 97 purchases returned their own receipts. All 99 opened sessions ended. A separate 100-caller scheduling test confirmed FIFO order and idempotent release. Neither measures database latency.

The last [Batch 9 database burst](../batch-09/02-CHECKOUT-PERFORMANCE.md) at 100 had submission p95 of 2,301 ms, event loop p99 of 279 ms and 95 checked-out connections. Limits are 1,500 ms, 250 ms and a stop at 80 respectively. The new queue bounds transaction work only. All three figures need a new measurement before any capacity claim.

## First paired diagnostic

Separate local replicas ran the unchanged 6dcac56 baseline and the candidate. No other batch suite ran during either measurement. Both froze at width two on the first measured mix because host CPU reached the 95% stop. The harness continued at that width. Each row is 100 arrivals in waves of two. The first column counts registered shops.

| Shops | Prior submit p95 ms | New submit p95 ms | Prior commands per completion | New commands per completion |
| ---: | ---: | ---: | ---: | ---: |
| 100 | 229.43 | 276.03 | 30.37 | 26.37 |
| 500 | 254.51 | 252.48 | 30.22 | 26.22 |
| 1,000 | 199.50 | 251.83 | 30.18 | 26.18 |
| 2,000 | 283.23 | 235.48 | 30.22 | 26.22 |

The four-command reduction held across all four mixes. Latency moved in both directions. Each run reconciled 510 accepted orders in 515 requests, 637,136,100 COD paisa, 1,768 line movements, 655 touched products, 60 coupon uses and zero unknown outcomes. Five planned refusals covered foreign proof, reserved stock, coupon exhaustion, expired subscription and changed terms. No settlement occurred.

The candidate recorded 15 submission aborts for 30 same-slot requests, 15 for 30 hot-product requests and none for the 30 distinct-slot controls. Paired notification writes do not remove those conflicts.

## Second paired diagnostic

The fresh run reversed execution order. The candidate ran first. A brief change in free resources before startup did not persist. Each first mix reached 100% host CPU and held the ramp at two. Both runs reconciled the same effects as the first pair.

| Shops | Prior submit p95 ms | New submit p95 ms | Change ms |
| ---: | ---: | ---: | ---: |
| 100 | 270.33 | 466.99 | +196.66 |
| 500 | 224.64 | 219.58 | −5.06 |
| 1,000 | 115.89 | 415.38 | +299.49 |
| 2,000 | 291.12 | 523.90 | +232.78 |

Three of the four comparisons regressed on this run. The command counts matched the first pair. At width two, the new 24-slot limit was never the constraint. Load on the shared host and the extra phase measurements prevent attributing the latency changes to a particular application change. There is no demonstrated speedup. None of the four database diagnostics reached 100 concurrent submissions.

## Mandatory workload

A separate fresh pair used the existing 280-order HTTP workload. The candidate ran first. Each run reconciled the fixture and passed its rollback assertions. Host busy time averaged 99.96% on the candidate and 99.00% on the baseline. The table reports HTTP p95 in milliseconds, mean commands per order and total transaction retries. Each pair reads from 6dcac56 to 1bdf954.

| Scenario | Orders | Prior p95 | New p95 | Commands | Retries |
| --- | ---: | ---: | ---: | ---: | ---: |
| Single line | 100 | 287.60 | 312.85 | 40.01 → 36.01 | 0 → 0 |
| Maximum cart | 30 | 402.85 | 507.44 | 40 → 36 | 0 → 0 |
| Sale and coupon | 30 | 461.28 | 509.09 | 45 → 41 | 0 → 0 |
| Same stock | 40 | 890.45 | 1,371.92 | 50.5 → 47 | 20 → 21 |
| Two shops | 40 | 612.33 | 631.36 | 43.25 → 37.75 | 24 → 20 |
| Distinct stock | 40 | 325.98 | 333.87 | 36 → 32 | 0 → 0 |

**Every measured workload p95 regressed.** The largest increase was 481.47 ms for same-stock pairs. All 41 candidate transaction conflicts were on products. Both runs completed with zero HTTP retries. The negative cases refused 51 lines, 101 units per line and 501 total units. The maximum-cart coupon rollback and four forced conflict attempts retained stock, proof, consent, order and job counts. This workload used one, two or four buyers at a time and cannot qualify a larger burst.

## Reproduction and decision

Use fresh isolated backend directories, locked dependencies and the guarded MongoDB 7 binary. Run each command alone.

```sh
node scripts/runIsolatedMongo.cjs --workload
node scripts/runIsolatedMongo.cjs --capacity
```

Block a performance sign-off. Require repeated paired runs on an idle dedicated host with matched instrumentation, then separately authorized staging replicas. Measure end-to-end queue time, cancellation, fairness, first use, skewed stock, competing plan edits, recovery and drain. Keep every current stop, including the 95% host CPU stop. The staging owners still need to approve service and recovery targets.
