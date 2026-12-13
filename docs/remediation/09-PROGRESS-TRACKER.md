# Production remediation tracker · 14 December 2026

## Batch 11 · 14 December 2026

**Production BLOCKED. Staging BLOCKED.** [Summary](batch-11/07-BATCH-11-SUMMARY.md) · [15 holds](batch-11/01-HOLD-REVIEW.md) · [Performance](batch-11/02-CHECKOUT-PERFORMANCE.md) · [Staging](batch-11/03-STAGING-QUALIFICATION.md) · [Operations](batch-11/05-OPERATOR-EVIDENCE.md) · [Tests](batch-11/06-REGRESSION.md) · [Ledger](batch-11/verification-results.json)

All 15 remaining mandatory holds stay in place. Nine are IN_PROGRESS, five are BLOCKED and one is CONTAINED. The other 93 mandatory findings await independent review. None is VERIFIED.

The two 100-submission bursts at 48f9716 recorded submit p95 of 1,711.47 and 1,713.77 ms, compared with 1,911.83 and 1,908.32 ms at 72eca39. Both final runs exceeded the 1,500 ms limit. Both final runs peaked at 77 connections, below the stop at 80. The intake peaks were 96 and 80.

All 1,534 distinct selected tests passed, including all 1,517 prior titles, 13 original P0 cases and 160 hold references. The count combines the full run with targeted repeats after a legacy-plan correction. The [COD queue](batch-11/04-OBLIGATION-REVIEW.md) retains inconsistent approvals for read-only review. The local synthetic staging drill passed. Hosted CI, intended infrastructure, service budgets, independent acceptance and provider qualification remain outstanding. No push or deployment occurred.

## Batch 10 · 14 December 2026

**Production BLOCKED. Staging BLOCKED.** [Summary](batch-10/07-BATCH-10-SUMMARY.md) · [15 holds](batch-10/01-HOLD-REVIEW.md) · [Performance](batch-10/02-CHECKOUT-PERFORMANCE.md) · [Staging drill](batch-10/03-STAGING-QUALIFICATION.md) · [Tests](batch-10/06-REGRESSION.md) · [Ledger](batch-10/verification-results.json)

No status change in the 108 mandatory entries. Of the 15 holds, nine are IN_PROGRESS, five BLOCKED and one CONTAINED. The remaining 93 require independent review. No entry is VERIFIED.

The selected runs passed 1,517 cases, including all 139 cited blocker cases and all 13 original P0 integration cases. All 74 integration files and 26 browser files are covered and every earlier title is represented.

Both database ramps on each revision froze at two concurrent requests because of host CPU. The 100-caller in-memory result confirms scheduling only. Mixed checkout used four fewer commands per completion and still regressed on five of eight paired p95 observations. Database capacity at 100 concurrent submissions remains unqualified.

The local synthetic preflight and compiled drill passed. The artifacts contain fixture settings and cannot ship. Operators still need to verify hosted CI, staging configuration, replica behavior, provider outcomes and recovery budgets.

## Batch 9 · 13 December 2026

**Production BLOCKED. Staging BLOCKED.** [Summary](batch-09/08-BATCH-09-SUMMARY.md) · [15 mandatory holds](batch-09/01-BLOCKER-REVIEW.md) · [Checkout evidence](batch-09/02-CHECKOUT-PERFORMANCE.md) · [Staging qualification](batch-09/04-STAGING-QUALIFICATION.md) · [Regression](batch-09/07-REGRESSION.md) · [Ledger](batch-09/verification-results.json)

Started at 96156c3. Local code through d1da70e. Reviewed all 15 unresolved mandatory implementation holds. Updated checkout, courier availability, campaign consent and recovery, billing receipt verification, quota readiness and storefront routing. Preserved all 153 entries, 108 mandatory flags, original severities and estimates. Overall counts remain 25 open, ten in progress, eleven blocked, one contained, 106 pending review and zero verified. The selected 1,496 passing cases retain all 1,465 prior titles. [Register](10-ISSUE-STATUS.json) records the evidence and outstanding condition for each hold. No historical changes, remote action or external qualification.

## Batch 8 · Release BLOCKED

[Summary](batch-08/18-BATCH-08-SUMMARY.md) · [23 intake findings](batch-08/01-EXACT-MANDATORY-BLOCKERS.md) · [Independent review](batch-08/04-INDEPENDENT-ACCEPTANCE-MATRIX.md) · [Remaining gates](batch-08/17-REMAINING-RELEASE-BLOCKERS.md) · [Test evidence](batch-08/verification-results.json) · [Register](10-ISSUE-STATUS.json)

Started at 447ba59. Local application and qualification changes through 247936c, supplemental browser fixture at 471e353. CO-36, EA-17, EA-27, FE-08, FE-09, FE-27, FE-28 and FE-29 moved to FIXED_PENDING_REVIEW. EA-28 moved to IN_PROGRESS. All 153 IDs, severities, original estimates and 108 release flags remain. Overall 25 open, 10 in progress, 11 blocked, one contained, 106 pending review and zero verified. Mandatory totals are nine in progress, five blocked, one contained and 93 pending review. The 1,465 selected passes include all 1,443 earlier titles. Independent checks overlap. Local results confer no provider, operator, staging or production approval. The earlier checkpoints below are historical.

## Batch 7 · Release BLOCKED

[Summary](batch-07/07-BATCH-07-SUMMARY.md) · [Independent checks](batch-07/01-INDEPENDENT-ACCEPTANCE.md) · [Operations](batch-07/06-REGRESSION-AND-OPERATIONS.md) · [Workload](batch-07/05-WORKLOAD-COMPARISON.md) · [Evidence](batch-07/verification-results.json) · [Register](10-ISSUE-STATUS.json)

Started at `a308d3c`. The local checkpoints are `74af912` for the monthly receipt correction and independent fixtures, `f030cf4` for shared-plan checkout and schema 010, `5ee4df1` for operational gates and browser recovery, and `7927161` for the guarded subscription test fixture. The reviewer exercised 112 distinct cases including the 13 P0 titles. These checks overlap the integrated suite. No formal acceptance was granted.

| Population | OPEN | BLOCKED | IN_PROGRESS | CONTAINED | FIXED_PENDING_REVIEW | VERIFIED |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| All 153 | 34 | 11 | 9 | 1 | 98 | 0 |
| Mandatory 108 | 9 | 5 | 8 | 1 | 85 | 0 |

Twenty-five records gained evidence. All original fields and statuses remain unchanged. CO-39 and EA-31 stay in progress. EA-35 stays blocked. Require the [release gates](08-RELEASE-GATES.md) including formal acceptance, hosted CI, managed recovery, compatible writers, representative performance and operator evidence. No production, staging, push or deployment activity occurred.

## Batch 6 · Release BLOCKED

[Summary](batch-06/15-BATCH-06-SUMMARY.md) · [Evidence](batch-06/verification-results.json) · [Register](10-ISSUE-STATUS.json) · [Acceptance queue](batch-06/12-INDEPENDENT-ACCEPTANCE-MATRIX.md) · [Remaining gates](batch-06/14-REMAINING-RELEASE-BLOCKERS.md)

From a1ed0be, the four implementation checkpoints are bc4daae for checkout terms, 4f193e7 for promotions, 440f1f2 for reporting and corrections, and 3a6551f for returns, privacy and recovery. Follow-ups eacdff3 and b500277 cover time limits, instrumentation, explicit selection, stale estimates, stock-only projections and closure replay. The final checkout UI correction at 060666f invalidates obsolete estimates after the server changes or rejects terms. The [regression report](batch-06/13-REGRESSION-VERIFICATION.md) records the tested source and all subsequent corrections.

| Population | OPEN | BLOCKED | IN_PROGRESS | CONTAINED | FIXED_PENDING_REVIEW | VERIFIED |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| All 153 | 34 | 11 | 9 | 1 | 98 | 0 |
| Mandatory 108 | 9 | 5 | 8 | 1 | 85 | 0 |

Thirty candidates were revalidated. Twenty-five open and two in-progress findings moved to pending review. CO-37 advanced to IN_PROGRESS. CO-01 remains pending and PL-24 blocked. CO-05 remains contained. No new issue was inserted into the original set. Follow the [separate review](batch-06/12A-ENGINEERING-REVIEW.md) and the 101-row matrix for formal review planning.

Batch 6 stops with independent acceptance and operational qualification outstanding. No persistent schema change or deployment occurred.

## Batch 5 · Release BLOCKED

[Batch 5 summary](batch-05/14-BATCH-05-SUMMARY.md) · [Evidence](batch-05/verification-results.json) · [Register](10-ISSUE-STATUS.json) · [Open gates](batch-05/13-REMAINING-RELEASE-BLOCKERS.md)

From f85ae4d, local checkpoints 96aa79b, eb6f0d6, 9455ee4, e0053be and 21e5a52 cover the commercial lifecycle, capacity, inventory, checkout, worker supervision, spending controls and final corrections. The disposable [development setup](batch-05/01-DEVELOPMENT-BOOTSTRAP.md) ran against 008-capacity. No existing database was migrated.

|OPEN|BLOCKED|IN_PROGRESS|CONTAINED|FIXED_PENDING_REVIEW|VERIFIED|
|---:|---:|---:|---:|---:|---:|
|60|11|10|1|71|0|

All 153 IDs and 108 launch flags remain. Of 35 updated assessments, 28 moved to fixed pending review, two retained that status, two retained blockers and three remain in progress including newly advanced CO-42. CO-05 remains contained. Mandatory pending review increased from 38 to 63. The other 45 still need implementation or containment resolution.

Backend 886, admin 68, MongoDB 330, Chrome 21, P0 subset 13, models 79 and election cases two all passed locally. The rehearsal checked 440 indexes and 22 expected denials across four roles. Both lints and all builds passed. Same-stock p95 decreased in the [controlled pair](batch-05/09-CHECKOUT-PERFORMANCE.md), while p99 and two-shop p95 rose. No production capacity, hosted CI, real provider or supervision claim follows. Earlier entries describe their own checkpoints.

## Batch 4 · Release BLOCKED

[Acceptance report](batch-04/13-BATCH-04-SUMMARY.md) · [Machine-readable evidence](batch-04/verification-results.json) · [Register](10-ISSUE-STATUS.json) · [Remaining blockers](batch-04/12-REMAINING-BLOCKERS.md)

The current review covers 153 original findings and preserves 108 launch flags. Thirty register rows include new batch04 assessments. Twenty-three moved to FIXED_PENDING_REVIEW, three to IN_PROGRESS and four retain explicit blockers following partial corrections. The prior 20 pending findings remain pending independent review. CO-05 remains contained.

|OPEN|BLOCKED|IN_PROGRESS|CONTAINED|FIXED_PENDING_REVIEW|VERIFIED|
|---:|---:|---:|---:|---:|---:|
|87|12|10|1|43|0|

Checkpoints 888d3ab, e03f5e8, dbfc64a and 16adb08 cover identity, authorization, private evidence and local verification. The final isolated suites passed 879 backend, 67 admin, 276 integration and 17 browser cases, including all 13 original P0 cases within integration. Hosted CI, provider acceptance and cloud scanning remain outstanding. Earlier entries below describe prior revisions.

## Batch 3 · Release BLOCKED

[Batch summary](batch-03/11-BATCH-03-SUMMARY.md) · [Evidence](batch-03/verification-results.json) · [Issue register](10-ISSUE-STATUS.json) · [Release blockers](batch-03/10-REMAINING-RELEASE-BLOCKERS.md)

Checkpoints 36cce4b, 69fa51b and 4b7236a cover recovery, COD finance and dispatch. The original 153 findings, 108 release flags, severities, estimates and historical observations are unchanged. Each batch03 entry distinguishes current implementation, test scope, independent acceptance, migration, operational proof and remaining risk.

| Current engineering status | Count | Movement |
|---|---:|---|
| OPEN | 111 | Nine findings advanced to implementation or review. |
| BLOCKED | 14 | Existing blockers remain. |
| IN_PROGRESS | 7 | CO-13, CO-14, CO-20 and PL-18 join the prior three. External handoff, recovery and complete monetary coverage require more work. |
| CONTAINED | 1 | CO-05 remains COD only. |
| FIXED_PENDING_REVIEW | 20 | CO-10, CO-11, CO-15, CO-17 and CO-45 join the prior fifteen on local evidence. |
| VERIFIED | 0 | No formal independent sign-off. |

The separately tracked defects in report 10 do not change the intake denominator. Earlier sections below are historical checkpoints.

## Batch 2 · Release BLOCKED

[Implementation summary](batch-02/09-BATCH-02-SUMMARY.md) · [Issue register](10-ISSUE-STATUS.json) · [Local evidence](batch-02/verification-results.json) · [Release gates](08-RELEASE-GATES.md)

The audit intake remains 153 findings, 138 validated, 15 originally requiring runtime verification and 108 original launch flags. The new batch02 entries record status changes, previous status, paths, regression references, migration impact, independent review evidence and residual risks. Historical testExecutionEvidence entries refer to Batch 1 unless explicitly labeled Batch 2. FE-24 now has local browser evidence while its intake classification remains preserved.

| Implementation status | Count | Current scope |
|---|---:|---|
| OPEN | 120 | Other implementation work remains outstanding. |
| BLOCKED | 14 | Runtime evidence or separate approval still needed. |
| IN_PROGRESS | 3 | CO-39 has cart and retry bounds. PL-27 has per-operation budgets. EA-31 has local gates and unobserved hosted CI. |
| CONTAINED | 1 | CO-05 remains COD only with historical holds. |
| FIXED_PENDING_REVIEW | 15 | CO-01, CO-02, CO-03, CO-04, CO-41, CO-44, EA-04, EA-08, EA-13, EA-14, EA-26, EA-32, FE-24, PL-10 and PL-20. |
| VERIFIED | 0 | No formal acceptance or authorization to release. |

All 15 original integration failures passed on disposable replicas. Separate gates passed for 74 models, the three-member post-commit election and ten browser journeys. The next separately authorized batch should address recovery operations, historical rehearsal and COD evidence and dispatch safety. No wider architecture change has begun.

## Batch 1 historical snapshot

**Batch 1 decision — hold launch.** The authorized implementation batch ends here. The checkpoint is `bd9f52e` on `codex/production-remediation`. The application baseline is `4eec48a`. The audit remains unchanged. No business data was read or repaired and no production service was called.

| Deliverable | Evidence |
|---|---|
| Validation | [Audit validation](00-AUDIT-VALIDATION.md) covers 153 IDs, 725 references and 227 files. 138 validated, 15 need runtime or operational evidence, zero obsolete or disproven. |
| Consolidated plan | [Ten workstreams](01-ROOT-CAUSE-ANALYSIS.md), [dependency graph](02-DEPENDENCY-GRAPH.md), [service specifications](03-ARCHITECTURAL-DECISIONS.md) and [costed sequence](04-IMPLEMENTATION-ROADMAP.md). |
| Verification | [Regression baseline](05-REGRESSION-BASELINE.md) and [machine-readable results](verification-results.json). 837/837 backend, 63/63 admin, 117/132 Mongo integration, 67/73 model initialization, both lints and builds pass, browser execution blocked. |
| Critical controls | [P0 report](06-P0-REMEDIATION-REPORT.md) and [issue ledger](10-ISSUE-STATUS.json). CO-01 and PL-10 await sign-off. CO-05 is contained. |
| Migration | [Database plan](07-DATABASE-MIGRATION-PLAN.md), [historical order review](historical-order-reconciliation.md), [monetary inventory](monetary-inventory.md) and [consumer map](monetary-consumers.json). Approval required before repairs. |
| Release review | [Remaining gates](08-RELEASE-GATES.md) include browser isolation, database constraints, settlement, checkout recovery and provider uncertainty. |

## Implementation state

| Status | Count | Meaning in this batch |
|---|---:|---|
| OPEN | 133 | Validated issue with work outstanding. Some have additional regression evidence. |
| BLOCKED | 15 | Evidence requires an approved runtime, operational data or additional fixtures. |
| IN_PROGRESS | 1 | EA-31 has local and CI infrastructure. Hosted enforcement and browser gates remain open. |
| CONTAINED | 1 | CO-05 blocks unsupported methods and unproved fulfillment or refunds. Historical settlement is unresolved. |
| FIXED_PENDING_REVIEW | 3 | CO-01, PL-10 and the EA-32 pending-copy regression pass focused checks. |
| VERIFIED | 0 | No independent release sign-off. |
| DISPROVEN | 0 | No source claim was disproven. |
| DEFERRED | 0 | Unimplemented work retains its original priority. |

## Reading and maintaining the register

The ledger is a JSON array keyed logically by unique `id`. Intake classification, implementation and independent review are separate dimensions. VALIDATED is a validation status. A BLOCKED classification is explained by `runtimeCheck`. The original severity, gate and effort are immutable baseline values. Related route candidates and source hashes point to the intake source. A shared stream identifies overlap for planning, without asserting that one change fixes every item in it.

Modified paths name the direct work for each ID. Overlap-only items refer to the primary change. A regression file or an existing pass does not amount to issue closure. Cases in `testExecutionEvidence` refer to the named suite in [verification results](verification-results.json). Unexercised findings say so explicitly. IN_PROGRESS in the review column records partial source review with formal approval pending. A future VERIFIED transition requires a scoped change, passing evidence, migration or no-migration rationale, independent review with identity and revision, and recorded residual risk.

The Batch 1 recommendation was to address database constraints, checkout recovery, public projections and integration/browser verification. Batch 2 above records the resulting work. No broader service rewrite, rollout or data repair was undertaken.
