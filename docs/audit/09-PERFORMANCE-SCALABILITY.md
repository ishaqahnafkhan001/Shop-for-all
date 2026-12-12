# Performance and scalability

## What was measured locally

The isolated Vite production build completed with a reported 1.18-second build time. Selected outputs were the entry bundle at 357.74 kB (111.84 kB gzip), a chart chunk at 347.30 kB (102.34 kB gzip), and StorefrontPreview at 198.42 kB (47.58 kB gzip). These are individual chunks. A page may load only a subset. No storefront production bundle, browser timings, API throughput, database plans, heap profile or live cache hit rate was measured. Test duration is not application latency.

## Capacity model

These are illustrative scenarios, **not measured capacity, forecasts or safe limits**. Assume 250 products, 2,000 historical orders, 0.1 dynamic storefront reads per second and one new order per merchant per hour, averaged uniformly for the example. The catalog assumption is a blended workload, not a plan entitlement. Real traffic is bursty. A single popular store can dominate all smaller merchants.

| Merchants | Products | Historical orders | Dynamic reads/s | Orders/hour | First hypotheses to validate |
|---:|---:|---:|---:|---:|---|
| 10 | 2,500 | 20,000 | 1 | 10 | Provider delays, cold start, role projections and correctness failures can matter before capacity. |
| 100 | 25,000 | 200,000 | 10 | 100 | Catalog sorting, customer history, checkout transaction duration and cache eviction. |
| 1,000 | 250,000 | 2,000,000 | 100 | 1,000 | Worker fairness, report scans, campaign fan-out, pool contention and duplicated state reads. |
| 10,000 | 2,500,000 | 20,000,000 | 1,000 | 10,000 | Fleet-wide plan reconciliation, noisy neighbors, high-cardinality cache invalidations, hot indexes and backup restore windows. |

For each step repeat with 80% of traffic on one shop, multiple variants sharing one product document, sale boundaries, a provider timeout and a backlog of emails. Distinguish checkout success from a mere HTTP response. A capacity ceiling must include correct receipts, inventory, entitlement decisions and recovery.

## Bottlenecks and measurements

| Boundary | Evidence and cost | Proposed action and evidence of improvement |
|---|---|---|
| Request startup | Auth reads account, user, membership and shop. Billing, plan access, verification and usage can reread state. EA-01 exposes an unnecessary customer cost. | Count reads per route and reuse request-local decisions with explicit freshness at writes. Avoid caching authorization across tenants. |
| Catalog | CO-38 can materialize all matched products and filter in JavaScript, even for one page. Price and collection membership add query and CPU cost. | Use indexed effective-price projections if needed. Compare page correctness at sale changes, rows scanned and RSS per request. |
| Checkout | CO-39, CO-44. Products and variants contend on the same document. Long baskets hold sessions while performing per-line work. | Bound and canonicalize line counts. Consolidate reads, preserve atomic stock checks and measure retries, contention and unknown commits. |
| Reports and exports | CO-37, CO-48 and EA-21. Full-history or whole-population work can dominate one tenant. | Benchmark event deltas and a reconciled rollup. Use projected pages and streaming exports. Measure peak memory and query count per report. |
| Media and SSR | EA-27. Multiple in-memory buffers plus decoding and proxy copies. Server fetch helper defaults to 12 seconds and sets cache behavior by host. Signed timestamps can reduce reusable request keys. | Set end-to-end deadlines, aggregate byte limits, cancellation and private upload staging. Profile cold and warm SSR by domain. |
| Storefront freshness | CO-40, FE-27, PL-22. Bootstrap values use a 60-second TTL. In-process caches cannot broadcast invalidations. Redis pattern deletion can scan the keyspace. | Use bounded caches and versioned shop namespaces. Measure post-write visibility, hit ratio, memory and invalidation time with two processes. |
| Dashboard | Large feature screens and duplicated hooks. Shared renderer normalization and chart imports affect specific journeys. | Profile React commits, deduplicated fetches and route chunks on product editing, builder and analytics before changing memoization. |
| Worker | PL-15–22, PL-31, CO-35. Long provider waits compete with scheduling and recovery. | Separate scheduler and delivery capacity, enforce per-shop fairness and fenced retries. Measure oldest job age, due-to-start delay, replay rate and provider latency. |
| Mongo and Redis | `config/db.js` sets connection and selection timeouts, with no explicit application-wide pool budget. Each scaled process contributes connections. | Model total pooled connections across API and worker replicas, measure wait queues and test loss of each dependency. Shard only after measuring the dominant keys and cross-shop reporting needs. |

Prioritize correctness and bounded work before adding replicas. The current evidence cannot justify a claim of support for any specific number of paying merchants.
