# Production remediation tracker · 12 December 2026

**Current decision — hold launch.** The authorized implementation batch ends here. The checkpoint is `bd9f52e` on `codex/production-remediation`. The application baseline is `4eec48a`. The audit remains unchanged. No business data was read or repaired and no production service was called.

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

The next requested authorization should cover database constraints, checkout recovery, public projections and reproducible integration/browser verification. Estimate 23–38 engineering days for that batch. No broader service rewrite, rollout or data repair was undertaken.
