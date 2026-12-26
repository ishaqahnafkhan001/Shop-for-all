# Batch 6C · Financial corrections

CO-49 has an engineering implementation ready for independent review. Production approval remains disabled. The production verifier in `services/finance/verification.js` returns false. Matching an evidence transcription alone cannot approve a command. Only the owned replica test fixture supplies a verifier double.

## Supported operations

| Request | Required evidence and dependencies | Recorded effect |
| --- | --- | --- |
| Correct a delivery | Original linked delivery fact for the same shop and order, exact accepted total including delivery and tax, matching item identities and dates, pending COD and no conflicting cash, return, restock, shipment or courier dependency | Full signed inverse of the recorded delivery, including merchandise, discount, cost, delivery charges, tax and delivered counts |
| Correct a refund | Original refund fact and approved refund operation, exact full amount and component split, matching delivery, receipt, refunded return and dates, sole return, full collection and no remittance | Signed inverse of that completed refund. Receipt and physical stock history remain intact. |
| Reverse a collection or remittance | Existing authorized finance operation, full exact amount and valid dependency order. A collection reversal additionally requires no remitted amount, completed refund or return. | Separate reversing finance approval and signed cash flow |

The command does not support partial edits, replacement prices, automatic stock transfers, closed return correction, unsupported shipment evidence or reversing a correction. A correction to a partial refund reverses that precise refund in full. The original delivery, receipt, refund, payment flags and historical order state remain available. No courier, processor, payout or money movement is invoked.

## Authorization and concurrency

1. A granted platform finance actor with a current verified identity and recent authentication opens the existing COD reconciliation workspace. The scoped record exposes candidate fact IDs and kinds. It excludes private evidence.
2. A proposal identifies its order, UUID operation, current finance revision, BDT amount in integer paisa, kind, target, reason, external reference and private evidence. The server resolves the tenant from the order. A correction targets a fact ID. A cash reversal targets a finance operation UUID.
3. The transaction rechecks account and user authority, immutable receipt arithmetic, evidence provenance, target links and dependencies. The existing encrypted evidence and reference deduplication controls apply. Reused operations, stale revisions, cross-order or cross-shop identities and inconsistent dependencies fail closed. Evidence or amount discrepancies can append a hold without approving the correction.
4. A different explicitly granted account and user with recent authentication must submit the same private evidence and an independent reason against the current revision. The maker's authorization and both identity records are rechecked. An unavailable verifier rejects approval and leaves the original proposal intact.
5. Approval compares both finance and refund revisions, appends the approval and the inverse fact, advances both revisions and applies an order review hold in one snapshot transaction with majority acknowledgement. Concurrent claims, receipt or closure changes can invalidate a pending proposal. A committed correction is unique by shop and original target. Retries cannot apply a second inverse.
6. A signed report uses the correction approval date and original component snapshot. The hold prevents subsequent financial settlement or ordinary return closure from treating the old operational state as reconciled. Review the physical custody, customer obligation, remittance and external evidence separately. No command in this batch clears that hold or invents missing custody evidence.

## Deterministic verification

The guarded `finance-reporting.integration.test.js` replay used 2,098 paisa of merchandise, a 1-paisa discount, 8,000 shipping and 100 tax. The accepted COD obligation was 10,197 paisa. With no collection, a delivery correction produced a separate negative 10,197-paisa event and zero cumulative delivered revenue, cost, shipping and tax. Bookings, original fact, delivered status, pending payment and inventory were unchanged. A merchant, the original proposer, a stale revision and a foreign tenant fact were denied. A disabled test verifier returned 503 with no inverse. Two simultaneous independent approval attempts produced one success and one conflict.

After collection, delivery correction was rejected. A 1,049-paisa refund against the same merchandise left 1,048 net product sales, 642 cost and 406 gross profit. Dashboard, inventory and CSV agreed. A separately approved refund correction restored 2,097 net product sales, retained 10,197 collected, preserved the original settlement fact and blocked closure. No physical item was restocked for the damaged return.

See [reporting evidence](06-FINANCIAL-REPORTING-CONTRACT.md) for suite results and the additive migration. Release prerequisites include independent finance and security review, accredited verification and key custody, tested operator procedures for held or stale proposals, and historical reconciliation. Local tests grant no production approval.
