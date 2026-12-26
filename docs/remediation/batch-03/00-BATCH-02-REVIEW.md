# Review at 3654056

The initial branch was codex/production-remediation, clean, ten local checkpoints ahead. The reviewed range covers a192482 (guard), d3c9fdd (schema), 8337ced (checkout), a800e6d (OTP), f9e2366 (AI), 72fb02d (builder), 62f9ef3 (election), 6609031 (browser), d8b542f (CI), 3654056 (evidence). Review included their actual patches and the 65 existing audit and remediation files. All 122 recorded source hashes matched, using LF normalization. No changes to the original 35 audit files.

Before implementation the independent clean baseline reproduced 852 backend and 63 admin tests. The isolated Mongo suite at this revision also passed 172/172. The previous report is the source for the remaining before counts. A historical failing assertion in the audit records its own revision only. No hosted run was observed.

## Rechecking the fifteen pending criteria

| ID | Acceptance check at entry | Remaining risk or verification |
|---|---|---|
| CO-01 | Ownership and counters are server derived. Target lookups are scoped and versioned. | Recheck deleted targets and reuse of codes against restored data. |
| CO-02 | Guest purchases use distinct identities. Private guest data stays outside account history. | Old account receipts and guest receipts can be suppressed. Do not infer linkage from email. |
| CO-03 | The proven phone matches delivery aliases. Tracking and sensitive actions have separate checks. | No support for unverified alternate recipients. |
| CO-04 | Both paths check actor, tenant and v1 request fingerprint on replay. | Verify stored key, receipt integrity and expired authorization before recovery. |
| CO-41 | Both paths transactionally persist shop.new_order. | Legacy notifyNewOrder remains. A durable intent does not prove delivery. |
| CO-44 | Transient contention retries or returns a conflict. Actual stock loss requires a fresh check. | Verify large baskets and simultaneous purchases under deadlines. |
| EA-04 | Wrong enrollment codes persist attempts separately from atomic registration. | Retest against the deployment topology and real rate controls. |
| EA-08 | HTTP logs use route templates and selected dimensions. | Review edge logs, external sinks and event-specific fields independently. |
| EA-13 | Case-insensitive uniqueness for slugs and populated domains is declared. | Preflight historical duplicates and collation before installation. |
| EA-14 | Application startup no longer synchronizes indexes. | Receipt enforcement was optional. Legacy membership migration could drop email_1. |
| EA-26 | Malformed and oversized JSON use safe envelopes with request IDs. | Verify ingress limits and proxy behavior separately. |
| EA-32 | Processing copy and polling distinguish a pending order from success or failure. | Verify reload after lost acknowledgement. |
| FE-24 | Storage exceptions no longer invalidate successful in-memory completion. | Disabled storage could lose recovery references on reload. A checkbox could bypass uncertainty. |
| PL-10 | Both platform plan paths require the billing grant and recent linked authentication. | Check missing subscription creation outside the transaction separately. |
| PL-20 | Replay checks owner, queue, name and key. | Same-key payload compatibility needs further review. Retained legacy jobs must not be blindly replayed. |

These are engineering checks. Independent formal acceptance remains outstanding on every row. The central register preserves 153 findings and 108 original launch flags. Entry counts were 120 OPEN, 14 BLOCKED, 3 IN_PROGRESS, 1 CONTAINED, 15 FIXED_PENDING_REVIEW and 0 VERIFIED.

## Scope and decisions

The owner confirmed COD only for new customer purchases. During Batch 3 the owner approved integer paisa, rejection of fractional-paisa results, deterministic largest-remainder allocation and a two-person manual finance process. Both finance actors require explicit authority, recent authentication and private evidence. Hold mismatches. Existing accepted totals and tax policy stay unchanged. These decisions do not authorize any transfer, live courier, automatic repair, production data access or deployment.

No approved sanitized restore or provider sandbox was supplied. Only disposable synthetic data and isolated transport doubles are in scope. Production remains BLOCKED.
