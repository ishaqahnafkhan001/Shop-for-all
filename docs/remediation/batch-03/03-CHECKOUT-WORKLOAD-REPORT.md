# Checkout workload and limits

**CO-39 remains IN_PROGRESS. Release is blocked.** The historical finding cited unbounded carts, repeated per-line queries and simultaneous operations on one transaction session. The current controls cap cart work and separate safe retry from an uncertain outcome. This synthetic experiment checks the behavior at those limits. Product approval of the provisional limits, operational latency targets and capacity testing at the intended traffic mix remain outstanding.

## Reproduce

From `ecommerce-backend/backend`, use Node 22 with the locked dependencies, unset all database URI settings and point `SFA_TEST_MONGOD` at a trusted absolute path to MongoDB 7. The workload has a dedicated entry point.

```sh
node scripts/runIsolatedMongo.cjs --workload
```

The runner creates a private loopback replica, verifies the process, port, topology and marker, disables outbound transports and workers, and loads synthetic data only. The test uses real HTTP requests and a real MongoDB session per transaction. Running the test file directly cannot open an application database. `tests/database-indexes/checkout-workload.cjs` emits `HOST`, `WORKLOAD` and `NEGATIVE` diagnostics. The command monitor retains counts and timing instead of logging customer payloads. The primary election and process termination tests are separate gates.

## Design

- The workload uses one active Pro shop, 50 published products with one variant each, 100,000 units of each variant, a selling price of BDT 1,000, and BDT 80 delivery. No low-stock threshold is crossed. Each purchase uses a distinct key, session, phone proof and cookie jar. Account orders share one test customer. All orders use COD.
- **One** uses one unit of a single product. **Maximum** purchases 500 units across 50 distinct products. One line has 100 units, the second 16 and the remaining 48 have eight each. Both rows run serially as the account customer.
- **Sale and coupon** repeats the maximum purchase with an active 20% scheduled sale on a collection containing all 50 products and a 10% coupon. Those percentages are synthetic test facts. The expected subtotal is BDT 400,000 and the coupon reduces it by BDT 40,000. The accepted COD amount is BDT 360,080 with delivery. Tests check this existing behavior without approving a new stacking or rounding policy.
- **Contended** uses the same maximum basket, sale, coupon and stock. In each wave one guest and one account buyer submit concurrently. On HTTP 409 with `CHECKOUT_IN_PROGRESS` the harness permits one retry with the original payload and key after the other request and its inventory follow-up finish. No new key, proof or order is substituted. The harness never retries HTTP 202. The front end is not part of this workload.
- Runs occur in the order listed, on one process and one database. All measured waves count. Separate negative controls run before the sale row. The fixture prepares CSRF and verified synthetic OTP data before starting each wave. HTTP, transaction and pool measurements exclude setup and verification. The runner includes the actual controllers, middleware, stock updates, sales, order creation, consent, queue and recovery writes.

## Observations

The [aggregate results](checkout-workload.json) record one passing workload test, 200 committed orders, 218 measured POSTs and 278 transaction attempts. The run took 99.82 seconds including setup and assertions. The test host reported Intel(R) Core(TM) i7-9700 CPU @ 3.00GHz, 8 logical processors, 24,518.07 MiB RAM, Windows 10.0.26300 x64, Node v22.23.5, MongoDB Node driver 7.1.1, MongoDB 7.0.14. MongoDB used one replica member and a 0.25 GiB WiredTiger cache on the application host. The client pool cap was 100. The host was shared with other development activity.

### Latency in milliseconds

Each triple lists p50 / p95 / p99 in that order.

| Basket | Orders | POSTs | HTTP time | Purchase time | Successful transaction time |
|---|---:|---:|---|---|---|
| One | 100 | 100 | 63.7 / 79.0 / 140.1 | 63.7 / 79.0 / 140.1 | 41.2 / 52.7 / 63.1 |
| Maximum | 30 | 30 | 289.8 / 406.5 / 558.1 | 289.8 / 406.5 / 558.1 | 264.7 / 370.5 / 529.8 |
| Sale and coupon | 30 | 30 | 313.0 / 480.2 / 522.6 | 313.0 / 480.2 / 522.6 | 284.2 / 446.8 / 479.5 |
| Contended | 40 | 58 | 266.1 / 755.7 / 806.8 | 419.6 / 1027.5 / 1422.3 | 221.4 / 345.4 / 455.3 |

### Database work and contention

| Basket | All commands | Commands per order | Transaction commands | Transactions started | Aborts | Write conflicts | Internal retries | HTTP retries |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| One | 4,101 | 41.01 | 1,900 | 100 | 0 | 0 | 0 | 0 |
| Maximum | 11,520 | 384 | 3,510 | 30 | 0 | 0 | 0 | 0 |
| Sale and coupon | 11,730 | 391 | 3,630 | 30 | 0 | 0 | 0 | 0 |
| Contended | 17,996 | 449.9 | 6,942 | 118 | 78 | 78 | 60 | 18 |

In the contended row, 78 of 118 transaction attempts aborted. Their durations were 22.3 / 156.8 / 165.4 ms. The server started 60 additional transactions inside requests. 18 of 40 purchases (45%) needed a second POST. Each buyer obtained exactly one order. Maximum baskets required 9.36 times the database commands of the single-line orders on this fixture.

### Pool and process pressure

| Basket | Peak active transactions | Peak checked out | Peak pending checkouts | Pool wait p50 / p95 / p99 ms | Maximum wait ms | Peak RSS MiB | Peak JS heap MiB | MongoDB resident MiB start → end |
|---|---:|---:|---:|---|---:|---:|---:|---|
| One | 1 | 2 | 1 | 0.0 / 0.0 / 1.0 | 1 | 188.99 | 107.48 | 189 → 98 |
| Maximum | 1 | 2 | 1 | 0.0 / 0.0 / 1.0 | 1 | 219.18 | 135.63 | 99 → 115 |
| Sale and coupon | 1 | 2 | 1 | 0.0 / 0.0 / 1.0 | 1 | 214.57 | 124.22 | 114 → 152 |
| Contended | 2 | 3 | 1 | 0.0 / 0.0 / 1.0 | 2 | 305.69 | 213.06 | 152 → 160 |

The driver observed no pool checkout failures and no overlapping transaction commands on a shared session. Simultaneous buyers used independent transactions. The monitor checks for overlap by logical session ID at the driver command boundary.

## Measurement boundaries

Each percentile uses the nearest rank among the stated observations. In the smaller samples p99 is the observed maximum. No confidence interval or production percentile is implied.

- **HTTP time** runs from sending the checkout POST to parsing the response. It includes any retryable HTTP 409. **Purchase time** runs from the wave's first submission to each buyer's successful receipt, including any same-key HTTP recovery wait. **Transaction time** starts at the first driver command with `startTransaction` and ends at its commit response. Aborted transactions are counted and timed separately. The JSON name `commitMs` denotes the whole successful transaction.
- **Commands** are MongoDB driver command-start events over each wave, including reattempts, failed commands, commit or abort and the asynchronous inventory follow-up. Batched inserts count once. The harness awaits every stock-alert pass and adds a 25 ms drain interval before resetting counters. Product reads and conditional stock updates still occur per line. Sales and collection membership are resolved once per transaction attempt. Server monitoring traffic and standalone setup and assertion queries are outside this count.
- **Pool usage** is the application's maximum simultaneous checked-out connections. Pending checkouts start at the driver request for a connection and end on success or failure. Driver checkout durations have millisecond granularity. A zero sample can represent a fraction of a millisecond.
- **Memory** is sampled every 10 ms plus wave boundaries in the Node process running both the test client and service. RSS includes non-heap memory. The MongoDB resident figures are `serverStatus.mem.resident` at each scenario's boundaries. These snapshots can miss peaks. The rows share the same processes and caches, so memory growth alone cannot establish a leak.

## Deadline and integrity checks

The application checks a 12-second retry budget before each attempt and line, and again before entering the commit path. Each request permits at most four transaction attempts. The monitor observed a positive MongoDB `maxTimeMS` of at most 4,000 ms on all 12,046 transactional product, stock, sale and collection commands and all 200 commit commands. The checkout code also sets a 3,500 ms timeout on attempt persistence and recovery reads. These controls do not provide a strict wall-clock limit on the entire HTTP exchange. Other queries, the initial identity and tenant checks, abort handling and background work can add latency. If a timeout occurs after the service may have sent a commit, recovery must use the original operation identity.

The separate negative controls rejected 51 lines, 101 units on one line and 501 units across the basket. An invalid coupon after processing all 50 lines caused a rollback. Four synthetic stock-write conflicts exhausted the retry budget and returned HTTP 409 `CHECKOUT_IN_PROGRESS`. Proof, stock, coupon, order, consent and job counts were unchanged. Synthetic faults are excluded from the timings and retry counts above.

The successful cases check every key and returned order ID, ordered quantity and per-line stock movement, both stock representations, totals, COD liability, consumption of proof and coupon, consent, confirmed attempt and a single job per expected receipt and merchant notification. No job is delivered by this workload.

## Remaining risks

The concurrent test deliberately uses only two active buyers. The observed retries while stock was plentiful matter for availability. Wider concurrency, larger catalogs, replicated write latency, sustained customer traffic and production-shaped inventory alert traffic need separate testing against approved performance goals. Serial stock writes and post-commit per-line alert work still amplify the command count. A low peak pool occupancy in this experiment cannot establish deployment capacity.

## Closing candidate repeat

The same isolated driver on the final snapshot passed in 97.07 seconds. The environment was shared with regression tests. These two synthetic runs are not a controlled performance comparison. The complete repeat measurements are in the workloadRepeat field of verification-results.json.

| Basket | Purchases | Commands | Purchase p50 / p95 / p99 in ms | Peak in-use connections | Peak process RSS in MiB |
|---|---:|---:|---|---:|---:|
| Single | 100 | 4,101 | 59.2 / 79.3 / 105.2 | 2 | 220.3 |
| Maximum | 30 | 11,520 | 236.6 / 292.9 / 341.7 | 2 | 285.1 |
| Sale and coupon | 30 | 11,730 | 266.7 / 392.5 / 400.1 | 2 | 257.4 |
| Contended | 40 | 18,345 | 397.4 / 1,082.6 / 1,133.5 | 3 | 340.0 |

The repeat completed 200 orders in 220 POSTs with 80 write conflicts, 60 internal retries and 20 same-key customer retries. All 12,350 measured line commands and 200 commits had driver limits. There were no observed same-session overlaps or pool checkout failures. Production traffic, working set size and service objectives remain untested.
