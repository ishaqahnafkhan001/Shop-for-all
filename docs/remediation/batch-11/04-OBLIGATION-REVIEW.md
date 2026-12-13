# COD proposal discrepancies · 14 December 2026

**Production BLOCKED. Staging BLOCKED.** CO-05 remains CONTAINED and PL-24 remains BLOCKED. Only the read-only proposal page changes. No settlement, reversal, evidence access, disposal, shipment or shop closure follows from a list result.

## Why records could disappear

The [previous view](../batch-10/04-OBLIGATION-REVIEW.md) omitted a proposal when an approval matched the shop, operation, proposal, order, kind and next revision. Those fields can still match when a historical approval repeats the proposer's identity or changes the amount. A reviewer could see an empty page while the [finance ledger](../../../ecommerce-backend/backend/services/finance/facts.js) would require review.

## What the list now does

The [controller](../../../ecommerce-backend/backend/controllers/tenantRecoveryController.js) keeps the original link checks and conservatively retains discrepancies. It compares recorded account and user identifiers separately. Both must exist and each pair must differ. The two entries must agree on source, currency, accepted snapshot digest, expected and recorded paisa, shipping, tax and refund revision. Refunds require the same return. Reversals and corrections require the same target. Missing or malformed proposal reference and evidence digests also leave the order visible.

Only the order reference and a common review reason appear per result. Comparisons use stored fields inside the existing tenant-scoped reads. No sealed evidence is selected or decrypted. Existing role, shop, recent-authentication and [finance grant](../../../ecommerce-backend/backend/services/finance/authority.js) requirements still apply. No additional authority or role is introduced.

The [operator view](../../../ecommerce-admin/src/pages/superadmin/TenantRecovery.jsx) keeps hold controls hidden. Continue to the next page even when no items appear. Each page covers at most 25 proposals, with one lookahead record. Each majority read keeps a three-second limit. The row limit cannot bound documents examined. Separate reads may observe different points in time.

## Evidence and limits

The [isolated integration file](../../../ecommerce-backend/backend/tests/integration/obligation-review.integration.test.js) includes five structurally consistent fixture kinds and 18 inconsistent pairs. It checks exactly which order references appear, the fixed reason, absence of private fields and unchanged business records across reads. The earlier cases still check recent authentication, grants, shop boundaries, disputed records, a fully matched first page and a proposal approved through the synthetic two-person flow. All four cases in that file passed in the focused run, including the new comparison test. The [run ledger](verification-results.json) records the full rerun separately. No historical data was consulted.

The structural fixtures deliberately have no authoritative financial effect. Agreement does not establish current grants, the authenticity of sealed records, accepted order terms, evidence ownership, the existence of a reversal target or settlement by a carrier. Historical records with missing fields may remain visible until independently reconciled. The [verifier](../../../ecommerce-backend/backend/services/finance/verification.js) remains disabled. The [hold review](01-HOLD-REVIEW.md) lists the external work still required.
