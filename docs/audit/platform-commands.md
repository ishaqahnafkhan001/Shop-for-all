# Platform review command ledger

These are the exact PowerShell batches submitted from the repository root in order. Exit codes are shell process results. Individual searches in a batch may produce no matches or errors even when the final command succeeds. Where a file search was clipped or rejected the notes identify the follow-up. The reviewer ran no application code, package scripts or tests.

The only writes were the audit files `platform.json`, `platform-review.md` and this ledger, created using the document patch tool. UTC clock reads and in-memory formatting did not invoke a shell or change the repository.

## 01 · Exit 0

Enumerated backend service, controller, model, script, worker and test paths.

```powershell
Set-Location ecommerce-backend/backend; rg --files services config middlewares models controllers workers scripts routes tests | Sort-Object
```

## 02 · Exit 0

Inspected billing and feature middleware, plan and access resolution.

```powershell
Set-Location ecommerce-backend/backend; foreach($file in (Get-ChildItem routes/*Billing*.js,middlewares/billingGate.js,middlewares/featureGate.js,services/billing/subscriptionAccessResolver.js,services/billing/planAccessService.js -File)){ $i=0; $file.Name; Get-Content $file.FullName | ForEach-Object { "$($i+=1)$i $_" } }
```

## 03 · Exit 1

PowerShell parser rejected brace shorthand. Repeated with explicit file names in 4.

```powershell
Set-Location ecommerce-backend/backend; rg -n 'quota|Quota|Limit|reservation|Status|Archived' controllers/productController.js controllers/userController.js services/products/{bulkProductUpdates,catalogImport}.js
rg -n 'reserveQuota|releaseQuota|planQuotaReservation' controllers services routes middlewares
Get-Content services/billing/planQuotaReservationService.js
rg -n '^[a-z]|^    (const |if |await)' services/billing/{paymentVerificationService,billingLifecycleService,subscriptionService,invoiceService}.js
```

## 04 · Exit 0

Read quota sites and billing lifecycle functions. Output clipped. Followed with selected ranges.

```powershell
Set-Location ecommerce-backend/backend; rg -n 'quota|Quota|Limit|reservation|Status|Archived' controllers/productController.js controllers/userController.js services/products/bulkProductUpdates.js services/products/catalogImport.js
rg -n 'reserveQuota|releaseQuota|planQuotaReservation' controllers services routes middlewares
Get-Content services/billing/planQuotaReservationService.js
rg -n '^[a-z]|^    (const |if |await)' services/billing/paymentVerificationService.js services/billing/billingLifecycleService.js services/billing/subscriptionService.js services/billing/invoiceService.js
```

## 05 · Exit 0

Reviewed product write paths, staff handling, image reservations and payment verification.

```powershell
Set-Location ecommerce-backend/backend; "controllers/productController"; $i=0; Get-Content controllers/productController.js | ForEach-Object {$i+=1; if (($i -ge 1195 -and $i -le 1420)) { "$i $_" } }; "routes/adminRoutes"; $i=0; Get-Content routes/adminRoutes.js | ForEach-Object {$i+=1; if (($i -ge 214 -and $i -le 316)) { "$i $_" } }; "controllers/userController"; $i=0; Get-Content controllers/userController.js | ForEach-Object {$i+=1; if (($i -ge 470 -and $i -le 528)) { "$i $_" } }; "services/billing/paymentVerificationService"; $i=0; Get-Content services/billing/paymentVerificationService.js | ForEach-Object {$i+=1; if (($i -ge 31 -and $i -le 176)) { "$i $_" } }
```

## 06 · Exit 0

Matched bulk product routes and invoice and downgrade code.

```powershell
Set-Location ecommerce-backend/backend; rg -n 'product|staff|billing' routes/adminRoutes.js
rg -n 'status|archive' services/products/bulkProductUpdates.js services/products/catalogImport.js
rg -n 'Invoice|invoice|plan|amount|downgrade' controllers/billingController.js
rg -n 'status|shopId|unique|optimistic' models/Subscription.js 
rg -n 'downgrade|activate|payment|pending|reconcil' services/billing/subscriptionDowngradeService.js
```

## 07 · Exit 0

Compared tier defaults, payment activation, grace logic and scheduler.

```powershell
Set-Location ecommerce-backend/backend; "config/subscriptionPlans"; $i=0; Get-Content config/subscriptionPlans.js | ForEach-Object {$i+=1; if (($i -ge 1 -and $i -le 155)) { "$i $_" } }; "routes/adminRoutes"; $i=0; Get-Content routes/adminRoutes.js | ForEach-Object {$i+=1; if (($i -ge 918 -and $i -le 964)) { "$i $_" } }; "services/billing/subscriptionService"; $i=0; Get-Content services/billing/subscriptionService.js | ForEach-Object {$i+=1; if (($i -ge 187 -and $i -le 221) -or ($i -ge 298 -and $i -le 382) -or ($i -ge 441 -and $i -le 515)) { "$i $_" } }; "controllers/billingController"; $i=0; Get-Content controllers/billingController.js | ForEach-Object {$i+=1; if (($i -ge 669 -and $i -le 744) -or ($i -ge 1225 -and $i -le 1244)) { "$i $_" } }; "services/billing/billingLifecycleService"; $i=0; Get-Content services/billing/billingLifecycleService.js | ForEach-Object {$i+=1; if (($i -ge 25 -and $i -le 209)) { "$i $_" } }
```

## 08 · Exit 0

Literal wildcard paths were rejected by rg in an early command. Repeated document search in 9. Other reads covered subscriptions, jobs and worker references.

```powershell
Set-Location ecommerce-backend/backend; rg -n 'prorat|remaining|renewal|downgrad|grace|until|activat|period|reconcil' ../../docs/billing-hardening* ../../docs/subscription* tests/integration/billing-hardening.integration.test.js tests/subscription*.test.js tests/integration/subscription-architecture.integration.test.js
rg -n 'payment|plan|subscription' services/billing/subscriptionEventHandlers.js
Get-Content models/Subscription.js,models/Invoice.js
rg -n 'downgrade|claim|running|billing|scheduler|AI|lease|limit' workers/index.js app.js services/jobQueueService.js
```

## 09 · Exit 0

Compared documented day carry and downgrade terms, tests and reconciliation selectors.

```powershell
Set-Location ecommerce-backend/backend; rg -n 'prorat|remaining|renewal|downgrad|grace|until|activat|period|reconcil' ../../docs tests -g 'billing-hardening*.md' -g 'subscription*.md' -g 'subscription*.test.js'
rg -n 'reconciliation|downgrade|running|planId|pendingPlan|targetPlan' services/billing/subscriptionReconciliationService.js
Get-Content tests/integration/billing-hardening.integration.test.js
```

## 10 · Exit 0

Traced plan reconciliation, downgrade claims, event handler and payment rejection.

```powershell
Set-Location ecommerce-backend/backend; "services/billing/subscriptionReconciliationService"; $i=0; Get-Content services/billing/subscriptionReconciliationService.js | ForEach-Object {$i+=1; if (($i -ge 40 -and $i -le 155) -or ($i -ge 235 -and $i -le 289) -or ($i -ge 372 -and $i -le 561)) { "$i $_" } }; "services/billing/subscriptionDowngradeService"; $i=0; Get-Content services/billing/subscriptionDowngradeService.js | ForEach-Object {$i+=1; if (($i -ge 29 -and $i -le 72) -or ($i -ge 139 -and $i -le 207) -or ($i -ge 255 -and $i -le 354)) { "$i $_" } }; "services/billing/subscriptionEventHandlers"; $i=0; Get-Content services/billing/subscriptionEventHandlers.js | ForEach-Object {$i+=1; if (($i -ge 89 -and $i -le 129)) { "$i $_" } }; "services/billing/subscriptionService"; $i=0; Get-Content services/billing/subscriptionService.js | ForEach-Object {$i+=1; if (($i -ge 400 -and $i -le 439)) { "$i $_" } }; "services/billing/paymentVerificationService"; $i=0; Get-Content services/billing/paymentVerificationService.js | ForEach-Object {$i+=1; if (($i -ge 194 -and $i -le 236)) { "$i $_" } }
```

## 11 · Exit 0

Inspected queue, worker loop, leases, entitlement and cache.

```powershell
Set-Location ecommerce-backend/backend; foreach($file in (Get-ChildItem services/jobQueueService.js,workers/index.js,services/workers/*.js,services/cacheService.js -File)){ $i=0; $file.Name; Get-Content $file.FullName | ForEach-Object { "$($i+=1)$i $_" } }
```

## 12 · Exit 0

Traced courier and marketing jobs and searched for cache and deletion operations. No matches for the listed closure terms.

```powershell
Set-Location ecommerce-backend/backend; rg -n 'enqueueJob|courier|entitle|queued|cancel|idempot|processing|sync' services/courierJobService.js controllers/courierController.js services/pathaoSyncJobService.js services/marketing/marketingConsentJobService.js services/customerEmailCampaignService.js
rg -n 'cache\.(get|set|delPattern)|Redis' services controllers middlewares -g '*.js' | Select-Object -First 130
rg -n 'deleteShop|deleteAccount|deleteUser|deleteTenant|Shop\.delete|Account\.delete|permanent|purge|erase|anonymi' routes controllers services
```

## 13 · Exit 0

Read enqueue callers, Job model, platform audit intents, retention and plan sync.

```powershell
Set-Location ecommerce-backend/backend; rg -n -C 1 'enqueueJob\(' controllers services --glob '*.js'
Get-Content models/Job.js,services/platformAuditOutboxService.js,services/billing/activityLogRetentionService.js
Get-Content scripts/sync-subscription-plans.js
```

## 14 · Exit 0

Mapped AI configuration, provider execution and recovery.

```powershell
Set-Location ecommerce-backend/backend; rg -n 'process\.env|safe|allowed|usage|retry|timeout|error|cost|limit|validate|reservation|accounting' config/ai.js services/ai/openaiProviderAdapter.js services/ai/aiGenerationPolicyService.js
rg -n 'provider|reservation|complete|release|retry|failed|cost|accounting|consume|refun|validat|attempt|ambiguous|unknown' services/billing/planUsageService.js services/ai/aiAccountingRecoveryService.js
rg -n 'openai|requestGeneration|generate|callAi|requestAi|generateAi|token|temperature' services --glob '!ai/*.js' | Select-String '(?i)(ai|chat|responses)' | Select-Object -First 100
```

## 15 · Exit 1

PowerShell parser rejected brace shorthand. Repeated with explicit file names in 16.

```powershell
Set-Location ecommerce-backend/backend; foreach($file in (Get-ChildItem config/ai.js,services/ai/{aiGenerationPolicyService,openaiProviderAdapter}.js -File)){ $i=0; $file.Name; Get-Content $file.FullName | ForEach-Object { "$($i+=1)$i $_" } }
```

## 16 · Exit 0

Read AI operation and receipt state. Output clipped. Provider details followed in 17.

```powershell
Set-Location ecommerce-backend/backend; foreach($file in (Get-ChildItem config/ai.js,services/ai/aiGenerationPolicyService.js,services/ai/openaiProviderAdapter.js,services/ai/aiOperationIdentity.js,services/billing/planUsageService.js,services/ai/aiAccountingRecoveryService.js -File)){ $i=0; $file.Name; Get-Content $file.FullName | ForEach-Object { "$($i+=1)$i $_" } }
```

## 17 · Exit 0

Inspected AI multipart inputs, generation, provider session and telemetry.

```powershell
Set-Location ecommerce-backend/backend; "routes/adminRoutes"; $i=0; Get-Content routes/adminRoutes.js | ForEach-Object {$i+=1; if (($i -ge 319 -and $i -le 355) -or ($i -ge 876 -and $i -le 912)) { "$i $_" } }; "controllers/productController"; $i=0; Get-Content controllers/productController.js | ForEach-Object {$i+=1; if (($i -ge 189 -and $i -le 368)) { "$i $_" } }; "services/products/productContentAiService"; $i=0; Get-Content services/products/productContentAiService.js | ForEach-Object {$i+=1; if (($i -ge 622 -and $i -le 759)) { "$i $_" } }; "services/ai/openaiProviderAdapter"; $i=0; Get-Content services/ai/openaiProviderAdapter.js | ForEach-Object {$i+=1; if (($i -ge 89 -and $i -le 168)) { "$i $_" } }; "services/ai/aiHealthService"; $i=0; Get-Content services/ai/aiHealthService.js | ForEach-Object {$i+=1; if (($i -ge 1 -and $i -le 103)) { "$i $_" } }
```

## 18 · Exit 0

Mapped configuration reads, governance, privacy, platform and tenant guards.

```powershell
Set-Location ecommerce-backend/backend; rg -n 'getAiConfig|readAiConfig|AI_ACCOUNTING' app.js workers/index.js config services scripts .env.example
rg -n 'create.*Plan|update.*Plan|activePlan|plan\.name|delete.*Shop|suspend|suspensionReason|isActive|Plan\.update|confirm|onboard|deletion|deleted' controllers/superAdminController.js controllers/superAdminOperationsController.js services/billing/superAdminSubscriptionTransitionService.js
rg -n 'privacy|request|completed|delete' controllers/privacyController.js routes/adminRoutes.js
rg -n 'approval|reason|recent|reauth|billing|support|payment|admin|staff' routes/superAdminRoutes.js
rg -n 'reconciliationEvents|SUBSCRIPTION_CHANGED|PLAN_DOWNGRADED' services/billing/subscriptionEventHandlers.js 
rg -n 'expired|isOperational|allowInactive|subscription' middlewares/tenant.js middlewares/auth.js
```

## 19 · Exit 0

Read tenant lookup, admin transitions, privacy requests and plan lookup.

```powershell
Set-Location ecommerce-backend/backend; foreach($file in (Get-ChildItem middlewares/tenant.js,services/billing/superAdminSubscriptionTransitionService.js,controllers/privacyController.js,services/billing/billingPlanService.js -File)){ $i=0; $file.Name; Get-Content $file.FullName | ForEach-Object { "$($i+=1)$i $_" } }
```

## 20 · Exit 0

Traced public and protected checkout, deletion planning and price listing. Output clipped. Narrower checks followed.

```powershell
Set-Location ecommerce-backend/backend; rg -n 'planAccess|isOperational|approvalStatus|isActive|Subscription|[bB]illing|privacy|DataRequest|checkout|Order' routes/storefrontRoutes.js routes/publicRoutes.js controllers/publicController.js controllers/storeController.js controllers/checkoutOtpController.js
rg -n 'plan|past_due|trial|grace' services/billing/subscriptionService.js | Select-Object -First 60
rg -n 'pre|check|isActive' services/vendorVerificationService.js
rg -n 'privacy|deletion|closed|delete' ../../docs/account-shop-deletion-audit/README.md ../../docs/account-shop-deletion-audit/IMPLEMENTATION_PLAN.md | Select-Object -First 34
Get-Content controllers/publicPlanController.js
rg -n 'requestId|image' ../../ecommerce-admin/src -g '*[Aa]i*' | Select-Object -First 45
```

## 21 · Exit 0

Confirmed checkout handlers, plan state, privacy scope and reconciliation status references.

```powershell
Set-Location ecommerce-backend/backend; rg -n 'createOrder|createPublicOrder|isOperational|billing|isActive|approvalStatus|subscription' controllers/orderController.js controllers/publicController.js app.js services/vendorVerificationService.js
rg -n 'privacyRequests|PLAN_ORDER|productCount|staffAccounts|UNLIMITED|bulkProductTools' config/subscriptionPlans.js
rg -n 'DataRequest|data-request' routes controllers services
rg -n 'currentPeriodEnd|trialEndsAt|trialStartedAt' services/billing/subscriptionService.js
rg -n 'Approval|verification|billing|suspended|Suspended' middlewares/auth.js
rg -n 'running|startedAt' services/billing -g '*.js'
```

## 22 · Exit 0

Reviewed route mounting, checkout entry, trial expiry, plan rollout and cancellation.

```powershell
Set-Location ecommerce-backend/backend; "app"; $i=0; Get-Content app.js | ForEach-Object {$i+=1; if (($i -ge 142 -and $i -le 183)) { "$i $_" } }; "routes/storefrontRoutes"; $i=0; Get-Content routes/storefrontRoutes.js | ForEach-Object {$i+=1; if (($i -ge 189 -and $i -le 213) -or ($i -ge 262 -and $i -le 272)) { "$i $_" } }; "routes/publicRoutes"; $i=0; Get-Content routes/publicRoutes.js | ForEach-Object {$i+=1; if (($i -ge 1 -and $i -le 18)) { "$i $_" } }; "controllers/publicController"; $i=0; Get-Content controllers/publicController.js | ForEach-Object {$i+=1; if (($i -ge 59 -and $i -le 86) -or ($i -ge 276 -and $i -le 312)) { "$i $_" } }; "controllers/orderController"; $i=0; Get-Content controllers/orderController.js | ForEach-Object {$i+=1; if (($i -ge 244 -and $i -le 271)) { "$i $_" } }; "services/billing/subscriptionService"; $i=0; Get-Content services/billing/subscriptionService.js | ForEach-Object {$i+=1; if (($i -ge 128 -and $i -le 146) -or ($i -ge 539 -and $i -le 593)) { "$i $_" } }; "controllers/superAdminController"; $i=0; Get-Content controllers/superAdminController.js | ForEach-Object {$i+=1; if (($i -ge 970 -and $i -le 1113)) { "$i $_" } }; "services/billing/subscriptionEventHandlers"; $i=0; Get-Content services/billing/subscriptionEventHandlers.js | ForEach-Object {$i+=1; if (($i -ge 16 -and $i -le 38)) { "$i $_" } }; "services/billing/subscriptionDowngradeService"; $i=0; Get-Content services/billing/subscriptionDowngradeService.js | ForEach-Object {$i+=1; if (($i -ge 220 -and $i -le 247)) { "$i $_" } }
```

## 23 · Exit 0

Checked shop lookup, order creation, product hooks, image and webhook scope.

```powershell
Set-Location ecommerce-backend/backend; rg -n 'getPublicShopBySubdomain|getShopPlanAccess|Order.create|isOperational|isActive|suspended' controllers/orderController.js controllers/publicController.js services/checkout/checkoutOtpService.js services/orders/orderPricingService.js
rg -n 'createTrial|trialEndsAt|trialStartedAt' controllers/authController.js services/identityService.js
rg -n 'requireProductLimit|reserveQuota|validate|status|Archived' models/Product.js | Select-Object -Last 42
rg -n 'session|enqueueJob|res\.once|startTransaction|commitTransaction|req\.aborted|res.destroyed' controllers/productController.js | Select-Object -First 45
rg -n 'pre|approvalStatus|status|isActive|isOperational|shopOperational' services/shops/featureAccessService.js 
Get-Content services/ai/aiEntityService.js,services/products/productAiImageService.js
rg -n 'raw|secret|recipient|signature|replay|transaction|idempot|messageId|update|not.?found|failed|retry' services/mail/resendWebhookService.js routes/resendWebhookRoutes.js
```

## 24 · Exit 0

Reviewed photo inputs, billing notification scope, cache keys and AI indexes.

```powershell
Set-Location ecommerce-backend/backend; rg -n 'requestId|fingerprint|images|files|webSearch' ../../ecommerce-admin/src/components/products/ProductAiAssistant.jsx
rg -n 'maxAttempts|status|submit|queued|sendMail|idempotency' services/billing/billingNotificationService.js
rg -n 'cacheKey|cache\.get|cache\.set' controllers/storeController.js controllers/storeBuilderController.js services/orders/orderAnalyticsService.js
rg -n 'expires|delete|[Aa]ccount|[Ss]hop' ../../docs/account-shop-deletion-audit/README.md | Select-Object -First 7
rg -n 'metric|index|receipt' models/AiGenerationRequest.js models/PlanUsage.js
rg -n 'reason|risk|summary|shop|active|retention|status' services/billing/subscriptionReconciliationService.js | Select-Object -First 44
rg -n 'privacy|email|phone|tracking|failure' services/ai/growthAiContext.js services/ai/aiContentHistoryService.js services/ai/aiCampaignDraftService.js services/ai/aiContentStorage.js
```

## 25 · Exit 0

Rechecked scheduled publishing, plan usage, AI history and campaign drafts.

```powershell
Set-Location ecommerce-backend/backend; "services/billing/subscriptionReconciliationService"; $i=0; Get-Content services/billing/subscriptionReconciliationService.js | ForEach-Object {$i+=1; if (($i -ge 163 -and $i -le 235) -or ($i -ge 292 -and $i -le 350)) { "$i $_" } }; "services/products/scheduledProductService"; $i=0; Get-Content services/products/scheduledProductService.js | ForEach-Object {$i+=1; if (($i -ge 92 -and $i -le 230)) { "$i $_" } }; "services/billing/subscriptionUsageService"; $i=0; Get-Content services/billing/subscriptionUsageService.js | ForEach-Object {$i+=1; if (($i -ge 1 -and $i -le 128)) { "$i $_" } }; "services/ai/growthAiContext"; $i=0; Get-Content services/ai/growthAiContext.js | ForEach-Object {$i+=1; if (($i -ge 1 -and $i -le 150)) { "$i $_" } }; "services/ai/aiContentHistoryService"; $i=0; Get-Content services/ai/aiContentHistoryService.js | ForEach-Object {$i+=1; if (($i -ge 1 -and $i -le 168)) { "$i $_" } }; "services/ai/aiCampaignDraftService"; $i=0; Get-Content services/ai/aiCampaignDraftService.js | ForEach-Object {$i+=1; if (($i -ge 1 -and $i -le 102)) { "$i $_" } }
```

## 26 · Exit 0

Read AI title and analytics paths, order email and model references. The literal models/Subscription*.js wildcard failed. Subscription model was read in 8.

```powershell
Set-Location ecommerce-backend/backend; rg -n 'productTitle|fields|history|operationId' ../../ecommerce-admin/src/components/products/ProductAiAssistant.jsx services/ai/aiContentStorage.js models/AiContentHistory.js controllers/aiMerchantContentController.js
rg -n 'AI_AGGREGATE|aggregatePrivacyThreshold|count|threshold|pipeline|topLocations|region|topic|alias|privacy|shop_id|shopId' services/adInsightAIService.js controllers/growthController.js | Select-Object -Last 96
rg -n 'privacy|PII|prompt|description|data|merchant' services/collections/collectionAiService.js services/storeSeoAiService.js | Select-Object -First 61
rg -n 'idempotencyKey|session|sendMail|retry|status|\$in' services/orders/orderEmailService.js | Select-Object -First 40
rg -n 'index\(|expireAfter|TTL|retention' models/AuditLog.js models/Subscription*.js models/Job.js
rg -n 'isActive|price|currency|limits' models/VendorPlan.js 
```

## 27 · Exit 0

Reviewed plan schema, startup imports, invoice defaults, plan writes, AI content slots and retention.

```powershell
Set-Location ecommerce-backend/backend; "models/VendorPlan"; $i=0; Get-Content models/VendorPlan.js | ForEach-Object {$i+=1; if (($i -ge 1 -and $i -le 56)) { "$i $_" } }; "app"; $i=0; Get-Content app.js | ForEach-Object {$i+=1; if (($i -ge 1 -and $i -le 46)) { "$i $_" } }; "routes/growthRoutes"; $i=0; Get-Content routes/growthRoutes.js | ForEach-Object {$i+=1; if (($i -ge 1 -and $i -le 58)) { "$i $_" } }; "services/billing/invoiceService"; $i=0; Get-Content services/billing/invoiceService.js | ForEach-Object {$i+=1; if (($i -ge 14 -and $i -le 54)) { "$i $_" } }; "controllers/superAdminController"; $i=0; Get-Content controllers/superAdminController.js | ForEach-Object {$i+=1; if (($i -ge 690 -and $i -le 782) -or ($i -ge 918 -and $i -le 961) -or ($i -ge 1111 -and $i -le 1134)) { "$i $_" } }; "services/ai/aiContentStorage"; $i=0; Get-Content services/ai/aiContentStorage.js | ForEach-Object {$i+=1; if (($i -ge 1 -and $i -le 39)) { "$i $_" } }; "controllers/growthController"; $i=0; Get-Content controllers/growthController.js | ForEach-Object {$i+=1; if (($i -ge 433 -and $i -le 533)) { "$i $_" } }; "controllers/storeController"; $i=0; Get-Content controllers/storeController.js | ForEach-Object {$i+=1; if (($i -ge 176 -and $i -le 201)) { "$i $_" } }; "services/billing/activityLogRetentionService"; $i=0; Get-Content services/billing/activityLogRetentionService.js | ForEach-Object {$i+=1; if (($i -ge 1 -and $i -le 44)) { "$i $_" } }
```

## 28 · Exit 0

Inspected campaign evidence, plan reservation index, admin invoices, scheduling, permissions and billing notices.

```powershell
Set-Location ecommerce-backend/backend; rg -n 'productSnapshot|updatedAt|evidenceWindow|meta:' services/adInsightAIService.js
rg -n 'model.|targets|record|validate|index|user' services/billing/planQuotaReservationService.js models/PlanQuotaReservation.js
rg -n 'session|amount|planId|planSlug|billingCycle|dueDate|scope|shopId|status' controllers/billingController.js | Select-String '11[1-6][0-9]:' 
rg -n 'start|scheduled|count|find|status|time' services/sales/scheduledSaleService.js | Select-Object -Last 55
rg -n 'shipping|update|capture|audit|contact|access|permiss' routes/superAdminRoutes.js routes/superAdminBadgeRoutes.js config/platformPermissions.js middlewares/platformAuthorization.js
Get-Content controllers/aiMerchantContentController.js,services/billing/billingNotificationService.js,models/DataRequest.js
```

## 29 · Exit 0

Compared shop governance route permissions, platform roles and invoice generation.

```powershell
Set-Location ecommerce-backend/backend; "controllers/superAdminController"; $i=0; Get-Content controllers/superAdminController.js | ForEach-Object {$i+=1; if (($i -ge 885 -and $i -le 923)) { "$i $_" } }; "config/platformPermissions"; $i=0; Get-Content config/platformPermissions.js | ForEach-Object {$i+=1; if (($i -ge 1 -and $i -le 14) -or ($i -ge 61 -and $i -le 171)) { "$i $_" } }; "middlewares/platformAuthorization"; $i=0; Get-Content middlewares/platformAuthorization.js | ForEach-Object {$i+=1; if (($i -ge 1 -and $i -le 88)) { "$i $_" } }; "routes/superAdminRoutes"; $i=0; Get-Content routes/superAdminRoutes.js | ForEach-Object {$i+=1; if (($i -ge 62 -and $i -le 134)) { "$i $_" } }; "controllers/billingController"; $i=0; Get-Content controllers/billingController.js | ForEach-Object {$i+=1; if (($i -ge 1119 -and $i -le 1162)) { "$i $_" } }; "services/superAdminEmailService"; $i=0; Get-Content services/superAdminEmailService.js | ForEach-Object {$i+=1; if (($i -ge 1 -and $i -le 132)) { "$i $_" } }
```

## 30 · Exit 0

Verified platform role recognition, retry controls and existing tests.

```powershell
Set-Location ecommerce-backend/backend; rg -n 'PlatformOps|BillingAdmin|platformRole|isPlatformRole|PLATFORM_ROLES|SuperAdmin|SupportAgent' models/User.js models/Account.js middlewares/auth.js controllers/authController.js scripts/bootstrap-super-admin.js controllers/superAdminRegistration.js services/identityService.js
rg -n 'retryReconciliation|running|lockedAt|stale|status|entitlement' controllers/superAdminOperationsController.js | Select-Object -First 78
rg -n 'permission|billing|plan' tests/super-admin-production-hardening.test.js | Select-Object -First 38
rg -n 'submit|invoice|renew' ../../ecommerce-admin/src -g '*Billing*' | Select-String 'dueDate|newInvoice|createInvoice' | Select-Object -First 24
```

## 31 · Exit 0

Reviewed recovery selectors, event dispatch, platform reports and shop detail.

```powershell
Set-Location ecommerce-backend/backend; "controllers/superAdminOperationsController"; $i=0; Get-Content controllers/superAdminOperationsController.js | ForEach-Object {$i+=1; if (($i -ge 111 -and $i -le 151) -or ($i -ge 321 -and $i -le 368)) { "$i $_" } }; "services/billing/subscriptionDowngradeService"; $i=0; Get-Content services/billing/subscriptionDowngradeService.js | ForEach-Object {$i+=1; if (($i -ge 80 -and $i -le 123) -or ($i -ge 385 -and $i -le 416)) { "$i $_" } }; "services/billing/subscriptionReconciliationService"; $i=0; Get-Content services/billing/subscriptionReconciliationService.js | ForEach-Object {$i+=1; if (($i -ge 583 -and $i -le 623)) { "$i $_" } }; "services/billing/subscriptionEvents"; $i=0; Get-Content services/billing/subscriptionEvents.js | ForEach-Object {$i+=1; if (($i -ge 1 -and $i -le 112)) { "$i $_" } }; "services/events/domainEventBus"; $i=0; Get-Content services/events/domainEventBus.js | ForEach-Object {$i+=1; if (($i -ge 1 -and $i -le 119)) { "$i $_" } }; "controllers/superAdminController"; $i=0; Get-Content controllers/superAdminController.js | ForEach-Object {$i+=1; if (($i -ge 146 -and $i -le 183) -or ($i -ge 366 -and $i -le 455) -or ($i -ge 537 -and $i -le 607)) { "$i $_" } }; "controllers/billingController"; $i=0; Get-Content controllers/billingController.js | ForEach-Object {$i+=1; if (($i -ge 763 -and $i -le 849)) { "$i $_" } }
```

## 32 · Exit 0

Compared serialized fields and refund aggregation with frontend labels and providers. Output clipped. Selected fields rechecked in 33.

```powershell
Set-Location ecommerce-backend/backend; rg -n 'serialize(Verification|Payment|Invoice|PlatformAudit|Owner|Subscription)|internal|transactionId|senderNumber|adminNote|nidNumber|amount|actor' services/superAdmin/superAdminSerializers.js
rg -n 'refunded|refund|status|provider' models/PaymentTransaction.js routes/superAdminBillingRoutes.js services/billing controllers/billingController.js
rg -n 'platformRevenue|grossMerchandiseValue|subscriptionRevenue|GMV' ../../ecommerce-admin/src/pages/superadmin
rg -n 'isDeleted|aggregate|pre\(' models/Order.js
rg -n 'getAiConfig\(' controllers/growthController.js
rg -n 'isDeleted|status|isActive|approval' models/Shop.js | Select-Object -First 24
rg -n 'restore|set|key|timeout|otp|provider|status|webhook' services/mail/mailService.js services/mail/providers/resendProvider.js services/sms/smsProviderService.js | Select-Object -First 66
```

## 33 · Exit 0

Checked proof and note projection, hold semantics, access intersection and product hooks.

```powershell
Set-Location ecommerce-backend/backend; "models/PaymentTransaction"; $i=0; Get-Content models/PaymentTransaction.js | ForEach-Object {$i+=1; if (($i -ge 32 -and $i -le 97)) { "$i $_" } }; "services/superAdmin/superAdminSerializers"; $i=0; Get-Content services/superAdmin/superAdminSerializers.js | ForEach-Object {$i+=1; if (($i -ge 203 -and $i -le 232) -or ($i -ge 420 -and $i -le 447)) { "$i $_" } }; "controllers/superAdminController"; $i=0; Get-Content controllers/superAdminController.js | ForEach-Object {$i+=1; if (($i -ge 516 -and $i -le 542)) { "$i $_" } }; "services/billing/subscriptionService"; $i=0; Get-Content services/billing/subscriptionService.js | ForEach-Object {$i+=1; if (($i -ge 20 -and $i -le 31)) { "$i $_" } }; "services/billing/planQuotaReservationService"; $i=0; Get-Content services/billing/planQuotaReservationService.js | ForEach-Object {$i+=1; if (($i -ge 3 -and $i -le 17)) { "$i $_" } }; "services/shops/featureAccessService"; $i=0; Get-Content services/shops/featureAccessService.js | ForEach-Object {$i+=1; if (($i -ge 79 -and $i -le 126)) { "$i $_" } }; "models/Shop"; $i=0; Get-Content models/Shop.js | ForEach-Object {$i+=1; if (($i -ge 264 -and $i -le 285)) { "$i $_" } }; "services/billing/subscriptionReconciliationService"; $i=0; Get-Content services/billing/subscriptionReconciliationService.js | ForEach-Object {$i+=1; if (($i -ge 303 -and $i -le 322)) { "$i $_" } }; "models/Product"; $i=0; Get-Content models/Product.js | ForEach-Object {$i+=1; if (($i -ge 223 -and $i -le 250)) { "$i $_" } }
```

## 34 · Exit 0

Traced proof links, support checks, mail delivery, product cleanup and conversion references.

```powershell
Set-Location ecommerce-backend/backend; rg -n 'proofAvailable|screenshotUrl|proof|accept' controllers/billingController.js ../../ecommerce-admin/src/pages/superadmin/SuperAdminBilling.jsx
rg -n 'role|permission|ticket|account|active' middlewares/supportAuth.js routes/supportRoutes.js | Select-Object -First 36
rg -n 'PLATFORM_ROLES|billing|payment|suspended|inactive' middlewares/auth.js
rg -n 'notify|idempoten|retry|sendMail|attempt' services/mail/mailService.js services/mail/providers/resendProvider.js services/mail/campaignReconciliationService.js
rg -n 'delete|retain|draft|history|session' controllers/productController.js | Select-String -Pattern 'Ai|History|deleteProduct|isDeleted'
rg -n 'refunded|updatedAt|revenue|gross|approval|paid' controllers/superAdminOperationsController.js services/billing/billingDisplayService.js 
rg -n 'process|deadline|expires|run|update|activate|session' services/billing/subscriptionWarningService.js services/billing/beginnerConversionService.js | Select-Object -Last 40
```

## 35 · Exit 0

Read billing proof, provider reconciliation, support and conversion services.

```powershell
Set-Location ecommerce-backend/backend; "controllers/billingController"; $i=0; Get-Content controllers/billingController.js | ForEach-Object {$i+=1; if (($i -ge 193 -and $i -le 226) -or ($i -ge 1004 -and $i -le 1042)) { "$i $_" } }; "services/mail/campaignReconciliationService"; $i=0; Get-Content services/mail/campaignReconciliationService.js | ForEach-Object {$i+=1; if (($i -ge 1 -and $i -le 106)) { "$i $_" } }; "middlewares/supportAuth"; $i=0; Get-Content middlewares/supportAuth.js | ForEach-Object {$i+=1; if (($i -ge 1 -and $i -le 54)) { "$i $_" } }; "services/billing/beginnerConversionService"; $i=0; Get-Content services/billing/beginnerConversionService.js | ForEach-Object {$i+=1; if (($i -ge 340 -and $i -le 396)) { "$i $_" } }; "services/billing/subscriptionWarningService"; $i=0; Get-Content services/billing/subscriptionWarningService.js | ForEach-Object {$i+=1; if (($i -ge 1 -and $i -le 99)) { "$i $_" } }; "services/billing/subscriptionAnalyticsService"; $i=0; Get-Content services/billing/subscriptionAnalyticsService.js | ForEach-Object {$i+=1; if (($i -ge 1 -and $i -le 127)) { "$i $_" } }; "controllers/productController"; $i=0; Get-Content controllers/productController.js | ForEach-Object {$i+=1; if (($i -ge 1076 -and $i -le 1096)) { "$i $_" } }
```

## 36 · Exit 0

Confirmed permission comparison and route guards, billing display, webhook delivery checks.

```powershell
Set-Location ecommerce-backend/backend; "middlewares/supportAuth"; $i=0; Get-Content middlewares/supportAuth.js | ForEach-Object {$i+=1; if (($i -ge 55 -and $i -le 91)) { "$i $_" } }; "routes/supportRoutes"; $i=0; Get-Content routes/supportRoutes.js | ForEach-Object {$i+=1; if (($i -ge 49 -and $i -le 80)) { "$i $_" } }; "services/billing/subscriptionService"; $i=0; Get-Content services/billing/subscriptionService.js | ForEach-Object {$i+=1; if (($i -ge 57 -and $i -le 108)) { "$i $_" } }; "controllers/billingController"; $i=0; Get-Content controllers/billingController.js | ForEach-Object {$i+=1; if (($i -ge 227 -and $i -le 288)) { "$i $_" } }; "services/mail/resendWebhookService"; $i=0; Get-Content services/mail/resendWebhookService.js | ForEach-Object {$i+=1; if (($i -ge 1 -and $i -le 35) -or ($i -ge 82 -and $i -le 134)) { "$i $_" } }
```

## 37 · Exit 0

Parsed 33 issue objects and checked 177 source ranges across 68 files. No invalid ranges reported. Gross estimate 87 engineer-days.

```powershell
Set-Location ecommerce-backend/backend; Set-Location ../..
$issues=Get-Content -Raw docs/audit/platform.json | ConvertFrom-Json
$paths=@{}
$n=0
foreach($issue in $issues){foreach($r in $issue.refs){$n++; $p,$l=$r.Split(':'); $a,$b=$l.Split('-'); if(!$b){$b=$a}; if(!$paths.ContainsKey($p)){$paths[$p]=@(Get-Content -LiteralPath $p)}; if([int]$a -lt 1 -or [int]$b -gt $paths[$p].Count -or [int]$a -gt [int]$b){ "Invalid reference $r" }; "$($issue.id) $($p.Split('/')[-1]) $l "+$paths[$p][[int]$a-1].Trim().Substring(0,[Math]::Min(62,$paths[$p][[int]$a-1].Trim().Length))}}
"$n ranges in $($paths.Count) files"
$issues | Group-Object severity | Format-Table Name,Count
$issues | Group-Object confidence | Format-Table Name,Count
$issues | Measure-Object -Property effort -Sum
```

## 38 · Exit 0

Second pass on platform roles, support tests, scheduled product status, audit scope and welcome delivery.

```powershell
Set-Location ecommerce-backend/backend; rg -n 'shop|role|recent|plan|validation|session' routes/superAdminRoutes.js middlewares/auth.js | Select-Object -First 58
rg -n 'readAssigned|readAll|SupportLead|TechnicalSupport' tests/support-center.test.js controllers/supportController.js services/support/supportConstants.js
rg -n 'billing|subscription|grace|activate|cancel' tests/subscription-lifecycle-safety.test.js tests/billing-core.test.js | Select-Object -First 50
rg -n 'planArchive|scheduled|status|limits|quota' services/products/scheduledProductService.js services/billing/subscriptionReconciliationService.js | Select-Object -First 42
rg -n 'new|scope|actor|tenant|event|shopId' services/billing/subscriptionAuditService.js | Select-Object -First 30
rg -n 'auth|send|receipt|timeout|provider|status|job|queue|idempotency' services/registrationNotificationService.js | Select-Object -Last 37
```

## 39 · Exit 0

Rechecked subscription timeline scoping, billing display, plan limits, schedules and role-independent records.

```powershell
Set-Location ecommerce-backend/backend; Get-Content services/billing/subscriptionAuditService.js,services/billing/billingDisplayService.js
rg -n 'config|aggregate|sum|count|new|matched|updated|amount|price' controllers/superAdminOperationsController.js | Select-String '62[0-9]:|63[0-9]:|64[0-9]:|65[0-9]:'
rg -n 'threshold|usage|month|plan|upgrade' services/billing/quotaResponseService.js | Select-Object -First 23
rg -n 'features|capabilities|access|unavailable|limit|theme' services/billing/storeBuilderPlanService.js | Select-Object -First 41
rg -n 'token|hash|otp|signup|bucket|provider|clear|status' services/registrationOtpService.js | Select-Object -Last 23
rg -n 'name|time|title|idempotency|ttl|scheduled' services/products/scheduledProductService.js | Select-Object -First 19
rg -n 'price|limits|productCount|imagesPerProduct|staffAccounts|activityLogRetentionDays|aiProductCreationsPerWeek|monthlyPrice|yearlyPrice' config/subscriptionPlans.js
```

## 40 · Exit 0

Verified AI route guards, migration prerequisites and existing test definitions.

```powershell
Set-Location ecommerce-backend/backend; rg -n 'beginAiGeneration|completeAiGeneration|failAiGeneration|requireShopFeature|Limiter|generate' routes/storeBuilderRoutes.js routes/collectionRoutes.js controllers/storeBuilderController.js controllers/collectionController.js
rg -n 'session|ledger|db|migrate|dryRun|--apply|write|index|usage|danger' scripts/migrate-ai-accounting.js scripts/migrate-ai-content-indexes.js | Select-Object -First 40
rg -n 'test\(' tests/integration/ai-accounting.integration.test.js tests/integration/ai-http.integration.test.js tests/ai-accounting.test.js tests/ai-provider-adapter.test.js tests/integration/billing-hardening.integration.test.js tests/phase2-scheduling-runtime.test.js | Select-Object -First 49
rg -n 'model|fields|hash|ai|secret' ../../ecommerce-admin/src/components/products/ProductAiAssistant.jsx | Select-String -Pattern 'requestId|webSearchEnabled|images|imagesForStatus' | Select-Object -First 15
Get-Content services/billing/storeBuilderPlanService.js | Select-Object -First 40
```

## 41 · Exit 0

Validated 53 ranges in platform review notes and reparsed the 33 issue records. No invalid ranges reported.

```powershell
Set-Location ecommerce-backend/backend; $notes=Get-Content -Raw ../../docs/audit/platform-review.md
$issues=Get-Content -Raw ../../docs/audit/platform.json | ConvertFrom-Json
$seen=([regex]::Matches($notes, 'PL-\d+')).Value | Sort-Object -Unique
"Notes IDs "+($seen -join ' ')
$checked=0
foreach($reference in [regex]::Matches($notes, '([a-zA-Z0-9_./-]+\.(?:js|md)):([\d,-]+)')) {
  $source=$reference.Groups[1].Value
  if ($source.StartsWith("docs/")) {$source="../../"+$source}
  $total=@(Get-Content -LiteralPath $source).Count
  foreach ($range in $reference.Groups[2].Value.Split(',')) {
    $checked++
    $a,$b=$range.Split('-')
    if (!$b) {$b=$a}
    if ([int]$b -gt $total -or [int]$a -lt 1 -or [int]$a -gt [int]$b) { "Invalid reference $source $range" }
  }
}
"Checked $checked ranges and $($issues.Count) issues"
Get-Content routes/storeBuilderRoutes.js | Select-Object -Skip 119 -First 15
Get-Content services/products/productAiImageService.js | Select-Object -Last 8
```
