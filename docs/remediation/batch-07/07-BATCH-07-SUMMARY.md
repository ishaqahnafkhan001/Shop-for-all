# Batch 7 decision

**Production remains BLOCKED.** Work stayed local on `codex/production-remediation` from `a308d3c`. No push, deployment, persistent migration, historical data change, external delivery or funds movement occurred. [Checkpoints](00-SCOPE-AND-CHECKPOINTS.md) cover the implementation through `5ee4df1` and the final regression fixture at `7927161`.

The final local selection passed all 1,443 cases with no skips. It includes 897 backend and shared component checks, 68 admin checks, 370 integration cases, 25 browser journeys, 80 index checks, two election cases and one checkout workload. Both lint checks and all three builds passed.

## What changed

* **Independent engineering checks** covered 16 criteria and 112 distinct cases including the 13 P0 regressions. A separate Codex reviewer reproduced a PL-32 error where unrelated invoices could make monthly counts balance. The reader now requires the invoice linked to each receipt or refund to be paid. In the conflicting fixture it withholds the net for both affected months. The [review](01-INDEPENDENT-ACCEPTANCE.md) distinguishes engineering evidence from formal acceptance.
* **Shared-plan checkout** now writes one of 64 transactionally maintained slots per enrolled plan. A definition change must coordinate with every slot. Missing or inconsistent controls trigger review. The [design and cutover requirements](04-SHARED-PLAN-CHECKOUT.md) explain why older writers must be drained before any rollout. This fixed slot count is a local engineering choice. Two shops can still collide.
* **Operational rehearsal** covered [interrupted migration and restore](02-MIGRATION-AND-RESTORE.md), [worker loss and replacement](03-WORKER-RECOVERY.md), restricted roles, election and quorum loss, and isolated startup. Schema 010 adds one unique index for a cumulative 448. All nine previous migration identities remain unchanged. An incomplete plan restore prevented startup. The replacement finished the 33rd item exactly once and held the ambiguous handoff.
* **Browser verification** now covers both guest and account recovery when free delivery is withdrawn between review and submission. The [regression report](06-REGRESSION-AND-OPERATIONS.md) and [machine evidence](verification-results.json) include the initial failures, each replacement and all final test titles.

## What the checkout comparison supports

Across three pairs of runs with two shops buying different stock on one plan, each 40-order phase went from 20 plan conflicts to zero. With four concurrent buyers across those shops, total transaction aborts fell from 58–60 to 20. The remaining conflicts were on products. During a separate 50-line shared-stock phase, candidate p95 reached 1,080 ms compared with 508 ms at the high end on the baseline. The [comparison](05-WORKLOAD-COMPARISON.md) identifies overlapping host load and the earlier overlays. CO-39 stays in progress pending a representative load profile and approved performance budgets.

## Release disposition

The [register](../10-ISSUE-STATUS.json) adds evidence to 25 existing records. No original severity, status, release flag, review authority or acceptance criterion changed. Of 153 findings, 98 await review, 34 are open, 11 blocked, 9 in progress, one contained and zero verified. Of the 108 mandatory flags, 85 await review and 23 remain incomplete. CO-05 stays contained. Keep COD only, exact integer paisa, the approved promotion rules and two distinct authorized finance actors with recent authentication and private evidence. Hold mismatches. Live finance approval, courier dispatch and paid AI stay disabled.

The [acceptance matrix](../batch-06/12-INDEPENDENT-ACCEPTANCE-MATRIX.md) and [remaining release dependencies](../batch-06/14-REMAINING-RELEASE-BLOCKERS.md) carry forward with schema 010. Independent domain acceptance, observed hosted CI, a managed restore, writer compatibility, production-shaped workload and supervisor evidence, historical reconciliation and qualified private delivery remain outstanding. Keep staff overages, cancelled-term fulfillment, zero-value refund exceptions, irreversible closure and retention decisions on their existing holds. Follow the [release gates](../08-RELEASE-GATES.md).
