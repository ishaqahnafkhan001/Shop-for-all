# Independent engineering review of Batch 6

**Release decision remains blocked.** A separate engineering reviewer inspected selected source paths on 13 December 2026 in Dhaka. No finding changes state as a result of this review. The [acceptance matrix](12-INDEPENDENT-ACCEPTANCE-MATRIX.md) records the individual decisions.

## Scope and revision

The starting point was `a1ed0bebeab54c53e2f3e5152b76efc4016fc8c4` on the remediation branch. The review included tracked differences and new files in a working tree under active development. The [Batch 5 blockers](../batch-05/13-REMAINING-RELEASE-BLOCKERS.md), [existing order rules](../batch-05/07-EXISTING-ORDER-OBLIGATIONS.md) and sampled original criteria in the [issue register](../10-ISSUE-STATUS.json) informed the review.

I read source and test assertions. I did not execute suites, exercise a browser, contact providers, access a database, run a migration or inspect an operating environment. I changed only this document. The test names below are pointers for reproduction. No result is attested here. The final commit and evidence must be checked together because edits continued during review.

Paths below are relative to `ecommerce-backend/backend/` unless otherwise stated. These abbreviated SHA-256 digests identify sampled working files at the second reading. They use UTF-8 text with CRLF converted to LF. They are separate from Git object IDs and migration checksums.

|File|First 16 hex digits|
|---|---|
|`services/checkout/agreement.js`|c70485ae8a477ace|
|`services/checkout/checkoutExecution.js`|885b4981683e8718|
|`services/billing/orderAccess.js`|d4c60f3ddc58dd2d|
|`services/promotionManagementService.js`|3d907d118aaff801|
|`services/billing/subscriptionReceipts.js`|cabc688eb8db427f|
|`services/orders/salesReportService.js`|be29983ef6271a44|
|`ecommerce-storefront/src/app/[subdomain]/checkout/hooks/useCheckoutCoupon.js` (repository root)|5e69d86aa5377a90|
|`services/finance/corrections.js`|caf735118001f9b4|
|`services/finance/record.js`|da0a53e6d4458b79|
|`services/returns/returnProofService.js`|971d48f62a591e74|
|`controllers/privacyController.js`|040cb918f1963ac7|
|`controllers/tenantRecoveryController.js`|319d1108dc984897|
|`migrations/009-commerce.json`|984250006b38ca09|

## Observations requiring follow-up

1. **PL-01 and CO-21.** The initial checkout admission read a shared plan revision while its transaction wrote only the subscription and shop to detect concurrent eligibility changes. A plan edit could commit on a separate document. The last check of the term deadline also preceded reservation and the transition to committing. I raised both cases. A second reading found the conditional `VendorPlan.salesRevision` increment in `services/billing/orderAccess.js` and the call to `admission.assertCurrent()` in `services/checkout/agreement.js`. The new test in `tests/integration/checkout-agreement.integration.test.js` changes the plan revision with an unchanged payable. Require evidence on the final revision for this race, a term cutoff while recording the attempt, and two distinct shops buying against the same plan. The shared write may increase contention. A check immediately before issuing commit cannot guarantee the server's acknowledgment time.
2. **CO-18.** The first reading of `services/orders/salesReportService.js` (digest prefix `ba8bb913ca66366a`) found that a dangling delivery or refund reference could omit a dated event without setting the incomplete flag. After I raised this, the revised reader checks dated links and marks conflicts incomplete. The added fixture in `tests/integration/finance-reporting.integration.test.js` expects two conflicts and no fallback valuation. Reproduce this result and check the query plans for the broader date joins. Undated events still require independent manifest review using `services/orders/reportReconciliation.js`.
3. **PL-23 and FE-21.** The profile export has requester linkage, owner, recency, revision and audit checks. The completion route accepts a syntactically valid delivery reference from the owner. This is an operator attestation. The route does not establish that the intended recipient received that profile. Require an independently checked delivery record, recipient verification and an approved retention process before accepting fulfillment. Delete requests remain on hold.
4. **CO-07 and CO-21.** The public promotion preview in `controllers/promotionController.js` returns `identityPending`. The storefront hook `ecommerce-storefront/src/app/[subdomain]/checkout/hooks/useCheckoutCoupon.js` initially described success before eligibility was established. After I raised this, the revised copy identifies an estimate pending phone verification. Check the final browser behavior with a coupon disallowed after phone verification, including removal of any provisional discount.

## Sampled control paths

The following checks describe what the code does and where a second reviewer should look. Each cited suite is under `tests/integration/`.

|Original IDs|Source path and observation|Independent reproduction required|
|---|---|---|
|CO-01, CO-07|`validations/promotionValidation.js` rejects unrecognized keys. `services/promotionManagementService.js` scopes edits and targets to the shop and checks the previous usage count. `services/promotionService.js` checks tenant order history against buyer links or the verified contact digest.|`promotion-management.integration.test.js` and `promotion-policy.integration.test.js`. Compare both shops and counters before and after denied edits and concurrent first purchases. Unlinked legacy purchases remain an unresolved history issue.|
|CO-02, CO-04, CO-21|`services/checkout/checkoutIdentity.js` creates a distinct guest and checks signed-in buyer links. `checkoutExecution.js` checks replay before repricing. The accepted payload fingerprint includes the signed quote. `checkoutReconciliation.js` checks the stored receipt against shop, operation, order and owner.|`checkout-identity.integration.test.js`, `checkout-agreement.integration.test.js` and `checkout-reconciliation.integration.test.js`. Trace an ambiguous commit across quote expiry and product removal. Verify exactly one receipt, inventory movement per line, redemption and notification set. After authority expires, require fresh discovery proof.|
|PL-01, PL-04, PL-07, PL-10|`routes/superAdminRoutes.js` and `controllers/superAdminController.js` route both plan mutations through authorized plan handling. `services/billing/paymentVerificationService.js` rechecks payment, invoice and term, then records the receipt in the activation transaction. Rejection in `services/billing/subscriptionService.js` changes review state while retaining term dates.|`platform-plan.integration.test.js` and `subscription-lifecycle.integration.test.js`. Compare both routes, denied writes, stale review, cancellation, renewal and a failed audit. The existing cancellation fulfillment hold remains applicable.|
|CO-05, CO-49|`services/finance/authority.js`, `record.js` and `corrections.js` require current granted actors, a distinct checker, a scoped fact, exact amount and dependency checks. Approval appends an inverse and places a hold on the order. `services/finance/verification.js` still returns false.|`cod-finance.integration.test.js` and `finance-reporting.integration.test.js`. Inspect rejected, disputed and rolled-back operations as well as synthetic approvals. Confirm no inventory or payment mutation from correction. CO-05 stays contained. Live verification and courier qualification remain separate gates.|
|CO-18, PL-32|`services/orders/salesReportService.js` separates bookings, delivery, cash and refund events. `services/billing/subscriptionReceipts.js` groups dated subscription events by payment, bounds the refund sum and withholds net collections for unsupported histories.|`finance-reporting.integration.test.js`. Recalculate fixtures independently in paisa across a Dhaka month boundary. Include partial refunds, missing costs and conflicting invoice references. Check UI and export disclosure of incomplete coverage.|
|CO-15, CO-16, CO-17, EA-12|`services/returns/returnProofService.js` uses the order refund revision and checks claim history before committing proof. `claimLedger.js` reserves pending units and accounts for physical receipts. `financeRefund.js` requires a matching completed refund fact or a clean rejection for closure.|`return-recovery.integration.test.js`, `repeated-variant-return.integration.test.js` and `finance-refund.integration.test.js`. Compare competing submissions, rollback, duplicate evidence, damaged units, stale closure and zero-value obligations. Private storage qualification remains outstanding.|
|PL-23, FE-21, PL-24|`routes/adminRoutes.js` keeps permission checks while removing the premium gate. `controllers/privacyController.js` uses scoped pages and versioned actions. `controllers/tenantRecoveryController.js` exposes bounded review pages and a reversible, revision-checked order hold.|`return-recovery.integration.test.js`. Verify revoked grants, page completeness, cross-shop exclusions and outstanding orders during a hold. Sample every recovery lane to the last cursor. A clean page does not establish a clean tenant. Tenant deletion remains blocked.|

## Follow-up on the final revision

The separate reviewer compared the three changed sample files at `b500277` with their earlier versions. The agreement now expires at the delivery credential boundary, replacement terms require review and a committed operation still recovers before repricing. Coupon responses are guarded against stale inputs. That review identified an estimate that could remain visible after a rejected final submission even though the server correctly rejected the order.

A further source-only review covered the complete `b500277..060666f` change. The checkout page and hook now drop the old estimate and success notice and invalidate any pending preview, keeping the typed code. The recovery state still handles uncertain acknowledgements. The new guest regression checks the restoration of BDT 80 delivery, retained cart and code, and one submission. The reviewer saw no remaining blocker in this specific change. It is a mock-based regression. Independently exercise the same rejection in authenticated checkout and a real browser. Neither follow-up included test execution or release approval. Initial and final source digests are in the [ledger](verification-results.json).

## Handoff to independent operators

* Record the final source revision, changed files since these samples, test fixture versions and independent expected results. Include failed and retried runs. Recheck every changed control on that revision.
* Have the database operator validate the original eight migration receipts, the additive `009-commerce` definitions for orders, financial facts and finance entries, restricted roles, query plans, backup and restore on an authorized disposable replica. Use read-only reconciliation for historical review. This review authorizes no repair or rollout.
* Have identity and privacy reviewers inspect current grants, revocation, tenant scoping, private evidence custody and delivery attestations. Have finance independently reconcile corrections and partial refunds and document the external evidence requirement. Preserve the disabled production verifier.
* Have operations observe restart and recovery under a supervisor, including uncertain checkout and shipment outcomes, failed plan work and unresolved spend. Preserve unresolved cases for authorized review. The [remaining release blockers](14-REMAINING-RELEASE-BLOCKERS.md) and [release gates](../08-RELEASE-GATES.md) still apply.
