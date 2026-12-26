# Batch 5 · 13 December 2026

**Production remains BLOCKED.** Five local implementation checkpoints follow f85ae4d on codex/production-remediation. The final documentation commit carries the register and evidence. No remote push, deployment, live integration, historical repair or independent acceptance occurred.

## Implementation checkpoints

|Commit|Change and evidence|
|---|---|
|96aa79b · 5A|[Subscription terms](02-SUBSCRIPTION-LIFECYCLE.md), separate restrictions, [invoice snapshots](03-BILLING-AND-INVOICE-INTEGRITY.md), scheduled intent and [existing orders](07-EXISTING-ORDER-OBLIGATIONS.md)|
|eb6f0d6 · 5B|[Entitlement matrix](04-ENTITLEMENT-POLICY-MATRIX.md), [catalog and staff capacity](05-TRANSACTIONAL-QUOTAS.md), [leased plan work](06-PLAN-RECONCILIATION.md) and protected report routes|
|9455ee4 · 5C|[Stock contract](08-INVENTORY-INVARIANTS.md), movement-backed openings and reversals, stable inventory identities and [batched checkout](09-CHECKOUT-PERFORMANCE.md)|
|e0053be · 5D|[Worker supervision](10-WORKER-RELIABILITY.md), input-bound jobs, tenant rotation, [provider spending](11-AI-SPENDING-CONTROLS.md), 008-capacity and [development setup](01-DEVELOPMENT-BOOTSTRAP.md)|
|21e5a52 · review|Fenced mixed CSV reactivation during reconciliation, validated finite limits, fixed plan editor revisions and derived flags, advanced staff status revisions, aligned storefront and checkout sale defaults and added focused cases.|

## Register movement

The [entry review](00-BATCH-04-REVIEW.md) covers the prior 43 pending findings. All 35 audit files, 153 IDs, original severities, estimates and 108 launch flags remain intact. The [register](../10-ISSUE-STATUS.json) includes 35 batch05 assessments.

|Scope|Open|Blocked|In progress|Contained|Fixed pending review|Verified|
|---|---:|---:|---:|---:|---:|---:|
|Entry|87|12|10|1|43|0|
|Exit|60|11|10|1|71|0|
|Mandatory at exit|29|5|10|1|63|0|

- Twenty-eight moved to fixed pending review. These are CO-12, CO-19, CO-24, CO-27, CO-34, CO-35, EA-15, PL-01 through PL-09, PL-12 through PL-19, PL-21, PL-25, PL-26 and PL-31. PL-10 and PL-20 received additional fixes and retain that status.
- EA-35 and EA-36 remain blocked for observed supervision and historical stock custody. CO-39 and PL-27 remain in progress. CO-42 moved to in progress because a reload can still lose the campaign operation identity. CO-05 remains contained under COD-only checkout.
- Mandatory implementation-incomplete findings fell from 70 to 45. The 63 pending mandatory findings also require independent review. No flag is retired.

## Operating behavior

|Term or transition|New commerce|Existing obligations and control|
|---|---|---|
|Bounded trial, paid term or explicit valid grace|Subject to scope, plan and quota|Original rights and evidence apply. Resuming a trial preserves its end.|
|Pending payment or rejected submission|Only the pre-existing valid term can authorize sales|Review cannot grant time. A valid approval commits once and preserves paid-through coverage.|
|Scheduled cancellation or downgrade|Only until the applicable cutoff under the current term|Keep the agreement, date and choices separate from paged work.|
|Expiry or billing-only suspension|Denied|Scoped tracking, billing recovery, eligible reversals and safety-checked existing fulfillment remain available.|
|Effective cancellation|Denied|Tracking and eligible reversals remain available. Fulfillment stays on hold pending review.|
|Verification, security or manual restrictions|Independent restrictions apply|Billing extension cannot clear another restriction.|

The 45-day trial, prices, existing grace rules, COD-only checkout, exact paisa arithmetic and deterministic allocations remain unchanged. Original proof custody, exclusive shipment claims, financial immutability and two distinct recently authenticated finance actors remain required. Uncertain submissions stay held. Live couriers, production finance approval and paid AI stay disabled.

## Rehearsal results

- The [development smoke test](01-DEVELOPMENT-BOOTSTRAP.md) created a disposable authenticated replica, applied 008, served the API, admin and storefront and observed worker readiness before and after startup. A missing database URI reproduced an early exit at the baseline. The original nodemon crash cannot be identified from that reproduction alone.
- [Ten capacity cases](05A-CAPACITY-TESTS.md) exercised the final slot, mixed import, restore, abort, disconnect, unknown acknowledgement and tenant isolation. One creator won the last slot. Reconciliation recovered from lease expiry and refused stale completion. Existing nonzero staff overages block added seats while preserving current staff pending owner direction.
- Four buyers competed for one unreserved unit. One debit survived. Cancellation restored 20 with three reserved and a partial return left a hidden listing hidden. Each 240-purchase workload reconciled 5,140 debits. Same-stock commands per purchase fell from 446.85 to 96.85, conflicts from 72/112 to 21/61 attempts and HTTP retries from 12 to zero. Purchase p95 fell from 940 to 419 ms. The median rose from 241 to 359 ms, p99 from 1,056 to 1,630 ms and two-shop p95 from 186 to 197 ms. Capacity remains unresolved.
- Slow or backlogged lanes did not stop sibling scheduling in local tests. Reclaim rejected stale completion. Retention and publication reached later eligible rows. A worker heartbeat expires after 30 seconds. No deployed restart or latency guarantee has been observed.
- Every synthetic research, draft and repair attempt required cumulative platform and tenant spending capacity and concurrency. Unknown outcomes retained exposure. No real monetary limits were supplied, so authorized paid traffic remains zero.

[Regression verification](12-REGRESSION-VERIFICATION.md) and [machine-readable evidence](verification-results.json) record 886 backend, 68 admin, 330 replica and 21 Chrome passes, including the previous 13 P0 cases. Both lint checks, all three builds, 79 model initializations, 440 indexes, four restricted roles, 22 denied operations and two election cases passed locally. Hosted CI and external providers are unobserved.

## Handoff

Treat 008 as a pending persistent migration. Complete backup and restore qualification, historical review, worker operation, private evidence and key custody checks before any cutover. Confirm post-cancellation fulfillment, staff overages and handling of unavailable retention choices. The [remaining gates and proposed Batch 6](13-REMAINING-RELEASE-BLOCKERS.md) prioritize buyer-reviewed pricing, ledger consistency, returns, privacy, closure, durable recovery and deployment evidence. Work stops at Batch 5.
