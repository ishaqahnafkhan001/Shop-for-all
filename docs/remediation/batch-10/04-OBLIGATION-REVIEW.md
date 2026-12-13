# Shop recovery and unresolved obligations

**Production BLOCKED. Staging BLOCKED. PL-24 remains BLOCKED.** CO-05 remains CONTAINED. CO-42 and PL-33 remain IN_PROGRESS. No export, disposal, settlement, proof access, delivery, retry or final closure follows from a review.

## Why the earlier views were insufficient

In the [intake review](01-HOLD-REVIEW.md), the recovery view for orders excluded delivered orders and the finance view showed only recorded disputes. A collection proposal can be waiting for its second reviewer on a delivered order without a recorded dispute. The worker list also excludes completed jobs. A completed job can leave unresolved recipient outcomes. Pending billing payments had no dedicated recovery view.

## What the operator can see

Under **Reconciliation → Shop recovery**, choose one shop and one of three new review areas. The existing [role, shop-read and recent-authentication gates](../../../ecommerce-backend/backend/routes/superAdminRoutes.js) still apply. All three areas also require the existing wildcard platform permission. Current grants restrict this to SuperAdmin. The COD view independently requires the existing [finance grant and live identity check](../../../ecommerce-backend/backend/services/finance/authority.js). The navigation label cannot establish a grant. No permission or role changed.

| Review area | Returned reference | Review needed |
| --- | --- | --- |
| COD proposals | Order ID | Check the original finance ledger. A proposal with no approval matching the shop, operation, proposal ID, order, kind and next revision remains listed. A dispute or an unrelated approval cannot suppress it. |
| Pending billing reviews | Payment ID | Resolve pending billing payments through the established review workflow. Viewing a receipt still requires the separate private evidence and audit path. |
| Campaign delivery reviews | Campaign ID | Check preparation, queueing, sending, attention flags, cancellations and reported uncertainty. Reconcile against independently authorized messaging evidence. |

The [controller](../../../ecommerce-backend/backend/controllers/tenantRecoveryController.js) returns an internal reference and a fixed review reason per item. No proposal ID, recipient list, message, provider reference, proof, amount or actor detail is returned per item. The page retains the existing shop summary and private, no-store response. The [admin component](../../../ecommerce-admin/src/pages/superadmin/TenantRecovery.jsx) hides the hold controls on these three read-only pages. Existing pause and release workflows remain unchanged in other views.

## How to interpret a page

- Each page covers up to 25 source records ordered by ID. The query requests one extra row to detect a following page. COD review reads matching approval references for that page in one additional query. Source and approval reads use majority read concern and a three-second query time limit. The page size limits returned rows. MongoDB may examine many more documents to filter and sort. Check query plans and timings on representative staging volumes before qualification.
- Continue when **Next records** appears even if zero items need review on the current page. A fully matched page can precede an open proposal. If data changes, repeat from the first page. Separate reads and pages do not provide a single historical snapshot.
- The COD list checks links only. A linked approval can still have inconsistent actors, amounts or reversal targets. Review these and verify evidence in the [finance ledger](../../../ecommerce-backend/backend/services/finance/facts.js) even when the list is empty. Reference matching cannot prove that cash arrived or establish a cleared balance.
- The [campaign count refresh](../../../ecommerce-backend/backend/services/customerEmailCampaignService.js) skips cancelled campaigns. An uncertain delivery can therefore coexist with a zero count. Review includes every cancellation, including those where no delivery was attempted, and reads no recipient rows. Campaign state may lag recipient changes. Missing historical data, detached records, active legal holds and other obligations need separate review. A failed query or empty result cannot clear a shop.
- Keep the reversible order pause separate from permission to close a tenant. The [owner decisions](../batch-08/15-OWNER-DECISIONS.md) on existing obligations, dispute resolution, export, retention, destruction and recovery remain outstanding.

## Local verification

All three new cases passed in the lead's first isolated integration group, cases 28–30, before the cancellation fixture was expanded. They count once in the regression total even when repeated. Use the aggregate ledger for the final integration and [browser](../../../ecommerce-admin/tests/obligation-review.browser.cjs) results. The local checks cannot establish managed service readiness.

The [synthetic integration cases](../../../ecommerce-backend/backend/tests/integration/obligation-review.integration.test.js) cover restricted roles, recent authentication, the explicit finance grant, shop isolation, pagination over 26 pending payments and a page of 25 linked proposals, retained disputes, mismatched references and suppressed details. They pair a cancelled campaign with a zero count and an uncertain recipient. The checks compare snapshots of shop, order, finance, payment, campaign, recipient and job rows before and after reads. One case uses the existing isolated verifier fixture to exercise the two-person workflow. No real evidence or financial authority is involved.

From the isolated backend directory, use the guarded runner with its approved disposable MongoDB binary.

```sh
node scripts/runIsolatedMongo.cjs obligation-review.integration.test.js return-recovery.integration.test.js
```
