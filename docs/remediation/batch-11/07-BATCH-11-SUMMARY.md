# Batch 11 · 14 December 2026

**Production BLOCKED. Staging BLOCKED.** All 15 remaining mandatory holds stay in place. Nine are IN_PROGRESS, five are BLOCKED and one is CONTAINED. The other 93 mandatory findings await independent review. None is VERIFIED.

Work began at 72eca39. The [hold review](01-HOLD-REVIEW.md) assigns remaining decisions to the appropriate owners. All 153 original entries retain their dispositions in the [register](../10-ISSUE-STATUS.json).

## Checkout

The two 100-submission bursts at 48f9716 recorded submit p95 of 1,711.47 and 1,713.77 ms, compared with 1,911.83 and 1,908.32 ms at 72eca39. Both final runs exceeded the 1,500 ms limit. Both final runs peaked at 77 connections, below the stop at 80. The intake peaks were 96 and 80. [The report](02-CHECKOUT-PERFORMANCE.md) separates performance stops from successful reconciliation. The short wave used single-line carts on different shops and had no shared fence-slot collisions. All six smaller workload scenarios improved. Two of ten paired measurements across the lower-width mixed and 50-wide stages regressed. It does not establish sustained capacity. [Recorded results](checkout-results.json) include the contention probes and every intermediate and instrumented ramp.

Checkout now limits early reads, reuses a shop only within one transaction and fetches current sale terms in one indexed join for canonical plans. Review found that raw equal values could skip normal model conversion for malformed historical plans. The correction in 48f9716 routes noncanonical values through the original lookup. Negative cases preserved the proof, stock and order state.

## Financial holds and operations

The [COD review](04-OBLIGATION-REVIEW.md) keeps inconsistent approvals visible without exposing evidence or changing financial state. COD only, integer paisa, two distinct authorized finance reviewers with recent authentication and private evidence, refund and carrier holds, promotion rules and the prohibition on paid AI remain unchanged. There is no new permission or schema requirement.

The [staging drill](03-STAGING-QUALIFICATION.md) exercised three administrator deep links, 141 modules and 64 lazy targets. The local storefront propagated 429, 503 and recovery, and independent worker and election drills preserved uncertain work. The local synthetic staging drill passed. Hosted CI, intended infrastructure, service budgets, independent acceptance and provider qualification remain outstanding. No push or deployment occurred. See the [operator checklist](05-OPERATOR-EVIDENCE.md) and [local output identities](release-manifest.json).

## Verification

All 1,534 distinct selected tests passed, including all 1,517 prior titles, 13 original P0 cases and 160 hold references. The count combines the full run with targeted repeats after a legacy-plan correction. Both frontend lint tasks and all four builds passed. The [regression report](06-REGRESSION.md) and [ledger](verification-results.json) distinguish the original and repeated runs. The candidate remains ineligible for release.
