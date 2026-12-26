# Release dependencies

**Production BLOCKED.** The register retains 108 launch flags. 85 await independent review, 9 are open, 8 are in progress, 5 are blocked and CO-05 is contained. Zero findings are formally verified. Findings outside the original launch flags can still carry real operating risk.

## Mandatory findings without a complete fix

| Status | IDs | Required outcome |
| --- | --- | --- |
| CONTAINED | CO-05 | Keep new orders COD only. Reconcile historical collections and settlement before any provider expansion. |
| BLOCKED | EA-11, EA-24, EA-30, EA-33 | Demonstrate private support and return delivery, reconcile legacy tenant links, qualify independent courier key custody and verify environment-specific destinations. |
| BLOCKED | PL-24 | Authorize the closure, merchant export, open obligations, retention and data-disposition lifecycle. Current intervention only holds or releases new order intake. |
| IN_PROGRESS | CO-13, CO-14, CO-39, CO-42 | Obtain independent negative-dispatch, duplicate suppression, workload and campaign-provider evidence. Reconcile ambiguous outcomes with the original operation. |
| IN_PROGRESS | EA-10, EA-31, PL-27, PL-33 | Verify media expiry at the delivery boundary, observe complete hosted CI, bound external cost and close remaining private payment-proof custody dependencies. |
| OPEN | CO-36, EA-17, EA-27, EA-28 | Review badge eligibility, concurrent editor publishing, upload buffering and public traffic controls. |
| OPEN | FE-08, FE-09, FE-27, FE-28, FE-29 | Close theme accessibility, immediate revision history, settings invalidation, reset and SEO preview/restore gaps. |

## Deployment and operational gates

1. Verify signed release artifacts, the complete 001–008 migration chain, privileges, replica health, restore rehearsal, old writes and current constraints. Obtain approval for the additive 009-commerce release. It adds three tenant order-history indexes, three fact indexes and one finance-entry index. No previous receipt changes. Rehearse managed cutover, lock interruption, runtime refusal on partial schema and restricted-role readiness. Monitor disk, index builds, replication delay, transaction retries and memory. No production or staging inspection, alteration, backfill or deletion was performed.
2. Before enabling reads, run approved read-only reconciliations on a controlled copy. Review ownership, keys, unverified legacy identities, mismatched shipment and stock histories, unknown reservations, missing facts or dates, used or retired codes, category mappings, unverified subscription amounts, return custody and reporting coverage. A clean synthetic run gives no assurance about real historical data. Escalate ambiguous records individually. Never change accepted prices or issue a blanket retry.
3. Coordinate web, API, admin and worker versions. Preserve recovery key overlap, clocks and status routes. Inspect active holds and in-flight orders before any rollback. If the release must stop, pause new writes, reconcile uncertain operations, preserve immutable receipts and evidence and restore only a tested compatible build. An older runtime may reject 009 or ignore a closure hold. Keep the last compatible schema plus backups until a controlled recovery plan is approved. Do not drop indexes or modify migration receipts to force startup.
4. Rehearse real permissions, revocation, supervision, network failure, worker replacement, private storage retention, audited export delivery, rate limiting and provider custody. Require qualified finance evidence verification in addition to two distinct authorized actors. Production approval, courier dispatch and paid AI remain disabled. No real financial transfers, email, SMS, courier or paid AI activity was used. No hosted scan, hosted CI observation, push or deployment occurred.
5. Review enterprise traffic distribution and large periods before release. CO-37 remains IN_PROGRESS. Bounded date windows, indexed cursors, a 10,000-row review limit and one synthetic range plan do not prove acceptable platform costs. See [performance evidence](11-CHECKOUT-PERFORMANCE.md). Require independent review of every applicable criterion in the [matrix](12-INDEPENDENT-ACCEPTANCE-MATRIX.md).

## Owner decisions outstanding

Keep staff-seat overages above the supported policy and cancelled-term fulfillment on their prior holds. Resolve historical mappings and reuse of retired codes separately. No approval was given for a zero-value refund waiver, automatic physical reversal, identity inference, irreversible closure or erasure, additional tax, unsupported payment methods or provider enablement. Secure privacy delivery still depends on independent operator evidence. Software checks alone cannot establish legal compliance.

## Additional observations outside the original register

| Local reference | Evidence | Disposition |
| --- | --- | --- |
| B6-01 | A plan definition can change independently of the shop. The added revision write increases conflict rates between different shops on one plan. | Correctness fence retained. Require a production-shaped contention and latency budget before release. |
| B6-02 | A dated order or refund can carry a non-null dangling fact pointer. | Dated joins flag incomplete coverage. Undated and conflicting history still needs preflight. |
| B6-03 | A completed privacy delivery reference is an operator attestation. | Verify recipient and channel outside the software before marking delivery. Retention decisions remain separate. |
| B6-04 | Old order clients have no programmatic agreement step. | Coordinate the client rollout, monitor 409 responses and preserve original-operation recovery. |
| B6-06 | A server rejection could leave an obsolete delivery discount on the checkout form. | Corrected at 060666f with a mocked guest regression. Independently confirm signed-in and browser handling. |
| B6-05 | Workstation load affected database startup, loopback connections and Vite. | Rerun on a reserved host for release qualification. Preserve failures and avoid extrapolating capacity. |

These references carry no change to the original severity, effort or release flags. See the [Batch 5 blockers](../batch-05/13-REMAINING-RELEASE-BLOCKERS.md) for predecessor gates and dependencies.
