# Commerce review command ledger

PowerShell submissions are recorded verbatim in order, relative to the repository root. Exit codes refer to the complete shell submission. A zero exit does not establish that each subcommand matched. Entries 02, 13 and 16 identify truncation or partial errors and recovery. Raw source and customer data have not been copied into the ledger. No application scripts, dependency installs, builds, tests, database operations or outbound requests were run by this reviewer.

Local documentation edits used the patch tool. It created the commerce issue data, adjusted four severity labels after review, and wrote the narrative and this ledger. These edits were restricted to `docs/audit/`. The central reviewer may consolidate the module data into the master register. Time checks and in-memory preparation used no shell commands.

## 01  ·  Exit 0

Tracked routes, models, commerce services and tests enumerated.

```powershell
Set-Location ecommerce-backend/backend
git ls-files controllers services models routes tests | Sort-Object
```

## 02  ·  Exit 0

Read order controller, pricing and order model. Tool output was truncated. Missing cancellation and transition lines were inspected in entry 03.

```powershell
Set-Location ecommerce-backend/backend
$files = 'controllers/orderController.js','services/orders/orderPricingService.js','models/Order.js'
foreach ($f in $files){$i=0;$f;Get-Content $f | ForEach-Object {$i++;if ($_.Trim()){ "$i $_" }}}
```

## 03  ·  Exit 0

Checked order transitions, shipping rates, atomic stock and coupon calculations.

```powershell
Set-Location ecommerce-backend/backend
$i=0;"controllers/orderController";Get-Content controllers/orderController.js | ForEach-Object {$i++;if ($i -ge 498 -and $i -le 653 -and $_.Trim()){ "$i $_" }}
$i=0;"services/orders/orderStatusService";Get-Content services/orders/orderStatusService.js | ForEach-Object {$i++;if ($i -ge 1 -and $i -le 99999 -and $_.Trim()){ "$i $_" }}
$i=0;"validations/orderValidation";Get-Content validations/orderValidation.js | ForEach-Object {$i++;if ($i -ge 1 -and $i -le 99999 -and $_.Trim()){ "$i $_" }}
$i=0;"services/inventoryStockService";Get-Content services/inventoryStockService.js | ForEach-Object {$i++;if ($i -ge 1 -and $i -le 99999 -and $_.Trim()){ "$i $_" }}
$i=0;"services/orders/shippingRateService";Get-Content services/orders/shippingRateService.js | ForEach-Object {$i++;if ($i -ge 1 -and $i -le 99999 -and $_.Trim()){ "$i $_" }}
$i=0;"services/promotionService";Get-Content services/promotionService.js | ForEach-Object {$i++;if ($i -ge 1 -and $i -le 99999 -and $_.Trim()){ "$i $_" }}
```

## 04  ·  Exit 0

Traced return state, settlement, facts, coupon allocation and calendar logic.

```powershell
Set-Location ecommerce-backend/backend
$i=0;"controllers/returnController";Get-Content controllers/returnController.js | ForEach-Object {$i++;if ($i -ge 1 -and $i -le 99999 -and $_.Trim()){ "$i $_" }}
$i=0;"services/returns/returnSettlementService";Get-Content services/returns/returnSettlementService.js | ForEach-Object {$i++;if ($i -ge 1 -and $i -le 99999 -and $_.Trim()){ "$i $_" }}
$i=0;"services/orders/financialFactService";Get-Content services/orders/financialFactService.js | ForEach-Object {$i++;if ($i -ge 1 -and $i -le 99999 -and $_.Trim()){ "$i $_" }}
$i=0;"services/orders/reportingMetrics";Get-Content services/orders/reportingMetrics.js | ForEach-Object {$i++;if ($i -ge 1 -and $i -le 99999 -and $_.Trim()){ "$i $_" }}
```

## 05  ·  Exit 0

Compared payment writes, promotion controls, purchase-order stock and checkout identities.

```powershell
Set-Location ecommerce-backend/backend
rg -n 'payment\.status|paidAt|cancelOrder|cancelMy|cancelCustomer|checkoutIdempotencyKey|FIRST_ORDER|BUY_X_GET_Y|buyXGetY' controllers routes services models ../../ecommerce-admin/src ../../ecommerce-storefront/src
rg -n 'exports\.|\\.stock|inventory|status|variant|session\b' controllers/purchaseOrderController.js
```

## 06  ·  Exit 0

Traced guest orders, storefront route bindings and promotion schema.

```powershell
Set-Location ecommerce-backend/backend
$i=0;"controllers/publicController";Get-Content controllers/publicController.js | ForEach-Object {$i++;if ($i -ge 298 -and $i -le 738 -and $_.Trim()){ "$i $_" }}
$i=0;"routes/storefrontRoutes";Get-Content routes/storefrontRoutes.js | ForEach-Object {$i++;if ($i -ge 1 -and $i -le 99999 -and $_.Trim()){ "$i $_" }}
$i=0;"models/Promotion";Get-Content models/Promotion.js | ForEach-Object {$i++;if ($i -ge 1 -and $i -le 99999 -and $_.Trim()){ "$i $_" }}
$i=0;"controllers/promotionController";Get-Content controllers/promotionController.js | ForEach-Object {$i++;if ($i -ge 1 -and $i -le 99999 -and $_.Trim()){ "$i $_" }}
```

## 07  ·  Exit 0

Read promotion authorization, tracking tokens, public cancellation and response projections.

```powershell
Set-Location ecommerce-backend/backend
$i=0;"routes/promotionRoutes";Get-Content routes/promotionRoutes.js | ForEach-Object {$i++;if ($i -ge 1 -and $i -le 99999 -and $_.Trim()){ "$i $_" }}
$i=0;"controllers/publicController";Get-Content controllers/publicController.js | ForEach-Object {$i++;if ($i -ge 740 -and $i -le 1230 -and $_.Trim()){ "$i $_" }}
$i=0;"services/orders/orderAccessService";Get-Content services/orders/orderAccessService.js | ForEach-Object {$i++;if ($i -ge 1 -and $i -le 99999 -and $_.Trim()){ "$i $_" }}
$i=0;"services/orderPrivacyService";Get-Content services/orderPrivacyService.js | ForEach-Object {$i++;if ($i -ge 1 -and $i -le 99999 -and $_.Trim()){ "$i $_" }}
```

## 08  ·  Exit 0

Matched mounts, identity middleware and storefront payment controls against routes.

```powershell
Set-Location ecommerce-backend/backend
rg -n 'shop_id|sanitize|immutable|plugin|promotion|cancel|order|return' app.js middlewares routes/adminRoutes.js routes/publicRoutes.js
rg -n 'createPublicOrder|idempotencyKey|phoneVerificationToken|orderId|checkoutSessionId|paymentMethod|COD' ../../ecommerce-storefront/src -g '*checkout*' -g '*Checkout*' -g '*page.jsx' | Select-Object -First 90
rg -n 'cancelOrder|cancel.*order|orders/.*cancel|status.*Cancelled' ../../ecommerce-admin/src
```

## 09  ·  Exit 0

Read guest validation, customer returns, proof metadata and marketing consent.

```powershell
Set-Location ecommerce-backend/backend
$i=0;"app";Get-Content app.js | ForEach-Object {$i++;if ($i -ge 80 -and $i -le 183 -and $_.Trim()){ "$i $_" }}
$i=0;"controllers/publicController";Get-Content controllers/publicController.js | ForEach-Object {$i++;if ($i -ge 49 -and $i -le 295 -and $_.Trim()){ "$i $_" }}
$i=0;"controllers/publicController";Get-Content controllers/publicController.js | ForEach-Object {$i++;if ($i -ge 1236 -and $i -le 1400 -and $_.Trim()){ "$i $_" }}
$i=0;"services/checkout/checkoutOtpService";Get-Content services/checkout/checkoutOtpService.js | ForEach-Object {$i++;if ($i -ge 1 -and $i -le 99999 -and $_.Trim()){ "$i $_" }}
$i=0;"services/marketing/marketingPreferenceService";Get-Content services/marketing/marketingPreferenceService.js | ForEach-Object {$i++;if ($i -ge 1 -and $i -le 155 -and $_.Trim()){ "$i $_" }}
```

## 10  ·  Exit 0

Compared product hooks, inventory writers, checkout retry key and return schema.

```powershell
Set-Location ecommerce-backend/backend
rg -n 'isDeleted|inventory\.stock|stock|pre\(|price|status|variants|version|index\(' models/Product.js
rg -n '^exports|^const .*=>|\.stock|stock: |\.variants|\.save\(|updateOne|findOneAnd|deleteOne|deleteMany|transaction|session\.' controllers/productController.js controllers/inventory.js
rg -n 'idempotency|Idempotency|cartItem|shipping\b|price|Price|subtotal|total\b|amount' -- '../../ecommerce-storefront/src/app/[subdomain]/checkout/page.jsx'
Get-Content models/ReturnRequest.js
```

## 11  ·  Exit 0

Read product validation, visibility, deletion, undo and import paths.

```powershell
Set-Location ecommerce-backend/backend
$i=0;"models/Product";Get-Content models/Product.js | ForEach-Object {$i++;if ($i -ge 225 -and $i -le 282 -and $_.Trim()){ "$i $_" }}
$i=0;"controllers/productController";Get-Content controllers/productController.js | ForEach-Object {$i++;if ($i -ge 922 -and $i -le 1011 -and $_.Trim()){ "$i $_" }}
$i=0;"controllers/productController";Get-Content controllers/productController.js | ForEach-Object {$i++;if ($i -ge 1070 -and $i -le 1116 -and $_.Trim()){ "$i $_" }}
$i=0;"controllers/productController";Get-Content controllers/productController.js | ForEach-Object {$i++;if ($i -ge 1302 -and $i -le 1407 -and $_.Trim()){ "$i $_" }}
$i=0;"services/products/catalogImport";Get-Content services/products/catalogImport.js | ForEach-Object {$i++;if ($i -ge 1 -and $i -le 99999 -and $_.Trim()){ "$i $_" }}
$i=0;"services/products/bulkProductUpdates";Get-Content services/products/bulkProductUpdates.js | ForEach-Object {$i++;if ($i -ge 1 -and $i -le 99999 -and $_.Trim()){ "$i $_" }}
```

## 12  ·  Exit 0

Checked bulk permissions, variant operations and quota middleware.

```powershell
Set-Location ecommerce-backend/backend
$i=0;"routes/adminRoutes";Get-Content routes/adminRoutes.js | ForEach-Object {$i++;if ($i -ge 904 -and $i -le 1005 -and $_.Trim()){ "$i $_" }}
$i=0;"controllers/productController";Get-Content controllers/productController.js | ForEach-Object {$i++;if ($i -ge 1202 -and $i -le 1279 -and $_.Trim()){ "$i $_" }}
$i=0;"services/products/productVariantService";Get-Content services/products/productVariantService.js | ForEach-Object {$i++;if ($i -ge 1 -and $i -le 300 -and $_.Trim()){ "$i $_" }}
$i=0;"middlewares/billingGate";Get-Content middlewares/billingGate.js | ForEach-Object {$i++;if ($i -ge 85 -and $i -le 137 -and $_.Trim()){ "$i $_" }}
```

## 13  ·  Exit 0

Captured courier, quota and profile paths. An rg wildcard in the config path was invalid on Windows. Entry 14 repeated the configuration search.

```powershell
Set-Location ecommerce-backend/backend
rg -n 'productCount|limit|planArchive|reserveQuota|Archive|Archived' controllers/productController.js config/subscription*.js services/billing/subscriptionReconciliationService.js
rg -n 'status|sync|shipment|payment|amount_|trackingId|Order\.|queue|shop_id|^exports|\.save\(' controllers/courierController.js services/pathaoSyncJobService.js services/courierJobService.js
rg -n 'status|send|Delivery|transaction|catch|throw' services/inventoryLowStockAlertService.js services/notificationService.js services/cacheService.js
rg -n 'shop_id|phone|unique|email|password' models/User.js
```

## 14  ·  Exit 0

Read plan feature flags, courier defaults, integration assertions and tenant guards.

```powershell
Set-Location ecommerce-backend/backend
rg -n 'productCount|bulkProductTools|slug:' config
rg -n 'track|total|cod|collect|merchant|invoice|payment|price|cash|amount' services/redx/redxService.js services/pathaoSyncJobService.js ../../ecommerce-admin/src/pages/dashboard/orders
rg -n 'isActive|verification|confirmed|payment|return|rollback|restock|cancel|quota|duplicate|discount' tests/integration/checkout-order-safety.integration.test.js tests/integration/financial-ledger.integration.test.js tests/integration/catalog-bulk.integration.test.js
rg -n 'lowStock|reservedStock|trackQuantity|allowOversell|variants|sellingPrice|sku|costPrice' validations/productValidation.js
rg -n 'isActive|return|status|flag|plan|verify|approval' middlewares/tenant.js
```

## 15  ·  Exit 0

Compared product hooks, courier workers, purchase receipt, alerts and stock changes.

```powershell
Set-Location ecommerce-backend/backend
$i=0;"models/Product";Get-Content models/Product.js | ForEach-Object {$i++;if ($i -ge 110 -and $i -le 154 -and $_.Trim()){ "$i $_" }}
$i=0;"models/Product";Get-Content models/Product.js | ForEach-Object {$i++;if ($i -ge 280 -and $i -le 310 -and $_.Trim()){ "$i $_" }}
$i=0;"services/redx/redxService";Get-Content services/redx/redxService.js | ForEach-Object {$i++;if ($i -ge 77 -and $i -le 94 -and $_.Trim()){ "$i $_" }}
$i=0;"services/pathaoSyncJobService";Get-Content services/pathaoSyncJobService.js | ForEach-Object {$i++;if ($i -ge 16 -and $i -le 108 -and $_.Trim()){ "$i $_" }}
$i=0;"services/courierJobService";Get-Content services/courierJobService.js | ForEach-Object {$i++;if ($i -ge 8 -and $i -le 69 -and $_.Trim()){ "$i $_" }}
$i=0;"controllers/purchaseOrderController";Get-Content controllers/purchaseOrderController.js | ForEach-Object {$i++;if ($i -ge 1 -and $i -le 179 -and $_.Trim()){ "$i $_" }}
$i=0;"services/inventoryLowStockAlertService";Get-Content services/inventoryLowStockAlertService.js | ForEach-Object {$i++;if ($i -ge 111 -and $i -le 229 -and $_.Trim()){ "$i $_" }}
$i=0;"controllers/inventory";Get-Content controllers/inventory.js | ForEach-Object {$i++;if ($i -ge 1 -and $i -le 67 -and $_.Trim()){ "$i $_" }}
```

## 16  ·  Exit 0

Located report paths, rollup and purchase-order references. Two Get-Content paths were incorrectly passed as positional arguments. Entry 17 read both files.

```powershell
Set-Location ecommerce-backend/backend
Get-Content models/InventoryLog.js routes/purchaseOrderRoutes.js
rg -n 'checkout|order|report|sale|customer|^const |^exports\.' services/orders/salesReportService.js services/orders/orderAnalyticsService.js | Select-Object -First 170
rg -n 'res\.json|\.aggregate|totalRevenue|\.price|amount|discount|totalProfit|profit|sales|Delivered|Returned|gross|netRevenue' controllers/inventory.js controllers/analyticsController.js controllers/growthController.js scripts/runAnalyticsRollup.js 
rg -n 'purchaseOrderRoutes|purchaseOrderController|createPO|receivePO|Supplier' app.js routes controllers services
```

## 17  ·  Exit 0

Checked inventory routes, purchase router, sales report, analytics and dashboard output.

```powershell
Set-Location ecommerce-backend/backend
$i=0;"routes/inventory";Get-Content routes/inventory.js | ForEach-Object {$i++;if ($i -ge 1 -and $i -le 99999 -and $_.Trim()){ "$i $_" }}
$i=0;"controllers/inventory";Get-Content controllers/inventory.js | ForEach-Object {$i++;if ($i -ge 138 -and $i -le 253 -and $_.Trim()){ "$i $_" }}
$i=0;"controllers/inventory";Get-Content controllers/inventory.js | ForEach-Object {$i++;if ($i -ge 300 -and $i -le 324 -and $_.Trim()){ "$i $_" }}
$i=0;"models/InventoryLog";Get-Content models/InventoryLog.js | ForEach-Object {$i++;if ($i -ge 1 -and $i -le 99999 -and $_.Trim()){ "$i $_" }}
$i=0;"routes/purchaseOrderRoutes";Get-Content routes/purchaseOrderRoutes.js | ForEach-Object {$i++;if ($i -ge 1 -and $i -le 99999 -and $_.Trim()){ "$i $_" }}
$i=0;"services/orders/salesReportService";Get-Content services/orders/salesReportService.js | ForEach-Object {$i++;if ($i -ge 1 -and $i -le 99999 -and $_.Trim()){ "$i $_" }}
$i=0;"controllers/analyticsController";Get-Content controllers/analyticsController.js | ForEach-Object {$i++;if ($i -ge 1 -and $i -le 99999 -and $_.Trim()){ "$i $_" }}
$i=0;"services/orders/orderAnalyticsService";Get-Content services/orders/orderAnalyticsService.js | ForEach-Object {$i++;if ($i -ge 90 -and $i -le 120 -and $_.Trim()){ "$i $_" }}
$i=0;"services/orders/orderAnalyticsService";Get-Content services/orders/orderAnalyticsService.js | ForEach-Object {$i++;if ($i -ge 234 -and $i -le 252 -and $_.Trim()){ "$i $_" }}
```

## 18  ·  Exit 0

Compared report and staff permissions, SKU behavior, caches and receipts.

```powershell
Set-Location ecommerce-backend/backend
rg -n 'getDashboard|analytics|revenue|requireShopFeature|requirePermission' routes/analyticsRoutes.js routes/adminRoutes.js routes/growthRoutes.js
rg -n 'dashboard|analytics|requireShopFeature' config/subscriptionPlans.js
rg -n 'sku|SKU|isActive' helpers/variantMatrix.js services/products/publicProductQueryService.js services/publicProductSerializer.js
rg -n 'sku|SKU' ../../ecommerce-admin/src/pages/dashboard/products -g '*.jsx' | Select-Object -First 30
rg -n 'cache\.|cacheKey|storefront:|delPattern|\.get\(' controllers/storeController.js controllers/productController.js services/orders/orderQueryService.js
rg -n 'purchas[eE](-o|O)|supplier' ../../ecommerce-admin/src
rg -n '^exports|^const|status|delivered' services/orders/orderEmailService.js
```

## 19  ·  Exit 0

Traced receipt recipient projection, dashboard cache key, product and order query filters.

```powershell
Set-Location ecommerce-backend/backend
$i=0;"services/orders/orderEmailService";Get-Content services/orders/orderEmailService.js | ForEach-Object {$i++;if ($i -ge 15 -and $i -le 38 -and $_.Trim()){ "$i $_" }}
$i=0;"services/orders/orderEmailService";Get-Content services/orders/orderEmailService.js | ForEach-Object {$i++;if ($i -ge 100 -and $i -le 129 -and $_.Trim()){ "$i $_" }}
$i=0;"services/orders/orderQueryService";Get-Content services/orders/orderQueryService.js | ForEach-Object {$i++;if ($i -ge 1 -and $i -le 58 -and $_.Trim()){ "$i $_" }}
$i=0;"services/publicProductSerializer";Get-Content services/publicProductSerializer.js | ForEach-Object {$i++;if ($i -ge 1 -and $i -le 145 -and $_.Trim()){ "$i $_" }}
$i=0;"controllers/storeController";Get-Content controllers/storeController.js | ForEach-Object {$i++;if ($i -ge 174 -and $i -le 205 -and $_.Trim()){ "$i $_" }}
$i=0;"routes/adminRoutes";Get-Content routes/adminRoutes.js | ForEach-Object {$i++;if ($i -ge 1009 -and $i -le 1048 -and $_.Trim()){ "$i $_" }}
$i=0;"services/products/publicProductQueryService";Get-Content services/products/publicProductQueryService.js | ForEach-Object {$i++;if ($i -ge 1 -and $i -le 76 -and $_.Trim()){ "$i $_" }}
```

## 20  ·  Exit 0

Compared scheduled discount logic, cart normalization, visibility and test scenarios.

```powershell
Set-Location ecommerce-backend/backend
rg -n 'BOOTSTRAP_CACHE_TTL_SECONDS|applyScheduledSales|^exports|getSingleProduct|\.lean\(' controllers/storeController.js
rg -n 'Stock|price|discount|scope|scope|applyScheduled|unitPrice|duration|startsAt|endsAt|status:' services/sales/scheduledSaleService.js
rg -n 'price|priceOverride|getCartItemPrice|salePrice' ../../packages/storefront-renderer/normalizeProduct.js
rg -n 'rollup|ProductDailyMetric|ShopDailyMetric' services controllers scripts
rg -n 'exports|customer|shop_id|User\.find|\.populate' controllers/userController.js | Select-Object -First 60
rg -n 'checkout|cart|sales|payment|customer|coupon' tests/integration/checkout-order-safety.integration.test.js
```

## 21  ·  Exit 0

Read queue policies, sale invalidation and customer status references.

```powershell
Set-Location ecommerce-backend/backend
rg -n 'idempotency|queue|\.create\(|processing|failed|retry|timeout|dead|attempt' services/jobQueueService.js models/Job.js
rg -n 'cache|delPattern|invalidate|billing|status|scheduled|customer' controllers/scheduledSaleController.js services/sales/scheduledSaleService.js 
rg -n 'storefront|customers|toggleCustomerStatus|customers/:id/status' routes/adminRoutes.js controllers/userController.js 
rg -n 'Role|status|isDeleted|perPage|limit' services/orders/orderQueryService.js
rg -n 'sku|SKU|duplicate|inventory|alert|permission|stock' tests/integration/product-stock-reliability.integration.test.js tests/inventory-stock.test.js | Select-Object -First 45
```

## 22  ·  Exit 0

Read checkout and renderer calculations, admin order transitions, collections and categories.

```powershell
Set-Location ecommerce-backend/backend
$i=0; Get-Content -LiteralPath '../../ecommerce-storefront/src/app/[subdomain]/checkout/page.jsx' | ForEach-Object {$i++;if (($i -ge 145 -and $i -le 180) -or ($i -ge 246 -and $i -le 370)) { "$i $_" }}
$i=0; Get-Content ../../packages/storefront-renderer/normalizeProduct.js | ForEach-Object {$i++;if ($i -le 42 -or ($i -ge 135 -and $i -le 195)) {"$i $_"}}
rg -n 'status|update|option|Confirmed|Shipped' ../../ecommerce-admin/src/pages/dashboard/orders/OrderList.jsx | Select-Object -First 45 
rg -n 'save|isActive|status|Shop.find|Product.find|update|set\(|scope|associat|^exports' controllers/collectionController.js controllers/categoryController.js services/categories/categoryService.js | Select-Object -First 100
rg -n 'staff|order|aggregate|discount|coupon|total|gross' controllers/analyticsEventController.js services/reviews/reviewService.js
```

## 23  ·  Exit 0

Compared sale selection, category rename and browser-event sources.

```powershell
Set-Location ecommerce-backend/backend
$i=0;"services/sales/scheduledSaleService";Get-Content services/sales/scheduledSaleService.js | ForEach-Object {$i++;if ($i -ge 251 -and $i -le 290 -and $_.Trim()){ "$i $_" }}
$i=0;"services/sales/scheduledSaleService";Get-Content services/sales/scheduledSaleService.js | ForEach-Object {$i++;if ($i -ge 320 -and $i -le 436 -and $_.Trim()){ "$i $_" }}
$i=0;"services/sales/scheduledSaleService";Get-Content services/sales/scheduledSaleService.js | ForEach-Object {$i++;if ($i -ge 489 -and $i -le 514 -and $_.Trim()){ "$i $_" }}
$i=0;"controllers/collectionController";Get-Content controllers/collectionController.js | ForEach-Object {$i++;if ($i -ge 294 -and $i -le 381 -and $_.Trim()){ "$i $_" }}
$i=0;"controllers/categoryController";Get-Content controllers/categoryController.js | ForEach-Object {$i++;if ($i -ge 316 -and $i -le 357 -and $_.Trim()){ "$i $_" }}
$i=0;"controllers/analyticsEventController";Get-Content controllers/analyticsEventController.js | ForEach-Object {$i++;if ($i -ge 1 -and $i -le 122 -and $_.Trim()){ "$i $_" }}
$i=0;"services/reviews/reviewService";Get-Content services/reviews/reviewService.js | ForEach-Object {$i++;if ($i -ge 1 -and $i -le 130 -and $_.Trim()){ "$i $_" }}
$i=0;"services/orders/orderQueryService";Get-Content services/orders/orderQueryService.js | ForEach-Object {$i++;if ($i -ge 58 -and $i -le 90 -and $_.Trim()){ "$i $_" }}
```

## 24  ·  Exit 0

Read review storage, product detail, reporting and customer listing/status handlers.

```powershell
Set-Location ecommerce-backend/backend
$i=0;"controllers/reviewController";Get-Content controllers/reviewController.js | ForEach-Object {$i++;if ($i -ge 1 -and $i -le 99999 -and $_.Trim()){ "$i $_" }}
$i=0;"models/Review";Get-Content models/Review.js | ForEach-Object {$i++;if ($i -ge 1 -and $i -le 99999 -and $_.Trim()){ "$i $_" }}
$i=0;"services/publicProductSerializer";Get-Content services/publicProductSerializer.js | ForEach-Object {$i++;if ($i -ge 143 -and $i -le 161 -and $_.Trim()){ "$i $_" }}
$i=0;"controllers/storeController";Get-Content controllers/storeController.js | ForEach-Object {$i++;if ($i -ge 417 -and $i -le 463 -and $_.Trim()){ "$i $_" }}
$i=0;"services/orders/orderAnalyticsService";Get-Content services/orders/orderAnalyticsService.js | ForEach-Object {$i++;if ($i -ge 128 -and $i -le 236 -and $_.Trim()){ "$i $_" }}
$i=0;"controllers/userController";Get-Content controllers/userController.js | ForEach-Object {$i++;if ($i -ge 27 -and $i -le 129 -and $_.Trim()){ "$i $_" }}
```

## 25  ·  Exit 0

Mapped inventory alert state, product scheduler, email and growth paths.

```powershell
Set-Location ecommerce-backend/backend
rg -n 'getShopProducts|isStorefrontRequest|needs|\$limit|\$skip' controllers/productController.js
rg -n 'const |export|idempotency|lowStock|threshold|active|status' services/inventoryLowStockAlertService.js | Select-Object -First 72
rg -n 'notification|^exports|shop_id|read|recipient|user|aggregate' controllers/notificationController.js services/notificationService.js
rg -n 'stock|status|public|isDeleted|enqueue|status|active|tenant|findOne' services/products/scheduledProductService.js | Select-Object -First 60
rg -n 'customer|shop_id|campaign|role|permission|name|findOne|status|send\(' controllers/emailController.js | Select-Object -First 60
rg -n 'AnalyticsEvent|order_placed|customer_id|product_id|shop_id|count|value' controllers/growthController.js | Select-Object -First 70
rg -n 'membership|status|Customer' middlewares/auth.js
```

## 26  ·  Exit 0

Read event aggregation, overdue scheduling, stock notifications and queue identities.

```powershell
Set-Location ecommerce-backend/backend
$i=0;"controllers/growthController";Get-Content controllers/growthController.js | ForEach-Object {$i++;if ($i -ge 150 -and $i -le 262 -and $_.Trim()){ "$i $_" }}
$i=0;"controllers/growthController";Get-Content controllers/growthController.js | ForEach-Object {$i++;if ($i -ge 281 -and $i -le 329 -and $_.Trim()){ "$i $_" }}
$i=0;"services/products/scheduledProductService";Get-Content services/products/scheduledProductService.js | ForEach-Object {$i++;if ($i -ge 44 -and $i -le 214 -and $_.Trim()){ "$i $_" }}
$i=0;"services/inventoryLowStockAlertService";Get-Content services/inventoryLowStockAlertService.js | ForEach-Object {$i++;if ($i -ge 276 -and $i -le 397 -and $_.Trim()){ "$i $_" }}
$i=0;"services/jobQueueService";Get-Content services/jobQueueService.js | ForEach-Object {$i++;if ($i -ge 17 -and $i -le 57 -and $_.Trim()){ "$i $_" }}
$i=0;"services/jobQueueService";Get-Content services/jobQueueService.js | ForEach-Object {$i++;if ($i -ge 89 -and $i -le 122 -and $_.Trim()){ "$i $_" }}
$i=0;"models/Job";Get-Content models/Job.js | ForEach-Object {$i++;if ($i -ge 70 -and $i -le 105 -and $_.Trim()){ "$i $_" }}
$i=0;"services/shopEventNotificationService";Get-Content services/shopEventNotificationService.js | ForEach-Object {$i++;if ($i -ge 1 -and $i -le 162 -and $_.Trim()){ "$i $_" }}
```

## 27  ·  Exit 0

Read campaign claim and retry paths, staff visibility rules and sales targets.

```powershell
Set-Location ecommerce-backend/backend
rg -n 'notify|status|Job|findOne|shop_id|shopId|send|await |limit|Template' services/customerEmailCampaignService.js | Select-Object -First 140
rg -n 'mask|show|cache|data|Recipient|role|permission|shop_id|recipient' services/notificationService.js controllers/notificationController.js
rg -n 'notifications|customers|order|analytics|inventory|permissions' ../../ecommerce-admin/src/utils/staffPermissions.js middlewares/permission.js models/StaffPermission.js
rg -n 'sku|name|validated|input|normalize|role|\$set' services/products/productSubmissionService.js | Select-Object -First 40
rg -n 'isActive|pricing|discount|\.stock|priceOverride|status' services/products/productQueryService.js | Select-Object -First 65
rg -n 'product|title|discount|expire|productIds|_id|shopId' services/sales/scheduledSaleService.js | Select-Object -First 60
```

## 28  ·  Exit 0

Compared product filtering, campaign selection and notification responses.

```powershell
Set-Location ecommerce-backend/backend
$i=0;"controllers/productController";Get-Content controllers/productController.js | ForEach-Object {$i++;if ($i -ge 413 -and $i -le 534 -and $_.Trim()){ "$i $_" }}
$i=0;"services/products/productQueryService";Get-Content services/products/productQueryService.js | ForEach-Object {$i++;if ($i -ge 108 -and $i -le 153 -and $_.Trim()){ "$i $_" }}
$i=0;"services/customerEmailCampaignService";Get-Content services/customerEmailCampaignService.js | ForEach-Object {$i++;if ($i -ge 22 -and $i -le 75 -and $_.Trim()){ "$i $_" }}
$i=0;"services/customerEmailCampaignService";Get-Content services/customerEmailCampaignService.js | ForEach-Object {$i++;if ($i -ge 223 -and $i -le 231 -and $_.Trim()){ "$i $_" }}
$i=0;"services/customerEmailCampaignService";Get-Content services/customerEmailCampaignService.js | ForEach-Object {$i++;if ($i -ge 291 -and $i -le 306 -and $_.Trim()){ "$i $_" }}
$i=0;"services/shopEventNotificationService";Get-Content services/shopEventNotificationService.js | ForEach-Object {$i++;if ($i -ge 150 -and $i -le 219 -and $_.Trim()){ "$i $_" }}
$i=0;"controllers/notificationController";Get-Content controllers/notificationController.js | ForEach-Object {$i++;if ($i -ge 13 -and $i -le 36 -and $_.Trim()){ "$i $_" }}
$i=0;"models/Notification";Get-Content models/Notification.js | ForEach-Object {$i++;if ($i -ge 1 -and $i -le 87 -and $_.Trim()){ "$i $_" }}
```

## 29  ·  Exit 0

Read category cache, product projections, bootstrap filters, media limits and validation.

```powershell
Set-Location ecommerce-backend/backend
$i=0;"services/products/productQueryService";Get-Content services/products/productQueryService.js | ForEach-Object {$i++;if ($i -ge 1 -and $i -le 77 -and $_.Trim()){ "$i $_" }}
$i=0;"services/products/productQueryService";Get-Content services/products/productQueryService.js | ForEach-Object {$i++;if ($i -ge 167 -and $i -le 230 -and $_.Trim()){ "$i $_" }}
$i=0;"controllers/storeController";Get-Content controllers/storeController.js | ForEach-Object {$i++;if ($i -ge 221 -and $i -le 312 -and $_.Trim()){ "$i $_" }}
$i=0;"services/billing/subscriptionReconciliationService";Get-Content services/billing/subscriptionReconciliationService.js | ForEach-Object {$i++;if ($i -ge 135 -and $i -le 180 -and $_.Trim()){ "$i $_" }}
$i=0;"controllers/productController";Get-Content controllers/productController.js | ForEach-Object {$i++;if ($i -ge 138 -and $i -le 168 -and $_.Trim()){ "$i $_" }}
$i=0;"services/products/productMediaService";Get-Content services/products/productMediaService.js | ForEach-Object {$i++;if ($i -ge 1 -and $i -le 154 -and $_.Trim()){ "$i $_" }}
```

## 30  ·  Exit 0

Compared product model, public serialization, plan reconciliation and legacy routes.

```powershell
Set-Location ecommerce-backend/backend
$i=0;"models/Product";Get-Content models/Product.js | ForEach-Object {$i++;if ($i -ge 48 -and $i -le 114 -and $_.Trim()){ "$i $_" }}
$i=0;"models/Product";Get-Content models/Product.js | ForEach-Object {$i++;if ($i -ge 153 -and $i -le 225 -and $_.Trim()){ "$i $_" }}
$i=0;"services/billing/subscriptionReconciliationService";Get-Content services/billing/subscriptionReconciliationService.js | ForEach-Object {$i++;if ($i -ge 45 -and $i -le 65 -and $_.Trim()){ "$i $_" }}
$i=0;"services/products/productQueryService";Get-Content services/products/productQueryService.js | ForEach-Object {$i++;if ($i -ge 76 -and $i -le 111 -and $_.Trim()){ "$i $_" }}
$i=0;"controllers/publicController";Get-Content controllers/publicController.js | ForEach-Object {$i++;if ($i -ge 784 -and $i -le 826 -and $_.Trim()){ "$i $_" }}
$i=0;"routes/publicRoutes";Get-Content routes/publicRoutes.js | ForEach-Object {$i++;if ($i -ge 1 -and $i -le 20 -and $_.Trim()){ "$i $_" }}
$i=0;"controllers/storeController";Get-Content controllers/storeController.js | ForEach-Object {$i++;if ($i -ge 350 -and $i -le 387 -and $_.Trim()){ "$i $_" }}
```

## 31  ·  Exit 0

Rechecked subscription-event integration and reporting implementation notes, tax and review call sites.

```powershell
Set-Location ecommerce-backend/backend
rg -n 'entitlementMedia|USAGE_CHANGED|reconcile|subscri' controllers/productController.js services/billing/subscriptionEventHandlers.js
rg -n '\$set|cache|historical|name|ScheduledSale|promotion|category' controllers/categoryController.js | Select-Object -Last 38
rg -n 'isActive|Customer|permissions|recipient' services/vendorNotificationEmailService.js
rg -n 'checkout|analytics|cancel|payment|stock|delivered|Order' ../../docs/reporting-shipping-implementation.md | Select-Object -First 30
rg -n 'customer|campaign|token|url|isActive|Feature' services/customerEmailCampaignService.js | Select-Object -First 25
rg -n 'tax|taxable|trackQuantity|allowOversell' ../../ecommerce-admin/src services/orders services/products validations/productValidation.js | Select-Object -First 25
rg -n 'setReviewVisibility|softDeleteReview|Review\.' controllers routes services | Select-Object -First 30
```

## 32  ·  Exit 0

Located Cloudinary storage, review badge, worker recovery, customer and inventory policy.

```powershell
Set-Location ecommerce-backend/backend
rg -n 'upload\b|return|image|video|file|allowed_formats|public_id|upload_stream' config/cloudinary.js | Select-Object -First 80
rg -n 'category|collection|stock|isActive|totalStock|price|scheduled' services/collections/collectionProductFilters.js 
rg -n 'dedup|unique|eventType|order_id|sessionId' models/AnalyticsEvent.js
rg -n 'Review|confidence|orders|rating' services/badges/badgeEligibilityService.js 
rg -n 'status|processOverdueScheduledProducts|worker|tick|run' workers/index.js | Select-Object -First 75
rg -n 'InventoryLog|inventory|salesReport|discount|status|Product\.' controllers/storeBuilderController.js | Select-Object -First 16
rg -n 'stock|delivery|status|orders|cancel' models/checkout.js
rg -n 'isActive|status|approved|role|permissions|tenant' middlewares/auth.js
```

## 33  ·  Exit 0

Read storage ordering, proof metadata, badge eligibility, collection filters and event indexes.

```powershell
Set-Location ecommerce-backend/backend
$i=0;"config/cloudinary";Get-Content config/cloudinary.js | ForEach-Object {$i++;if ($i -ge 12 -and $i -le 25 -and $_.Trim()){ "$i $_" }}
$i=0;"config/cloudinary";Get-Content config/cloudinary.js | ForEach-Object {$i++;if ($i -ge 176 -and $i -le 208 -and $_.Trim()){ "$i $_" }}
$i=0;"config/cloudinary";Get-Content config/cloudinary.js | ForEach-Object {$i++;if ($i -ge 222 -and $i -le 225 -and $_.Trim()){ "$i $_" }}
$i=0;"config/cloudinary";Get-Content config/cloudinary.js | ForEach-Object {$i++;if ($i -ge 265 -and $i -le 307 -and $_.Trim()){ "$i $_" }}
$i=0;"services/returns/returnProofService";Get-Content services/returns/returnProofService.js | ForEach-Object {$i++;if ($i -ge 1 -and $i -le 99999 -and $_.Trim()){ "$i $_" }}
$i=0;"services/badges/badgeEligibilityService";Get-Content services/badges/badgeEligibilityService.js | ForEach-Object {$i++;if ($i -ge 46 -and $i -le 89 -and $_.Trim()){ "$i $_" }}
$i=0;"services/collections/collectionProductFilters";Get-Content services/collections/collectionProductFilters.js | ForEach-Object {$i++;if ($i -ge 1 -and $i -le 99999 -and $_.Trim()){ "$i $_" }}
$i=0;"services/products/productQueryService";Get-Content services/products/productQueryService.js | ForEach-Object {$i++;if ($i -ge 1 -and $i -le 16 -and $_.Trim()){ "$i $_" }}
$i=0;"models/AnalyticsEvent";Get-Content models/AnalyticsEvent.js | ForEach-Object {$i++;if ($i -ge 115 -and $i -le 124 -and $_.Trim()){ "$i $_" }}
```

## 34  ·  Exit 0

Rechecked admin refund, checkout test coverage, campaign domain and provider request settings.

```powershell
Set-Location ecommerce-backend/backend
rg -n 'status:|customer|proof|refund|Received|Closed|quantity|items|Refund|return' ../../ecommerce-admin/src/pages/dashboard/Returns.jsx | Select-Object -First 92
rg -n 'isActive|costPrice|amount|coupon|order|stock' tests/integration/reporting-shipping.integration.test.js | Select-Object -First 55 
rg -n 'getStorefront|planInactive|customDomain|APP_DOMAIN|STOREFRONT_DOMAIN|customer' services/customerEmailCampaignService.js | Select-Object -First 24
rg -n 'requires|planInactive|ownershipVerified|routingVerified' utils/domainUtils.js
rg -n 'getShop|normalize|payment|shipping|growth' controllers/deliveryRatesController.js
rg -n 'Order|shop_id|retry|timeout|tracking|shipment|charge' services/pathaoService.js | Select-Object -First 44
```

## 35  ·  Exit 0

Read delivery quote, export formatting, notification fan-out and badge requirements.

```powershell
Set-Location ecommerce-backend/backend
$i=0;"controllers/deliveryRatesController";Get-Content controllers/deliveryRatesController.js | ForEach-Object {$i++;if ($i -ge 1 -and $i -le 99999 -and $_.Trim()){ "$i $_" }}
$i=0;"services/orders/reportExportService";Get-Content services/orders/reportExportService.js | ForEach-Object {$i++;if ($i -ge 1 -and $i -le 99999 -and $_.Trim()){ "$i $_" }}
$i=0;"services/notificationService";Get-Content services/notificationService.js | ForEach-Object {$i++;if ($i -ge 1 -and $i -le 61 -and $_.Trim()){ "$i $_" }}
$i=0;"services/vendorNotificationEmailService";Get-Content services/vendorNotificationEmailService.js | ForEach-Object {$i++;if ($i -ge 1 -and $i -le 43 -and $_.Trim()){ "$i $_" }}
$i=0;"models/ReturnRequest";Get-Content models/ReturnRequest.js | ForEach-Object {$i++;if ($i -ge 72 -and $i -le 85 -and $_.Trim()){ "$i $_" }}
$i=0;"services/orders/salesReportService";Get-Content services/orders/salesReportService.js | ForEach-Object {$i++;if ($i -ge 121 -and $i -le 129 -and $_.Trim()){ "$i $_" }}
$i=0;"services/badges/badgeEligibilityService";Get-Content services/badges/badgeEligibilityService.js | ForEach-Object {$i++;if ($i -ge 136 -and $i -le 209 -and $_.Trim()){ "$i $_" }}
$i=0;"services/products/productSubmissionService";Get-Content services/products/productSubmissionService.js | ForEach-Object {$i++;if ($i -ge 62 -and $i -le 83 -and $_.Trim()){ "$i $_" }}
```

## 36  ·  Exit 0

Validated initial register source ranges and printed the opening line of each range. No out-of-bounds warning.

```powershell
$refs = @'
CO-01 ecommerce-backend/backend/routes/promotionRoutes.js:37-45
CO-01 ecommerce-backend/backend/controllers/promotionController.js:33-48
CO-01 ecommerce-backend/backend/models/Promotion.js:9-14
CO-01 ecommerce-backend/backend/app.js:86-101
CO-02 ecommerce-backend/backend/controllers/publicController.js:381-385
CO-02 ecommerce-backend/backend/controllers/publicController.js:411-440
CO-02 ecommerce-backend/backend/controllers/publicController.js:624-667
CO-02 ecommerce-backend/backend/services/orders/orderEmailService.js:15-32
CO-02 ecommerce-backend/backend/services/orders/orderEmailService.js:115-125
CO-02 ecommerce-backend/backend/services/orders/orderQueryService.js:12-25
CO-03 ecommerce-backend/backend/controllers/publicController.js:336-378
CO-03 ecommerce-backend/backend/controllers/publicController.js:411-418
CO-03 ecommerce-backend/backend/controllers/publicController.js:636-641
CO-03 ecommerce-backend/backend/services/orders/orderAccessService.js:101-118
CO-04 ecommerce-backend/backend/controllers/publicController.js:387-418
CO-04 ecommerce-backend/backend/controllers/orderController.js:266-295
CO-04 ecommerce-backend/backend/services/orderPrivacyService.js:13-21
CO-04 ecommerce-backend/backend/models/Order.js:298-310
CO-04 ecommerce-backend/backend/models/Order.js:500-503
CO-04 ecommerce-backend/backend/services/pathaoSyncJobService.js:84-95
CO-05 ecommerce-backend/backend/validations/orderValidation.js:44-51
CO-05 ecommerce-backend/backend/controllers/publicController.js:642-645
CO-05 ecommerce-backend/backend/controllers/orderController.js:390-393
CO-05 ecommerce-backend/backend/controllers/orderController.js:622-637
CO-05 ecommerce-backend/backend/services/redx/redxService.js:81-88
CO-05 ecommerce-backend/backend/services/pathaoSyncJobService.js:27-31
CO-05 ecommerce-backend/backend/services/returns/returnSettlementService.js:74-95
CO-06 ecommerce-backend/backend/services/orders/shippingRateService.js:52-62
CO-06 ecommerce-backend/backend/controllers/publicController.js:408-409
CO-06 ecommerce-backend/backend/controllers/orderController.js:286
CO-06 ecommerce-backend/backend/validations/orderValidation.js:30-39
CO-07 ecommerce-backend/backend/services/promotionService.js:116-120
CO-07 ecommerce-backend/backend/services/promotionService.js:189-216
CO-07 ecommerce-admin/src/pages/dashboard/Promotions.jsx:95
CO-08 ecommerce-backend/backend/models/Promotion.js:91-96
CO-08 ecommerce-backend/backend/services/promotionService.js:250-294
CO-08 ecommerce-backend/backend/services/orders/orderPricingService.js:87-93
CO-08 ecommerce-admin/src/pages/dashboard/Promotions.jsx:333
CO-09 ecommerce-backend/backend/models/Promotion.js:200-225
CO-09 ecommerce-backend/backend/controllers/promotionController.js:33-44
CO-09 ecommerce-backend/backend/services/promotionService.js:236-244
CO-09 ecommerce-backend/backend/services/promotionService.js:283-294
CO-09 ecommerce-backend/backend/services/orders/reportingMetrics.js:36-40
CO-09 ecommerce-admin/src/pages/dashboard/Promotions.jsx:523-526
CO-10 ecommerce-backend/backend/controllers/orderController.js:622-637
CO-10 ecommerce-backend/backend/services/orders/orderStatusService.js:1-5
CO-10 ecommerce-backend/backend/controllers/publicController.js:1125-1141
CO-10 ecommerce-backend/backend/controllers/publicController.js:1174-1182
CO-10 ecommerce-admin/src/pages/dashboard/orders/OrderList.jsx:26
CO-11 ecommerce-backend/backend/routes/adminRoutes.js:1025-1076
CO-11 ecommerce-backend/backend/controllers/orderController.js:477-495
CO-11 ecommerce-backend/backend/controllers/orderController.js:613-619
CO-11 ecommerce-backend/backend/routes/storefrontRoutes.js:250-255
CO-11 ecommerce-backend/backend/controllers/publicController.js:1125-1132
CO-12 ecommerce-backend/backend/controllers/productController.js:1076-1090
CO-12 ecommerce-backend/backend/controllers/publicController.js:194-218
CO-12 ecommerce-backend/backend/controllers/publicController.js:1174-1182
CO-12 ecommerce-backend/backend/controllers/publicController.js:1224-1229
CO-13 ecommerce-backend/backend/controllers/courierController.js:231-247
CO-13 ecommerce-backend/backend/controllers/orderController.js:72-81
CO-13 ecommerce-backend/backend/services/courierJobService.js:8-40
CO-13 ecommerce-backend/backend/services/courierJobService.js:56-57
CO-13 ecommerce-backend/backend/services/pathaoSyncJobService.js:39-71
CO-13 ecommerce-backend/backend/services/pathaoSyncJobService.js:94-95
CO-13 ecommerce-backend/backend/controllers/publicController.js:1134-1181
CO-14 ecommerce-backend/backend/controllers/orderController.js:153-170
CO-14 ecommerce-backend/backend/controllers/courierController.js:340-363
CO-14 ecommerce-backend/backend/services/jobQueueService.js:15-48
CO-14 ecommerce-backend/backend/services/jobQueueService.js:145-160
CO-14 ecommerce-backend/backend/services/pathaoSyncJobService.js:65-108
CO-14 ecommerce-backend/backend/services/courierJobService.js:35-68
CO-15 ecommerce-backend/backend/validations/orderValidation.js:64-72
CO-15 ecommerce-backend/backend/controllers/publicController.js:453-484
CO-15 ecommerce-backend/backend/services/checkout/checkoutOtpService.js:20-34
CO-15 ecommerce-backend/backend/controllers/returnController.js:44-75
CO-15 ecommerce-backend/backend/services/returns/returnSettlementService.js:15-37
CO-16 ecommerce-backend/backend/controllers/publicController.js:1267-1301
CO-16 ecommerce-backend/backend/controllers/returnController.js:157-195
CO-16 ecommerce-backend/backend/models/ReturnRequest.js:74-79
CO-16 ecommerce-backend/backend/services/returns/returnSettlementService.js:27-37
CO-17 ecommerce-backend/backend/controllers/returnController.js:23-30
CO-17 ecommerce-backend/backend/controllers/returnController.js:246-278
CO-17 ecommerce-backend/backend/controllers/returnController.js:336-340
CO-17 ecommerce-backend/backend/models/ReturnRequest.js:16-29
CO-18 ecommerce-backend/backend/routes/inventory.js:30-35
CO-18 ecommerce-backend/backend/controllers/inventory.js:146-160
CO-18 ecommerce-backend/backend/controllers/inventory.js:301-318
CO-18 ecommerce-backend/backend/services/orders/salesReportService.js:42-54
CO-18 ecommerce-backend/backend/services/orders/salesReportService.js:61-77
CO-18 ecommerce-backend/backend/scripts/runAnalyticsRollup.js:46-64
CO-19 ecommerce-backend/backend/config/subscriptionPlans.js:59-70
CO-19 ecommerce-backend/backend/routes/inventory.js:22-35
CO-19 ecommerce-backend/backend/routes/analyticsRoutes.js:10-16
CO-19 ecommerce-backend/backend/routes/adminRoutes.js:1164-1170
CO-19 ecommerce-backend/backend/middlewares/permission.js:8-16
CO-20 ecommerce-backend/backend/services/products/bulkProductUpdates.js:40-41
CO-20 ecommerce-backend/backend/services/orders/orderPricingService.js:6-16
CO-20 ecommerce-backend/backend/controllers/publicController.js:504-524
CO-20 ecommerce-backend/backend/services/sales/scheduledSaleService.js:297-311
CO-20 ecommerce-backend/backend/services/orders/reportingMetrics.js:1-5
CO-20 packages/storefront-renderer/normalizeProduct.js:157-166
CO-21 ecommerce-backend/backend/services/checkout/checkoutOtpService.js:20-40
CO-21 ecommerce-backend/backend/controllers/orderController.js:332-387
CO-21 ecommerce-backend/backend/controllers/publicController.js:512-528
CO-21 ecommerce-storefront/src/app/[subdomain]/checkout/page.jsx:252-288
CO-21 ecommerce-storefront/src/app/[subdomain]/checkout/page.jsx:323-358
CO-22 ecommerce-backend/backend/services/sales/scheduledSaleService.js:354-370
CO-22 ecommerce-backend/backend/services/sales/scheduledSaleService.js:397-422
CO-22 ecommerce-backend/backend/services/sales/scheduledSaleService.js:489-505
CO-22 packages/storefront-renderer/normalizeProduct.js:157-166
CO-23 ecommerce-backend/backend/services/sales/scheduledSaleService.js:72-91
CO-23 ecommerce-backend/backend/services/sales/scheduledSaleService.js:208-218
CO-23 ecommerce-backend/backend/services/sales/scheduledSaleService.js:320-325
CO-23 ecommerce-backend/backend/controllers/scheduledSaleController.js:37-45
CO-24 ecommerce-backend/backend/controllers/productController.js:1246-1253
CO-24 ecommerce-backend/backend/models/Product.js:235-248
CO-24 ecommerce-backend/backend/controllers/publicController.js:194-218
CO-24 ecommerce-backend/backend/services/returns/returnSettlementService.js:47-53
CO-25 ecommerce-backend/backend/services/products/bulkProductUpdates.js:15-21
CO-25 ecommerce-backend/backend/services/products/bulkProductUpdates.js:68-94
CO-25 ecommerce-backend/backend/services/products/productVariantService.js:56-73
CO-25 ecommerce-backend/backend/models/Product.js:148-152
CO-25 ecommerce-backend/backend/controllers/productController.js:1233-1247
CO-25 ecommerce-backend/backend/services/orders/orderPricingService.js:6-16
CO-26 ecommerce-backend/backend/controllers/productController.js:1374-1395
CO-26 ecommerce-backend/backend/services/products/catalogImport.js:2-18
CO-26 ecommerce-backend/backend/services/products/productMediaService.js:110-124
CO-26 ecommerce-backend/backend/models/Product.js:105-111
CO-27 ecommerce-backend/backend/controllers/productController.js:680-695
CO-27 ecommerce-backend/backend/controllers/productController.js:1374-1402
CO-27 ecommerce-backend/backend/services/products/catalogImport.js:2-18
CO-27 ecommerce-backend/backend/services/products/catalogImport.js:20-42
CO-28 ecommerce-backend/backend/controllers/categoryController.js:319-353
CO-28 ecommerce-backend/backend/models/Promotion.js:63-68
CO-28 ecommerce-backend/backend/services/promotionService.js:72-76
CO-29 ecommerce-backend/backend/services/publicProductSerializer.js:13-25
CO-29 ecommerce-backend/backend/services/publicProductSerializer.js:112-148
CO-29 ecommerce-backend/backend/services/products/productQueryService.js:172-196
CO-29 ecommerce-backend/backend/controllers/productController.js:513-531
CO-29 ecommerce-backend/backend/controllers/publicController.js:790-824
CO-29 ecommerce-backend/backend/services/billing/subscriptionReconciliationService.js:135-143
CO-30 ecommerce-backend/backend/controllers/storeController.js:221-250
CO-30 ecommerce-backend/backend/services/products/productQueryService.js:145-150
CO-30 ecommerce-backend/backend/services/publicProductSerializer.js:1-11
CO-30 ecommerce-backend/backend/controllers/productController.js:489-501
CO-30 ecommerce-backend/backend/services/collections/collectionProductFilters.js:8-16
CO-31 ecommerce-backend/backend/routes/adminRoutes.js:1092-1098
CO-31 ecommerce-backend/backend/controllers/userController.js:27-75
CO-31 ecommerce-backend/backend/middlewares/auth.js:32-53
CO-32 ecommerce-backend/backend/services/shopEventNotificationService.js:29-43
CO-32 ecommerce-backend/backend/services/shopEventNotificationService.js:70-84
CO-32 ecommerce-backend/backend/services/notificationService.js:4-11
CO-32 ecommerce-backend/backend/services/notificationService.js:30-45
CO-32 ecommerce-backend/backend/routes/adminRoutes.js:620-627
CO-32 ecommerce-backend/backend/controllers/notificationController.js:13-35
CO-32 ecommerce-backend/backend/models/StaffPermission.js:8-15
CO-33 ecommerce-backend/backend/services/vendorNotificationEmailService.js:5-15
CO-33 ecommerce-backend/backend/services/inventoryLowStockAlertService.js:332-365
CO-33 ecommerce-backend/backend/services/inventoryLowStockAlertService.js:371-383
CO-34 ecommerce-backend/backend/controllers/inventory.js:60-61
CO-34 ecommerce-backend/backend/services/inventoryLowStockAlertService.js:149-187
CO-34 ecommerce-backend/backend/services/jobQueueService.js:40-54
CO-34 ecommerce-backend/backend/models/Job.js:82-94
CO-35 ecommerce-backend/backend/services/products/scheduledProductService.js:96-113
CO-35 ecommerce-backend/backend/services/products/scheduledProductService.js:123-131
CO-35 ecommerce-backend/backend/services/products/scheduledProductService.js:177-205
CO-35 ecommerce-backend/backend/workers/index.js:228
CO-36 ecommerce-backend/backend/routes/storefrontRoutes.js:179-184
CO-36 ecommerce-backend/backend/controllers/reviewController.js:31-57
CO-36 ecommerce-backend/backend/services/reviews/reviewService.js:5-12
CO-36 ecommerce-backend/backend/models/Review.js:22-24
CO-36 ecommerce-backend/backend/services/badges/badgeEligibilityService.js:52-66
CO-36 ecommerce-backend/backend/services/badges/badgeEligibilityService.js:168-179
CO-37 ecommerce-backend/backend/services/orders/orderAnalyticsService.js:92-100
CO-37 ecommerce-backend/backend/services/orders/salesReportService.js:14-25
CO-37 ecommerce-backend/backend/services/orders/salesReportService.js:51-54
CO-37 ecommerce-backend/backend/services/orders/salesReportService.js:81-94
CO-37 ecommerce-backend/backend/services/orders/salesReportService.js:109-128
CO-37 ecommerce-backend/backend/controllers/growthController.js:159-176
CO-37 ecommerce-backend/backend/controllers/growthController.js:284-312
CO-38 ecommerce-backend/backend/controllers/productController.js:452-486
CO-38 ecommerce-backend/backend/controllers/productController.js:489-516
CO-38 ecommerce-backend/backend/controllers/collectionController.js:357-371
CO-38 ecommerce-backend/backend/services/sales/scheduledSaleService.js:270-290
CO-38 ecommerce-backend/backend/controllers/publicController.js:740-745
CO-39 ecommerce-backend/backend/validations/orderValidation.js:64-72
CO-39 ecommerce-backend/backend/controllers/publicController.js:312-314
CO-39 ecommerce-backend/backend/controllers/orderController.js:303-337
CO-39 ecommerce-backend/backend/services/sales/scheduledSaleService.js:251-279
CO-39 ecommerce-backend/backend/services/sales/scheduledSaleService.js:489-501
CO-39 ecommerce-backend/backend/services/inventoryLowStockAlertService.js:200-216
CO-40 ecommerce-backend/backend/controllers/storeController.js:33
CO-40 ecommerce-backend/backend/controllers/storeController.js:184-201
CO-40 ecommerce-backend/backend/controllers/storeController.js:360-384
CO-40 ecommerce-backend/backend/controllers/orderController.js:431-434
CO-40 ecommerce-backend/backend/controllers/publicController.js:695-698
CO-40 ecommerce-backend/backend/controllers/publicController.js:1181-1185
CO-40 ecommerce-backend/backend/controllers/returnController.js:280-283
CO-40 ecommerce-backend/backend/controllers/inventory.js:60-61
CO-41 ecommerce-backend/backend/controllers/orderController.js:431-440
CO-41 ecommerce-backend/backend/controllers/publicController.js:695-704
CO-41 ecommerce-backend/backend/services/shopEventNotificationService.js:17-25
CO-41 ecommerce-backend/backend/services/shopEventNotificationService.js:109-130
CO-41 ecommerce-backend/backend/services/orders/orderEmailService.js:102-112
CO-42 ecommerce-backend/backend/controllers/emailController.js:172-198
CO-42 ecommerce-backend/backend/services/customerEmailCampaignService.js:89-113
CO-42 ecommerce-backend/backend/services/customerEmailCampaignService.js:256-273
'@
foreach ($line in $refs.Split([char]10)) { $id,$f=$line.Trim().Split(' ');$p,$loc=$f.Split(':');$l,$h=$loc.Split('-');$content=Get-Content -LiteralPath $p; if([int]$l -gt $content.Length -or [int]$h -gt $content.Length){"OUT OF BOUNDS $id $f"}; $first = $content[[int]$l-1].Trim(); "$id $($p.Split('/')[-1]) $loc $($first.Substring(0,[math]::Min(34,$first.Length)))" }
```

## 37  ·  Exit 0

Second search for global owner protections, payment writers, cancellation mounts and form validation.

```powershell
Set-Location ecommerce-backend/backend
git grep -n -E 'mongoose\.plugin|shop_id\s*:\s*\{[^}]*immutable|delete req.body.shop_id|req\.body\s*=|Promotion\.(findOneAndUpdate|updateOne)' -- app.js middlewares models/Promotion.js routes/promotionRoutes.js controllers/promotionController.js services
git grep -n -E '\b(Paid|BKASH|NAGAD|CARD|paymentStatus)\b' -- controllers services routes validations | Select-String -NotMatch 'billing|superAdmin|Subscription' | Select-Object -First 70
git grep -n -E 'cancelOrder|cancelTrackedOrder|cancel-order|orders/:.*cancel|customer_id.*shop_id|return\.status' -- app.js routes controllers services | Select-Object -First 42
git grep -n -E 'getDiscountPercent|FIRST_ORDER|usageCount|type === .PERCENTAGE' -- ../../ecommerce-admin/src/pages/dashboard/Promotions.jsx
git grep -n -E 'getDashboard|analytics|pricing|netProfit|grossProfit' -- ../../ecommerce-admin/src/pages/dashboard/Overview.jsx | Select-Object -First 14
git grep -n -E 'registry|status|idempotencyKey|unique' -- models/CustomerEmailCampaign.js
git grep -n -E 'getPublicShopBySubdomain|valid|isActive|return' -- middlewares/featureGate.js | Select-Object -First 20
```

## 38  ·  Exit 0

Rechecked financial immutability, customer access, order and stock projections, write conflict translation and audit logging.

```powershell
Set-Location ecommerce-backend/backend
$i=0;"models/FinancialFact";Get-Content models/FinancialFact.js | ForEach-Object {$i++;if ($i -ge 1 -and $i -le 75 -and $_.Trim()){ "$i $_" }}
$i=0;"routes/adminRoutes";Get-Content routes/adminRoutes.js | ForEach-Object {$i++;if ($i -ge 1082 -and $i -le 1102 -and $_.Trim()){ "$i $_" }}
$i=0;"routes/analyticsRoutes";Get-Content routes/analyticsRoutes.js | ForEach-Object {$i++;if ($i -ge 1 -and $i -le 21 -and $_.Trim()){ "$i $_" }}
$i=0;"middlewares/auth";Get-Content middlewares/auth.js | ForEach-Object {$i++;if ($i -ge 82 -and $i -le 130 -and $_.Trim()){ "$i $_" }}
$i=0;"controllers/promotionController";Get-Content controllers/promotionController.js | ForEach-Object {$i++;if ($i -ge 18 -and $i -le 48 -and $_.Trim()){ "$i $_" }}
$i=0;"services/orders/orderQueryService";Get-Content services/orders/orderQueryService.js | ForEach-Object {$i++;if ($i -ge 96 -and $i -le 148 -and $_.Trim()){ "$i $_" }}
$i=0;"controllers/inventory";Get-Content controllers/inventory.js | ForEach-Object {$i++;if ($i -ge 71 -and $i -le 138 -and $_.Trim()){ "$i $_" }}
$i=0;"services/inventoryStockService";Get-Content services/inventoryStockService.js | ForEach-Object {$i++;if ($i -ge 10 -and $i -le 20 -and $_.Trim()){ "$i $_" }}
$i=0;"services/inventoryStockService";Get-Content services/inventoryStockService.js | ForEach-Object {$i++;if ($i -ge 98 -and $i -le 114 -and $_.Trim()){ "$i $_" }}
$i=0;"services/products/productSubmissionService";Get-Content services/products/productSubmissionService.js | ForEach-Object {$i++;if ($i -ge 83 -and $i -le 124 -and $_.Trim()){ "$i $_" }}
$i=0;"services/auditLogService";Get-Content services/auditLogService.js | ForEach-Object {$i++;if ($i -ge 1 -and $i -le 82 -and $_.Trim()){ "$i $_" }}
```

## 39  ·  Exit 0

Validated all 245 source ranges in the module register. 49 entries and 119 engineer-days before overlap or central reconciliation.

```powershell
$issues = Get-Content -LiteralPath docs/audit/commerce.json -Raw | ConvertFrom-Json
$issues | Group-Object severity | Format-Table Name,Count
$issues | Group-Object confidence | Format-Table Name,Count
$issues | Measure-Object -Property effort -Sum
$seenRefs = 0
foreach ($issue in $issues) {
  foreach ($ref in $issue.refs) {
    $path,$lines = $ref.Split(':')
    $start,$end = $lines.Split('-')
    $source = Get-Content -LiteralPath $path
    if (-not $source -or [int]$start -lt 1 -or [int]$start -gt $source.Length -or [int]$end -gt $source.Length) { throw ('Missing reference ' + $issue.id + ' ' + $ref) }
    $seenRefs++
  }
}
"Verified $seenRefs commerce references"
git status --short -- docs/audit
```

## 40  ·  Exit 0

Validated 28 source citations in the commerce review against local files.

```powershell
$auditText = Get-Content docs/audit/commerce-review.md -Raw
$citations = [regex]::Matches($auditText,'`([^\x60\n]+?\.(?:js|jsx|md)):(\d+(?:-\d+)?(?:,\d+-\d+)*)`')
foreach ($citation in $citations) {
  $path = $citation.Groups[1].Value
  if ($path -notmatch '^(docs/|packages/|ecommerce-)') { $path = 'ecommerce-backend/backend/' + $path }
  $content = Get-Content -LiteralPath $path
  $end = [int]($citation.Groups[2].Value.Split('-')[-1])
  if (-not $content -or $end -gt $content.Length) {throw "Invalid citation $path $end"}
}
"Checked $($citations.Count) narrative citations"
Get-ChildItem docs/audit/commerce* | Select-Object Name,Length
```
