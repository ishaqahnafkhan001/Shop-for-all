# Shop for All | Production readiness

**Critically Unsafe for Production · 2/10 · Hold paid onboarding and real orders.**

12 December 2026 · branch `ai-sug` · commit `4eec48a82ef038025ca55a5ab229d752d954af39`

Three release blockers remain. A promotion can change shop ownership on edit. A platform management grant reaches a billing operation with a different permission policy. An unpaid non-cash order can proceed to a zero-collection shipment and delivery recognition. These are findings about server behavior. This audit did not establish a live breach, an actual shipment, or money lost.

## Decision in numbers

| Severity | Open | Before launch | Gross engineer-days |
|---|---:|---:|---:|
| P0 critical | 3 | 3 | 11 |
| P1 high | 84 | 84 | 231 |
| P2 medium | 61 | 20 | 111 |
| P3 low | 5 | 1 | 5 |
| **Total** | **153** | **108** | **358** |

122 confirmed, 27 high-confidence, 1 suspected and 3 requiring runtime verification. Severity measures consequence. Confidence measures evidence. A finding can establish a missing code guard without proving that the undesired outcome has occurred. The recommended launch scope totals **279 engineer-days**, including 11 for the three immediate blockers. Another 79 are deferrable subject to review. These are additive task estimates. Shared fixes can reduce them and data repairs may add work. No calendar duration is implied.

## Ten highest-priority decisions

| Rank | ID | Risk | Release decision |
|---:|---|---|---|
| 1 | [CO-01](02-MASTER-ISSUE-REGISTER.md#co-01) | A scoped promotion update can change its owner. | Restrict input fields and enforce immutable ownership on every writer. |
| 2 | [PL-10](02-MASTER-ISSUE-REGISTER.md#pl-10) | Two routes enforce different authority for the same platform plan change. | Authorize the shared mutation and run the full role matrix. |
| 3 | [CO-05](02-MASTER-ISSUE-REGISTER.md#co-05) | Pending non-COD sales can progress with no default cash collection. | Limit methods to verified settlement paths and gate dispatch. |
| 4 | CO-02 | Guest orders can join an existing customer by unverified email. | Separate unclaimed orders from registered history and receipts. |
| 5 | CO-04 | Replays are not bound to all original terms and can return broad order data. | Bind idempotency to intent and proof. Return minimal receipts. |
| 6 | EA-05 | Staff enrollment expects the global account credential. | Require recipient-controlled invitations. |
| 7 | EA-10 | Advertised expiry does not affect generated identity document URLs. | Verify time-limited private access before collecting identity documents. |
| 8 | CO-13 | A queued courier dispatch can outlive order cancellation. | Serialize cancellation and shipment intent. Reconcile uncertain dispatches. |
| 9 | PL-03 | A lifecycle write may reverse a concurrent renewal. | Condition each transition on current state and generation. |
| 10 | EA-13 | Domain and plan uniqueness indexes have invalid definitions. | Verify a repair migration and deployed constraints before routing stores. |

The first three are confirmed P0. The remaining seven are high priorities within P1. Ranking gives preference to irreversible effects, sensitive information and actions affecting multiple merchants.

## Scorecard

Scores reflect the audited snapshot. A 5 indicates a working design with material gaps. An 8 requires tested recovery and controls. A confirmed release blocker caps the overall decision at 2 until resolved and independently retested.

| Dimension | /10 | Basis |
|---|---:|---|
| Overall architecture | 5 | Useful application boundaries and shared packages, duplicated commerce paths (CO-04, CO-18). |
| Frontend architecture | 6 | Shared renderer and feature hooks with divergent preview and public behavior (FE-11, FE-27). |
| Backend architecture | 5 | Explicit services and durable jobs alongside large controllers and lifecycle coupling (PL-16, PL-19). |
| Database design | 4 | Scoped indexes and transactions exist. Critical constraints and boot migration need repair (EA-13, EA-14). |
| API quality | 4 | Policy middleware and many validators, mixed projections and error semantics (EA-01, EA-26). |
| Authentication | 4 | Password hashing and active membership checks, recovery and revocation gaps (EA-02–05). |
| Authorization | 2 | Multiple role checks do not protect all paths to the same action (PL-10). |
| Multi-tenancy | 2 | Widespread scoping cannot compensate for mutable ownership (CO-01). |
| Security | 2 | Authority, media and sensitive logging controls require release gates (EA-08–12). |
| Business logic correctness | 3 | Fulfillment, promotion and lifecycle inconsistencies (CO-05–17, PL-01). |
| Financial accuracy | 3 | Delivery ledger and minor-unit reporting are undermined by earlier rounding, status drift and alternate aggregates (CO-18, CO-20, CO-49). |
| Inventory integrity | 4 | Conditional decrement and transactional logging exist. Cancellation, return and contention remain risky (CO-12–16, CO-44). |
| State management | 4 | Scoped state and revision guards with out-of-order results and unsafe cleanup (FE-12, FE-25, EA-17). |
| Performance | 5 | Local admin build succeeded. Several paths fetch whole collections (CO-37–39, CO-48). No production latency baseline. |
| Scalability | 3 | Shared worker, cache and data scans lack isolation under pressure (PL-16, PL-19, PL-22). |
| Maintainability | 5 | Named modules and documentation, competing flows, cycles and unmounted code (EA-22, EA-34). |
| Testing | 5 | 882 passing local tests, one failure. Persistence and browser coverage are missing from CI (EA-31–32). |
| Documentation | 6 | Architecture and workflow notes are substantial. Operational evidence and current test instructions are incomplete. |
| Deployment readiness | 3 | Container and CI definitions exist. Readiness, migration and environment selection remain unsafe (EA-14–15, EA-33). |
| Observability | 4 | Request IDs, audits and some job status exist. URL redaction, readiness and recovery evidence are inadequate (EA-08, EA-15, PL-19). |
| **Overall production readiness** | **2** | **Critical authority and settlement blockers override the component scores.** |

## Audit scope and next decision

935 paths were screened from 1,561 tracked entries. That includes 799 parsed scripts, 126 other text files and 10 assets classified by metadata. Review covered 24 functional areas. The 343 Express operations were cross-checked without listening on a port. Five Next API forwarding verbs and five public metadata handlers were catalogued separately. The static scan found 1,433 candidate persistence sites. No claim of line-by-line proof, real tenant testing or full runtime coverage is made.

Backend tests passed 820/820. Admin passed 62/63. Both linters and an isolated admin build passed. Mongo integration, browser journeys, Next production compilation, live provider checks, dependency advisory matching, restore and load testing remain open. [Coverage](13-AUDIT-COVERAGE.md) and [QA](10-TESTING-QA-REPORT.md) explain the boundaries.

Start with the [roadmap](12-REMEDIATION-ROADMAP.md), [issue register](02-MASTER-ISSUE-REGISTER.md) and [machine-readable records](14-ISSUES.json). Verify each mandatory fix or remove the affected feature from the release with server-side containment and explicit approval. Require the [production gates](11-PRODUCTION-READINESS.md) before reconsideration.
