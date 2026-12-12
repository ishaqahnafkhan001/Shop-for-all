# Audit validation · 12 December 2026

**Hold release.** Of 153 findings, 138 have a validated implementation defect or missing control, 15 require runtime or operational evidence, none are disproven and none were obsolete at intake. This is a baseline classification. Current implementation state is tracked separately.

The initial branch was `ai-sug` at `4eec48a82ef038025ca55a5ab229d752d954af39`. Only the 35 audit files were untracked. Branch `codex/production-remediation` preserves them at `bd9f52e6a71b29fd2e37e40835edf637fa7ec84f`. The application diff to that checkpoint is empty. All 35 reports, inventories, supporting reviews and machine-readable files were included in the review. The audit tree has no working changes.

## Evidence and limits

The review followed the original entry points through handlers, service calls, model declarations, worker dispatch, UI consumers and test assertions. It compared the claims against the source at intake, including cases where a guard exists on only one path. The source index checks all 725 file and line references against 227 distinct Git blobs. Every range exists. File presence alone establishes neither reachability nor impact.

The [ledger](10-ISSUE-STATUS.json) retains every ID and the evidence for each decision. Its source hashes cover the indicated one-based inclusive lines in the audited blob, joined with LF and no added newline. Use `git show <blob>` to inspect the preserved source. Route candidates come from the [353-entry inventory](../audit/endpoints.json) and include adjacent reads or controls. Follow the narrower source ranges for the finding. Some work is triggered by timers, rendering, migrations or queues with no HTTP route.

Validation covers source behavior or a missing invariant. For instance, two order paths can choose unsupported methods and both payload builders derived a zero default. That says nothing about historical deliveries or money received. A missing conditional write validates the race window, without estimating how often it occurs. The runtime subset depends on deployment, persisted state, timing, browser or provider behavior. Its validation status is BLOCKED and its classification names the reason. No inferred production incident counts.

## Evidence still needed

| ID | Discriminating check |
|---|---|
| CO-33 | Verify recipient fallback with a synthetic no-admin tenant and production-equivalent mail routing in a sink. |
| EA-11 | Verify private provider delivery settings and unsigned access using disposable media on an approved test account. |
| EA-24 | Measure inconsistent membership versus legacy shop links on an approved read-only copy. Reproduce disagreements with seeded records. |
| EA-25 | Check whether any valid pre-account tokens remain and exercise revocation for each legacy role under a controlled key. |
| EA-30 | Inventory actual encryption-key versions without revealing key material and rehearse rotation on synthetic credentials. |
| EA-33 | Inspect effective build-time and server destinations from approved configuration exports without contacting endpoints. |
| EA-35 | Compare actual process definitions, restart policy, scheduler and worker heartbeat on an authorized deployment inventory. |
| EA-36 | Identify reservation writers and test the reserved balance against a live replica fixture with released and expired reservations. |
| EA-38 | Delay and reorder idle checks around a new login in two browser sessions. |
| FE-07 | Hydrate a previously dismissed popup in a browser with matching stored state and inspect recoverable errors. |
| FE-14 | Reorder pickup lookups in an isolated browser and verify the selected city, zone and subsequent submission. |
| FE-24 | Force storage failures around accepted checkout and check visible feedback, reload and cart state. |
| FE-25 | Delay the save response while editing a second value and compare browser and reloaded state. |
| PL-24 | Verify whether an external tenant closure process exists, including backup, retention and asset handling. |
| PL-31 | Time the provider poll and ordinary claim latency with slow fake providers and a backlog. |

## Findings at intake

The ten workstream keys and shared corrective actions are in [root causes](01-ROOT-CAUSE-ANALYSIS.md). Original severity totals are 3 P0, 84 P1, 61 P2 and 5 P3. The 108 original gate flags remain attached to the ledger.

| ID | Severity | Group | Classification | Checked behavior | Primary source at intake |
|---|---|---|---|---|---|
| CO-01 | P0 | T | Validated | A promotion edit can transfer ownership across shops | `ecommerce-backend/backend/routes/promotionRoutes.js:37-45` |
| CO-02 | P1 | A | Validated | Guest checkout links orders to an account by unverified email | `ecommerce-backend/backend/controllers/publicController.js:381-385` |
| CO-03 | P1 | A | Validated | The guest phone proof can differ from the delivery contact | `ecommerce-backend/backend/controllers/publicController.js:336-378` |
| CO-04 | P1 | C | Validated | Order replay lacks payload binding and returns internal order fields | `ecommerce-backend/backend/controllers/publicController.js:387-418` |
| CO-05 | P0 | M | Validated | Non-COD orders can reach a zero-collection shipment without settlement | `ecommerce-backend/backend/validations/orderValidation.js:44-51` |
| CO-06 | P1 | C | Validated | Unconfigured stores price shipping from a legacy zone | `ecommerce-backend/backend/services/orders/shippingRateService.js:52-62` |
| CO-07 | P1 | C | Validated | First-order eligibility checks the coupon’s history only | `ecommerce-backend/backend/services/promotionService.js:116-120` |
| CO-08 | P1 | C | Validated | Buy X Get Y treats zero percent as free and accepts unmet offers | `ecommerce-backend/backend/models/Promotion.js:91-96` |
| CO-09 | P1 | C | Validated | Percentage validation differs across first-order, create and edit paths | `ecommerce-backend/backend/models/Promotion.js:200-225` |
| CO-10 | P1 | L | Validated | Shipped orders can regress to Pending and regain cancellation eligibility | `ecommerce-backend/backend/controllers/orderController.js:622-637` |
| CO-11 | P1 | L | Validated | Vendors have no mounted cancellation route for failed orders | `ecommerce-backend/backend/routes/adminRoutes.js:1025-1076` |
| CO-12 | P1 | L | Validated | Deleting a product can block cancellation of a pending order | `ecommerce-backend/backend/controllers/productController.js:1076-1090` |
| CO-13 | P1 | L | Validated | Courier workers do not coordinate dispatch with cancellation | `ecommerce-backend/backend/controllers/courierController.js:231-247` |
| CO-14 | P1 | W | Validated | Courier submission has no durable single-shipment guarantee | `ecommerce-backend/backend/controllers/orderController.js:153-170` |
| CO-15 | P1 | L | Validated | Duplicate checkout lines can make valid returns impossible | `ecommerce-backend/backend/validations/orderValidation.js:64-72` |
| CO-16 | P2 | L | Validated | Return creation does not reserve eligibility atomically | `ecommerce-backend/backend/controllers/publicController.js:1267-1301` |
| CO-17 | P1 | L | Validated | Return closure can strand a pending refund | `ecommerce-backend/backend/controllers/returnController.js:23-30` |
| CO-18 | P1 | M | Validated | Inventory revenue and bestseller endpoints disagree with the ledger | `ecommerce-backend/backend/routes/inventory.js:30-35` |
| CO-19 | P1 | S | Validated | Inventory routes omit the paid analytics feature checks | `ecommerce-backend/backend/config/subscriptionPlans.js:59-70` |
| CO-20 | P1 | M | Validated | Two-decimal catalog prices are rounded to whole taka per unit | `ecommerce-backend/backend/services/products/bulkProductUpdates.js:40-41` |
| CO-21 | P1 | C | Validated | Checkout can commit a price the buyer never reviewed | `ecommerce-backend/backend/services/checkout/checkoutOtpService.js:20-40` |
| CO-22 | P1 | C | Validated | Competing scheduled sales are chosen at different price levels | `ecommerce-backend/backend/services/sales/scheduledSaleService.js:354-370` |
| CO-23 | P1 | C | Validated | Malformed scheduled-sale scope expands to all products | `ecommerce-backend/backend/services/sales/scheduledSaleService.js:72-91` |
| CO-24 | P1 | L | Validated | Published products hidden by bulk controls can reappear on stock restoration | `ecommerce-backend/backend/controllers/productController.js:1246-1253` |
| CO-25 | P1 | L | Validated | Bulk price updates skip the catalog cost floor and simple-variant migration | `ecommerce-backend/backend/services/products/bulkProductUpdates.js:15-21` |
| CO-26 | P1 | T | Validated | CSV import skips managed-image ownership validation | `ecommerce-backend/backend/controllers/productController.js:1374-1395` |
| CO-27 | P2 | L | Validated | CSV import can report success with missing stock history or ignored edits | `ecommerce-backend/backend/controllers/productController.js:680-695` |
| CO-28 | P2 | C | Validated | Category rename disconnects category-scoped coupons | `ecommerce-backend/backend/controllers/categoryController.js:319-353` |
| CO-29 | P2 | T | Validated | Product cards expose internal media state and disagree on restricted images | `ecommerce-backend/backend/services/publicProductSerializer.js:13-25` |
| CO-30 | P2 | C | Validated | Stock and discount filters disagree between bootstrap, lists and collections | `ecommerce-backend/backend/controllers/storeController.js:221-250` |
| CO-31 | P1 | A | Validated | Customers can be unsuspended by a retried suspension | `ecommerce-backend/backend/routes/adminRoutes.js:1092-1098` |
| CO-32 | P1 | T | Validated | Notification recipients can see data outside their business permissions | `ecommerce-backend/backend/services/shopEventNotificationService.js:29-43` |
| CO-33 | P2 | W | Runtime needed | Low-stock messages can fall back to a platform mailbox | `ecommerce-backend/backend/services/vendorNotificationEmailService.js:5-15` |
| CO-34 | P2 | W | Validated | Repeated manual low-stock crossings can lose later notifications | `ecommerce-backend/backend/controllers/inventory.js:60-61` |
| CO-35 | P2 | W | Validated | The overdue publication sweep can starve later stores | `ecommerce-backend/backend/services/products/scheduledProductService.js:96-113` |
| CO-36 | P2 | A | Validated | Staff reviews and hidden reviews can influence badge eligibility | `ecommerce-backend/backend/routes/storefrontRoutes.js:179-184` |
| CO-37 | P2 | M | Validated | Reporting work grows with full history and repeats legacy lookups | `ecommerce-backend/backend/services/orders/orderAnalyticsService.js:92-100` |
| CO-38 | P2 | C | Validated | Storefront filtering loads entire catalogs before slicing a page | `ecommerce-backend/backend/controllers/productController.js:452-486` |
| CO-39 | P1 | C | Validated | Checkout has unbounded serial work and parallel reads on one transaction | `ecommerce-backend/backend/validations/orderValidation.js:64-72` |
| CO-40 | P2 | F | Validated | Stock-changing orders do not invalidate storefront bootstrap snapshots | `ecommerce-backend/backend/controllers/storeController.js:33` |
| CO-41 | P1 | W | Validated | New-order vendor notices can be lost between commit and enqueue | `ecommerce-backend/backend/controllers/orderController.js:431-440` |
| CO-42 | P1 | W | Validated | Retrying campaign creation can send an entire campaign twice | `ecommerce-backend/backend/controllers/emailController.js:172-198` |
| CO-43 | P1 | T | Validated | Inventory reports include customer contacts outside the customer module | `ecommerce-backend/backend/controllers/orderController.js:350-362` |
| CO-44 | P1 | C | Validated | Transaction conflicts are reported as exhausted stock | `ecommerce-backend/backend/services/inventoryStockService.js:12-20` |
| CO-45 | P2 | M | Validated | The order schema computes an expected total without enforcing it | `ecommerce-backend/backend/models/Order.js:509-533` |
| CO-46 | P2 | C | Validated | The product API accepts tax and quantity policies that checkout ignores | `ecommerce-backend/backend/validations/productValidation.js:54-73` |
| CO-47 | P2 | M | Validated | Dashboard and inventory reports disagree on day and low-stock boundaries | `ecommerce-backend/backend/controllers/inventory.js:100-110` |
| CO-48 | P2 | V | Validated | Campaign and customer requests materialize full tenant populations | `ecommerce-backend/backend/controllers/userController.js:82-114` |
| CO-49 | P1 | M | Validated | Financial facts have no correction event for mistaken delivery | `ecommerce-backend/backend/models/FinancialFact.js:2-20` |
| EA-01 | P1 | T | Validated | Customer sessions include private merchant plan and usage details | `ecommerce-backend/backend/controllers/authController.js:127-158` |
| EA-02 | P1 | A | Validated | Password changes leave issued sessions valid | `ecommerce-backend/backend/controllers/authController.js:71-82` |
| EA-03 | P1 | A | Validated | Password reset consumption is separate from credential writes | `ecommerce-backend/backend/services/passwordResetService.js:539-571` |
| EA-04 | P1 | A | Validated | Registration rolls back failed OTP counters | `ecommerce-backend/backend/controllers/authController.js:399-425` |
| EA-05 | P1 | A | Validated | Staff provisioning couples owners to a global account password | `ecommerce-backend/backend/controllers/userController.js:155-198` |
| EA-06 | P2 | A | Validated | Users with several merchant roles cannot select a shop on admin login | `ecommerce-backend/backend/controllers/authController.js:852-863` |
| EA-07 | P2 | A | Validated | Most platform roles lack self-service password recovery | `ecommerce-backend/backend/services/passwordResetService.js:83-84` |
| EA-08 | P1 | V | Validated | Request logs preserve invitation and confirmation URLs | `ecommerce-backend/backend/middlewares/requestContext.js:10-25` |
| EA-09 | P1 | A | Validated | Development origins remain allowed with production credentials | `ecommerce-backend/backend/app.js:52-56` |
| EA-10 | P1 | T | Validated | Document expiry metadata does not change the signed media URL | `ecommerce-backend/backend/config/cloudinary.js:479-495` |
| EA-11 | P1 | T | Runtime needed | Support attachments and return evidence lack explicit private delivery | `ecommerce-backend/backend/config/cloudinary.js:12-26` |
| EA-12 | P1 | T | Validated | Return media is persisted before order access and eligibility checks | `ecommerce-backend/backend/routes/storefrontRoutes.js:257-263` |
| EA-13 | P1 | D | Validated | Domain and plan uniqueness declarations are invalid for MongoDB | `ecommerce-backend/backend/models/Shop.js:796-800` |
| EA-14 | P1 | D | Validated | Startup drops an existing email constraint before installing its replacement | `ecommerce-backend/backend/config/db.js:6-23` |
| EA-15 | P1 | V | Validated | Health returns success even with the database disconnected | `ecommerce-backend/backend/app.js:147-157` |
| EA-16 | P1 | S | Validated | Stock mutation lacks the subscription check during billing recovery | `ecommerce-backend/backend/middlewares/auth.js:61-68` |
| EA-17 | P1 | F | Validated | Publishing can erase another editor's newer saved draft | `ecommerce-backend/backend/services/storeBuilder/storeBuilderService.js:261-265` |
| EA-18 | P2 | V | Validated | Growth conversion counts cart lines as orders | `ecommerce-storefront/src/app/[subdomain]/checkout/page.jsx:333-352` |
| EA-19 | P2 | V | Validated | Anonymous telemetry accepts unverified business and identity references | `ecommerce-backend/backend/controllers/analyticsEventController.js:20-34` |
| EA-20 | P1 | A | Validated | Phone verification can leave three identity records inconsistent | `ecommerce-backend/backend/controllers/vendorVerificationController.js:288-296` |
| EA-21 | P2 | V | Validated | Customer order history lacks pagination | `ecommerce-backend/backend/services/orders/orderQueryService.js:12-24` |
| EA-22 | P2 | L | Validated | Purchase-order module is not mounted | `ecommerce-backend/backend/routes/purchaseOrderRoutes.js:14-19` |
| EA-23 | P1 | A | Validated | Support invitation acceptance is not atomic | `ecommerce-backend/backend/controllers/supportController.js:846-895` |
| EA-24 | P1 | T | Runtime needed | Session binding assumes legacy and membership shop records agree | `ecommerce-backend/backend/middlewares/auth.js:24-57` |
| EA-25 | P1 | A | Runtime needed | Legacy session format has incomplete revocation coverage | `ecommerce-backend/backend/middlewares/auth.js:91-127` |
| EA-26 | P2 | V | Validated | Malformed request errors inherit a generic 500 and raw messages | `ecommerce-backend/backend/app.js:107-115` |
| EA-27 | P1 | V | Validated | Upload buffering multiplies memory across storefront proxy and API | `ecommerce-storefront/src/app/api/[...path]/route.js:108-119` |
| EA-28 | P2 | V | Validated | Public traffic shares local rate counters and marketing is counted twice | `ecommerce-backend/backend/app.js:58-84` |
| EA-29 | P2 | A | Validated | Cached CSRF tokens cause a failed write after expiry or rotation | `ecommerce-backend/backend/middlewares/csrf.js:16-31` |
| EA-30 | P2 | W | Runtime needed | Courier data encryption can depend on the login signing key | `ecommerce-backend/backend/utils/secretCrypto.js:5-14` |
| EA-31 | P1 | V | Validated | Release workflow omits the database, admin regression and browser gates | `.github/workflows/ci.yml:25-41` |
| EA-32 | P3 | V | Validated | The admin activity test disagrees with processing copy | `ecommerce-admin/tests/product-activity.test.mjs:19-22` |
| EA-33 | P2 | V | Runtime needed | Production configuration has different fallback destinations across clients | `ecommerce-storefront/src/lib/storefrontServer.js:3-9` |
| EA-34 | P3 | F | Validated | Nested cart providers create a redundant storage namespace | `ecommerce-storefront/src/app/layout.jsx:35-40` |
| EA-35 | P2 | V | Runtime needed | Repository deployment settings may leave the worker unsupervised | `ecommerce-backend/backend/Dockerfile:23-27` |
| EA-36 | P2 | L | Runtime needed | Stock decrement and manual adjustments disagree on reservations | `ecommerce-backend/backend/services/inventoryStockService.js:51-93` |
| EA-37 | P2 | A | Validated | The storefront forwards a broader API surface than the shopper needs | `ecommerce-storefront/src/app/api/[...path]/route.js:35-65` |
| EA-38 | P2 | A | Runtime needed | Late session checks can replace a more recent sign-in | `ecommerce-storefront/src/context/AuthContext.js:36-51` |
| FE-01 | P1 | C | Validated | Quick Add can put an unchosen variant in an order | `ecommerce-backend/backend/services/publicProductSerializer.js:13-42` |
| FE-02 | P1 | C | Validated | Applied coupon and displayed total outlive the inputs that earned them | `ecommerce-storefront/src/app/[subdomain]/checkout/hooks/useCheckoutCoupon.js:29-80` |
| FE-03 | P1 | C | Validated | Checkout treats missing product checks as current cart data | `ecommerce-storefront/src/app/[subdomain]/checkout/hooks/useCheckoutCartProducts.js:10-38` |
| FE-04 | P2 | F | Validated | Header search reports false negatives outside the first 12 products | `ecommerce-storefront/src/components/storefront/Navbar.jsx:31-45` |
| FE-05 | P2 | F | Validated | Renamed category links fall through to the missing-page branch | `ecommerce-storefront/src/app/[subdomain]/categories/[slug]/page.jsx:142-156` |
| FE-06 | P2 | F | Validated | Catalog load errors can appear as missing pages or an unavailable shop | `ecommerce-storefront/src/app/[subdomain]/categories/[slug]/page.jsx:91-101` |
| FE-07 | P2 | F | Runtime needed | Dismissed sale popups can produce different server and client markup | `ecommerce-storefront/src/app/[subdomain]/StorefrontHomeClient.jsx:279-307` |
| FE-08 | P2 | F | Validated | Phone verification and search accessibility depend on visual theme | `packages/storefront-renderer/presentation/CheckoutSections.jsx:555-585` |
| FE-09 | P2 | F | Validated | Newly published revisions have unusable history actions until reloaded | `ecommerce-admin/src/pages/dashboard/StoreBuilder/StoreBuilderPage.jsx:1471-1477` |
| FE-10 | P2 | F | Validated | Discarded or restored local drafts can reappear in the recovery prompt | `ecommerce-admin/src/pages/dashboard/StoreBuilder/hooks/useAutosaveRecovery.js:15-20` |
| FE-11 | P2 | F | Validated | Preview omits live promotional banners and sale overlays | `ecommerce-admin/src/pages/dashboard/StoreBuilder/StorefrontPreview.jsx:96-130` |
| FE-12 | P1 | L | Validated | Failed status changes can leave an optimistic terminal order in the list | `ecommerce-admin/src/pages/dashboard/orders/OrderList.jsx:46-76` |
| FE-13 | P2 | L | Validated | Return deletion reports success when no return changed | `ecommerce-admin/src/pages/dashboard/Returns.jsx:150-158` |
| FE-14 | P2 | F | Runtime needed | City and zone changes can display out-of-date pickup options | `ecommerce-admin/src/pages/dashboard/ShippingSettings/ShippingSettings.jsx:157-178` |
| FE-15 | P2 | F | Validated | SEO conflict recovery acknowledges a refresh that failed | `ecommerce-admin/src/pages/dashboard/Seo/hooks/useHomepageSeo.js:111-137` |
| FE-16 | P2 | F | Validated | SEO topics editor strips spaces and commas as they are typed | `ecommerce-admin/src/pages/dashboard/Seo/HomepageSeoPage.jsx:50-51` |
| FE-17 | P2 | F | Validated | Customer order history reports an empty account after a failed fetch | `ecommerce-storefront/src/app/[subdomain]/account/page.jsx:32-33` |
| FE-18 | P2 | F | Validated | Order history loses option details and cannot explain discounted totals | `ecommerce-storefront/src/components/account/CustomerTabs.jsx:112-151` |
| FE-19 | P2 | F | Validated | Order tracking provides no direct way to request a replacement code | `ecommerce-storefront/src/app/[subdomain]/track/page.jsx:144-150` |
| FE-20 | P3 | F | Validated | Return proof previews create new object URLs on every render | `ecommerce-admin/src/pages/dashboard/Returns.jsx:371-379` |
| FE-21 | P2 | F | Validated | The privacy request inbox silently stops after 20 matching rows | `ecommerce-admin/src/pages/dashboard/PrivacyRequests.jsx:13-33` |
| FE-22 | P2 | F | Validated | Store settings advertise mobile payment choices absent from checkout | `ecommerce-admin/src/pages/dashboard/settings/ShopSettings.jsx:204-226` |
| FE-23 | P2 | C | Validated | Signed-in checkout requires an editable email that the receipt path ignores | `packages/storefront-renderer/presentation/CheckoutSections.jsx:214-228` |
| FE-24 | P1 | C | Runtime needed | Storage exceptions can turn a successful order into conflicting feedback | `ecommerce-storefront/src/context/CartContext.jsx:20-48` |
| FE-25 | P2 | F | Runtime needed | Pending saves can discard edits made before the response arrives | `ecommerce-admin/src/pages/dashboard/settings/ShopSettings.jsx:75-86` |
| FE-26 | P2 | F | Validated | Shop detail actions can reject without showing an error | `ecommerce-admin/src/pages/superadmin/ShopDetail.jsx:48-81` |
| FE-27 | P1 | F | Validated | Basic settings and branding updates do not notify open storefronts or stale editors | `ecommerce-admin/src/pages/dashboard/settings/ShopSettings.jsx:75-82` |
| FE-28 | P1 | F | Validated | Reset styling also resets homepage search metadata | `ecommerce-admin/src/pages/dashboard/StoreBuilder/StoreBuilderHeader.jsx:106` |
| FE-29 | P1 | F | Validated | History previews a different result from restoring an SEO revision | `ecommerce-backend/backend/services/storeBuilder/storeBuilderService.js:207` |
| FE-30 | P2 | F | Validated | Discard all draft changes resets the screen but keeps the autosaved draft | `ecommerce-admin/src/pages/dashboard/StoreBuilder/StoreBuilderHeader.jsx:107` |
| FE-31 | P2 | F | Validated | Publish and restore suppress reconciliation warnings | `ecommerce-backend/backend/controllers/storeBuilderController.js:237-250` |
| FE-32 | P2 | F | Validated | Builder version history omits up to half the retained revisions | `ecommerce-backend/backend/services/storeBuilder/storeBuilderService.js:42` |
| FE-33 | P3 | F | Validated | Dashboard refresh feedback is unreachable | `ecommerce-admin/src/pages/dashboard/Overview.jsx:72-81` |
| PL-01 | P1 | S | Validated | Cancelled subscriptions can still take new orders on platform subdomains | `ecommerce-backend/backend/services/billing/superAdminSubscriptionTransitionService.js:135-138` |
| PL-02 | P1 | S | Validated | Reactivating a suspended trial creates an active plan with no expiry | `ecommerce-backend/backend/services/billing/subscriptionService.js:128-143` |
| PL-03 | P1 | S | Validated | Lifecycle writes can overwrite an approved renewal | `ecommerce-backend/backend/services/billing/billingLifecycleService.js:114-164` |
| PL-04 | P1 | S | Validated | Payment rejection changes subscription eligibility | `ecommerce-backend/backend/services/billing/paymentVerificationService.js:221-232` |
| PL-05 | P1 | S | Validated | Lower-tier invoices skip scheduled downgrade and product choices | `docs/billing-hardening-2026-10-23.md:7-8` |
| PL-06 | P1 | S | Validated | Inactive plans are still advertised and quoted at fallback prices | `ecommerce-backend/backend/controllers/superAdminController.js:1025-1028` |
| PL-07 | P1 | S | Validated | Invoice edits can make a pending payment impossible to approve | `ecommerce-backend/backend/controllers/billingController.js:1206-1216` |
| PL-08 | P1 | S | Validated | Bulk catalog restores ignore the active product cap | `ecommerce-backend/backend/config/subscriptionPlans.js:143-159` |
| PL-09 | P1 | S | Validated | Quota reservations can end before their database write | `ecommerce-backend/backend/middlewares/billingGate.js:103-130` |
| PL-10 | P0 | A | Validated | Platform plan changes have inconsistent permission checks | `ecommerce-backend/backend/config/platformPermissions.js:95-122` |
| PL-11 | P1 | T | Validated | Shop summaries bundle billing, risk and audit details for support readers | `ecommerce-backend/backend/config/platformPermissions.js:136-156` |
| PL-12 | P1 | S | Validated | Billing actions can clear an unrelated shop suspension | `ecommerce-backend/backend/services/billing/subscriptionService.js:26-29` |
| PL-13 | P1 | S | Validated | Administrator invoices can be expired or mislabeled on creation | `ecommerce-backend/backend/controllers/billingController.js:1119-1138` |
| PL-14 | P1 | S | Validated | Plan changes and scheduled downgrades overwrite the same work record | `ecommerce-backend/backend/services/billing/subscriptionDowngradeService.js:170-197` |
| PL-15 | P1 | S | Validated | Interrupted plan reconciliation cannot be reclaimed | `ecommerce-backend/backend/services/billing/subscriptionDowngradeService.js:256-282` |
| PL-16 | P1 | S | Validated | Plan updates run an unbounded tenant migration in the HTTP request | `ecommerce-backend/backend/controllers/superAdminController.js:1046-1099` |
| PL-17 | P1 | S | Validated | Pausing scheduled products can undo plan archival | `ecommerce-backend/backend/services/billing/subscriptionReconciliationService.js:112-121` |
| PL-18 | P1 | S | Validated | Renewals can cancel queued courier work without changing shipment status | `ecommerce-backend/backend/services/jobQueueService.js:26-39` |
| PL-19 | P1 | W | Validated | A busy worker can starve timers and audit recovery | `ecommerce-backend/backend/workers/index.js:202-220` |
| PL-20 | P2 | W | Validated | Asynchronous duplicate inserts escape the queue replay handler | `ecommerce-backend/backend/services/jobQueueService.js:42-54` |
| PL-21 | P2 | W | Validated | Activity retention repeatedly scans the same ineligible records | `ecommerce-backend/backend/services/billing/activityLogRetentionService.js:10-40` |
| PL-22 | P2 | F | Validated | Process-local caching retains expired entries and misses peer invalidations | `ecommerce-backend/backend/services/cacheService.js:1-10` |
| PL-23 | P1 | A | Validated | Privacy requests are accepted on plans without an in-app review path | `ecommerce-backend/backend/routes/storefrontRoutes.js:265-270` |
| PL-24 | P1 | A | Runtime needed | No implemented tenant closure and cleanup workflow was located | `docs/account-shop-deletion-audit/README.md:1-14` |
| PL-25 | P2 | W | Validated | AI request replay ignores uploaded image fields | `ecommerce-backend/backend/routes/adminRoutes.js:319-332` |
| PL-26 | P1 | W | Validated | Optional AI configuration can stop API and worker startup | `ecommerce-backend/backend/config/ai.js:1-27` |
| PL-27 | P2 | W | Validated | Successful-generation limits do not bound provider spend | `ecommerce-backend/backend/config/subscriptionPlans.js:185-191` |
| PL-28 | P2 | W | Validated | AI content for deleted products continues occupying unusable slots | `ecommerce-backend/backend/controllers/productController.js:1076-1094` |
| PL-29 | P3 | W | Validated | AI title history cannot verify a saved title | `ecommerce-backend/backend/services/ai/aiContentHistoryService.js:5-6` |
| PL-30 | P1 | A | Validated | Support leads and technical support lack the ticket reader grant used by detail views | `ecommerce-backend/backend/middlewares/supportAuth.js:3-48` |
| PL-31 | P1 | W | Runtime needed | A slow mail provider can monopolize the shared worker | `ecommerce-backend/backend/workers/index.js:183-196` |
| PL-32 | P2 | M | Validated | Subscription refund reporting uses mutable timestamps and full payment amounts | `ecommerce-backend/backend/controllers/billingController.js:790-808` |
| PL-33 | P1 | T | Validated | Payment proof links leave platform custody | `ecommerce-backend/backend/controllers/billingController.js:641-660` |
