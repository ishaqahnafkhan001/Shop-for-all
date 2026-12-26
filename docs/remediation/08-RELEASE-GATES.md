# Release gates

## Batch 11 · 14 December 2026

**Production BLOCKED. Staging BLOCKED.** [Summary](batch-11/07-BATCH-11-SUMMARY.md) · [15 holds](batch-11/01-HOLD-REVIEW.md) · [Performance](batch-11/02-CHECKOUT-PERFORMANCE.md) · [Staging](batch-11/03-STAGING-QUALIFICATION.md) · [Operations](batch-11/05-OPERATOR-EVIDENCE.md) · [Tests](batch-11/06-REGRESSION.md) · [Ledger](batch-11/verification-results.json)

All 15 remaining mandatory holds stay in place. Nine are IN_PROGRESS, five are BLOCKED and one is CONTAINED. The other 93 mandatory findings await independent review. None is VERIFIED.

The two 100-submission bursts at 48f9716 recorded submit p95 of 1,711.47 and 1,713.77 ms, compared with 1,911.83 and 1,908.32 ms at 72eca39. Both final runs exceeded the 1,500 ms limit. Both final runs peaked at 77 connections, below the stop at 80. The intake peaks were 96 and 80.

The local synthetic staging drill passed. Hosted CI, intended infrastructure, service budgets, independent acceptance and provider qualification remain outstanding. No push or deployment occurred.

## Batch 10 · 14 December 2026

**Production BLOCKED. Staging BLOCKED.** [Summary](batch-10/07-BATCH-10-SUMMARY.md) · [15 holds](batch-10/01-HOLD-REVIEW.md) · [Performance](batch-10/02-CHECKOUT-PERFORMANCE.md) · [Staging drill](batch-10/03-STAGING-QUALIFICATION.md) · [Tests](batch-10/06-REGRESSION.md) · [Ledger](batch-10/verification-results.json)

No status change in the 108 mandatory entries. Of the 15 holds, nine are IN_PROGRESS, five BLOCKED and one CONTAINED. The remaining 93 require independent review. No entry is VERIFIED.

Both database ramps on each revision froze at two concurrent requests because of host CPU. The 100-caller in-memory result confirms scheduling only. Mixed checkout used four fewer commands per completion and still regressed on five of eight paired p95 observations. Database capacity at 100 concurrent submissions remains unqualified.

The local synthetic preflight and compiled drill passed. The artifacts contain fixture settings and cannot ship. Operators still need to verify hosted CI, staging configuration, replica behavior, provider outcomes and recovery budgets.

COD only. Integer paisa, rejection of fractional paisa and deterministic largest-remainder allocation continue. Historical accepted totals, first-order eligibility including cancellations and refunds, retired code protection and cheapest eligible Buy X Get Y allocation are unchanged. Finance still requires two distinct, explicitly authorized actors with recent authentication and private evidence. The live verifier, carrier acceptance and paid AI remain disabled. No historical rewrite or operational approval took place.

## Batch 9 · 13 December 2026

**Production BLOCKED. Staging BLOCKED.** [Summary](batch-09/08-BATCH-09-SUMMARY.md) · [15 mandatory holds](batch-09/01-BLOCKER-REVIEW.md) · [Checkout evidence](batch-09/02-CHECKOUT-PERFORMANCE.md) · [Staging qualification](batch-09/04-STAGING-QUALIFICATION.md) · [Regression](batch-09/07-REGRESSION.md) · [Ledger](batch-09/verification-results.json)

This decision supersedes the earlier checkpoints. All original release flags and severities remain. Nine mandatory controls are in progress, five blocked and CO-05 contained. The other 93 need formal review. No control is VERIFIED.

| Gate | Local evidence and outstanding conditions |
| --- | --- |
| Checkout | Multi-line stock debits require full ordered transaction success. Slot and stock collisions still force retries. The width-100 diagnostic crossed latency, event-loop and pool limits. Require representative sustained load, approved budgets and real topology evidence before any admission decision. |
| Authority and providers | COD only. No independent finance verifier, courier activation, real messaging approval or paid AI. Retain manual reconciliation and private evidence holds. Require privacy, identity, commercial and finance decisions. |
| Environment | Compiled synthetic public settings and local routing checks passed. Managed quotas, actual DNS, ingress, service settings, private hosted checks, signed artifacts and branch protection remain unverified. |
| Operations | Preserve 010-compatible writers and all transaction fences. Local role, worker and election checks passed. Require witnessed restore, cutover, rollback, alerts, custody and authorization on a dedicated target. No staging or production deployment occurred. |

## Batch 8 decision · 13 December 2026

**Production BLOCKED. Staging deployment not cleared.** This decision supersedes the earlier checkpoints below. See [summary](batch-08/18-BATCH-08-SUMMARY.md), [remaining 15](batch-08/17-REMAINING-RELEASE-BLOCKERS.md), [verification](batch-08/16-REGRESSION-VERIFICATION.md) and [ledger](batch-08/verification-results.json).

| Gate | Evidence and outstanding release condition |
| --- | --- |
| Independent acceptance | [108 engineering decisions](batch-08/04-INDEPENDENT-ACCEPTANCE-MATRIX.md). 93 scoped passes, 15 holds, no formal verification. Require domain and historical decisions against original criteria. CO-05 remains contained. |
| Security and artifacts | [Local review](batch-08/05-SECURITY-QUALIFICATION.md) and [CI plan](batch-08/08-HOSTED-CI-READINESS.md). Require current advisories, security authorization, actual protected checks, signed artifact and distinct environment credentials. No cloud evidence. |
| Operations | Validate [environment](batch-08/09-ENVIRONMENT-CONVERGENCE.md), [010 cutover](batch-08/10-MIGRATION-AND-CUTOVER-RUNBOOK.md), [managed restore](batch-08/11-BACKUP-AND-DISASTER-RECOVERY.md) and [supervision](batch-08/12-WORKER-SUPERVISION-AND-MONITORING.md). Require authenticated shared TLS Redis for quotas, real proxy and host checks and exclusively compatible plan writers. |
| Performance | [Two bounded runs](batch-08/07-CAPACITY-RESULTS.md) stopped escalation at concurrency two. Latency regressed under host contention. Require representative histories and sustained qualification under approved service targets. |
| Commerce | [Provider contracts](batch-08/13-PROVIDER-QUALIFICATION.md), [sale readiness](batch-08/14-COMMERCIAL-FEATURE-READINESS.md) and [owner decisions](batch-08/15-OWNER-DECISIONS.md) remain open. Preserve COD only, disabled production settlement, disabled carrier dispatch and no paid AI. |
| Authorization | No staging or production action was authorized. Require explicit approvals for each external test, cutover and traffic decision. |

## Batch 7 decision · 13 December 2026

**Production remains BLOCKED.** This is the current decision. Earlier sections are historical. [Batch 7 summary](batch-07/07-BATCH-07-SUMMARY.md) · [Engineering review](batch-07/01-INDEPENDENT-ACCEPTANCE.md) · [Verification](batch-07/06-REGRESSION-AND-OPERATIONS.md) · [Test ledger](batch-07/verification-results.json)

| Gate | New evidence | Still required |
| --- | --- | --- |
| Independent acceptance | A separate reviewer exercised 16 criteria and reproduced a monthly receipt mismatch. The correction passed both affected periods. | Domain owners must evaluate the [acceptance matrix](batch-06/12-INDEPENDENT-ACCEPTANCE-MATRIX.md), including historical billing and ledger reconciliation. Zero findings are VERIFIED. |
| Shared-plan checkout | The [paired comparison](batch-07/05-WORKLOAD-COMPARISON.md) removed the observed cross-shop plan conflicts with distinct stock. The 50-line shared-stock sample still had high tail latency. | Approve budgets and qualify representative skew, collisions, edits and recovery under load. Retain all checkout and fulfillment controls. |
| Schema and writers | [010-checkout-fences](batch-07/04-SHARED-PLAN-CHECKOUT.md) has 448 secondary indexes and 80 tested models. A [partial restore](batch-07/02-MIGRATION-AND-RESTORE.md) prevented startup. | Drain old writers. Verify a managed restore, scoped grants, definitions and all enrolled slots together. Retain compatible recovery and never downgrade across the coordination change. |
| Service operation | [Worker replacement](batch-07/03-WORKER-RECOVERY.md), restricted roles, quorum loss, election and disposable startup passed locally. Three operational checks were added to CI. | Verify the hosted workflow and required checks. Observe supervisor restart, alerts, traffic routing and ambiguous handoff recovery on the approved host. |

All [prior unresolved gates](batch-06/14-REMAINING-RELEASE-BLOCKERS.md) carry forward, with 010 superseding the earlier deployment target. Of 108 mandatory findings, 85 await review and 23 remain incomplete. Keep new orders COD only. Unqualified finance approvals, live dispatch and paid AI stay disabled. All earlier holds remain in force.

## Batch 6 decision · 13 December 2026

**Production remains BLOCKED.** This decision supersedes the historical gate summaries below. The [current summary](batch-06/15-BATCH-06-SUMMARY.md), [test ledger](batch-06/verification-results.json), [independent acceptance matrix](batch-06/12-INDEPENDENT-ACCEPTANCE-MATRIX.md) and [unresolved gates](batch-06/14-REMAINING-RELEASE-BLOCKERS.md) describe the candidate. The original 108 flags remain. Of these, 85 await independent review and 23 lack a completed implementation. Zero findings have formal acceptance.

| Gate | Current evidence | Required before release |
| --- | --- | --- |
| Exact COD acceptance | Tenant and buyer-bound quote, reconfirmation, stock protection, receipt replay and election rehearsal | Coordinate all checkout clients, clocks and keys. Obtain independent recovery, contention and stock reconciliation evidence. Keep CO-05 contained. |
| Promotion history | Approved first-purchase and reward policies, archive guard and deterministic option selection | Validate prior usage and stable mappings. Retired codes stay unavailable. Resolve held legacy data without inferred links. |
| Accounting and returns | Signed inverse facts, distinct role checks, bounded dated reports and serialized quantity claims | Independent ledger and proof review, approved verifier and historical preflight. Preserve physical custody and refund holds. Live approval remains disabled. |
| Privacy and closure | Plan-independent scoped inbox and reversible new-sale hold | Secure delivery evidence, retention policy, existing service obligations, cancellation and authorized closure lifecycle. |
| Data and performance | 009-commerce, 79 models, 447 secondary indexes, restricted-role rehearsal and repeated paired workloads | Approve and rehearse managed restore and migration. Qualify the shared-plan write, period limits, pooling, memory, tail latency and supervised recovery under representative load. |
| Operational acceptance | Local verification with a separate sampled source review | Reproduce all required gates in hosted CI and the authorized release environment, then obtain independent sign-off. No production enablement follows from local checks. |

All unresolved Batch 5 controls remain, including staff overages and cancelled-subscription fulfillment. Paid AI, live courier dispatch and unqualified finance approval remain off. No change to production, staging or historical data was performed.

## Batch 5 decision · 13 December 2026

**BLOCKED.** The [current report](batch-05/14-BATCH-05-SUMMARY.md), [verification](batch-05/12-REGRESSION-VERIFICATION.md) and [remaining blockers](batch-05/13-REMAINING-RELEASE-BLOCKERS.md) supersede earlier decisions below. Preserve all 108 original launch flags. Forty-five still lack a complete implementation and 63 await review. Zero are formally verified.

|Gate|Local evidence|Required before release|
|---|---|---|
|Commercial terms and existing orders|Versioned terms, immutable invoice snapshots, scoped recovery and independent holds|Review unsigned invoices, old restrictions and missing terms. Resolve cancelled fulfillment and tier exceptions.|
|Capacity and reconciliation|Transactional admission, stable pages, versioned rollout and restricted retry|Inspect unresolved work, target revisions and historical leases. Approve overages and acceptable propagation delay.|
|Inventory and checkout|Atomic movements, preserved reservations and paired 240-purchase runs|Reconcile legacy balances and flags. Repeat load testing with realistic topology and review longer tail latency.|
|Database and identity|008-capacity on owned replicas, 79 models, 440 indexes, four roles and 22 denials|Require authorized preflight, backup and restore, grant separation, identity reconciliation and key custody. Keep receipts 001–007.|
|Workers and operations|Backlog, lease, scheduler, readiness and outage cases passed|Observe the deployed supervisor, failover, alerts and stale job resolution. No automatic historical replay.|
|Spending and providers|Provider doubles and separate admission ceilings exercised|No authorized paid AI, live courier or production finance activation. Qualify pricing, spending, private evidence, delivery and recovery independently. CO-05 stays contained.|
|Acceptance|Local regression, both lints and all three builds passed|Require observed hosted CI, deployment-specific verification, review of the remaining register and independent acceptance.|

The entries below record earlier checkpoint decisions.

## Batch 4 decision · 12 December 2026

**BLOCKED.** The [current report](batch-04/13-BATCH-04-SUMMARY.md), [regression evidence](batch-04/11-SECURITY-REGRESSION-REPORT.md) and [outstanding gates](batch-04/12-REMAINING-BLOCKERS.md) supersede prior checkpoint decisions. Keep all 108 original launch flags. There are zero formal verifications.

|Gate|Local observation|Release requirement|
|---|---|---|
|Identity|Current membership, session versions and atomic recovery exercised|Review historical conflicts and contacts, approve 006 and rehearsed reauthentication|
|Tenant and HTTP|Real isolated API, Chrome and worker regressions passed|Independently review indirect ownership, TLS, proxy, custom domains and browser restoration|
|Evidence and keys|Encrypted registry and rotation tests passed|Approve 007, escrow restore, legacy custody, key inventory and provider qualification|
|Finance|COD only, dual authorization tested with a verifier double|Keep production approval and live dispatch disabled pending operational evidence, dispute and provider approval|
|Database and CI|437 indexes, authenticated local role tests, isolated builds and workload passed|Rehearse restoration and supervised workers, observe hosted CI, advisory and independent security checks|

The local offline heuristic returned five synthetic candidates. No cloud scan occurred. CO-05 stays contained. Earlier records below are historical.

## Batch 3 decision · 12 December 2026

**BLOCKED.** The [Batch 3 blockers](batch-03/10-REMAINING-RELEASE-BLOCKERS.md) and [local evidence](batch-03/09-REGRESSION-VERIFICATION.md) supersede earlier current-state assessments. Preserve all original 108 pre-launch flags and zero formal verifications.

- Require a restricted-role scrubbed restore rehearsal for the cumulative 005-shipment catalog and data retention controls.
- Require operational ownership of checkout holds, assisted recovery, key rotation, production load limits and unresolved reservations.
- Require reviewed grants and private evidence custody, historical COD reconciliation, refund and correction procedures. CO-05 remains CONTAINED.
- Require provider contracts and sandbox evidence before enabling shipment submission, automated lookup or settlement. Never replay old jobs or release an uncertain handoff on timeout.
- Require final independent review, hosted CI and approval across all remaining launch risks. No external release action has been taken.

## Batch 2 decision · 12 December 2026

**BLOCKED.** No production cutover, deployment, historical migration, provider reconciliation or branch protection change is authorized by these results. All 108 original pre-launch flags remain in the register. Zero findings have formal VERIFIED status.

| Gate | Batch 2 evidence | Outstanding clearance |
|---|---|---|
| Tenant and platform authorization | All 13 original P0 integration cases passed. Two independent agents reviewed Batch 1. | Obtain final approval on the candidate. Address legacy sessions, stale references and subscription creation outside the mutation transaction. |
| Database | All 74 models matched the live fixture catalog. Empty and incompatible legacy rehearsals, interruption and concurrent bootstrap checks passed. | Prove restore, dry run, retention and historical uniqueness on an approved scrubbed restore. Review any legacy global constraint before retirement. |
| Checkout and privacy | All six recovery failures corrected locally. A three-member test confirmed recovery after an actual primary change. The browser observed one purchase after acknowledgement loss. | Resolve orphan pending attempts, long quorum loss, contact retention, cross-origin cookies, capacity and operational log review. |
| Settlement and fulfillment | New orders remain COD only. Workers and refunds require evidence. | CO-05 stays CONTAINED. Verify collections, reconcile immutable history and implement exclusive dispatch and uncertain outcome handling. |
| Registration, AI and publishing | Five welcome cases, five HTTP enrollment tests, both failing AI cases and both failing Builder cases passed. Starter editing and publish passed in a browser. | Decide cumulative AI spend caps and reconcile unknown usage. Resolve draft concurrency, plan changes, media ownership and worker durability. |
| CI and runtime | 852/852 backend, 63/63 admin, 172/172 integration, 10/10 browser. Both lints, Admin Vite, storefront Webpack and default Turbopack passed locally. | Observe hosted Linux runs, network namespace enforcement, browser sandbox, required branch checks and deployment settings. Demonstrate monitoring, restore and supervised workers. |

See [the Batch 2 summary](batch-02/09-BATCH-02-SUMMARY.md), [test evidence](batch-02/verification-results.json) and [remaining blockers](batch-02/08-REMAINING-BLOCKERS.md). The following snapshot records the original Batch 1 decision.

## Batch 1 historical evidence

**Decision on 12 December 2026 — BLOCKED.** The original 108 pre-launch flags remain under review. No closure has been counted from a patch alone. A failed test, missing migration proof or open financial control cannot be waived by a passing build.

| Control and accountable owner | Current evidence | Required clearance |
|---|---|---|
| Scope and authority · Security | CO-01 and PL-10 have passing focused tests and independent agent source review. | Formal review on the final candidate, legacy identity and stale-target fixtures, negative assertions for cross-shop references and every plan mutation. |
| Collection and settlement · Finance | CO-05 contained. New COD liability is explicit. Historical records are held. | Approved reconciliation policy and controlled evidence ingestion. Unique collection references, settlement/refund parity, outstanding obligations register and signed financial exceptions. |
| Courier safety · Fulfillment | Both worker checks pass with synthetic transports. | Exclusive tenant and order dispatch claim, stale-owner fencing, bounded provider timeouts, payout and consignment lookup, no replay of unknown submissions and cancellation recovery. |
| Database · Database engineering | Fresh model gate fails 6 of 73. Five registration checks cannot initialize Job. | Empty and migrated replicas pass index parity, legacy duplicate checks and restart tests. Eliminate startup DDL. Prove backup recovery and repeatable migration. |
| Transaction correctness · Commerce | Single effect observed in synthetic checkout races. Six recovery checks fail the response contract. | Verify actor-bound fingerprint, mismatched retries, late rollback, primary change, lost acknowledgement and sanitized public errors. No leaked costs, raw provider data or identity tokens. |
| Subscription and inventory · Billing | Restriction overlap, reservation semantics and quota races remain. | Versioned eligibility across customer, staff and worker calls. Demonstrate renewal, suspension, downgrade, expiry, recovery and existing-order obligations under contention. |
| Publishing · Storefront | Two builder integration failures. No browser execution. | Lossless save and restore, exact limited-plan behavior, stable public revisions, tenant-owned media, two-editor contention and replayable cache convergence. |
| Provider costs and durability · Reliability | Two AI mock-count failures. Worker supervision and external outcomes unverified. | Reconcile provider attempts and spend, recover stale leases and audit work, isolate retries, alarm on starvation and prove independent scheduler execution. |
| CI and operations · Release engineering | Local unit, lint and verification builds pass. Database and recovery suites fail. Eight browser journeys blocked. | Green clean hosted CI including all tests, OS network isolation, browser mocks, branch enforcement and candidate build parity. Verify readiness under disconnection, logs, alerts, capacity limits and restore time. |
| Register · Engineering owner | 138 validated, 15 awaiting evidence. No issue marked VERIFIED. | Review all 108 pre-launch entries, independently verify each fix or document an explicitly approved release decision. Preserve original IDs and evidence. |

## Stop conditions

During an authorized rehearsal or release, stop if an ownership or role test fails, a missing required index is found, checkout double-writes, a payment variance is unexplained, a worker attempts a duplicate side effect, a draft is lost or telemetry cannot establish safe operation. Freeze the affected capability, preserve event and attempt IDs, notify the accountable operator under the approved incident procedure and reconcile the last known good state. Do not replay queues or roll back live data automatically.

A release record must identify the reviewed commit, environment and migration versions, test reports, unresolved exceptions, signatories, rollback owner, thresholds, provider reconciliation backlog and tested restore checkpoint. This document grants no deployment or migration approval.
