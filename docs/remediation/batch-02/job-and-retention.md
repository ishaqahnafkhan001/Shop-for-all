# Batch 2A · Job idempotency and retention

All paths are relative to `ecommerce-backend/backend`. This inventory describes the Batch 2A checkpoint. The subsequent checkout and notification changes have their own evidence.

## PL-20 and Job index 86

At intake, `models/Job.js` declared both a plain and a partial unique index on the same key. The non-transactional producer returned an unresolved insert promise from its try block. Its duplicate lookup used only the business key, while the scheduled-product producer duplicated that unscoped lookup.

The single named unique constraint `job_scope_idempotency_v2` uses ascending fields in order `shop_id, queue, name, idempotencyKey`. The partial predicate selects string keys greater than the empty string. MongoDB indexes a missing or null owner in the same platform namespace. Different shops, queues and operations can reuse the same business key. The producer validates IDs and scalar inputs, trims identifiers, rejects whitespace-only keys and leaves unkeyed jobs unkeyed. A tenant job must supply its authoritative shop ID.

`services/jobQueueService.js` awaits insertion and recovers an asynchronously rejected duplicate only for the same complete scope. A legacy global collision with no matching scoped row propagates the failure. An in-transaction duplicate lookup runs before insert. A racing duplicate aborts that transaction and propagates to its owner. There is no read from an aborted transaction. Reuse returns the existing job without requeueing it, clearing its outcome or exposing hidden payload and lock fields.

### Producers and consumers

`workers/index.js` registers 11 queue handlers. All producers use `services/jobQueueService.js`, including the default sender passed to the order receipt helper.

| Queue | Producer and business key | Worker consumer |
|---|---|---|
| notifications | `services/shopEventNotificationService.js` 112, 136. New order or customer ID | Same file, `processShopEventJob`. Existing direct notification fallback still needs outbox review. |
| billing-notifications | `services/billing/billingNotificationService.js` 12. Payment, event and vendor/platform/email channel. All include the shop. | Same file, `processBillingNotificationJob` |
| transactional-email | `services/orders/orderEmailService.js` 102–112. Placed-order receipt by order ID | Same file, `processOrderReceiptJob` |
| courier | `controllers/orderController.js` 115–158 creates unkeyed Pathao jobs. `controllers/courierController.js` 259–353 keys REDX by order ID. Explicit retry queries include shop, queue and name. | `services/courierJobService.js` and `services/pathaoSyncJobService.js`. No claim of exclusive dispatch or automatic recovery after uncertain delivery. |
| badges | `controllers/badgeController.js` 67, 548. Application ID and explicit rerun timestamp | `services/badges/badgeAnalysisService.js` processes analysis and records failures. |
| customer-email | `services/customerEmailCampaignService.js` 107, 321–348. Campaign ID and operation type. Stale recovery reads the exact four-field scope. | Same file, `processCustomerEmailCampaignJob`. Recipient provider keys stay independent. |
| marketing-consent | `services/marketing/marketingPreferenceService.js` 92. Shop, order and customer IDs | `services/marketing/marketingConsentJobService.js` |
| scheduled-products | `services/products/scheduledProductService.js` 50–67. Product ID and scheduled time. The common queue helper owns the transaction lookup. | Same file, `processScheduledProductJob`. The overdue scan uses product records directly. |
| inventory-alerts | `services/inventoryLowStockAlertService.js` 160–182. Shop, product, variant and threshold-crossing reference | Same file, `processLowStockAlertJob`. A repeated fallback reference remains a CO-34 risk. |
| registration | `services/registrationNotificationService.js` 211, 219. Shop and channel for owner welcomes, shop for the platform alert | Same file, `processRegistrationNotificationJob`. Existing unsplit welcome jobs remain held for channel review. |
| support | `services/support/supportNotificationService.js` 17, 39, 67. Vendor ticket events include shop. Staff assignments and `controllers/supportController.js` 793 invitations use the platform namespace. | `services/support/supportNotificationService.js`, `processSupportJob` |

Other consumers include the lease and outcome methods in `services/jobQueueService.js`, entitlement checks in `services/workers/jobEntitlementService.js`, shop-specific cancellations in `services/billing/subscriptionReconciliationService.js`, platform monitoring and explicit retry, cancellation and lock release in `controllers/superAdminOperationsController.js`, and aggregate counts in `controllers/superAdminController.js`. No stored business key, queue name or job status was rewritten. No historical queue was replayed.

**Additional review item.** The badge worker and status resolver at `services/badges/badgeAnalysisService.js` 108–111, 195–203 and 215–218 trust stored application/job IDs without additionally comparing shop ownership. No external path to a mismatched reference was established. Test legacy mismatches before relying on these pointers. This remains separate from duplicate lookup protection.

### Migration constraints

Inventory legacy key types, owners, untrimmed labels, missing operation names and duplicates grouped by all four fields. Hold ambiguous legacy records. Validate the new unique index before considering a separately approved retirement of an older global index. An installed global unique index may continue rejecting otherwise legitimate cross-shop use. No caller should respond by resending a prior external effect. Existing unkeyed jobs receive no new deduplication guarantee.

## Retention and authorization

Each schema now declares only one ascending `expiresAt` index. Retention is independent of token authorization. Before any real TTL change, count eligible documents at the agreed snapshot time, including previously retained audit history and any legal holds. Review malformed dates and unexpected arrays separately. Do not infer zero exposure from a successful fresh-database initialization.

| Collection model | TTL in seconds | Immediately eligible on activation | Access rule |
|---|---:|---|---|
| AnalyticsEvent | 0 | Stored expiry at or before snapshot time | The default continues to add 180 calendar days. There is no token authorization role. |
| SupportStaffInvitation | 2,592,000 | Expiry at least 30 days in the past | Both lookup and acceptance in `controllers/supportController.js` require a pending, unconsumed invitation with expiry strictly in the future. Retention grants no additional access. |
| UpgradeIntent | 0 | Stored expiry at or before snapshot time | `services/billing/beginnerConversionService.js` resolves by shop, token digest, allowed status and future expiry. The current issuance window is 30 minutes. |

## Executed evidence

Node 22.23.5 and the owned MongoDB 7.0.14 runner executed the four new `job-retention.integration.test.js` cases and five existing `registration-welcome.integration.test.js` cases. After the initial five passed individually, the combined run exposed an IX lock timeout on the first Shop insert while indexes were still building. The fixture now awaits all transaction target model initializations before starting. Three subsequent runs passed 9/9 each with zero skips. No existing assertion was removed.

The new cases inspect `listIndexes`, race 20 enqueues across five scopes, reject duplicate inserts, retain an unkeyed pair, preserve a legacy dead job and completed tenant job, and simulate an incompatible global key rejection. The expiry case advances only the application clock to the exact deadline and verifies that authorization fails while both records exist. Physical deletion timing and historical expiry counts have not been measured.

Billing, product editor and COD integration suites passed 23/23 in a separate run. The registration unit fixture initially timed out because its insert mock had no matching pre-read mock. It now verifies all three scoped lookups use the transaction session. The isolated registration unit file passed 10/10 with all original assertions retained.

```powershell
node scripts/runIsolatedMongo.cjs job-retention.integration.test.js registration-welcome.integration.test.js
node scripts/runIsolatedMongo.cjs billing-hardening.integration.test.js product-editor.integration.test.js cod-containment.integration.test.js
node --require ../../scripts/verification/local-only.cjs --test tests/registration-notifications.test.js
```
