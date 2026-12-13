# Capacity results and measured limits

**CO-39 stays IN_PROGRESS. Production remains BLOCKED.** The workstation reached the concurrency stop at two buyers on both passes. It exercised registries as large as 2,000 merchants. Only the active subset shown below purchased in each phase. No 2,000-merchant service claim, sustained throughput commitment or hosted sizing follows.

On 13 December 2026 in Asia/Dhaka, two fresh local replicas ran one opt-in test title. The [plan and proposed gates](06-CAPACITY-TEST-PLAN.md) explain the workload. The [machine ledger](capacity-results.json) preserves per-run overlays, LF-normalized hashes, timing distributions, observed query plans, conflicts, pool metrics and counter histograms.

## Scope and stop conditions

The initial exercise used a clean archive of 447ba59 with the diagnostic files listed in the ledger. The second used a new disposable replica and the candidate backend files overlaid on that archive. It included the new admission and quota middleware in test mode. Production Redis, provider delivery and managed roles were outside the exercise. The six launcher checks overlap the backend suite. Count the opt-in title at most once and the launcher checks only within backend tests.

The first launcher ran from 15:21 to 15:26 and the second from 15:27 to 15:34 Dhaka time. Both exited successfully. At recording, the second overlay predated the production-only origin checks in `app.js` and changes to the Store Builder controller and service. None of those paths ran during these guest purchases. Compare the exact overlay hashes before relying on the measurements for a later artifact.

The initial harness used the same mixed inputs, with two fewer denial probes, a revision predicate on the explanatory guard query and the first starter as the anchor shop. The candidate also checks free memory before every wave and seed batch and permits later bursts only after earlier stages pass. Those changes explain the small differences in warmup history. The request mix is the same in each corresponding mixed phase. No checkout policy, money, inventory rule or slot count was adjusted.

The driver ran in a separate Node process on the same Windows workstation as the API and MongoDB. The host had eight logical CPUs, about 24 GiB RAM, a 100-connection pool and a 256 MiB WiredTiger cache. Other local test processes and unrelated host work overlapped these samples. All mixed stages were effectively CPU-saturated at host level. The first pass froze escalation at the 95% CPU threshold. The second hit the 1,500 ms latency threshold as well as CPU saturation. Both continued the remaining population checks at width two. The planned 5, 10, 25, 50 and 100 simultaneous checkout stages remain unqualified.

## Mixed checkout phases

Each row contains 100 purchases. Timing triples give p50 / p95 / p99 in milliseconds. Every mixed phase used three maximum carts, three-line carts and single-line carts. The throughput window includes proof setup, CSRF, both HTTP stages, wave barriers and follow-up drain. Commands per order count the submission window only.

| Pass | Shops registered | Active shops | Buyer width | Accepted | Purchases/s | Quote | Submission | End to end | Commands/order | Submission aborts |
| --- | ---: | ---: | ---: | ---: | ---: | --- | --- | --- | ---: | ---: |
| initial | 100 | 96 | 2 | 100 | 4.87 | 46.06 / 304.93 / 740.01 | 107.96 / 695.81 / 1049.54 | 155.21 / 992.68 / 1792.73 | 32.5 | 0 |
| initial | 500 | 99 | 2 | 100 | 13.92 | 31.42 / 50.31 / 86.79 | 77.95 / 128.44 / 204.59 | 111.87 / 188.38 / 256.22 | 32.35 | 0 |
| initial | 1000 | 100 | 2 | 100 | 2.77 | 43.56 / 480.8 / 676.98 | 113.52 / 1460.05 / 1870.03 | 153.65 / 2056.71 / 2465.95 | 32.31 | 0 |
| initial | 2000 | 57 | 2 | 100 | 2.56 | 167.33 / 266.02 / 332.26 | 514.49 / 896.18 / 1242.07 | 706.68 / 1072.26 / 1502.18 | 32.35 | 0 |
| candidate | 100 | 96 | 2 | 100 | 1.05 | 416.17 / 911.49 / 1099.31 | 1088.37 / 2644.68 / 4424.48 | 1543.81 / 3514.25 / 4750.95 | 32.5 | 0 |
| candidate | 500 | 99 | 2 | 100 | 2.56 | 160.36 / 301.19 / 494.42 | 444.42 / 775.16 / 1160.73 | 604.76 / 1060.44 / 1657.46 | 32.35 | 0 |
| candidate | 1000 | 100 | 2 | 100 | 2.13 | 222.01 / 346.17 / 385.31 | 525.18 / 910.7 / 1487.34 | 738.23 / 1194.53 / 1843.44 | 32.31 | 0 |
| candidate | 2000 | 57 | 2 | 100 | 8.42 | 37.18 / 78.02 / 102.18 | 129.73 / 253.32 / 310.57 | 171.68 / 322.9 / 413.18 | 32.35 | 0 |

### Candidate minus initial observation

| Shops | Quote p95 Δ ms | Submit p95 Δ ms | End to end p95 Δ ms | Throughput Δ purchases/s |
| --- | ---: | ---: | ---: | ---: |
| 100 | +606.56 | +1948.87 | +2521.57 | -3.82 |
| 500 | +250.88 | +646.72 | +872.06 | -11.36 |
| 1000 | -134.63 | -549.35 | -862.18 | -0.64 |
| 2000 | -188.00 | -642.86 | -749.36 | +5.86 |

At 2,000 shops a stride of 37 cycles through 54 of the 1,998 generated shops. Three additional maximum-cart shops brought the active total to 57. Heavy use of this subset can favor a warm cache. The candidate was slower in the 100- and 500-shop mixed phases. The same-slot and separate-slot tail ranking reversed across runs even though the same-slot conflict was repeatable. That variability, overlapping host activity and the differing overlays prevent attribution to an application change. A p99 from 100 observations is only the second-largest sample. The short phases do not satisfy the proposed service window or tail sample targets.

### Resource observations

API CPU represents average process core usage. Host busy combines all processes. Memory columns use MiB and timing columns use milliseconds except queue age. Mongo residency and cache occupancy are sampled at phase end. The workload deliberately leaves the queue unattended.

| Pass | Shops | API cores | Host busy % | Peak RSS | Peak heap | Loop p99 | Pool peak | Pool wait p99 | Mongo resident | Cache | Oldest queued seconds |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| initial | 100 | 0.4 | 100 | 351.92 | 248.53 | 23.56 | 4 | 1 | 247 | 40.27 | 116 |
| initial | 500 | 0.82 | 100 | 357.07 | 232.8 | 22.36 | 4 | 1 | 356 | 134.15 | 179 |
| initial | 1000 | 0.21 | 99.99 | 496.04 | 367.76 | 23.54 | 4 | 1 | 431 | 199.3 | 222 |
| initial | 2000 | 0.24 | 100 | 545.23 | 411.13 | 27.16 | 4 | 1 | 501 | 186.9 | 298 |
| candidate | 100 | 0.13 | 100 | 219.3 | 126.36 | 38.27 | 4 | 1 | 246 | 32.87 | 200 |
| candidate | 500 | 0.23 | 100 | 365.64 | 251.14 | 59.93 | 4 | 1 | 359 | 134.29 | 285 |
| candidate | 1000 | 0.2 | 100 | 371.14 | 252.05 | 75.43 | 4 | 2 | 448 | 176.96 | 348 |
| candidate | 2000 | 0.45 | 100 | 432 | 301.55 | 30.75 | 4 | 1 | 501 | 186.27 | 383 |

The largest second-pass registry contained 77,120 products, 16,400 user records, 33,180 orders, 1,201 promotions and 2,819 jobs before the last mixed window. Data occupied 215.58 MiB with 95.75 MiB of indexes as reported by dbStats. Product, subscription and slot probes each examined one key and one document in that window. A missing guest coupon history used the scoped compound index with zero documents examined. These diagnostic lookups cover only the sampled query shapes.

## Conflict and recovery controls

Pairs are same-slot / eligible distinct-shop same-plan pairs. Aborts exclude the intentional read-only quote abort. Retries count additional HTTP calls, including one discarded-acknowledgement replay. Exhaustion counts HTTP responses indicating the in-progress retry path, separate from driver conflicts.

| Probe | Pass | Accepted / offered | Pairs | Aborts | Guard conflicts | Plan conflicts | Product conflicts | Retries | Exhaustion | Submit p95 ms | Purchases/s |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| different-slot | initial | 30/30 | 0/15 | 0 | 0 | 0 | 0 | 0 | 0 | 949.77 | 2.62 |
| different-slot | candidate | 30/30 | 0/15 | 0 | 0 | 0 | 0 | 0 | 0 | 2435.98 | 1.26 |
| same-slot | initial | 30/30 | 15/15 | 19 | 19 | 0 | 0 | 0 | 0 | 3069.85 | 1.09 |
| same-slot | candidate | 30/30 | 15/15 | 15 | 15 | 0 | 0 | 0 | 0 | 927.51 | 2.61 |
| hot-product | initial | 30/30 | 0/0 | 16 | 0 | 0 | 16 | 0 | 0 | 750.48 | 6.21 |
| hot-product | candidate | 30/30 | 0/0 | 16 | 0 | 0 | 16 | 0 | 0 | 393.46 | 5.31 |
| competing-stock-maximum | initial | 8/8 | 0/0 | 12 | 0 | 0 | 12 | 1 | 1 | 4845.9 | 0.53 |
| competing-stock-maximum | candidate | 8/8 | 0/0 | 13 | 0 | 0 | 13 | 2 | 2 | 5686.26 | 0.33 |
| first-use | initial | 2/2 | 0/1 | 2 | 0 | 2 | 0 | 0 | 0 | 2578.91 | 0.56 |
| first-use | candidate | 2/2 | 0/1 | 2 | 0 | 2 | 0 | 0 | 0 | 2944.59 | 0.55 |
| delayed-client-and-stock-write | initial | 4/4 | 0/2 | 0 | 0 | 0 | 0 | 0 | 0 | 1062.03 | 1.36 |
| delayed-client-and-stock-write | candidate | 4/4 | 0/2 | 0 | 0 | 0 | 0 | 0 | 0 | 1473.71 | 1.1 |
| upload-and-lost-response | initial | 2/2 | 0/1 | 0 | 0 | 0 | 0 | 1 | 0 | 1382.61 | 0.93 |
| upload-and-lost-response | candidate | 2/2 | 0/1 | 0 | 0 | 0 | 0 | 1 | 0 | 1074.74 | 1.11 |
| edit-at-guard | initial | 0/1 | 0/0 | 2 | 1 | 0 | 0 | 0 | 0 | 214.05 | 0 |
| edit-at-guard | candidate | 0/1 | 0/0 | 2 | 1 | 0 | 0 | 0 | 0 | 1267.82 | 0 |

Distinct shops using the same slot produced 19 and 15 guard conflicts against zero on different slots. Hot-product pairs instead conflicted on products. Maximum-cart pairs at the same shop required 1 and 2 same-key retries after the server returned in-progress. Measured p95 rose from 4845.9 ms to 5686.26 ms across these two short samples. The [Batch 7 result](../batch-07/05-WORKLOAD-COMPARISON.md) used a different basket, buyer mix, meter and host conditions. Preserve its result separately.

The candidate recorded an authenticated plan update in 160.36 ms during checkout. The old quote was rejected with unchanged payable, all 64 guards reached revision two and the unaccepted purchase had no stock or proof effect. First use contested the parent. The same-slot phases subsequently contended on guards. Keep the existing 64 slots and coordinated cutover. An alternate mapping would need a measured improvement over observed and historical traffic plus a compatible migration.

The candidate stored a 443,624-byte synthetic PNG as encrypted support evidence while purchases ran. The upload took 812.03 ms. A second tenant could not read the ticket. The client deliberately discarded an acknowledgement and exact replay recovered the same receipt in 27.42 ms. The synthetic delay probe added 25 ms ahead of quote and submission and 40 ms per stock write. It leaves real inter-region latency, degraded storage, concurrent worker drain and failover under load for an authorized exercise.

## Slot distribution

The two reference shops are excluded from the generated histograms. The generated series uses actual fixture ObjectIds. The stride-16 sensitivity series models clustered identifiers. Pair % measures the chance that a uniformly chosen unordered pair in the same tier shares a slot. The final two columns weight by actual requests in that mixed phase. Peak share uses all phase requests as the denominator. Full 64-cell histograms are in the ledger. No historical tenant samples were available.

| Registered | Plan | Generated | Occupied | Max per slot | Pair % | Stride occupied | Stride max | Active slots | Peak traffic % |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 100 | pro | 10 | 10 | 1 | 0 | 2 | 5 | 10 | 2 |
| 100 | beginner | 39 | 39 | 1 | 0 | 4 | 10 | 37 | 1 |
| 100 | starter | 30 | 30 | 1 | 0 | 4 | 10 | 30 | 1 |
| 100 | growth | 19 | 19 | 1 | 0 | 4 | 5 | 19 | 2 |
| 500 | pro | 50 | 26 | 3 | 2.61 | 2 | 25 | 12 | 2 |
| 500 | beginner | 199 | 64 | 4 | 1.13 | 4 | 50 | 39 | 1 |
| 500 | starter | 150 | 58 | 4 | 1.3 | 4 | 50 | 27 | 2 |
| 500 | growth | 99 | 32 | 4 | 2.27 | 4 | 25 | 19 | 2 |
| 1000 | pro | 100 | 42 | 4 | 1.74 | 2 | 50 | 13 | 1 |
| 1000 | beginner | 399 | 64 | 8 | 1.34 | 4 | 100 | 36 | 2 |
| 1000 | starter | 300 | 64 | 8 | 1.38 | 4 | 100 | 27 | 2 |
| 1000 | growth | 199 | 64 | 4 | 1.11 | 4 | 50 | 20 | 1 |
| 2000 | pro | 200 | 58 | 7 | 1.76 | 2 | 100 | 8 | 2 |
| 2000 | beginner | 799 | 64 | 15 | 1.45 | 4 | 200 | 20 | 3 |
| 2000 | starter | 600 | 64 | 13 | 1.48 | 4 | 200 | 17 | 2 |
| 2000 | growth | 399 | 64 | 11 | 1.73 | 4 | 100 | 11 | 2 |

## Reconciliation and unresolved gates

| Pass | Offered | Accepted | Intentional denials | Debited lines | Distinct products checked | Coupon uses | COD liability, paisa | Unresolved |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| initial | 511 | 508 | 3 | 1764 | 654 | 60 | 636856100 | 0 |
| candidate | 515 | 510 | 5 | 1768 | 655 | 60 | 637136100 | 0 |

The initial denials were a spent coupon limit, expired subscription and changed plan revision. The second pass also rejected a proof quoted for another tenant and a second buyer competing for the final unreserved unit. Three reserved units stayed intact. Across the tested operations there were no duplicate accepted keys, unexplained stock or COD differences, missing committed receipts, cross-tenant effects, pending rows, overlapping transaction commands or failed pool checkouts. Provider transports remained isolated. The synthetic data does not establish real provider retry or settlement behavior.

Before any capacity commitment, obtain operating limits for the actual services, compare scrubbed historical ObjectId histograms, test representative concurrent workers and private uploads, repeat the stopped widths on dedicated resources with normal ingress rules, and measure long steady-state windows with regional delays and quorum events. Preserve the [release blockers](17-REMAINING-RELEASE-BLOCKERS.md).
