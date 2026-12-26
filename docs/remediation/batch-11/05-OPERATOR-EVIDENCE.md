# Evidence still required for staging

**Staging BLOCKED. Production BLOCKED.** This checklist records outstanding evidence. It does not authorize infrastructure changes, provider traffic, a hosted run or deployment. Use the [15 holds](01-HOLD-REVIEW.md) to assign owners and the [source manifest](release-manifest.json) to identify what was exercised. The synthetic outputs cannot ship.

## Before any hosted exercise

| Responsibility | Evidence required from the authorized owner | What the local result establishes |
| --- | --- | --- |
| Release engineering · EA-31 | Private CI run identity, source and lock digests, required checks on the protected branch, observed failed and skipped prerequisites, peak memory, elapsed times, reviewer and provenance of the actual packages. | Local lint, builds and tests ran with locked dependencies. Neither the workstation nor its output hashes establish protected checks. |
| Platform owner · EA-33 | A reviewed nonsecret projection of the applied configuration, released public settings, origin mapping, actual host and edge response evidence, plus the rollback revision. | The [compiled drill](03-STAGING-QUALIFICATION.md) uses synthetic settings and local listeners. It cannot establish real DNS, TLS, edge rewrites or runtime settings. |
| Database operator · CO-39 | Server and driver versions, topology and sharding of the subscription and plan collections, application role, read path, observed query plans, snapshot compatibility and checkout fence coverage after a representative restore. | The indexed equality join was exercised on a local MongoDB 7 replica. The separate role drill has narrower scope. Do not infer support for a hosted transaction topology from either. |
| Operations · EA-28 | Independently observed ingress attribution, shared quota accounting across replicas, service failure and recovery, worker restart, cursor continuity and drain under agreed budgets. | Fixture 429 and 503 replies establish response handling only. Local elections and process replacement have separate measurements. |

Retain revision, environment class, operator, independent witness, timestamps with zone, outcome, deviations, rollback result and restricted evidence reference for each observation. Omit credentials, request bodies, personal records, provider payloads and evidence bytes. A pending field or a different source revision requires review before relying on the record. Use the existing [hosted CI plan](../batch-08/08-HOSTED-CI-READINESS.md), [environment checks](../batch-08/09-ENVIRONMENT-CONVERGENCE.md), [cutover procedure](../batch-08/10-MIGRATION-AND-CUTOVER-RUNBOOK.md) and [restore procedure](../batch-08/11-BACKUP-AND-DISASTER-RECOVERY.md).

## Checkout evidence for CO-39

- Agree on service and recovery budgets before the run. Retain every current stop and preserve lower-width failures. Compare isolated, repeatable baseline and candidate runs with the same client placement, limits, host utilization, database topology, catalog and telemetry. Report each run separately.
- Distinguish proof issuance, quote, queue wait, submit, commit and recovery. Record actual simultaneous callers and separately observed in-flight transactions. The short 100-caller step concentrates on different products with no fence-slot collisions. It cannot establish the cost of concentrated traffic, heavy carts or sustained work.
- Require tenant-level completion and wait distributions during shared-plan collisions, first use, edits and stock contention. Capture unresolved commitments, repeated requests, in-flight work and time to drain after a worker restart. Compare seen orders, totals in paisa, stock, claims, coupons, consent, notifications and receipts against the input fixture before accepting a run.
- A missed threshold, inconsistent result or incomplete observation keeps the hold. Preserve the failed stage and the reconciled totals. Do not continue a stopped ramp or substitute a scheduling simulation. Use the [capacity plan](../batch-08/06-CAPACITY-TEST-PLAN.md) and [quota plan](../batch-09/03-QUOTA-QUALIFICATION.md) with the [current measurements](02-CHECKOUT-PERFORMANCE.md).

## Separate business and custody decisions

The [provider plan](../batch-08/13-PROVIDER-QUALIFICATION.md) and [owner decisions](../batch-08/15-OWNER-DECISIONS.md) remain independent of software testing. CO-05, CO-13, CO-14 and CO-42 require reconciliation and documented provider behavior. EA-10, EA-11, EA-24, EA-30, PL-24 and PL-33 require authorized ownership, historical review, custody and retention evidence. PL-27 still requires cost reconciliation and approved ceilings. Do not activate payment verification, carriers, outbound campaigns, paid AI, historical processing or disposal based on the local results.
