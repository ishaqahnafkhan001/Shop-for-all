# Mandatory holds at Batch 11 intake · 14 December 2026

**Production BLOCKED. Staging BLOCKED.** At `72eca399ecb63ce548d7c35aa156dabcdf77be22`, the [register](../10-ISSUE-STATUS.json) contained 153 findings. Of the 108 mandatory findings, 93 await independent review. The other 15 comprise nine IN_PROGRESS, five BLOCKED and one CONTAINED. None is VERIFIED.

The table cites one-based positions within each suite's `tests` array in the [Batch 10 ledger](../batch-10/verification-results.json). U denotes backend, M MongoDB, B browser, A admin, E election and W workload. Use array position because the recorded test number restarts for each runner. The 139 earlier references were matched by title and all 21 Batch 10 additions were included. All 160 distinct cases passed in Batch 10. These are prior results. This review grants no new acceptance.

## Commerce and delivery

| Hold at intake | Prior local evidence | Required decision or operational evidence |
| --- | --- | --- |
| CO-05 · P0 CONTAINED | U114–119, M29–36, M133–143, M145–146, B6. COD only, dual review, held mismatches and rollback. The review page previously checked approval links alone. | Keep the [verifier](../../../ecommerce-backend/backend/services/finance/verification.js) disabled. Finance and carrier owners must independently qualify evidence custody and verification, then reconcile historical collections, fees, remittances, refunds, reversals and unknown outcomes. |
| CO-13 · P1 IN_PROGRESS | M47–60, B11, B31. Early cancellation can restore stock once. An uncertain handoff blocks credit. | Establish each carrier's acceptance cutoff, lookup and custody after interrupted replies. Decide which accepted orders remain eligible to ship after a subscription ends. |
| CO-14 · P1 IN_PROGRESS | U15–17, M151–156, M373–377. Competing claims preserve a single operation and uncertain requests stop. | Carrier operations must establish duplicate windows, lookup without tracking, changed inputs, late acceptance and definitive refusals for Pathao and REDX. Resolve earlier submissions before allowing replacement. |
| CO-39 · P1 IN_PROGRESS | M99–106, M112–124, E1–2, W1, U109–111. Stock, plan edits, receipt replay, elections and in-memory scheduling. | SRE and commerce owners must approve latency and recovery budgets. Reproduce 100 simultaneous purchases on an idle host under all existing stops, then qualify sustained traffic, collisions, skew, concurrent edits, fairness and drain on authorized replicas. |
| CO-42 · P1 IN_PROGRESS | A8, M12–16, M144, M396, B1, B8. Campaign replay, consent checks and unresolved delivery references. | Messaging operators must verify historical consent and suppression, duplicate windows and provider lookup. Reconcile missing browser state, cross-device resubmissions and unknown handoffs before any resend. |

## Evidence, identity and operations

| Hold at intake | Prior local evidence | Required decision or operational evidence |
| --- | --- | --- |
| EA-10 · P1 IN_PROGRESS | M44, M397. Private document reads check identity, expiry, scope and revocation. | Privacy and storage custodians must verify retirement of direct URLs and cached copies, expiry enforcement and safe logging at the actual edge. |
| EA-11 · P1 BLOCKED | M42–43, M397, B9. Private support and return evidence follows parent visibility. | Qualify file scanning, retained keys, controlled delivery, internal-note isolation, cache withdrawal, backup retention and disposal with privacy and storage owners. |
| EA-24 · P1 BLOCKED | U161, M360–364, B25, B27. Workspace membership and explicit account links govern access. Historical processing stays stopped. | Identity owners must authorize an isolated historical inventory, independently verify ambiguous records and review proposed mappings. No automatic linkage or merge. |
| EA-28 · P2 IN_PROGRESS | U70, U929–934, M385. Simulated shared charging, expiry, lost replies and readiness. | SRE must qualify actual quota replicas, ingress attribution, atomic counters, independent capacity, permissions, persistence, eviction, outage, failover and recovery. |
| EA-30 · P2 BLOCKED | U15–16, U125–126, U916. Merchant and environment binding and refusal when a key is missing. | Custodians must inventory retained versions, prove historical readability and recovery under separate custody, and account for every dependent record before retirement. |
| EA-31 · P1 IN_PROGRESS | U164–165, U396, U400. Runner isolation, service descriptors and probe transitions. | Release engineering must witness protected private CI on the proposed revision, including deliberately failed and skipped prerequisites, branch enforcement, resource use, action provenance, advisory disposition and signed artifacts. |
| EA-33 · P2 BLOCKED | U71, U397–399, U401–402, U860–861, M378, B26. Synthetic configuration, compiled settings, tenant routing and local browser behavior. | Operators must verify the actual build and runtime identities, settings, aliases, DNS, TLS, ingress, custom domains, cache behavior and rollback compatibility on separately authorized staging. |

## Platform obligations

| Hold at intake | Prior local evidence | Required decision or operational evidence |
| --- | --- | --- |
| PL-24 · P1 BLOCKED | M144–146, M149–150, B8, B31. A reversible pause preserves previous orders and reviewers can inspect pending obligations. | Merchant operations, finance and privacy must approve notice, export, membership scope, accepted orders, cancellations, disputes, evidence retention, legal holds, disposal authority and recovery. An empty page cannot authorize closure. |
| PL-27 · P2 IN_PROGRESS | U19, U32–38, M4–7, M9–11. Overdue operations and durable budget holds survive the recent telemetry window. | AI and finance owners must reconcile historical exposure, model, tool and image charges against actual invoices and approve independent ceilings. Keep paid calls disabled pending separate authorization. |
| PL-33 · P1 IN_PROGRESS | M45–46, M69, M71, M144, M368–372, M390, B8. Proof delivery, invoice terms, payer ownership and pending reviews. | Billing and privacy operators must verify legacy attribution, URL withdrawal, controlled access, scanning, retention, recovery and audit durability before accepting the evidence workflow. |

## Changes under review

The [COD review](04-OBLIGATION-REVIEW.md) now keeps inconsistent recorded approvals visible. The [checkout measurements](02-CHECKOUT-PERFORMANCE.md) include two final waves at 100 concurrent submissions. Both missed the latency limit. The [fresh local staging drill](03-STAGING-QUALIFICATION.md) reproduced compiled delivery and recovery with synthetic settings. The [regression report](06-REGRESSION.md) maps current results by title. No independent approval or operator evidence was added. All 15 rows retain their intake status.

## Interpretation

The [previous capacity report](../batch-10/02-CHECKOUT-PERFORMANCE.md) recorded four CPU stops at width two and worse p95 across the six paired workload scenarios. A wave of 100 in-memory submissions provides scheduling evidence only. The [earlier staging drill](../batch-10/03-STAGING-QUALIFICATION.md) used fixture builds and local listeners. Independent operators still need to establish hosted behavior and service recovery. No real provider, financial, merchant, historical identity or hosted data was used for this intake.
