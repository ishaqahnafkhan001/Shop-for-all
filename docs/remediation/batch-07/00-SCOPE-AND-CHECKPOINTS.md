# Batch 7 scope and checkpoints

**Production remains BLOCKED.** The starting tree was clean at `a308d3c` on `codex/production-remediation`. The [preceding decision](../batch-06/15-BATCH-06-SUMMARY.md), [101-row queue](../batch-06/12-INDEPENDENT-ACCEPTANCE-MATRIX.md) and [operational gaps](../batch-06/14-REMAINING-RELEASE-BLOCKERS.md) establish the baseline. All 153 original findings, 108 launch flags, 35 audit files and nine prior migration checksums must be preserved. A passing synthetic test or a separate code review cannot authorize a launch.

| Revision | Change | Reproduction |
| --- | --- | --- |
| `74af912` | PL-32 paid invoice requirement, independent term-cutoff, receipt and grace cases | [Independent review](01-INDEPENDENT-ACCEPTANCE.md) |
| `f030cf4` | Enrollment, plan edit and sync coordination, data and privilege checks, 010 index, conflict attribution and recovery | [Plan coordination](04-SHARED-PLAN-CHECKOUT.md), [measurements](05-WORKLOAD-COMPARISON.md) |
| `5ee4df1` | Interrupted DDL, restore, worker replacement, guest and account coupon journeys, offline CI steps | [Restore](02-MIGRATION-AND-RESTORE.md), [worker](03-WORKER-RECOVERY.md), [verification](06-REGRESSION-AND-OPERATIONS.md) |
| `7927161` | Subscription usage fixture verifies direct-save refusal and uses the coordinated definition edit | [Replacement group](06-REGRESSION-AND-OPERATIONS.md) |

All activity was local. Tests used fresh archives, locked dependencies, synthetic data, private loopback replicas and existing provider containment. No push, deployment, persistent migration, data repair, production or staging access, live provider, paid AI, financial transfer, email or SMS. No broader approval is inferred. Customer payments remain COD only. New pricing remains exact in integer paisa. Existing tax, cancellation, eligibility, coupon, payment, correction and refund policies are unchanged.

## Follow-up observations

| Reference | Observation | Disposition |
| --- | --- | --- |
| B6-01 | Unrelated shops wrote to the same plan definition. | Reduced in local tests. Real traffic, skew and large-scale contention remain open under CO-39. |
| B6-06 | Rejected free delivery could leave an old estimate. | Both account and guest rejection paths now have live local browser coverage. |
| B7-01 | A cancelled invoice with a receipt could be counted in place of another paid invoice lacking one. | Independent fixture reproduced both affected periods. PL-32 now requires paid status on the linked invoice. |
| B7-02 | The plan deployment guide described automatic startup synchronization. | Corrected the [operator guide](../../../ecommerce-backend/backend/docs/subscription-plan-deployment.md). Explicit synchronization is a coordinated write. |
| B7-03 | Earlier plan writers cannot update the new guard rows. | Coordinated cutover and compatible recovery are mandatory. Admission stops at missing guards. |

These references are tracked outside the original population. See the [closing decision](07-BATCH-07-SUMMARY.md).
