# Checkout workload

**Capacity remains unqualified.** Across the three local pairs, same-stock command counts ranged from 100.9–102.45 on the baseline and 102.5–111.98 on the candidate. Candidate same-stock p95 ranged from 1052.08–4562.14 ms. Two shops on one plan had 58–61 aborts on the candidate versus 20–25 on the baseline. A bounded retry can now be visible to the buyer. Retain the price and authorization checks and define a representative workload and service objective before release.

## Method

Run `node scripts/runIsolatedMongo.cjs --workload` in the backend of each offline dependency tree, one fresh loopback replica per run. The baseline uses a1ed0be with only the matching workload meter copied in. Both trees preserve the same five phase sizes, mixed guest/account traffic, stock, discounts, proof requirements, pool size, line and attempt limits. A candidate purchase also makes one real, read-only quote request during preparation. Report that separately. A preflight creates synthetic OTP state and obtains CSRF credentials. No real provider is called.

Each run submits 100 one-line orders, 30 maximum carts, 30 maximum sale/coupon carts, 40 two-buyer same-stock purchases and 40 purchases split across two shops. That is 240 purchases and 5,140 debited lines per run. Counts use actual driver commands, including failed and aborted attempts. Intervals are nearest-rank percentiles per run. An HTTP retry is one identical key resubmitted after server retry exhaustion. Order timings are per HTTP attempt. Purchase time runs from wave start to eventual success. A quote is measured separately, including the helper's HTTP setup. Adding two percentiles does not give an end-to-end percentile.

Baseline and candidate order alternated across pairs. The first two pairs cover the combined 6A–D implementation. The final pair also includes the shipping-expiry cap and command-level commit meter. The initial unpaired run stopped at the pool-idle assertion after nine accepted orders. The shared harness now waits at most 40 five-millisecond intervals for pending pool callbacks, with command monitoring still enabled and all original idle assertions retained. Readiness and effect checks remain mandatory. The host had significant competing CPU and memory use, including unrelated processes, offline package preparation and focused checks. The final pair overlapped the other browser partition, with the two workload runs still strictly sequential. Its owned test processes were eligible for the same temporary above-normal scheduling priority as the integration checks. Compare within each pair and use the final pair primarily for driver diagnostics. Windows, Node 22.23.5, MongoDB 7.0.14, eight logical processors and a 100-connection limit were common. This is a small, noisy local comparison. It carries no statistical or production throughput claim.

## Same-stock contention

The archived Batch 5 point is 96.85 commands per purchase, 21 aborts, zero HTTP retries and approximately 359 / 419 / 1,630 ms for 40 purchases. Treat it as historical context. Fresh paired observations follow.

| Run | Commands per order | Aborts | HTTP retries | Order POST ms, p50 / p95 / p99 | Purchase ms, p50 / p95 / p99 | Quote ms, p50 / p95 / p99 |
|---|---|---|---|---|---|---|
| Baseline 1 | 100.9 | 33 | 0 | 472 / 1217.74 / 1856.18 | 472.01 / 1217.74 / 1856.19 | — |
| Candidate 1 | 111.98 | 45 | 1 | 2224.8 / 4562.14 / 5137.72 | 2225.34 / 4562.16 / 5138.05 | 368.74 / 727.44 / 796.36 |
| Candidate 2 | 102.5 | 26 | 0 | 456.2 / 2606.46 / 3687.31 | 456.2 / 2606.48 / 3687.32 | 53.86 / 434.99 / 476.82 |
| Baseline 2 | 102.1 | 36 | 0 | 426.93 / 3734.28 / 4688.43 | 426.94 / 3734.3 / 4688.44 | — |
| Baseline 3 | 102.45 | 37 | 0 | 406.52 / 1015.67 / 1044.33 | 406.92 / 1015.68 / 1044.34 | — |
| Candidate 3 | 108 | 37 | 0 | 455.13 / 1052.08 / 1100.77 | 455.13 / 1052.09 / 1100.78 | 72.68 / 100.44 / 108.81 |

The current path rechecks plan entitlement and upcoming sale boundaries and performs a separate commercial review. Quote p95 for the same-stock phase ranged from 100.44–727.44 ms. The plan revision write serializes a global definition edit with tenant acceptance, at the expense of write conflicts between different shops sharing that plan. Validate an alternative with equivalent admission guarantees before attempting to reduce that contention. Require retry-safe handling of every indeterminate acknowledgement. All measured purchases must reconcile stock movements, accepted COD, redemption, intent and receipt counts.

## Commit and memory investigation

The legacy `commitMs` meter begins at the first transactional command. It includes application work and every intervening database call. The third pair records the driver's successful commit command separately. In the final same-stock run the transaction p99 was 453.89 ms, with a commit-command p99 of 28 ms. These observations have different start times. Quantiles need not describe the same request. Do not attribute a whole-transaction outlier to a majority write without wire and replica evidence.

| Run | Phase | Transaction p99 ms | Commit command ms, p50 / p95 / p99 | Pool wait p99 ms | Heap start / end MiB |
|---|---|---|---|---|---|
| Baseline 3 | one | 85.47 | 4 / 5 / 5 | 1 | 63.33 / 79.56 |
| Baseline 3 | max | 265.59 | 3 / 5 / 5 | 1 | 67.62 / 177.39 |
| Baseline 3 | saleCoupon | 2418.28 | 4 / 8 / 9 | 1 | 178.28 / 159.26 |
| Baseline 3 | sameStock | 384.53 | 4 / 26 / 31 | 1 | 161.28 / 207.75 |
| Baseline 3 | twoShops | 133.97 | 4 / 7 / 8 | 1 | 199.73 / 234.24 |
| Candidate 3 | one | 94.11 | 3 / 5 / 7 | 1 | 78.52 / 180.05 |
| Candidate 3 | max | 290.83 | 4 / 5 / 6 | 1 | 182.1 / 219.7 |
| Candidate 3 | saleCoupon | 370.31 | 3 / 6 / 8 | 1 | 240.43 / 261.59 |
| Candidate 3 | sameStock | 453.89 | 5 / 11 / 28 | 1 | 263.62 / 242.81 |
| Candidate 3 | twoShops | 157.9 | 4 / 6 / 9 | 1 | 246.48 / 133.3 |

The same-stock process RSS peaks were 299.4–337.72 MiB on the baseline and 338.47–377.91 MiB on the candidate. The process hosts the client, HTTP server, driver and test instrumentation. Preparation can retain catalog, line, allocation and quote objects until garbage collection. Repeated transactions rebuild these objects. Peak heap, period-end heap and Mongo resident memory below distinguish these measurements. No forced GC, heap dumps or retained-object profiling were used. These samples cannot establish a leak or a memory ceiling. Test normalized occupancy over sustained traffic, capture pause times, event-loop delay and per-command traces on an isolated host, and verify large-shop behavior before raising limits.

## All phase distributions

| Run | Phase | Orders | Submit commands per order | Aborts / retries | Submit ms, p50 / p95 / p99 | Quote commands, median | Quote ms, p50 / p95 / p99 | Transaction through acknowledgement ms, p50 / p95 / p99 | Peak RSS / heap MiB | Mongo resident start / end MiB |
|---|---|---|---|---|---|---|---|---|---|---|
| Baseline 1 | one | 100 | 38.01 | 0 / 0 | 588.56 / 906.47 / 1060.91 | — | — | 389.82 / 618.87 / 670.79 | 171.98 / 92.54 | 189 / 199 |
| Baseline 1 | max | 30 | 87 | 0 / 0 | 1303.31 / 1980.7 / 2120.19 | — | — | 1165.96 / 1627.16 / 1805.41 | 195.9 / 109.14 | 200 / 209 |
| Baseline 1 | saleCoupon | 30 | 94 | 0 / 0 | 237.43 / 1771.63 / 2044.66 | — | — | 214.41 / 1551.94 / 1873.91 | 220.56 / 133.6 | 210 / 217 |
| Baseline 1 | sameStock | 40 | 100.9 | 33 / 0 | 472 / 1217.74 / 1856.18 | — | — | 273.38 / 628.21 / 1024.47 | 332.16 / 238.86 | 218 / 226 |
| Baseline 1 | twoShops | 40 | 38.43 | 20 / 0 | 198.59 / 399.31 / 642.72 | — | — | 96.09 / 169.68 / 369.22 | 327.94 / 231.91 | 227 / 229 |
| Candidate 1 | one | 100 | 40 | 0 / 0 | 79.07 / 981.99 / 1264.29 | 18 | 33.48 / 417.57 / 478.5 | 55.7 / 674.56 / 853.51 | 297.18 / 210.07 | 185 / 197 |
| Candidate 1 | max | 30 | 89 | 0 / 0 | 203.09 / 2391.27 / 2433.17 | 18 | 54.93 / 542.53 / 629.33 | 182.63 / 2093.72 / 2365.16 | 303.41 / 215.04 | 198 / 207 |
| Candidate 1 | saleCoupon | 30 | 94 | 0 / 0 | 749.24 / 2171.88 / 2215.34 | 22 | 305.94 / 499.94 / 535.56 | 542.23 / 1905.91 / 2019.55 | 349.44 / 258.46 | 209 / 219 |
| Candidate 1 | sameStock | 40 | 111.98 | 45 / 1 | 2224.8 / 4562.14 / 5137.72 | 15 | 368.74 / 727.44 / 796.36 | 1675.17 / 2342.74 / 2766.33 | 344.27 / 245.28 | 219 / 227 |
| Candidate 1 | twoShops | 40 | 65.5 | 61 / 2 | 1428.52 / 2925.43 / 4096.82 | 12 | 240.78 / 600.65 / 886.79 | 576.67 / 985.13 / 1062.88 | 322.61 / 134.08 | 229 / 229 |
| Candidate 2 | one | 100 | 40 | 0 / 0 | 70.94 / 982.13 / 1227.29 | 18 | 30.7 / 553.65 / 667.19 | 49.52 / 697.56 / 912.91 | 259.03 / 174.49 | 185 / 198 |
| Candidate 2 | max | 30 | 89 | 0 / 0 | 181.94 / 2150.22 / 2248.52 | 18 | 49.8 / 479.2 / 536.04 | 163.01 / 1815.93 / 2195.05 | 332.47 / 238.29 | 199 / 205 |
| Candidate 2 | saleCoupon | 30 | 94 | 0 / 0 | 1955.79 / 2772.11 / 3662.02 | 22 | 471.31 / 736.44 / 924.88 | 1676.93 / 2417.14 / 3322.25 | 347.57 / 261.99 | 207 / 218 |
| Candidate 2 | sameStock | 40 | 102.5 | 26 / 0 | 456.2 / 2606.46 / 3687.31 | 15 | 53.86 / 434.99 / 476.82 | 212.3 / 1583.39 / 2055.21 | 338.47 / 239.91 | 218 / 178 |
| Candidate 2 | twoShops | 40 | 62.48 | 58 / 0 | 425.86 / 2570.39 / 2848.52 | 12 | 30.7 / 478.02 / 726.34 | 83.98 / 649.17 / 753.94 | 339.21 / 189.73 | 178 / 179 |
| Baseline 2 | one | 100 | 38.01 | 0 / 0 | 722.07 / 1090.46 / 1235.02 | — | — | 508.46 / 757.56 / 818.5 | 165.01 / 89.66 | 184 / 195 |
| Baseline 2 | max | 30 | 87 | 0 / 0 | 262 / 2411.94 / 2442.8 | — | — | 224.42 / 2048.83 / 2081.56 | 191.15 / 108.01 | 196 / 205 |
| Baseline 2 | saleCoupon | 30 | 94 | 0 / 0 | 1705.58 / 2790.01 / 3211.41 | — | — | 1525.64 / 2554.07 / 2726.14 | 324.03 / 236.36 | 206 / 214 |
| Baseline 2 | sameStock | 40 | 102.1 | 36 / 0 | 426.93 / 3734.28 / 4688.43 | — | — | 195.36 / 2025.87 / 2044.54 | 299.4 / 168.61 | 216 / 224 |
| Baseline 2 | twoShops | 40 | 40.15 | 25 / 0 | 192.92 / 1605.82 / 1828.55 | — | — | 70.18 / 829.91 / 866.62 | 317.65 / 218.82 | 225 / 227 |
| Baseline 3 | one | 100 | 38.01 | 0 / 0 | 91.54 / 113.98 / 123.78 | — | — | 60.53 / 79.1 / 85.47 | 243.63 / 164.66 | 186 / 190 |
| Baseline 3 | max | 30 | 87 | 0 / 0 | 245.06 / 298.64 / 301.14 | — | — | 218.67 / 259.29 / 265.59 | 261.33 / 175.25 | 192 / 203 |
| Baseline 3 | saleCoupon | 30 | 94 | 0 / 0 | 338.04 / 386.99 / 2458.96 | — | — | 298.49 / 352.89 / 2418.28 | 335.22 / 244.63 | 204 / 215 |
| Baseline 3 | sameStock | 40 | 102.45 | 37 / 0 | 406.52 / 1015.67 / 1044.33 | — | — | 306.16 / 373.56 / 384.53 | 337.72 / 243.07 | 216 / 226 |
| Baseline 3 | twoShops | 40 | 38.5 | 20 / 0 | 157.71 / 308.21 / 329.71 | — | — | 96.54 / 128.62 / 133.97 | 341.44 / 239.72 | 227 / 227 |
| Candidate 3 | one | 100 | 40 | 0 / 0 | 87.25 / 125.22 / 136.68 | 18 | 31.83 / 58.42 / 73.78 | 60.35 / 87.55 / 94.11 | 272.65 / 182.22 | 189 / 193 |
| Candidate 3 | max | 30 | 89 | 0 / 0 | 285.12 / 323.39 / 329.37 | 18 | 74.31 / 99.15 / 120.98 | 251.18 / 288.25 / 290.83 | 334.72 / 238.83 | 194 / 203 |
| Candidate 3 | saleCoupon | 30 | 94 | 0 / 0 | 230.41 / 411.56 / 415.23 | 22 | 65.38 / 129.22 / 131.15 | 205.36 / 365.69 / 370.31 | 353.46 / 260.85 | 203 / 221 |
| Candidate 3 | sameStock | 40 | 108 | 37 / 0 | 455.13 / 1052.08 / 1100.77 | 15 | 72.68 / 100.44 / 108.81 | 316.25 / 418.75 / 453.89 | 377.91 / 281.45 | 221 / 229 |
| Candidate 3 | twoShops | 40 | 62.18 | 58 / 0 | 350.74 / 888.97 / 932.47 | 12 | 35.05 / 52.99 / 86.9 | 100.56 / 143.9 / 157.9 | 375.88 / 258.28 | 230 / 230 |

The [machine ledger](verification-results.json) retains host settings, peaks, write conflicts, transaction and HTTP retries, deadline checks, pool waits and all distributions. The workload asserts zero simultaneous commands on one transaction session, zero failed checkouts from the pool and complete line and commit deadline coverage. Negative controls reject 51 lines, 101 units on a line, 501 total units and an invalid maximum-cart coupon, then exhaust four synthetic conflicts with no purchase effects.
