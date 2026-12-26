# Batch 6D · Return lifecycle and order confirmation

13 December 2026 · CO-16, FE-12 and FE-13 · implementation evidence pending independent acceptance

## What changed

Availability on an order detail page could become stale before a request arrived. Checking only for a single open return also blocked a second legitimate partial claim. The authoritative decision now happens in the transaction creating the return. Both the merchant and tracking routes call `services/returns/returnProofService.js` and `claimLedger.js`.

1. Bind the tenant, order, customer and requesting channel. Require merchant permission or order-specific tracking proof. Recheck the customer link, delivered order and absence of a finance correction hold. The customer window uses the original delivery timestamp and lasts 24 hours. An authorized merchant must record a reason for a late exception. Missing or future delivery dates require review.
2. Normalize requested product and variant quantities against purchased lines. Repeated lines for the same variant share one capacity. Reject invalid units, an explicit empty selection and ambiguous references. Omission retains the old whole-order request contract and still passes the same cap.
3. Validate proof before attachment. Fingerprint the normalized input and private evidence. The same tenant, order, customer, actor and operation ID with identical input returns the prior result. Changed input conflicts. An unkeyed legacy duplicate is denied. A replay cannot restore a deleted claim.
4. Increment the order's `refundRevision` inside the evidence transaction. Rebuild remaining quantities from the same snapshot. A concurrent creator, receipt or release must retry its transaction against the winning write. Commit claim, private asset bindings and audit together. A losing replay aborts its staged attachment and uses the committed result. Staging alone confers no claim.
5. Check linked restock and refund facts, ownership and aggregate received quantities. More than 1,000 requests or 2,000 related facts, mismatched fact links or overlapping history hold the decision for review. No historical repair or automatic evidence disposal runs here.

## Operator decisions

| State | Quantity and financial treatment |
| --- | --- |
| Requested | Reserve units. Display an estimate only. Soft deletion is allowed only here, before physical receipt or settlement. |
| Approved | Keep units reserved. A stale request revision conflicts. Approval alone changes neither stock nor cash. |
| Cancelled or rejected before receipt | Release units and recalculate pending estimates. A rejected request without physical or refund evidence can close. |
| Received | Count every received unit against the purchase. Return only declared sellable units to stock. Require a reason for damaged or otherwise withheld units, including a fully damaged receipt. Receipt, adjustments, financial fact and order changes share a transaction. |
| Refund proposed or held | A reservation of refundable value is a finance decision. The unit estimate never authorizes payment. Review verified COD collections, existing reservations, component limits and discrepancies in finance. Leave the return open. |
| Refunded | Require the linked immutable refund, original order and exact settled components for closure. A correction hold blocks closure. Refund completion cannot restock twice. |
| Closed | Preserve received quantities and evidence. No zero-value waiver was added. A pending or disputed receipt stays open for finance review. |

New estimates use the accepted unit allocation. For two units priced at BDT 10.49 each with BDT 0.01 total discount, the first receipt takes BDT 10.49 and the next BDT 10.48. Receiving the second claim first can change the first estimate. The transaction increments its revision so a stale approval fails. Previously accepted totals and historical manual estimates remain unchanged.

## Browser and API outcomes

The admin list and customer tracking form expose available quantities by variant. The tracking summary identifies the latest request. Operators can inspect all requests by order. New controls send a revision for return status and deletion. Existing unkeyed records keep their older status contract. The order list supplies the status it reviewed. A late or malformed response cannot substitute for the matching resource and requested state.

| Outcome | Required action |
| --- | --- |
| Completed | Check identity and resulting state. Deletion needs a count of one and the matching removed ID. |
| Already completed | For a keyed replay or repeated deletion, show the earlier outcome separately. Zero removed with no matching prior ID is inconclusive. |
| Conflict | Refresh the order or return, check remaining units and review any changed estimate. |
| Rejected | Keep the last committed values and correct the input. |
| Uncertain | Do not display success. Refresh and check the authoritative record before retry. Reuse the same submission key and details where available. |
| Reconciliation required | Preserve all records and inspect the order, shipment, stock or finance history. Never force a status to clear the alert. |

Submission keys are held in memory for the attempt. Closing a form or losing a browser session can lose the key. Inspect the current request history before starting another claim for identical units. Server quantity caps apply to every attempt. An administrative soft deletion preserves the evidence for retention review.

## Evidence and release conditions

The isolated synthetic replica run of `return-recovery.integration.test.js` exercised competing merchant and customer submissions, concurrent replay, changed input, partial claims, stale approval, damaged receipt, reverse allocation, restricted closure, deletion and repeat deletion. The first closure fixture queried a nonexistent single-order route. It now checks the actual merchant order list. The rerun passed all four tests, including privacy and shop containment. The earlier seven-suite run passed 45 tests covering private evidence, financial ledger rollback, refunds, repeated variants, inventory, reporting and tenant ownership. Focused order privacy and security regressions passed 49 tests. Selected frontend lint checks passed.

`ecommerce-admin/tests/return-recovery.browser.cjs` covers delayed details, repeated clicks, malformed deletion acknowledgement, a dropped response after a real commit, a wrong-order cancellation response and privacy paging. The initial isolated browser attempt stopped at local Mongo startup with a refused loopback connection before TAP. The [integrated verification](13-REGRESSION-VERIFICATION.md) passed this browser journey and all four integration cases after the final stock history and stale-order checks.

Before rollback, stop new return submissions and receipts, preserve operation keys, receipts, evidence and revisions, and reconcile open claims by order. A writer using the older eligibility check must stay disabled while partial reservations exist. No physical reversal, historical repricing or external transaction is part of rollback. Production remains blocked pending the full release gates.
