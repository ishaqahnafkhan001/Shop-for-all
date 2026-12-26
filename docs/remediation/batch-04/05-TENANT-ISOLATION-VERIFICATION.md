# Tenant isolation verification

Batch 4B local engineering evidence. Production remains **BLOCKED**. This covers server resource ownership, nested reads and EA-19. See 06 for route grants, 07 for field visibility and 08 for private media.

## Service ownership matrix

| Boundary | Source of authority | How requests and dependencies are constrained |
|---|---|---|
| Public storefront | Resolved shop ID from the validated host and selector | Shop state and domain entitlement precede bootstrap reads. The bootstrap cache key includes the shop ID, theme revision, plan, effective features and normalized query. Banner product joins and review product lookups match the current shop. The collection aggregation also checks active, published and undeleted state. |
| Storefront observations | Same tenant resolver as public reads | The server accepts bounded product, cart, checkout or search observations only. Product and variant must match the same published, active, undeleted item. The DTO excludes arbitrary metadata, customer IDs, order IDs, values, raw URLs and referrers. Client consent still gates transmission. |
| Growth and onboarding | Authenticated merchant shop, current grants, feature checks | Only new validated observations with origin `storefront-v1` feed activity metrics. Placement counts come from the shop's undeleted Order records by creation time, once per order and once per distinct product in a product breakdown. Delivered revenue still comes from salesReportService. Browser visits remain estimates that can be repeated. They cannot certify sales. Historical unmarked activity drops out of these reports. There was no backfill. |
| Customer, order and return | Current user and shop, order ownership or purpose-specific proof | Customer scopes include customer and shop. Admin order and return readers constrain customer and order joins separately. Existing return writes use shop and current order references. Private proof delivery requires its own authorization. |
| CSV, inventory and reporting | Current authenticated merchant shop and relevant grants | Product CSV intersects selected IDs with shop and undeleted state. Sales aggregates start with the tenant and link refunds to the tenant's order. Inventory and analytics grants do not substitute for customer data access. Cache hits are scoped by shop and relevant capability inputs. |
| Suppliers, categories, collections and promotions | Current merchant shop | The purchase order controller checks supplier and product plus variant on creation and constrains supplier reads. Its separate route module is not mounted by app.js. No route was activated here. Product joins, category renames, promotion writes and slug history pruning retain tenant selectors. |
| Branding, builder and catalog files | Current owner, draft, product or submission | Retirement and cleanup mutations include the shop. A foreign asset cannot be retired through the old branding pointer. Draft binding checks the destination draft and asset shop. Slug and revision retention writes reapply scope. Cross-shop reference checks are read-only safeguards against deleting shared legacy assets. |
| Billing | Merchant shop or platform billing permission | Invoice creation verifies subscription ownership. Payment attempts, invoice, subscription and current attempt are checked together for approval and rejection. Platform lists bind payment-to-invoice joins by shop. A transaction reference conflict lookup is global to preserve uniqueness. VendorPlan definitions are shared. Billing provider qualification remains separate. |
| Identity and platform support | Account, matching User and membership, or separately authorized platform identity | Account is global. It does not provide tenant authority by itself. Ticket messages and assignment history inherit a verified ticket. Staff grants and profile revisions must match current authoritative links. A platform reviewer may select many shops only under the appropriate platform policy. The platform order customer join follows each order's own shop. |
| Queue, maintenance and finance | Server-owned work item or specifically authorized platform operation | Due-item scans, cleanup jobs, queue leases, quota expiry and platform audit outbox scans can be global. A selected record must supply the tenant for each subsequent resource access. A platform finance actor can select an order across shops, subject to the finance grant and subsequent order, shop, amount and evidence checks. These operations are not merchant endpoints. |

### Changes and remaining review

The earlier parent queries in several controllers correctly matched the shop, then populated child records by ID alone. Historical inconsistent links could expose another shop's data. Scope now applies independently to banner, storefront, privacy, purchase, order, return and billing references. Missing child references remain absent. The server obtains ownership from the authenticated actor or the validated storefront context. It does not take a replacement owner from an update DTO.

Key commerce schemas declare shop ownership immutable as an additional Mongoose safeguard. A schema flag cannot protect raw collection writes, aggregation pipeline updates or direct database access. Existing pipeline mutations need fixed server-authored fields and scoped filters. Model changes and activity provenance add no indexes. Review historical malformed links outside this release before restoring any blocked identities. No historical documents or provider resources were changed.

Unscoped roots remain intentional for global catalogs, identity proofs, role-specific platform administration, notification scheduling, financial evidence review and supervisor scans. Document saves, dynamically supplied models, some job handlers and records selected through indirect helper calls need continued independent review. The inventory below cannot establish full coverage of such operations. It makes no claim of zero remaining defects. Managed media checks, cleanup authorization and provider enforcement have separate gates.

### Executed evidence

- Node 22 isolated replica run of `tenant-ownership.integration.test.js`, `billing-hardening.integration.test.js`, `ai-http.integration.test.js`, `scheduled-sales-launch.integration.test.js` and `product-publishing.integration.test.js` passed 30 of 30 tests. External dependencies were isolated. This included foreign nested links inserted in synthetic data, repeated A/B/A bootstrap reads, mixed-ID CSV export, model ownership preservation, denied HTTP mutation with unchanged order, asset retirement, a payment linked to a foreign subscription and unverified telemetry exclusion.
- Focused unit selection over security hardening, custom domain, onboarding and essential branding tests passed 22 of 22. Storefront analytics and checkout passed targeted ESLint. The extra expiry retry predicates in builder maintenance were added after the focused run. Use the final regression report for subsequent verification.

## Source inventory at the 4B review point

A local JavaScript syntax tree pass read 233 files across controllers, services, middleware and workers. It indexed 1,288 directly identifiable calls in 144 files. The table records operation names and then source line numbers at review time. Line numbers can move in later checkpoints. Scope labels identify what a reviewer must check. They do not indicate a passing test. A direct call is recognized through a named CommonJS model import and a model method. Populate and named cache calls are included independently. Chained document saves, dynamic dispatch, raw-driver calls and callback indirection may need manual tracing.

`owned` denotes a resource bound to a tenant or a scoped parent. `shop` identifies Shop roots. `actor` identifies User resolution. `join` and `cache` identify nested or cached data. `ticket` denotes inherited support scope. `global` denotes a global model, queue or proof record whose specific access rule still applies. `mixed` flags files whose names suggest both tenant and platform or maintenance paths. Consult the boundary table and 06 for the actor-specific rule.

| Backend file | Direct models | Boundaries to review | Methods and lines |
|---|---|---|---|
| controllers/aiPreferencesController.js | Shop | shop | updateOne 14 |
| controllers/analyticsController.js | User | actor | countDocuments 13 |
| controllers/analyticsEventController.js | AnalyticsEvent, Product | owned | create 43 · exists 38 |
| controllers/auditLogController.js | AuditLog | owned | countDocuments 27 · find 22 |
| controllers/authController.js | Account, Shop, ShopMembership, User, VendorVerification | shop, global, owned, actor, join | create 453,470,495,651 · find 781 · findById 109,959,970,1042,1043 · findOne 186,418,429,439,619,622,666,742 · populate 781,781 · updateOne 1019 |
| controllers/badgeController.js | BadgeApplication, Shop, User | owned, actor, shop, cache, join | aggregate 202 · cache.delPattern 30 · countDocuments 201 · create 144 · find 87,178,196,213 · findById 243,266,381,458,543 · findOne 86,131 · findOneAndUpdate 289,394,471 · populate 196,243,243,243,243 · updateOne 315,494 |
| controllers/bannerController.js | Banner, Product | owned, cache, join | cache.delPattern 8 · create 179 · find 215,243 · findOne 94,289 · findOneAndDelete 265 · populate 215,243 |
| controllers/basicStoreSettingsController.js | Shop | shop, cache | cache.del 72 · cache.delPattern 73,74 · findById 79,91,199 |
| controllers/billingController.js | Invoice, Order, PaymentTransaction, Product, Shop, Subscription, User, VendorPlan | actor, shop, global, owned, join, mixed | aggregate 767,768,769,770,790,800,880,884 · countDocuments 599,625,817,818,819,875,939,990 · exists 723 · find 156,598,620,868,938,941,978 · findById 232,237,240,518,672,1009,1180 · findOne 246,405,701,717,724 · findOneAndUpdate 1230 · populate 868,868,868,938,938,978,978 · updateOne 715 |
| controllers/categoryController.js | Category, Product | owned, cache | aggregate 71 · cache.delPattern 57 · create 317 · exists 186,251,297,302 · find 88,109 · findOne 164,185,227,313 · findOneAndUpdate 198,258 · updateMany 334 |
| controllers/checkoutOtpController.js | Shop | shop | findById 28 |
| controllers/collectionController.js | Collection, Product, Shop | owned, shop, cache, join | aggregate 156,359 · cache.delPattern 92 · countDocuments 58,365 · create 412 · find 172,192,296 · findById 190 · findOne 326,341,444 · findOneAndDelete 520 · populate 172 · updateMany 415,485,490,527 |
| controllers/courierController.js | Order, Shop | shop, owned | findById 64 · findOne 239 |
| controllers/customDomainController.js | Shop | shop, cache | cache.del 85 · cache.delPattern 86 · findById 187,216 · findOne 20 · findOneAndUpdate 35 |
| controllers/deliveryRatesController.js | Shop | shop | findById 6,23 · findOneAndUpdate 15 |
| controllers/emailController.js | CustomerEmailCampaign, CustomerEmailRecipient, Shop, User | actor, shop, owned | countDocuments 98,117 · find 94,114 · findById 48 · findOne 40,109,137 · updateOne 151 |
| controllers/growthController.js | AnalyticsEvent, Order, Product, Shop | owned, shop | aggregate 39,55,161,173,214,299,323,377 · countDocuments 239 · find 170 · findById 482 · findOne 283,467 |
| controllers/inventory.js | InventoryLog, InventoryMutation, Order, Product | owned, cache, join | aggregate 100,146,261,307 · cache.delPattern 61,61 · create 47,52 · find 76,237 · findOne 31,39 · populate 76 · updateOne 46 |
| controllers/notificationController.js | Notification | owned, mixed | countDocuments 32,48 · find 27 · findOneAndUpdate 62,104 · updateMany 84 |
| controllers/onboardingController.js | AnalyticsEvent, Product, Promotion, Shop | shop, owned | countDocuments 36,37,38 · exists 39 · findById 33 |
| controllers/orderController.js | ConsentLog, InventoryLog, Order, Product, order | owned, cache, join | cache.delPattern 294,333,428 · create 238,264 · findOne 160,318,410 · findOneAndUpdate 419 · insertMany 289 · populate 426 · updateOne 323 |
| controllers/platformAnnouncementController.js | PlatformAnnouncement, Shop, Subscription | shop, owned, global, join, mixed | find 134 · findById 32 · findOne 33 · populate 33 |
| controllers/platformNotificationController.js | PlatformNotification | global, mixed | countDocuments 30,31 · find 25 · findOneAndUpdate 52 · updateMany 73 |
| controllers/privacyController.js | DataRequest | owned, join | countDocuments 75 · create 22 · find 68 · findOneAndUpdate 112 · populate 68,68 |
| controllers/productController.js | CatalogImport, CatalogOperation, Category, Collection, InventoryLog, Order, Product, PurchaseOrder, StaffPermission, User | owned, actor, cache | aggregate 407,408,462,478 · cache.delPattern 86,87 · countDocuments 161,475,904,1345 · create 676,1260,1393 · exists 996,996 · find 477,1141,1223,1297 · findById 130 · findOne 123,548,804,1306,1309,1335,1366,1403 · findOneAndUpdate 1079 · insertMany 697,1028 · updateMany 701,1004,1005 · updateOne 1250,1313,1391 |
| controllers/promotionController.js | Promotion, Shop | owned, shop | find 9 · findOne 103 · findOneAndDelete 53 |
| controllers/publicController.js | ConsentLog, InventoryLog, Order, Product, Promotion, ReturnRequest, Shop | shop, owned, cache, join | aggregate 531 · cache.delPattern 474,900 · countDocuments 553 · create 399,427,1006 · distinct 554 · findById 494 · findOne 84,112,277,592,748,775,781,819,963,979 · findOneAndUpdate 849 · insertMany 468 · populate 766 · updateOne 449 |
| controllers/purchaseOrderController.js | InventoryLog, Product, PurchaseOrder, Supplier | owned, join | create 85,161 · exists 56,71 · find 187 · findOne 111,126 · populate 187 |
| controllers/registrationWelcomeController.js | RegistrationWelcomeDelivery | owned | find 5 |
| controllers/returnController.js | Order, ReturnRequest | owned, cache, join | cache.delPattern 243 · countDocuments 92 · create 152 · find 85 · findOne 108,139,207,286 · findOneAndUpdate 308 · populate 85,85,108,108 · updateMany 345 · updateOne 226 |
| controllers/reviewController.js | Product, User | owned, actor | findById 45 · findOne 16,22 |
| controllers/storeBrandingController.js | Collection, Product, Shop, StoreBuilderAsset | shop, owned, cache | cache.del 23,24 · cache.delPattern 25,26 · deleteOne 269,295 · distinct 115 · find 109,121 · findById 42,91,157,236,327,397 · findOneAndUpdate 162,250,331,404 |
| controllers/storeBuilderController.js | Collection, Product, Review, Shop, StoreBuilderDraft, StoreBuilderRevision | shop, owned, cache | aggregate 461 · cache.del 69,230 · cache.delPattern 70,71,231,232 · cache.get 721 · cache.set 726 · countDocuments 652 · deleteOne 635 · find 290,295,649 · findById 67,162,265,591,712 · findOne 107,590,637,666 |
| controllers/storeController.js | Banner, Category, Collection, Product, Review, Shop | shop, owned, cache, join | aggregate 245,260,307,513,519,704,714 · cache.get 200 · cache.set 384 · countDocuments 252,479 · distinct 253 · exists 611 · find 240,259,272,328,336,401,495,518,639,677 · findById 123,133,180,830,908,950 · findOne 427,433,446,590,599,606 · populate 240 |
| controllers/superAdminController.js | AbuseReport, Invoice, Job, Order, PaymentTransaction, PlatformAnnouncement, PlatformAuditLog, Shop, Subscription, User, VendorPlan, VendorVerification | actor, shop, owned, global, cache, join, mixed | aggregate 436,452,453,454,464,553,1235 · cache.del 148 · cache.delPattern 149 · countDocuments 365,366,367,368,369,370,387,388,389,390,391,392,393,431,432,433,434,450,545,1230,1378,1432,1727,1844 · create 1104,1543 · find 156,321,465,539,550,593,594,982,1144,1209,1361,1371,1428,1709,1721,1838 · findById 585,691,751,871,1264,1742 · findByIdAndUpdate 1610,1641,1672 · findOne 332,588,589,595,598,599,658,766,770,774,1005 · findOneAndUpdate 1111,1573,1767 · populate 465,550,595,1371,1371,1721,1742,1767,1838 · updateMany 1151 · updateOne 730,926 |
| controllers/superAdminOperationsController.js | AbuseReport, Invoice, Job, Order, PaymentTransaction, PlatformAuditOutbox, Shop, Subscription, User, VendorVerification, WorkerLease | global, shop, owned, actor, join, mixed | aggregate 384,630,634,638,642,643 · countDocuments 97,308,385,386,390,427,480,481,482,483,484,485,486,487,543,628,629 · distinct 98 · find 90,290,302,391,421,537 · findOneAndUpdate 127,180,231,333,576 · populate 90,302 |
| controllers/superAdminRegistration.js | Account, PlatformAuditLog, SuperAdminInvitation, User | global, actor, mixed | create 38,72 · exists 63,69 · findOne 53,68 · findOneAndDelete 66 · findOneAndUpdate 37 |
| controllers/supportController.js | Account, SupportAssignmentHistory, SupportKnownIssue, SupportMessage, SupportStaffInvitation, SupportStaffProfile, SupportTicket, User | ticket, owned, global, actor, join, mixed | countDocuments 200,201,202,203,298,451,452,453,454,455,456,491 · create 139,380,409,647,817,863,864,866,885 · exists 813,813,849,859,859 · find 204,299,318,444,458,492,513,518,767,880 · findById 909 · findOne 163,334,365,392,539,587,625,692,720,836 · findOneAndUpdate 854 · populate 163,163,299,318,458,492,492,513,518,518,518,767 · updateMany 816 |
| controllers/userController.js | Account, ShopMembership, StaffPermission, User | actor, owned, global | countDocuments 72,247 · exists 172,173 · find 53,66,105,108 · findOne 153,170 · findOneAndUpdate 271,283,297 |
| controllers/vendorVerificationController.js | Account, Shop, ShopMembership, User, VendorVerification | owned, shop, global, actor, cache, join, mixed | cache.del 94 · cache.delPattern 95 · countDocuments 80,81,82,83,84,85,491 · find 459,460,477,482 · findById 101,261,262,263,269,509 · findOne 232,371,598,681 · populate 482,482,482,509,509,509 |
| middlewares/billingGate.js | Product, Shop, User | shop, owned, actor, mixed | countDocuments 108,158 · findById 57 |
| middlewares/featureGate.js | Shop | shop | findById 96 |
| middlewares/tenant.js | Shop | shop, cache | cache.del 92,103,151 · findOne 78 |
| middlewares/vendorVerificationGuard.js | Shop, VendorVerification | shop, owned, mixed | findById 12 · findOne 13 |
| services/ai/aiAccountingRecoveryService.js | AiGenerationRequest | owned | exists 19,33,46 · find 61 · findOne 28,55 · findOneAndUpdate 25,35 · updateOne 48 |
| services/ai/aiCampaignDraftService.js | AiCampaignDraft, AiGenerationRequest | owned | find 27 · findOne 17,34 · findOneAndUpdate 71 |
| services/ai/aiContentHistoryService.js | AiContentHistory, AiGenerationRequest | owned | find 36,53 · findOne 10,18,23,32 · updateOne 46,55 |
| services/ai/aiEntityService.js | Product | owned | findOne 6 |
| services/ai/aiGenerationPolicyService.js | AiGenerationRequest | owned | create 53 · exists 42,43 · findOne 59,91,117 · updateOne 70,84,110 |
| services/ai/aiHealthService.js | AiGenerationRequest | owned | aggregate 10 · countDocuments 18 · findOne 20 |
| services/ai/aiPreferencesService.js | Shop | shop | findById 22 |
| services/ai/openaiProviderAdapter.js | AiGenerationRequest | owned | updateOne 123,130,139 |
| services/badges/badgeAnalysisService.js | AbuseReport, BadgeApplication, Job, Review, User | owned, actor, global | countDocuments 139 · find 80,93 · findById 110,199,217 |
| services/badges/badgeEligibilityService.js | AbuseReport, Order, ReturnRequest, Review, Shop | owned, shop | aggregate 53 · countDocuments 83,84,86 · findById 71 |
| services/billing/activityLogRetentionService.js | AuditLog | owned, mixed | deleteMany 40 · find 12 |
| services/billing/beginnerConversionService.js | Order, Product, Shop, UpgradeIntent, UpgradePromptState | owned, shop, mixed | countDocuments 134 · create 349 · exists 138 · findById 131 · findOne 80,380 · findOneAndUpdate 96,313 |
| services/billing/billingLifecycleService.js | Subscription | owned, mixed | find 28,34,39,44,52,57 |
| services/billing/billingNotificationService.js | Notification, PlatformNotification, Shop, User | actor, owned, shop, global, mixed | find 26 · findById 36 · findOne 47 · updateOne 28,39 |
| services/billing/billingPlanService.js | VendorPlan | global, mixed | findById 105 · findOne 87 |
| services/billing/invoiceService.js | Invoice, Subscription | owned, mixed | create 35 · findOne 29,59 |
| services/billing/paymentVerificationService.js | Invoice, PaymentTransaction, Subscription, UpgradeIntent | owned, mixed | create 51 · exists 50,107,217 · findById 73,186 · findOne 37,43,76,94,106,190,204,216,233 · findOneAndUpdate 41 · updateOne 143 |
| services/billing/planAccessService.js | Shop | shop, mixed | findById 69 |
| services/billing/planQuotaReservationService.js | PlanQuotaReservation | owned, mixed | countDocuments 15 · deleteMany 12,40,50 · insertMany 37 |
| services/billing/planUsageService.js | PlanUsage | owned, mixed | exists 38,43 · findOne 23,31,61 · findOneAndUpdate 56 · updateOne 14,76,89,101 |
| services/billing/subscriptionAnalyticsService.js | SubscriptionAnalyticsEvent | owned, mixed | countDocuments 59 · create 36 · find 58 |
| services/billing/subscriptionAuditService.js | SubscriptionAuditLog | owned, mixed | countDocuments 57 · create 10 · find 56 |
| services/billing/subscriptionDowngradeService.js | Product, Shop, Subscription | owned, shop, cache, mixed | cache.del 335 · cache.delPattern 333,334 · find 49,386 · findOne 33,222 · findOneAndUpdate 256 · updateOne 319 |
| services/billing/subscriptionEventHandlers.js |  | cache, mixed | cache.del 140,141,142 · cache.delPattern 138,139 |
| services/billing/subscriptionReconciliationService.js | Banner, CustomerEmailCampaign, Product, Promotion, ScheduledSale, Shop, ShopMembership, Subscription, User | owned, actor, shop, cache, mixed | bulkWrite 153,172 · cache.del 448,449,450,451 · cache.delPattern 446,447 · find 87,164,194,593 · findById 466 · findByIdAndUpdate 439 · findOne 467 · findOneAndUpdate 509 · updateMany 205,216,250,327,331,341,354,376,389,422 |
| services/billing/subscriptionService.js | Shop, Subscription, VendorPlan | shop, owned, global, mixed | create 131,256,270,283 · findById 46,69,200,310,363,578 · findOne 51,58,83 · updateOne 146,382,580 |
| services/billing/subscriptionUsageService.js | Product, User | owned, actor, mixed | countDocuments 10,15 |
| services/billing/subscriptionWarningService.js | SubscriptionUsageWarning | owned, mixed | create 60 · deleteMany 45 |
| services/billing/superAdminSubscriptionTransitionService.js | Shop, Subscription | owned, shop, mixed | findById 88,163 · findOneAndUpdate 146 |
| services/cacheService.js |  | cache | cache.get 32 · cache.set 53 |
| services/checkout/checkoutClosure.js | CheckoutAttempt | owned | findOne 53 |
| services/checkout/checkoutDiscovery.js | CheckoutAttempt | owned | findOne 41 |
| services/checkout/checkoutExecution.js | CheckoutAttempt | owned | findOne 120 · replaceOne 133 |
| services/checkout/checkoutIdentity.js | Account, ShopMembership, User | actor, owned, global | create 41 · findOne 56,61,66 |
| services/checkout/checkoutReconciliation.js | CheckoutAttempt, Order | owned | find 119 · findOne 19 · findOneAndUpdate 39,60 · updateOne 51,54,93 |
| services/courierJobService.js | Job, Order, ShipmentIntent, Shop | global, owned, shop, mixed | find 231 · findById 54 · findOne 50,78,99,129,140 · findOneAndUpdate 38,86,102 · updateOne 70,117,120,145,156,217 |
| services/customerEmailCampaignService.js | CustomerEmailCampaign, CustomerEmailRecipient, Job, Product, Shop, User | shop, owned, actor, global | aggregate 139 · create 89 · find 72,241,333 · findById 49 · findOne 57,221,272,343 · findOneAndUpdate 170 · insertMany 97 · updateMany 245,319,329 · updateOne 115,150,186,226,231,236,255,266,276,296,302,345,351 |
| services/finance/facts.js | FinanceEntry | owned, mixed | find 15 |
| services/finance/record.js | FinanceEntry, FinancialFact, Order | owned, mixed | exists 72,131 · findOne 44,106 · updateOne 138 |
| services/identity/access.js | Shop, VendorVerification | shop, owned | findById 75 · findOne 77 |
| services/identity/actorTransitions.js | Account, ShopMembership, SupportStaffProfile, User | actor, owned, global | exists 59,60,95,96,97,98 · findById 79 · findOne 49,90 |
| services/identity/session.js | Account, Shop, ShopMembership, StaffPermission, User | actor, owned, global, shop | exists 37 · find 35 · findById 87,91,92,95 · findOne 49 |
| services/identityService.js | CustomerProfile, ShopMembership, StaffPermission, User | owned, actor | create 62,79,90,101 · findOne 53 |
| services/inventoryLowStockAlertService.js | Product, Shop | owned, shop | findById 252 · findOne 132,253 · updateOne 49,65,86,102 |
| services/jobQueueService.js | Job, Subscription | global, owned, mixed | create 56,60 · findOne 38,43,65 · findOneAndUpdate 89 · updateMany 140,189 · updateOne 107,121,164 |
| services/mail/campaignReconciliationService.js | CustomerEmailRecipient, RegistrationWelcomeDelivery | owned | find 11,55 · updateOne 21,61 |
| services/mail/resendWebhookService.js | CustomerEmailCampaign, CustomerEmailRecipient, EmailWebhookEvent, RegistrationWelcomeDelivery, User | owned, actor | create 46,97 · findOne 41,52,89,103,128 · updateOne 62,70,114,123,130 |
| services/marketing/marketingConsentJobService.js | Shop, User | actor, shop, mixed | exists 20 · findOne 15,28 · updateOne 37 |
| services/marketing/marketingPreferenceService.js | ConsentLog, User | actor, owned | create 149 · findOne 85,119,126 · findOneAndUpdate 137 · updateOne 91,131,170 |
| services/notificationService.js | Account, Notification, ShopMembership, StaffPermission, User | actor, global, owned, mixed | find 35,40,42,43 · insertMany 75 |
| services/orders/dispatchOrderService.js | Order | owned | findOne 12 · updateOne 24,39 |
| services/orders/financialFactService.js | FinancialFact | owned | create 11 · findOne 9,17 |
| services/orders/orderAnalyticsService.js | InventoryLog, Order, Product, User | owned, actor, cache, join | aggregate 104,161,179 · cache.get 134 · cache.set 237 · countDocuments 95,96,97,152,156,158 · find 173 · populate 173 |
| services/orders/orderEmailService.js | Order, Shop | shop, owned | findById 82 · findOne 103 |
| services/orders/orderPricingService.js | Promotion | owned | updateOne 91 |
| services/orders/orderQueryService.js | Order, User | owned, actor, join | countDocuments 148 · find 14,44,110 · findOne 22 · populate 110 |
| services/orders/salesReportService.js | FinancialFact, Order, ReturnRequest | owned | countDocuments 21,23 · distinct 109,112 · find 51,54,81,88,94 · findOne 84,85 |
| services/orders/shipmentIntent.js | Job, Order, ShipmentIntent, Shop, Subscription | owned, shop, global | create 155 · exists 129,137 · findById 87,107,158 · findOne 27,35,108,133 · updateOne 143 |
| services/orders/shipmentSafety.js | InventoryLog, Job, Product, ShipmentIntent | owned, global | exists 28 · find 88 · findOne 21,98 · insertMany 111 · updateOne 50,71,75 |
| services/orders/shippingRateService.js | Shop | shop | findById 56 |
| services/otpService.js | OTP | global | findOne 124,177,259 · findOneAndUpdate 93,236 · updateOne 148,204,279 |
| services/passwordResetService.js | Account, PasswordReset, Shop, ShopMembership, StaffPermission, User | owned, global, actor, shop | exists 85 · find 84,96,231,232 · findById 103,108,277,278,279,284 · findOne 65,77,93,163,205,258 · updateMany 247 · updateOne 243,261 |
| services/pathaoSyncJobService.js | Shop | shop, mixed | findById 32 |
| services/platformAuditOutboxService.js | PlatformAuditLog, PlatformAuditOutbox | global, mixed | create 75 · findById 87 · findOneAndUpdate 90,144 · updateOne 105,171 |
| services/platformNotificationService.js | PlatformNotification | global, mixed | create 18 |
| services/products/productAiImageService.js | Product, StoreBuilderAsset | owned | exists 25,27 |
| services/products/productDraftPhotos.js | ProductDraftPhoto | owned | deleteMany 66 · deleteOne 83 · find 21,62,76 · findOne 26 · findOneAndUpdate 79 |
| services/products/productQueryService.js | Product | owned, cache | cache.get 48 · cache.set 55 · distinct 54 · findOne 22 |
| services/products/productSubmissionService.js | Product, ProductSubmission | owned | create 70 · find 137 · findOne 28,33,66,73,78 · findOneAndUpdate 39,83 · updateOne 45,111,121,129,149 |
| services/products/scheduledProductService.js | Product, Shop | shop, owned, cache | cache.delPattern 72,73,74 · find 175 · findById 79 · findOneAndUpdate 119 · updateOne 93 |
| services/products/storefrontPreviewDataService.js | Product | owned | aggregate 10 |
| services/promotionManagementService.js | Category, Collection, Product, Promotion | owned | countDocuments 16,21 · distinct 29,30 · findOne 50 |
| services/promotionService.js | Order, Promotion | owned | countDocuments 105 · findOne 152 |
| services/registrationNotificationService.js | Account, RegistrationWelcomeDelivery, Shop, ShopMembership | shop, global, owned, mixed | create 203 · findById 181,182,233,234,278 · findOne 235,275,279 · findOneAndUpdate 309 · updateOne 282,287,292,298,304,345,359 |
| services/registrationOtpService.js | OTP | global | findOne 80 · updateOne 102,106 |
| services/returns/financeRefund.js | FinancialFact, Order, ReturnRequest | owned, mixed | find 24,26 · findOne 72,74,114,151 · updateOne 136 |
| services/returns/returnSettlementService.js | InventoryLog, Order, Product, ReturnRequest | owned | find 35 · findOne 9,48 · insertMany 59 |
| services/reviews/reviewService.js | Review | owned | create 6 · find 16 · findOneAndUpdate 28,38 |
| services/sales/scheduledSaleService.js | Collection, Product, ScheduledSale | owned, cache | cache.delPattern 60,61,62 · countDocuments 127,139,157 · create 213 · find 156,165,202,266,276,444 · findOne 224 · findOneAndUpdate 243,528 · updateOne 566,579 |
| services/search/storeSearchService.js | Shop | shop | find 90 |
| services/seo/slugRedirectService.js | SlugRedirect | owned | deleteMany 52 · find 45 · findOne 21,58 · findOneAndUpdate 40 |
| services/shopEventNotificationService.js | Order, User | owned, actor, mixed | findOne 145,154,165 |
| services/shops/featureAccessService.js | Shop | shop | findById 135,165 |
| services/shops/storeBrandingService.js | Collection, Product, Shop, StoreBuilderAsset, StoreBuilderDraft | owned, shop | create 390 · exists 272,274,276,422,434 · find 153 · findOne 174,183,192,419 · updateOne 438 |
| services/staff/invitations.js | Account, Shop, ShopMembership, StaffInvitation, User | owned, actor, global, shop | countDocuments 173 · create 116,193 · exists 63,64,111,184,196 · findById 135 · findOne 114,133,148,167 · findOneAndUpdate 176 · updateMany 115 |
| services/staff/staffCapacityService.js | Shop, Subscription, User | shop, owned, actor | countDocuments 56 · findById 37 · updateOne 52,53 |
| services/storeBuilder/storeBuilderAssetService.js | Shop, StoreBuilderAsset, StoreBuilderDraft | owned, shop | bulkWrite 91 · create 36 · exists 152,209,219 · find 77,114,150,196 · findOne 56,173 · updateMany 122,128,156 · updateOne 157,167,186,213,243,252 |
| services/storeBuilder/storeBuilderSeoService.js | Shop, StoreBuilderAsset, StoreBuilderDraft | owned, shop | deleteOne 212 · findById 140,202,232 · findOne 83,141,203 · findOneAndUpdate 162 · updateOne 221 |
| services/storeBuilder/storeBuilderService.js | Category, Collection, Product, Review, Shop, StoreBuilderDraft, StoreBuilderRevision | shop, owned | aggregate 138,151,197 · create 315 · deleteMany 552 · deleteOne 302,460,493,511 · distinct 195 · find 188,192,196,201,202,204,207,223,546 · findById 174,262,300,351,406,581 · findOne 67,183,574 · findOneAndUpdate 279,398,443,476 · updateOne 500 |
| services/subdomainAvailabilityService.js | Shop | shop | exists 120,137 |
| services/superAdmin/registrationIdentity.js | Account, User | global, actor, mixed | create 20,21 · exists 12,12 |
| services/support/supportAssignmentService.js | SupportAssignmentHistory, SupportStaffProfile, SupportTicket | owned, global, ticket, join, mixed | countDocuments 17 · create 126 · find 38,167 · findOne 97 · populate 38,97 |
| services/support/supportNotificationService.js | Account, SupportTicket, User | owned, actor, global, mixed | findById 89 · findOne 81,86 |
| services/support/supportUtils.js | SupportSequence | global, mixed | findOneAndUpdate 88 |
| services/themeSectionService.js | Banner | owned | find 118 |
| services/vendorVerificationService.js | Shop, VendorVerification | shop, owned, mixed | create 72 · findById 62,239,314 · findOne 69,80 |
| services/verification/publicTrustedBadgeService.js | Subscription | owned, mixed | findOne 12 |
| services/verification/vendorVerificationStatusService.js | VendorVerification | owned, mixed | findOne 78 |
| services/workers/distributedLeaseService.js | WorkerLease | global, mixed | findOneAndUpdate 28 · updateOne 12,58 |
| services/workers/jobEntitlementService.js | Job | global, mixed | findById 41 · updateOne 14 |
