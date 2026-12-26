# Checkout workload comparison

**A shared plan no longer forced conflicts between the two tested shops.** In the original four-buyer phase, the candidate recorded 20 aborts in every run compared with 58–60 on the baseline. All 20 candidate conflicts were on products, where two buyers in each shop wanted the same stock. The separate two-buyer phase isolated one buyer per shop with different inventory. All three baseline runs had 20 conflicts on vendor plans. The candidate had zero. All observed HTTP retries were zero.

## Measurement and limits

Run `node scripts/runIsolatedMongo.cjs --workload` from the backend of two separate isolated archives. Use the same [instrumented workload](../../../ecommerce-backend/backend/tests/database-indexes/checkout-workload.cjs) on both sides. The baseline is `a308d3c` with only that test file overlaid. The candidate is the implementation under review. The first two pairs used the same 64-slot behavior with inline constants before the shared version configuration and startup coverage check. The third used the final checkout and startup code. The [ledger](verification-results.json) records the exact earlier file digest differences.

Every run used a fresh owned MongoDB 7.0.14 single-member replica on Windows, Node 22.23.5, eight logical CPUs, a 100-connection pool and the guarded HTTP fixture. The base/candidate order alternated. All six workloads ran sequentially. Other tests and package preparation overlapped some samples on this workstation. These are local measurements. There is no independent latency budget, significance estimate, production capacity or fleet-wide service objective.

Each run first repeated the original 240 purchases and 5,140 debited lines, then added 40 single-line purchases in 20 waves of two. The six runs together validated 1,680 purchases and 31,080 debited lines. They retained the maximum cart, proof, sale, coupon, forced rollback, retry exhaustion, movement, receipt, consent, notification intent, deadline and single-session serialization assertions. Each successful attempt had a bounded commit and no overlapping driver commands within a transaction. Quotes and submission timings are separate. The two-shop phases assert a common plan. The meter attributes driver write conflicts by collection and counts attempted updates including aborted work.

## Interpretation

For four buyers across two shops, p95 submit latency was 201–276 ms against 669–743 ms. The equivalent separate-stock p95 was 71–123 ms against 199–218 ms. A 100-purchase single-line phase made one plan update during first use, followed by 99 slot updates. The extra batch insert added 0.01 commands per order over that phase. Warm phases made zero plan updates.

The shared-stock 50-line phase still had 20–25 aborts on the candidate versus 20–21 on the baseline. Candidate p95 reached 1,080 ms during the second run, and process memory peaked at 364 MiB. Its transaction p99 reached 744 ms while the isolated commit command reached 49 ms. The measurements use different start times. Percentiles may represent different purchases. The process includes both client and server, retained objects and test instrumentation. No heap retention conclusion follows from these peaks. Test steady occupancy, skew, plan edits, first-use bursts, regional replicas and recovery under an approved budget before release.

Host-level and wire distributions, raw exact values, pool waits and per-phase concurrency and retry counts are in the [machine evidence](verification-results.json). The following ranges are across three runs per build. Each latency cell is a range of within-run percentiles.

| Phase | Build | Tx aborts | On plan | On guards | On products | HTTP retries | Commands/order | Submit p95 ms | Submit p99 ms | Peak RSS MiB |
|---|---|---|---|---|---|---|---|---|---|---|
| distinctStock | base | 20 | 20 | 0 | 0 | 0 | 49 | 198.9–217.99 | 206.38–238.5 | 320.68–381.75 |
| distinctStock | candidate | 0 | 0 | 0 | 0 | 0 | 36 | 71.29–123.03 | 73.29–123.63 | 339.32–353.96 |
| twoShops | base | 58–60 | 19–24 | 0 | 36–39 | 0 | 61.58–63.53 | 669.23–743.33 | 710.38–765.04 | 333.32–367.84 |
| twoShops | candidate | 20 | 0 | 0 | 20 | 0 | 41.75 | 201.08–275.78 | 212.96–277.36 | 333.93–365.12 |
| sameStock | base | 20–21 | 0 | 0 | 20–21 | 0 | 99.5–100 | 418.36–508.06 | 420.45–859.83 | 341.52–356.23 |
| sameStock | candidate | 20–25 | 0 | 0 | 20–25 | 0 | 99.5–102 | 413.8–1079.87 | 431.48–1483.47 | 356.23–364.07 |
| one | base | 0 | 0 | 0 | 0 | 0 | 40 | 86.76–102.34 | 95.97–170.82 | 206.93–244.57 |
| one | candidate | 0 | 0 | 0 | 0 | 0 | 40.01 | 70.08–74.93 | 73.75–84.24 | 201.73–229.22 |
| max | base | 0 | 0 | 0 | 0 | 0 | 89 | 227.37–300.21 | 237.86–355.66 | 313.24–345.82 |
| max | candidate | 0 | 0 | 0 | 0 | 0 | 89 | 162.04–387.16 | 162.47–608.33 | 303.82–342.21 |
| saleCoupon | base | 0 | 0 | 0 | 0 | 0 | 94 | 213.06–227.71 | 217.86–261.63 | 337.42–346.35 |
| saleCoupon | candidate | 0 | 0 | 0 | 0 | 0 | 94 | 184.18–458.24 | 207.4–745.91 | 350.98–364.54 |

## All observations in run order

| Run | Phase | Parent / guard update attempts | Aborts | Product / plan / guard conflicts | HTTP retries | Submit ms p50 / p95 / p99 | Quote ms p50 / p95 / p99 | Commands/order | Tx p99 ms | Commit p99 ms | RSS / heap peak MiB |
|---|---|---|---|---|---|---|---|---|---|---|---|
| base-1 | one | 100 / 0 | 0 | 0 / 0 / 0 | 0 | 64.54 / 89.04 / 102.5 | 26.9 / 40.93 / 90.95 | 40 | 73.82 | 5 | 212.68 / 131.21 |
| base-1 | max | 30 / 0 | 0 | 0 / 0 / 0 | 0 | 165.72 / 237.39 / 237.86 | 46.87 / 55.34 / 73.61 | 89 | 213.07 | 5 | 321.81 / 231.57 |
| base-1 | saleCoupon | 30 / 0 | 0 | 0 / 0 / 0 | 0 | 192.77 / 223.67 / 227.5 | 56.01 / 66.46 / 82.09 | 94 | 203.03 | 5 | 337.42 / 246.74 |
| base-1 | sameStock | 40 / 0 | 20 | 20 / 0 / 0 | 0 | 309.71 / 508.06 / 598.74 | 51 / 68.01 / 69.28 | 99.5 | 289.97 | 11 | 341.52 / 248.9 |
| base-1 | twoShops | 64 / 0 | 60 | 36 / 24 / 0 | 0 | 249.9 / 722.89 / 728.1 | 18.88 / 29.16 / 29.88 | 63.525 | 121.5 | 5 | 333.32 / 178.65 |
| base-1 | distinctStock | 60 / 0 | 20 | 0 / 20 / 0 | 0 | 86.45 / 206.17 / 207.45 | 20.87 / 28.72 / 30.41 | 49 | 72.03 | 8 | 374.68 / 253.96 |
| candidate-1 | one | 1 / 99 | 0 | 0 / 0 / 0 | 0 | 57.07 / 70.08 / 84.24 | 23.31 / 32.42 / 36.26 | 40.01 | 59.44 | 3 | 229.22 / 144.19 |
| candidate-1 | max | 0 / 30 | 0 | 0 / 0 / 0 | 0 | 142.73 / 162.04 / 162.47 | 41.18 / 47.78 / 48.46 | 89 | 145.73 | 3 | 303.82 / 213.33 |
| candidate-1 | saleCoupon | 0 / 30 | 0 | 0 / 0 / 0 | 0 | 166.76 / 199.89 / 207.4 | 50.1 / 69.66 / 77.42 | 94 | 183.97 | 13 | 364.3 / 255.35 |
| candidate-1 | sameStock | 0 / 40 | 20 | 20 / 0 / 0 | 0 | 236.77 / 428.46 / 483.61 | 45.61 / 56.92 / 59.9 | 99.5 | 221.19 | 4 | 361.29 / 260.39 |
| candidate-1 | twoShops | 0 / 40 | 20 | 20 / 0 / 0 | 0 | 138.22 / 217.37 / 256.06 | 18.25 / 25.5 / 33.17 | 41.75 | 120.79 | 4 | 365.12 / 258.07 |
| candidate-1 | distinctStock | 0 / 40 | 0 | 0 / 0 / 0 | 0 | 64.55 / 102.75 / 119.95 | 19.14 / 31.11 / 34.95 | 36 | 87.1 | 6 | 340.71 / 146.27 |
| candidate-2 | one | 1 / 99 | 0 | 0 / 0 / 0 | 0 | 57.96 / 74.93 / 83.56 | 24.1 / 31.65 / 40.1 | 40.01 | 59.16 | 5 | 220.81 / 132.98 |
| candidate-2 | max | 0 / 30 | 0 | 0 / 0 / 0 | 0 | 173.95 / 387.16 / 608.33 | 47.73 / 129.42 / 168.78 | 89 | 488.41 | 6 | 324.22 / 232.78 |
| candidate-2 | saleCoupon | 0 / 30 | 0 | 0 / 0 / 0 | 0 | 255.19 / 458.24 / 745.91 | 66.6 / 163.98 / 216.07 | 94 | 615.42 | 32 | 350.98 / 257.54 |
| candidate-2 | sameStock | 0 / 40 | 25 | 25 / 0 / 0 | 0 | 458.69 / 1079.87 / 1483.47 | 52.52 / 115.77 / 285.8 | 102 | 744.44 | 49 | 356.23 / 260.24 |
| candidate-2 | twoShops | 0 / 40 | 20 | 20 / 0 / 0 | 0 | 169.16 / 275.78 / 277.36 | 19.26 / 32.78 / 45.12 | 41.75 | 138.53 | 23 | 344.27 / 220.65 |
| candidate-2 | distinctStock | 0 / 40 | 0 | 0 / 0 / 0 | 0 | 109.15 / 123.03 / 123.63 | 20.04 / 26.94 / 28.63 | 36 | 95.19 | 22 | 339.32 / 159.07 |
| base-2 | one | 100 / 0 | 0 | 0 / 0 / 0 | 0 | 66.66 / 102.34 / 170.82 | 27.48 / 44.52 / 65.97 | 40 | 88.21 | 6 | 244.57 / 163.63 |
| base-2 | max | 30 / 0 | 0 | 0 / 0 / 0 | 0 | 182.71 / 300.21 / 355.66 | 49.48 / 66.09 / 202.26 | 89 | 323.32 | 8 | 313.24 / 227.75 |
| base-2 | saleCoupon | 30 / 0 | 0 | 0 / 0 / 0 | 0 | 198.93 / 227.71 / 261.63 | 58.82 / 65.55 / 90.65 | 94 | 220.81 | 5 | 340.72 / 248.6 |
| base-2 | sameStock | 40 / 0 | 21 | 21 / 0 / 0 | 0 | 319 / 472.18 / 859.83 | 51.14 / 59.49 / 60.84 | 100 | 281.63 | 8 | 349.63 / 251.67 |
| base-2 | twoShops | 59 / 0 | 58 | 39 / 19 / 0 | 0 | 270.63 / 743.33 / 765.04 | 18.24 / 29.98 / 32.71 | 61.575 | 121 | 5 | 367.84 / 257.07 |
| base-2 | distinctStock | 60 / 0 | 20 | 0 / 20 / 0 | 0 | 94.4 / 217.99 / 238.5 | 21.04 / 37.71 / 39.68 | 49 | 79.24 | 7 | 320.68 / 133.07 |
| base-3 | one | 100 / 0 | 0 | 0 / 0 / 0 | 0 | 65.93 / 86.76 / 95.97 | 26.75 / 36.57 / 41.13 | 40 | 68.63 | 5 | 206.93 / 122.65 |
| base-3 | max | 30 / 0 | 0 | 0 / 0 / 0 | 0 | 165.13 / 227.37 / 345.76 | 47.28 / 55.84 / 56.59 | 89 | 326.27 | 8 | 345.82 / 257.81 |
| base-3 | saleCoupon | 30 / 0 | 0 | 0 / 0 / 0 | 0 | 185.68 / 213.06 / 217.86 | 54.06 / 62.78 / 71.59 | 94 | 195.03 | 5 | 346.35 / 251.56 |
| base-3 | sameStock | 40 / 0 | 20 | 20 / 0 / 0 | 0 | 234.55 / 418.36 / 420.45 | 44.49 / 49.98 / 50.57 | 99.5 | 221.28 | 4 | 356.23 / 253.04 |
| base-3 | twoShops | 62 / 0 | 59 | 37 / 22 / 0 | 0 | 224.18 / 669.23 / 710.38 | 15.73 / 23.85 / 26.19 | 62.775 | 82.8 | 9 | 338.29 / 161.44 |
| base-3 | distinctStock | 60 / 0 | 20 | 0 / 20 / 0 | 0 | 69.9 / 198.9 / 206.38 | 19.67 / 27.52 / 29.1 | 49 | 56.84 | 5 | 381.75 / 236.52 |
| candidate-3 | one | 1 / 99 | 0 | 0 / 0 / 0 | 0 | 55.39 / 70.52 / 73.75 | 23.87 / 32.15 / 73.69 | 40.01 | 54.51 | 5 | 201.73 / 120.5 |
| candidate-3 | max | 0 / 30 | 0 | 0 / 0 / 0 | 0 | 146.92 / 169.54 / 182.48 | 42.64 / 52.47 / 55.95 | 89 | 162.25 | 4 | 342.21 / 253.8 |
| candidate-3 | saleCoupon | 0 / 30 | 0 | 0 / 0 / 0 | 0 | 155.6 / 184.18 / 210.86 | 49.11 / 53.54 / 57.17 | 94 | 194.61 | 3 | 364.54 / 272.74 |
| candidate-3 | sameStock | 0 / 40 | 20 | 20 / 0 / 0 | 0 | 189.05 / 413.8 / 431.48 | 41.94 / 49.17 / 49.37 | 99.5 | 177.37 | 3 | 364.07 / 259.12 |
| candidate-3 | twoShops | 0 / 40 | 20 | 20 / 0 / 0 | 0 | 89.86 / 201.08 / 212.96 | 15.89 / 23.98 / 26.67 | 41.75 | 73.43 | 6 | 333.93 / 132.88 |
| candidate-3 | distinctStock | 0 / 40 | 0 | 0 / 0 / 0 | 0 | 61.93 / 71.29 / 73.29 | 18.12 / 25.45 / 26.89 | 36 | 52.79 | 6 | 353.96 / 181.01 |
