# Manual billing receipts

**PL-33 remains IN_PROGRESS.** This change governs viewing a submitted subscription payment receipt. It grants no authority to settle an order, accept funds, approve billing, issue a refund or use a public delivery URL. The historical review and storage conditions in EA-10, EA-11 and EA-30 remain outstanding.

## Application change at 8e53ea8

The [fingerprint helper](../../../ecommerce-backend/backend/services/billing/paymentProof.js) preserves the submission encoding used at 96156c3. The payment service uses that helper when submitting. The [private asset service](../../../ecommerce-backend/backend/services/assets/privateAssets.js) checks the encrypted content, the original receipt fingerprint and current invoice linkage before issuing a 60-second grant and again before returning the bytes. The checks include the exact shop, invoice, payment, uploaded asset, payer account, provider, transaction reference, sender number, media type, amount in integer paisa, plan and accepted terms. Both the paid amount and invoice amount must agree. A mismatch or unavailable content stops the read.

Pending and approved payments require the corresponding current invoice attempt and status. A rejected attempt may remain reviewable after a legitimate later attempt for that invoice, shop and terms. The original proof must still match. A grant keeps its actor, session, revision and expiry checks. The service checks expiry again after content validation. The grant still requires current recently authenticated platform review authority. Issuance retains the existing audit path. Download remains private, no-store and attachment-only.

The checks concern recorded consistency. A receipt hash cannot establish external settlement, original ownership of external funds or provenance of an entire historical database. The application makes separate reads and does not promise a database lock across delivery. Evaluating a grant now decrypts the bounded payment proof at issuance as well as redemption. Include this cost in private storage capacity tests. Missing historical evidence stays held. There was no migration, re-encryption, record repair or backfill.

## Isolated evidence

A reviewer reproduced the inconsistency in a disposable 96156c3 archive. Thirteen separate changes to invoice or payment metadata did not prevent a new grant or use of an earlier grant. Unreadable encrypted content already blocked download but still obtained a grant.

The updated [payment proof integration case](../../../ecommerce-backend/backend/tests/integration/private-evidence.integration.test.js) changes each of 14 fields or payloads in a disposable fixture, restores that single value and rechecks the positive control. Every mismatch had to refuse a new grant and deny download on the existing grant. A valid receipt remained readable after rejection and a new submission. The five private evidence cases passed, covering support, returns, verification, payment and the new mismatch checks. These overlap the regression ledger.

## Operational gate

Require privacy, storage and billing owners to review historical proof references, approved retention periods, scanning, disposal, retained key recovery, revocation, direct URL retirement and caches. Reconcile all ambiguous or missing parentage privately. Verify audit durability and log redaction on the intended ingress. Keep legacy direct delivery and unreviewed evidence blocked. No provider, historical account, staging or production exercise occurred.
