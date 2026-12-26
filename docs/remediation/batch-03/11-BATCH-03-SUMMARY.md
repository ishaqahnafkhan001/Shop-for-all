# Shop for All · Batch 3 closeout

**Production release remains BLOCKED.** All work is local on codex/production-remediation. No push, deployment, hosted CI run, historical repair, production or staging access, external provider request or real transfer was performed. Daybreak reported GitHub disconnected, so no remote security scan evidence is included.

## Checkpoints

| Commit | Scope | Supporting reports |
|---|---|---|
| 3654056 | Clean entry. Reviewed ten preceding remediation patches and all earlier reports. | [Review](00-BATCH-02-REVIEW.md) |
| 36cce4b | Locked migration chain, receipt validation, bounded checkout reconciliation, disabled-storage recovery and workload instrumentation. | [Migration](01-MIGRATION-RECOVERY.md), [recovery](02-CHECKOUT-RECONCILIATION.md), [workload](03-CHECKOUT-WORKLOAD-REPORT.md) |
| 69fa51b | Exact new monetary snapshots, manual COD evidence, refund constraints and synthetic historical discovery. | [Money](04-MONETARY-INTEGRITY.md), [finance](05-COD-COLLECTION-AND-REMITTANCE.md), [history](06-HISTORICAL-RECONCILIATION-PLAN.md) |
| 4b7236a | Atomic shipment ownership, worker fencing, cancellation, late observations and follow-up fixes for unstarted checkout requests and repeated variants. | [Dispatch](07-EXCLUSIVE-DISPATCH.md), [cancellation](08-CANCELLATION-AND-WORKER-SAFETY.md) |
| 88624e8 | Isolated child connection setup under concurrent test load. No production timeout change. | [Verification](09-REGRESSION-VERIFICATION.md) |

## What changed

- **Recovery.** A pre-commit owner needs a conditional handoff before commit. A timer cannot release a submitted or unknown purchase. Recent authorized buyers can recover without Web Storage. Missing proof, incompatible history or an unresolved operation stays protected.
- **Money.** Only COD is supported. The owner approved integer paisa, rejection of fractional-paisa results and deterministic largest-remainder allocation. Existing accepted prices, historical facts and tax rules were preserved. BDT 10.49 × 100 and BDT 10.50 × 100 now yield BDT 1,049 and 1,050 respectively.
- **Finance.** Two distinct explicitly granted, verified, recently authenticated platform actors must supply private evidence and reasons. Settlement is independent of delivery. Corrections append linked events. Refunds require collection, receipt, available unit shares, component caps and current reservations. No code pays anyone.
- **Dispatch.** One active generation per shop and order spans both couriers. A conflicting provider cannot enqueue a second shipment. Uncertain handoffs retain a hold. Local fencing cannot ensure exactly-once external delivery. Only confirmed pre-submission cancellation can restore proven inventory movements. The production dispatch adapter remains unavailable.

## Evidence and operating limits

Local counts changed from 852 to 866 backend, 63 to 67 admin, 172 to 228 distinct MongoDB cases, 74 to 76 initialized models, 418 to 432 secondary indexes and 10 to 13 browser journeys. All passed after the documented fixture rerun. All 13 original P0 cases are included. Two three-member scenarios, both lints and all three builds passed. All 200 purchases committed once in each synthetic workload. In the repeat, 20 of 40 contending buyers needed a same-key retry. These numbers cannot establish production capacity. See the [execution evidence](verification-results.json).

The [central register](../10-ISSUE-STATUS.json) retains 153 findings and 108 original pre-launch flags. Current implementation counts are 111 OPEN, 14 BLOCKED, 7 IN_PROGRESS, 1 CONTAINED, 20 FIXED_PENDING_REVIEW and 0 VERIFIED. CO-05 remains CONTAINED. The 35 original audit files remain unchanged.

## Before any release

Review the [release blockers](10-REMAINING-RELEASE-BLOCKERS.md). Require a scrubbed restore rehearsal through 005-shipment, effective-role verification, backlog and retention review, custody and key procedures, provider contract and sandbox evidence, operational recovery drills, capacity targets, formal independent acceptance and hosted CI. Open decisions include the provisional cart limits, handling disputed evidence, zero-value refund waivers, unresolved physical returns and corrections to prior delivery or refund facts. No subsequent batch was started.
