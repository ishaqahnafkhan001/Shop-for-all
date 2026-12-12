# Historical order reconciliation · approval required

The only records examined were isolated synthetic fixtures. No live record counts or cash movements can be inferred. The policy test in `tests/cod-policy.test.js` evaluates 15 inconsistent payment examples without mutating the input. Mongo cases 56–62 exercise held orders, stale jobs, late responses and refund evidence.

## Read-only discovery proposal

Use an approved read-only snapshot and tenant-scoped aggregations. Process historical records and in-flight jobs up to a fixed snapshot watermark. Include deleted orders referenced by ledger facts. Join using tenant and order ID, then separately enumerate dangling and mismatched references. Restrict the output to pseudonymous keys, exception codes, currency, component values, state, event references and counts. Store the mapping in an access-controlled evidence store. Never export provider tokens, raw proofs, customer contacts or addresses.

| Cohort | Detection | Required disposition |
|---|---|---|
| Unsupported or ambiguous method | Method absent, legacy non-COD, or status-only payment | Hold shipment, refund and retry. Verify original sale and independent settlement. Do not relabel as COD. |
| Missing liability | COD without an explicit integer liability, missing line or shipping snapshot, conflicting quote, precision exception | Reconstruct from the accepted order, receipt and delivery contract. Verify charge with Finance. Quarantine any disagreement. |
| Invalid zero | Positive payable with zero collection, missing collection amount, unproved discount or unverified Paid state | Check courier request, tracking, original charge and verified receipt before release. |
| Uncertain shipment | Pending or cancelled order with tracking, expired claim, multiple providers, queued legacy override or ambiguous submission | Freeze competing submissions, look up consignments by provider reference, preserve late success and resolve physical custody. |
| Unmatched collection | Delivered with outstanding liability, missing or repeated settlement reference, partial or excess receipt, mismatched currency or remittance | Reconcile carrier statement to order and merchant remittance. Record variance separately. Delivery and a transaction ID alone cannot prove collection. |
| Refund discrepancy | Refund without verified collection, recurring reference, missing return row, conflicting fact, inconsistent component caps or negative available balance | Compare immutable facts to completed legacy rows by return ID and quarantine. Protect prior payouts from replay. |

## Approval and execution boundary

1. Produce a dry-run manifest with evidence hashes, reconciliation source, reason, expected record version, proposed change, affected jobs, per-shop currency totals and unresolved list. Do not generate Paid from delivery or a nonzero total.
2. Require Finance and Operations approval for the named manifest, a reviewed evidence writer, unique provider reference per settlement scope, tested restore and an explicit decision on unsupported and partial methods. A merchant-editable property cannot supply the proof.
3. After separate authorization, use an audited idempotent migration with a unique action key per order, version checks and append-only adjustments. Re-read each changed record, compare pre/post totals and sample receipts. Stop on source drift or duplicated evidence.
4. Release orders and jobs individually after verifying remaining balance and absence of an accepted shipment. Never bulk replay the queue. Escalate uncertain money movement or shipping to manual review. Roll back by freezing further dispatch and adding reviewed compensating events. Preserve every original statement and accepted amount.
