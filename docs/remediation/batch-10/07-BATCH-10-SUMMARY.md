# Batch 10 · 14 December 2026

**Production BLOCKED. Staging BLOCKED.** No status change in the 108 mandatory entries. Of the 15 holds, nine are IN_PROGRESS, five BLOCKED and one CONTAINED. The remaining 93 require independent review. No entry is VERIFIED.

Batch 10 began at 6dcac56. The [hold review](01-HOLD-REVIEW.md) records who must resolve each operational or policy decision. The [register](../10-ISSUE-STATUS.json) retains all 153 dispositions. Only the 15 hold annotations changed.

## Checkout

The [checkout changes](02-CHECKOUT-PERFORMANCE.md) share a per-process window for quotes and purchases, reduce redundant reads and combine two notification writes in the purchase transaction. Both database ramps on each revision froze at two concurrent requests because of host CPU. The 100-caller in-memory result confirms scheduling only. Mixed checkout used four fewer commands per completion and still regressed on five of eight paired p95 observations. Database capacity at 100 concurrent submissions remains unqualified.

The 280-order workload completed without HTTP retries. All six workload p95 measurements regressed. Same-stock p95 rose from 890 to 1,372 ms on the saturated host. The candidate recorded 21 product conflicts on shared stock and 20 across two shops. Distinct stock incurred none. Both [the measurements](checkout-results.json) and the first stop at each step remain available for review.

## Operational evidence

The [obligation review](04-OBLIGATION-REVIEW.md) exposes references for pending payments, COD proposals without linked approval and potentially unfinished campaigns. Cancelled campaigns are included conservatively even when they have no uncertain deliveries. A linked approval does not validate money or actors. Review grants no retry, settlement, deletion or evidence access. The [AI health view](05-AI-HEALTH.md) reports unresolved holds beyond 24 hours and overdue operations without adding overlapping counters or releasing capacity.

The [synthetic staging drill](03-STAGING-QUALIFICATION.md) verified compiled settings, routing, linked assets and readiness. The process recovery test separately observed cursor 32 advance to 33 with one uncertain handoff preserved. The local synthetic preflight and compiled drill passed. The artifacts contain fixture settings and cannot ship. Operators still need to verify hosted CI, staging configuration, replica behavior, provider outcomes and recovery budgets.

## Verification

The selected runs passed 1,517 cases, including all 139 cited blocker cases and all 13 original P0 integration cases. All 74 integration files and 26 browser files are covered and every earlier title is represented. See the [regression report](06-REGRESSION.md), [run ledger](verification-results.json) and [source and output identities](release-manifest.json).

## Release decision

COD only. Integer paisa, rejection of fractional paisa and deterministic largest-remainder allocation continue. Historical accepted totals, first-order eligibility including cancellations and refunds, retired code protection and cheapest eligible Buy X Get Y allocation are unchanged. Finance still requires two distinct, explicitly authorized actors with recent authentication and private evidence. The live verifier, carrier acceptance and paid AI remain disabled. No historical rewrite or operational approval took place.

Rerun the guarded ramp on an idle dedicated host before requesting representative multi-replica qualification. Require operator evidence for CI, ingress, private storage, quota failover, historical decisions and recovery. Nothing was pushed, deployed or published.
