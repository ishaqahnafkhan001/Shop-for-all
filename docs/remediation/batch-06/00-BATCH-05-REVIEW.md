# Entry review and scope

13 December 2026, Asia/Dhaka. Branch `codex/production-remediation`. Recovery point `a1ed0be`, implementation `21e5a52`. **Production BLOCKED**.

## Evidence inspected

Read the original audit and remediation tree at entry, including the issue register, narratives, scripts described in the runbooks, test evidence and implementation patches. The evidence file lists 117 document digests. All 130 normalized source hashes in Batch 5 matched. The original 35 audit files, findings, severity, estimates and gate flags are immutable inputs. No outstanding staff-overage or cancelled-term fulfillment policy was authorized. Keep those holds, COD only, disabled paid AI, simulated finance approval and disabled live dispatch.

| Patch | Paths | What carries into Batch 6 |
| --- | ---: | --- |
| 96aa79b | 54 | Versioned subscription terms, invoice proof, downgrade intent, separate existing-order actions. |
| eb6f0d6 | 25 | Product and staff quota transactions, reporting entitlements, resumable plan work. Privacy review needs a separate path. |
| 9455ee4 | 20 | Reservation-aware stock, hidden products, per-parent checkout reads. A price preview still had no binding acceptance. |
| e0053be | 45 | Worker limits, retry ownership, AI budget and disposable startup. Preserve worker and supervisor failure behavior. |
| 21e5a52 | 18 | Mixed restores, plan revisions and checkout defaults. Plan definition edits can race a tenant checkout even without a shop update. |
| a1ed0be | 7 | Register and release-gate evidence. Pending engineering fixes confer no release authority. |

Inspected prior intermediate failures, including the 875-pass backend run, 5/6 plan run and 24/25 pre-close group. The later 882-pass backend attempt was also intermediate. The final evidence records 886 backend, 68 admin, 330 Mongo and 21 browser cases. Preserve titles, P0 membership, denial checks, legacy snapshots and the 008 parent chain. Checkpoint-specific assertion changes in this batch are explained in the [regression report](13-REGRESSION-VERIFICATION.md). Rebooted the prior source through the disposable launcher with fresh packages and a private replica. All four processes reached readiness.

## Candidate revalidation

At entry, 153 distinct findings included 108 original release flags. Counts were 60 OPEN, 11 BLOCKED, 10 IN_PROGRESS, 1 CONTAINED, 71 FIXED_PENDING_REVIEW and 0 VERIFIED. Of the 108, 29 were open, 5 blocked, 10 in progress, 1 contained and 63 awaiting review. Rechecked every proposed ID against its criterion and its current code path.

| Entry state | IDs | Scope |
| --- | --- | --- |
| FIXED_PENDING_REVIEW | CO-01 | Retest tenant and counter ownership. Preserve status. |
| IN_PROGRESS | CO-20, EA-19 | Finish exact price/report and purchase telemetry work where supported. |
| BLOCKED | PL-24 | Permit reversible containment only. |
| OPEN | CO-06, CO-21, CO-25, CO-46, FE-01, FE-02, FE-03, FE-18, FE-22 | Checkout terms, bulk, shipping and representation. |
| OPEN | CO-07, CO-08, CO-09, CO-22, CO-23, CO-28 | Verified history, allocation, scope, sale consistency and category continuity. |
| OPEN | CO-18, CO-37, CO-47, CO-49, EA-18, PL-32 | Reporting, performance, corrections and dated receipts. |
| OPEN | CO-16, FE-12, FE-13, FE-21, PL-23 | Return ownership, response truth and plan-independent privacy. |

Owner decisions cover integer paisa, rejection of fractional paisa, deterministic largest remainder, two distinct specifically authorized recently authenticated finance actors with private evidence, and the three [promotion policies](04-PROMOTION-CORRECTNESS.md). No authority to link historical identities by email, release old codes, change tax or refund policy, repair data, conduct a transfer, erase tenants or contact real services was inferred. CO-05 remains CONTAINED. See [release dependencies](14-REMAINING-RELEASE-BLOCKERS.md).
