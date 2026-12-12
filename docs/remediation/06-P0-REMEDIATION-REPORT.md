# P0 remediation report

**Hold release.** Two fixes await formal review and one payment containment remains in place. All three received a second agent's source review and isolated regression tests. No human sign-off, production read, repair, deployment or external provider test occurred. The [ledger](10-ISSUE-STATUS.json) lists modified files, and [execution evidence](verification-results.json) preserves the test names.

## CO-01 · Promotion ownership · FIXED_PENDING_REVIEW

The previous handler scoped the initial lookup, then trusted a wider set of update fields. Both promotion writes now pass through `promotionManagementService` and strict top-level and nested Zod schemas. Owner always comes from tenant context. The API accepts merchant terms, dates, selection, limits and activation. It rejects metadata, owner, usage, plan state, unsupported keys and payloads from which operator keys were removed. Selection is replaced as a unit. It must refer only to current-shop products, collections or registered or in-use category names. A cross-shop document is inaccessible.

The Mongoose owner is immutable. Full-document validation checks dates, percentages, quantities, positive discounts and usage bounds after a patch. The admin form submits only editable fields. A save checks the original shop, usage count, update timestamp and version. A used coupon cannot be renamed. Concurrent redemption forces refresh. Deletion remains scoped. Review of both coupon counters found shop and code conditions in `publicController` and `orderPricingService`. Billing reconciliation keeps its shop-qualified plan transitions. Checkout pricing algorithms are unchanged.

Backend tests 204–208 and 249 and Mongo cases 93–96 passed, including forged fields, cross-shop references, legitimate independent codes, activation, redemption contention and delete/recreate. Reusing a deleted code still resets the aggregate coupon count while historical customer uses remain keyed by shop and code. Decide that policy before changing it. Legacy invalid terms and deleted selections may block even a pause-only edit. Reference checks do not lock target deletion. Reconcile orphaned promotions before launch. CO-07 through CO-09 and CO-28 keep independent acceptance criteria.

### Adjacent mass assignment review

| Location under backend at intake | Observation |
|---|---|
| `services/sales/scheduledSaleService.js` 65–119, 208–236 | Projection and server tenant survive payload merging. Scope normalization still needs CO-23. |
| `controllers/collectionController.js` 95–113, 393–397, 444–466 | Assignment receives a bounded payload with product ownership checks. |
| `controllers/bannerController.js` 123–142, 179–195 and `categoryController.js` 198–211, 249–271 | Both select named fields. Check independent media and rename policies separately. |
| `controllers/basicStoreSettingsController.js` 96–140 | Attribute selection limits assignment. Revision and stale-editor risks remain. |
| `services/billing/subscriptionReconciliationService.js` 340–371 | Internal shop-qualified plan changes remain distinct from merchant-editable state. |

No equivalent unfiltered promotion owner transfer was established in these neighbors. This review does not certify every authorization or projection.

## PL-10 · Shared plan mutation · FIXED_PENDING_REVIEW

`ShopDetail.jsx` uses the dedicated route. The generic governance controller delegates a plan payload to the same protected export. The mutation gate checks the current platform role, linked account and user, explicit signed authentication timestamp, billing capability and recent authentication before a shop lookup, subscription initialization or write. The outer governance permission is retained. No route grants new shop-management rights. A fresh token issue time alone is insufficient. Invalid, stale, future or missing proof is denied. Authentication middleware continues to resolve live account and user state and reject revoked sessions.

| Platform role | Dedicated PATCH shop plan | Generic PATCH shop with plan |
|---|---|---|
| SuperAdmin | Allow | Allow |
| BillingAdmin | Allow | Deny |
| PlatformOps | Deny | Deny |
| ComplianceReviewer | Deny | Deny |
| TrustModerator | Deny | Deny |
| SecurityAuditor | Deny | Deny |
| SupportAgent | Deny | Deny |
| SupportLead | Deny | Deny |
| TechnicalSupport | Deny | Deny |

Every allow still requires a valid plan, recent proof and reason. Both paths reject mixed plan and status or feature commands. Null plans cannot fall through to status changes. Confirmed writes retain the transactional `shop.plan_changed` audit intent with actor, reason and transition, followed by materialization and subscription events. Route-level authorization denials emit `shop.plan_change_denied` with actor ID, validated target ID and status only. They create no database audit event. A rejection before the router, including CSRF, remains with request logging.

Backend 154 and Mongo 69 passed. The latter exercises the complete matrix across both routes, checks every populated fixture collection before and after each denial, checks the denial log and verifies entitlement increments and one audit per success. Missing proof, a legacy token, mismatched link, revoked session, malformed plan and mixed action are covered. Re-login may be required for older staff sessions. An authorized change may still initialize a missing subscription outside the audit transaction. Subscription lifecycle and independent role administration need separate review.

## CO-05 · COD-only customer orders · CONTAINED

The confirmed release policy is cash on delivery only. Both adapters reject unsupported methods before they can create an order. Guest omission keeps the legacy COD default. Both guest aliases must agree with COD. The authenticated schema requires COD. The model stamps a nonnegative safe integer `payment.codLiabilityPaisa` when a new order is validated. It checks price times quantity, subtotal, discount, shipping, tax, total and evidence for fully discounted goods. Existing line-price conventions remain. Inputs outside exact supported precision are rejected. Historical orders acquire no synthetic payment data on a read or save.

| Boundary | Condition now enforced |
|---|---|
| Merchant progression | No unverified non-COD or inconsistent payment state may progress. Prevent regressions from shipped and terminal states. Cancellation cannot itself issue a refund. |
| Pathao, REDX and retries | Derive the outstanding amount server-side. A supplied amount must match exactly. A zero balance requires a reconciled zero quote or matching full collection. The Pathao form no longer writes an amount. REDX declared value is separate. |
| Worker | Re-read shop-qualified order, eligibility, shipped status, provider reference and amount before submission. Pathao repeats checks after authentication. A deterministic hold cancels dispatch. A late response retains tracking without reversing cancellation. |
| Delivery | A delivery fact remains separate from payment. A COD order can be delivered with verified liability still pending. Delivery alone never establishes cash collection. |
| Collection and refund | Require full, matching private evidence with amount, reference and verification time plus Paid state. Check delivery facts, prior immutable refund facts and completed legacy records once per return. Enforce remaining component, quantity and collection caps. Serialize on the order in the transaction. Only a fully refunded balance becomes Refunded. |
| Responses | Settlement evidence is hidden by default and explicitly stripped on customer serialization. Public checkout, replay and history omit the new liability. Merchant details may show liability. Existing raw courier payloads and error fields still need CO-04 projection work. |

Backend 72–77 and Mongo 55–62 passed. Tests include synthetic historical holds, both aliases, legitimate COD, stale job input, response loss boundaries, private evidence and excess refunds. Existing checkout, delivery and financial fixtures were extended with explicit synthetic payment facts. They assert actual ledger behavior under the new precondition.

**Operational impact.** There is no production collection writer in this batch. A new order cannot become refund-eligible merely through a status change. Historical COD missing the stamped liability and all unsupported payment records need approved reconciliation. Merchant actions and pre-existing queue indicators can remain held. A check immediately before a call cannot prevent competing submissions. Provider timeouts, uncertain automatic retries, simultaneous cancellation, legacy fulfillment displays and delivery-based reporting remain release blockers. Do not turn on live shipping until the dispatch claim and provider reconciliation policy are implemented.

## Recovery without reintroducing the defects

Keep privileged writes, coupon edits and dispatch closed if a regression requires rollback. Stop worker consumption, preserve attempts and identify accepted shipments before retry. Use the checkpoint to review the code delta or restore a separate test checkout. Do not restore an older worker or API behind active traffic. Review compatibility with newly recorded liability fields, then deploy a reviewed forward correction only after the release owner approves. No rollback, data migration or production action was run.
