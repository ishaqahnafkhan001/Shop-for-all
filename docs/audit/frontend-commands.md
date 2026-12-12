# Frontend command ledger

The 58 PowerShell invocations below are in execution order from the repository root. Each entry includes the exact submitted script and its final process exit code. A final zero can coexist with an unsuccessful search or a missing file in an earlier statement. Scripts were used for local source discovery, workflow review, scope counts and report validation only. No builds or application tests are represented. The JSON and Markdown artifacts were written via the workspace patch tool. Coordination and in-memory formatting used no additional shell commands.

## Search and validation notes

- F02 exceeded the display limit. F03 and subsequent focused reads revisited checkout and its renderers.
- F07, F30 and F48 returned exit 1 on their final ripgrep searches. F08 broadened the storefront query. F45 read the login page directly. F51 read the media hook header after the final narrow search returned no match. No missing-match assumption was used as evidence of a broken UI.
- F10 included a wildcard controller path with hidden diagnostics. F11–12 repeated the lookup against the directory and controller file. F15 initially guessed the Next documentation extension. F16–17 located the installed Markdown and checked the local implementation. F42 queried an incorrect image component subdirectory. F43 read the storefront component directly.
- F45 screened file contents. F50 checked all 168 evidence ranges against file lengths and parsed 33 entries. F51 recounted files. F52–53 checked the relevant request sections. F56–57 rechecked the written artifacts and counts after table formatting obscured output from a mixed pipeline. F58 verified the first 57 entries and all three files before its own entry was appended.

## Scripts

### F01 · Exit 0

```powershell
git ls-files ecommerce-admin ecommerce-storefront packages | ForEach-Object {$_ -replace '^ecommerce-admin/','A/' -replace '^ecommerce-storefront/','S/' -replace '^packages/storefront-','P/' }
```

### F02 · Exit 0

```powershell
$A="ecommerce-admin/src"; $D="$A/pages/dashboard"; $B="$D/StoreBuilder"; $S="ecommerce-storefront/src"; $W="$S/app/[subdomain]"; $R="packages/storefront-renderer"; $T="packages/storefront-theme"; $E="ecommerce-backend/backend"
function Read-Lines([string]$f,[int]$l=1,[int]$h=10000){$n=0;Get-Content -LiteralPath $f | ForEach-Object {$n++;if($n -ge $l -and $n -le $h){"$n $_"}}}
Read-Lines "$S/context/CartContext.jsx"; Read-Lines "$W/checkout/page.jsx"; Read-Lines "$W/cart/page.jsx"; Get-ChildItem -LiteralPath "$W/checkout/hooks" | ForEach-Object {$_.Name; Read-Lines $_.FullName}
```

### F03 · Exit 0

```powershell
$A="ecommerce-admin/src"; $D="$A/pages/dashboard"; $B="$D/StoreBuilder"; $S="ecommerce-storefront/src"; $W="$S/app/[subdomain]"; $R="packages/storefront-renderer"; $T="packages/storefront-theme"; $E="ecommerce-backend/backend"
function Read-Lines([string]$f,[int]$l=1,[int]$h=10000){$n=0;Get-Content -LiteralPath $f | ForEach-Object {$n++;if($n -ge $l -and $n -le $h){"$n $_"}}}
Read-Lines "$W/checkout/page.jsx" 350; rg -n 'promotion|email|quote|otp|disabled|button' "$R/presentation/CheckoutSections.jsx"; Read-Lines "$R/normalizeProduct.js"; Read-Lines "$S/components/storefront/StorefrontRevisionWatcher.jsx"; Read-Lines "$S/lib/storefrontRevisionCheck.js"; Read-Lines "$S/lib/storefrontServer.js"
```

### F04 · Exit 0

```powershell
$A="ecommerce-admin/src"; $D="$A/pages/dashboard"; $B="$D/StoreBuilder"; $S="ecommerce-storefront/src"; $W="$S/app/[subdomain]"; $R="packages/storefront-renderer"; $T="packages/storefront-theme"; $E="ecommerce-backend/backend"
function Read-Lines([string]$f,[int]$l=1,[int]$h=10000){$n=0;Get-Content -LiteralPath $f | ForEach-Object {$n++;if($n -ge $l -and $n -le $h){"$n $_"}}}
Read-Lines "$R/presentation/CheckoutSections.jsx" 160 239; Read-Lines "$R/presentation/CheckoutSections.jsx" 417 459; Read-Lines "$R/presentation/CheckoutSections.jsx" 800 949; Read-Lines "$R/atelier/useAtelierDialog.js"; Read-Lines "$W/checkout/components/CheckoutSections.jsx"; Read-Lines "$A/components/ui/Modal.jsx"; Read-Lines "$S/components/search/SearchModal.jsx"
```

### F05 · Exit 0

```powershell
$A="ecommerce-admin/src"; $D="$A/pages/dashboard"; $B="$D/StoreBuilder"; $S="ecommerce-storefront/src"; $W="$S/app/[subdomain]"; $R="packages/storefront-renderer"; $T="packages/storefront-theme"; $E="ecommerce-backend/backend"
function Read-Lines([string]$f,[int]$l=1,[int]$h=10000){$n=0;Get-Content -LiteralPath $f | ForEach-Object {$n++;if($n -ge $l -and $n -le $h){"$n $_"}}}
Read-Lines "$R/presentation/CheckoutSections.jsx" 950; rg -n 'SearchModal|searchProducts|limit:|setProducts|page:|setSearch' "$S/components/storefront" "$S/hooks" "$W" -g '*.jsx' -g '*.js'; Read-Lines "$W/layout.jsx"; Read-Lines "$S/components/storefront/Navbar.jsx"
```

### F06 · Exit 0

```powershell
$A="ecommerce-admin/src"; $D="$A/pages/dashboard"; $B="$D/StoreBuilder"; $S="ecommerce-storefront/src"; $W="$S/app/[subdomain]"; $R="packages/storefront-renderer"; $T="packages/storefront-theme"; $E="ecommerce-backend/backend"
function Read-Lines([string]$f,[int]$l=1,[int]$h=10000){$n=0;Get-Content -LiteralPath $f | ForEach-Object {$n++;if($n -ge $l -and $n -le $h){"$n $_"}}}
Read-Lines "$B/StorefrontPreview.jsx"; Read-Lines "$B/PreviewCommercePages.jsx"; Read-Lines "$B/themes/buildPreviewTheme.js"; Read-Lines "$S/lib/storefrontPublishedSettings.js"; Read-Lines "$S/components/storefront/StorefrontThemeProvider.jsx"; Read-Lines "$S/hooks/useShopData.js"
```

### F07 · Exit 1

```powershell
$A="ecommerce-admin/src"; $D="$A/pages/dashboard"; $B="$D/StoreBuilder"; $S="ecommerce-storefront/src"; $W="$S/app/[subdomain]"; $R="packages/storefront-renderer"; $T="packages/storefront-theme"; $E="ecommerce-backend/backend"
function Read-Lines([string]$f,[int]$l=1,[int]$h=10000){$n=0;Get-Content -LiteralPath $f | ForEach-Object {$n++;if($n -ge $l -and $n -le $h){"$n $_"}}}
Read-Lines "$W/page.jsx"; Read-Lines "$W/StorefrontHomeClient.jsx" 164; Read-Lines "$S/lib/theme.js" 1 100; Read-Lines "$B/hooks/useStoreBuilderBootstrap.js"; rg -n 'publish|reset|save|history|preview|catalog|reviews|pending|schedule' "$B/StoreBuilderPage.jsx"; rg -n 'scope|settings|sectionProducts|sectionReviews' "$E/services" -g '*torefront*'
```

### F08 · Exit 0

```powershell
$A="ecommerce-admin/src"; $D="$A/pages/dashboard"; $B="$D/StoreBuilder"; $S="ecommerce-storefront/src"; $W="$S/app/[subdomain]"; $R="packages/storefront-renderer"; $T="packages/storefront-theme"; $E="ecommerce-backend/backend"
function Read-Lines([string]$f,[int]$l=1,[int]$h=10000){$n=0;Get-Content -LiteralPath $f | ForEach-Object {$n++;if($n -ge $l -and $n -le $h){"$n $_"}}}
Read-Lines "$B/hooks/useAutosaveRecovery.js"; Read-Lines "$B/hooks/draftWriteQueue.js"; Read-Lines "$B/StoreBuilderPage.jsx" 1135 1320; Read-Lines "$B/StoreBuilderPage.jsx" 185 236; Read-Lines "$B/StoreBuilderPage.jsx" 450 539; rg -n 'sectionProducts|previewCatalog|sectionReviews' "$E/controllers" "$E/services"
```

### F09 · Exit 0

```powershell
$A="ecommerce-admin/src"; $D="$A/pages/dashboard"; $B="$D/StoreBuilder"; $S="ecommerce-storefront/src"; $W="$S/app/[subdomain]"; $R="packages/storefront-renderer"; $T="packages/storefront-theme"; $E="ecommerce-backend/backend"
function Read-Lines([string]$f,[int]$l=1,[int]$h=10000){$n=0;Get-Content -LiteralPath $f | ForEach-Object {$n++;if($n -ge $l -and $n -le $h){"$n $_"}}}
Read-Lines "$E/services/storeBuilder/storeBuilderService.js" 153 249; Read-Lines "$E/controllers/storeController.js" 240 373; Read-Lines "$B/StoreBuilderPage.jsx" 120 184; Read-Lines "$B/StoreBuilderPage.jsx" 1429 1505; Read-Lines "$B/StoreBuilderPage.jsx" 1737 1768; Read-Lines "$R/reference/StorefrontHome.jsx" 1 190; Read-Lines "$W/StorefrontHomeClient.jsx" 1 120
```

### F10 · Exit 0

```powershell
$A="ecommerce-admin/src"; $D="$A/pages/dashboard"; $B="$D/StoreBuilder"; $S="ecommerce-storefront/src"; $W="$S/app/[subdomain]"; $R="packages/storefront-renderer"; $T="packages/storefront-theme"; $E="ecommerce-backend/backend"
function Read-Lines([string]$f,[int]$l=1,[int]$h=10000){$n=0;Get-Content -LiteralPath $f | ForEach-Object {$n++;if($n -ge $l -and $n -le $h){"$n $_"}}}
Read-Lines "$B/shell/HistoryDrawer.jsx"; rg -n 'revisionId|revision-' "$E/services/storeBuilder" "$E/controllers/*" "$B" 2>$null; Read-Lines "$E/services/storeBuilder/storeBuilderService.js" 125 155; rg -n 'pagination|total' "$R/reference/StorefrontAllProducts.jsx" "$E/controllers/storeController.js"; Read-Lines "$S/hooks/useStorefrontProductActions.js"; Read-Lines "$S/hooks/useProductData.js"
```

### F11 · Exit 0

```powershell
$A="ecommerce-admin/src"; $D="$A/pages/dashboard"; $B="$D/StoreBuilder"; $S="ecommerce-storefront/src"; $W="$S/app/[subdomain]"; $R="packages/storefront-renderer"; $T="packages/storefront-theme"; $E="ecommerce-backend/backend"
function Read-Lines([string]$f,[int]$l=1,[int]$h=10000){$n=0;Get-Content -LiteralPath $f | ForEach-Object {$n++;if($n -ge $l -and $n -le $h){"$n $_"}}}
rg -n 'revisionId|store-builder/admin/revisions' "$E/controllers" "$E/routes" "$B"; Read-Lines "$R/reference/StorefrontAllProducts.jsx" 142 204; rg -n 'onProductAdd|onAdd|variant|buyNow|onBuy' "$R/reference/StorefrontProductCard.jsx" "$R/atelier/AtelierProductCard.jsx" "$R/presentation/CartView.jsx"; rg -n 'status|save|failed|update|set' "$D/orders/OrderList.jsx" | Select-Object -First 120; Read-Lines "$S/components/product/ProductDetails.jsx"
```

### F12 · Exit 0

```powershell
$A="ecommerce-admin/src"; $D="$A/pages/dashboard"; $B="$D/StoreBuilder"; $S="ecommerce-storefront/src"; $W="$S/app/[subdomain]"; $R="packages/storefront-renderer"; $T="packages/storefront-theme"; $E="ecommerce-backend/backend"
function Read-Lines([string]$f,[int]$l=1,[int]$h=10000){$n=0;Get-Content -LiteralPath $f | ForEach-Object {$n++;if($n -ge $l -and $n -le $h){"$n $_"}}}
Read-Lines "$E/controllers/storeBuilderController.js" 643 704; Read-Lines "$R/reference/StorefrontProductCard.jsx" 95 157; Read-Lines "$R/reference/StorefrontProductCard.jsx" 219 283; Read-Lines "$D/orders/OrderList.jsx" 43 180; Read-Lines "$S/app/[subdomain]/categories/[slug]/CategoryPageClient.jsx" 1 134; Read-Lines "$S/components/product/ReviewSection.jsx"
```

### F13 · Exit 0

```powershell
$A="ecommerce-admin/src"; $D="$A/pages/dashboard"; $B="$D/StoreBuilder"; $S="ecommerce-storefront/src"; $W="$S/app/[subdomain]"; $R="packages/storefront-renderer"; $T="packages/storefront-theme"; $E="ecommerce-backend/backend"
function Read-Lines([string]$f,[int]$l=1,[int]$h=10000){$n=0;Get-Content -LiteralPath $f | ForEach-Object {$n++;if($n -ge $l -and $n -le $h){"$n $_"}}}
Read-Lines "$W/categories/[slug]/page.jsx" 30 134; Read-Lines "$W/collections/[slug]/page.jsx" 14 126; rg -n '(chip|filter\.updates|onProductAdd|setDraftFilters|productActions|key=)' "$W/categories/[slug]/CategoryPageClient.jsx" "$W/collections/[slug]/CollectionPageClient.jsx"; rg -n 'PUBLIC_PRODUCT_CARD_PROJECT|products/batch|batchProducts|getProductsByIds|getProductsBatch' "$E"; rg -n 'onProductAdd|ProductCard' "$R/reference/StorefrontAllProducts.jsx"; Read-Lines "$R/presentation/CheckoutSections.jsx" 460 570
```

### F14 · Exit 0

```powershell
$A="ecommerce-admin/src"; $D="$A/pages/dashboard"; $B="$D/StoreBuilder"; $S="ecommerce-storefront/src"; $W="$S/app/[subdomain]"; $R="packages/storefront-renderer"; $T="packages/storefront-theme"; $E="ecommerce-backend/backend"
function Read-Lines([string]$f,[int]$l=1,[int]$h=10000){$n=0;Get-Content -LiteralPath $f | ForEach-Object {$n++;if($n -ge $l -and $n -le $h){"$n $_"}}}
Read-Lines "$E/services/publicProductSerializer.js" 1 98; rg -n 'variant|attributes|stock|price|quantity' "$R/presentation/CartView.jsx" "$R/presentation/CheckoutSections.jsx"; Read-Lines "$E/routes/storefrontRoutes.js" 145 163; rg -n 'Batch|batch' "$E/controllers"; rg -n 'changeScope|setRevisions|onHistory|revisions' "$B/StoreBuilderPage.jsx"; Read-Lines "$W/categories/[slug]/page.jsx" 134; Read-Lines "$W/collections/[slug]/page.jsx" 120; Read-Lines "$W/products/[id]/page.jsx" 1 150
```

### F15 · Exit 0

```powershell
$A="ecommerce-admin/src"; $D="$A/pages/dashboard"; $B="$D/StoreBuilder"; $S="ecommerce-storefront/src"; $W="$S/app/[subdomain]"; $R="packages/storefront-renderer"; $T="packages/storefront-theme"; $E="ecommerce-backend/backend"
function Read-Lines([string]$f,[int]$l=1,[int]$h=10000){$n=0;Get-Content -LiteralPath $f | ForEach-Object {$n++;if($n -ge $l -and $n -le $h){"$n $_"}}}
Read-Lines "$E/controllers/storeController.js" 625 667; rg -n 'permanentRedirect|try.*catch' ecommerce-storefront/node_modules/next/dist/docs/01-app/03-api-reference/04-functions/permanentRedirect.mdx; rg -n 'throw getRedirectError|function permanentRedirect' ecommerce-storefront/node_modules/next/dist/client/components/redirect.js; rg -n '(handleAdd|handleBuyNow|selectedVariant|variantId|onProductAdd|onProductBuyNow)' "$R/atelier/AtelierProductCard.jsx" "$R/reference/StorefrontAllProducts.jsx" "$R/reference/StorefrontProductCard.jsx" "$S/hooks/useStorefrontProductActions.js" "$W/checkout/page.jsx"; Read-Lines "$S/utils/normalizeProduct.js"; Read-Lines "$A/components/dashboard/OrderDetailsModal.jsx" 1 80; rg -n '(code|return )' "$E/controllers/promotionController.js" | Select-Object -First 65
```

### F16 · Exit 0

```powershell
$A="ecommerce-admin/src"; $D="$A/pages/dashboard"; $B="$D/StoreBuilder"; $S="ecommerce-storefront/src"; $W="$S/app/[subdomain]"; $R="packages/storefront-renderer"; $T="packages/storefront-theme"; $E="ecommerce-backend/backend"
function Read-Lines([string]$f,[int]$l=1,[int]$h=10000){$n=0;Get-Content -LiteralPath $f | ForEach-Object {$n++;if($n -ge $l -and $n -le $h){"$n $_"}}}
Get-ChildItem ecommerce-storefront/node_modules/next/dist/docs -Recurse -File -Filter '*permanent*' | Select-Object -ExpandProperty Name
Read-Lines "$E/controllers/promotionController.js" 110 158; Read-Lines "$E/services/products/productQueryService.js" 75 210; rg -n 'currentSlug|SlugRedirect' "$E/controllers" "$E/routes" "$S/app"; rg -n 'notify|toast|catch|allSettled|retry|loading' "$D/Returns.jsx" "$D/Overview.jsx" "$D/AdvancedAnalytics.jsx" "$D/Billing.jsx" "$D/ShippingSettings" "$D/Promotions.jsx" | Select-Object -First 135
```

### F17 · Exit 0

```powershell
$A="ecommerce-admin/src"; $D="$A/pages/dashboard"; $B="$D/StoreBuilder"; $S="ecommerce-storefront/src"; $W="$S/app/[subdomain]"; $R="packages/storefront-renderer"; $T="packages/storefront-theme"; $E="ecommerce-backend/backend"
function Read-Lines([string]$f,[int]$l=1,[int]$h=10000){$n=0;Get-Content -LiteralPath $f | ForEach-Object {$n++;if($n -ge $l -and $n -le $h){"$n $_"}}}
Read-Lines "$D/ShippingSettings/ShippingSettings.jsx" 144 206; rg -n 'setZones|setAreas|city_id|zone_id|area_id|onChange=|zoneId|cityId|areaId' "$D/ShippingSettings/ShippingSettings.jsx" "$D/orders/PathaoSyncModal.jsx" | Select-Object -First 64; rg -n 'permanentRedirect|try.*catch' ecommerce-storefront/node_modules/next/dist/docs -g permanentRedirect.md; rg -n 'setStatus|show|error|message|loading' "$D/Returns.jsx" | Select-Object -First 45; rg -n 'setLoading|Promise|setError|catch|if \(' "$D/Billing.jsx" | Select-Object -First 60
```

### F18 · Exit 0

```powershell
$A="ecommerce-admin/src"; $D="$A/pages/dashboard"; $B="$D/StoreBuilder"; $S="ecommerce-storefront/src"; $W="$S/app/[subdomain]"; $R="packages/storefront-renderer"; $T="packages/storefront-theme"; $E="ecommerce-backend/backend"
function Read-Lines([string]$f,[int]$l=1,[int]$h=10000){$n=0;Get-Content -LiteralPath $f | ForEach-Object {$n++;if($n -ge $l -and $n -le $h){"$n $_"}}}
Read-Lines "$D/Billing.jsx" 616 654; rg -n 'invoices\.length|payments\.length|No (payments|invoices)|no (invoices|payments)|invoices.map|payments.map|plans.map' "$D/Billing.jsx"; rg -n 'return|set|request|API\.' "$D/Returns.jsx" | Select-Object -First 60; rg -n 'catch|Promise.allSettled|toast.success|setError' "$A/pages/superadmin" -g '*.jsx' | Select-Object -First 79; rg -n 'setStatus|show|error|message|loading|setState' "$W/track/page.jsx" | Select-Object -First 60
```

### F19 · Exit 0

```powershell
$A="ecommerce-admin/src"; $D="$A/pages/dashboard"; $B="$D/StoreBuilder"; $S="ecommerce-storefront/src"; $W="$S/app/[subdomain]"; $R="packages/storefront-renderer"; $T="packages/storefront-theme"; $E="ecommerce-backend/backend"
function Read-Lines([string]$f,[int]$l=1,[int]$h=10000){$n=0;Get-Content -LiteralPath $f | ForEach-Object {$n++;if($n -ge $l -and $n -le $h){"$n $_"}}}
rg -n 'delete|deletedCount|restockQuantity' "$E/controllers/returnController.js" "$E/services" -g '*eturn*'; Read-Lines "$W/track/page.jsx" 115 313; Read-Lines "$A/pages/superadmin/ShopDetail.jsx" 1 120; rg -n 'set[A-Z]|API.get|catch' "$D/products/ProductList.jsx" | Select-Object -First 90
```

### F20 · Exit 0

```powershell
$A="ecommerce-admin/src"; $D="$A/pages/dashboard"; $B="$D/StoreBuilder"; $S="ecommerce-storefront/src"; $W="$S/app/[subdomain]"; $R="packages/storefront-renderer"; $T="packages/storefront-theme"; $E="ecommerce-backend/backend"
function Read-Lines([string]$f,[int]$l=1,[int]$h=10000){$n=0;Get-Content -LiteralPath $f | ForEach-Object {$n++;if($n -ge $l -and $n -le $h){"$n $_"}}}
Read-Lines "$E/controllers/returnController.js" 451 496; Read-Lines "$W/track/page.jsx" 340 403; rg -n 'resetOrderAccess|setAccessOtpSent|orderAccessToken|resend' "$W/track/page.jsx"; rg -n 'ShopDetail|key=|/shops/' "$A/App.jsx" "$A/pages/superadmin/SuperAdminPanel.jsx"; rg -n 'toast|setState|loading|catch' "$A/components/products/ProductDetailModal.jsx" "$A/hooks/useProducts.js" "$A/services/productSubmissionManager.js" "$A/context/ProductSubmissionContext.jsx"; rg -n 'updateStatus\(|toggleFeature\(|detail\.|loading|!detail' "$A/pages/superadmin/ShopDetail.jsx" | Select-Object -First 27
```

### F21 · Exit 0

```powershell
$A="ecommerce-admin/src"; $D="$A/pages/dashboard"; $B="$D/StoreBuilder"; $S="ecommerce-storefront/src"; $W="$S/app/[subdomain]"; $R="packages/storefront-renderer"; $T="packages/storefront-theme"; $E="ecommerce-backend/backend"
function Read-Lines([string]$f,[int]$l=1,[int]$h=10000){$n=0;Get-Content -LiteralPath $f | ForEach-Object {$n++;if($n -ge $l -and $n -le $h){"$n $_"}}}
rg -n 'set[A-Z]|onClick|\.catch|toast|disabled|console.error|return null|activeTab' "$S/components/account/CustomerDashboard.jsx" "$S/components/account/CustomerTabs.jsx" | Select-Object -First 105; rg -n 'onClick|href=|coming soon|alert\(|TODO|FIXME|mock|placeholder' "$S/app/LandingPageClient.jsx" | Select-Object -First 45; rg -n 'API\.|set[A-Z]|catch|toast' "$D/Notifications.jsx" "$D/Seo/hooks/useHomepageSeo.js" | Select-Object -First 85; rg -n 'historyOpen|HistoryDrawer|onOpenHistory' "$B/StoreBuilderPage.jsx"
```

### F22 · Exit 0

```powershell
$A="ecommerce-admin/src"; $D="$A/pages/dashboard"; $B="$D/StoreBuilder"; $S="ecommerce-storefront/src"; $W="$S/app/[subdomain]"; $R="packages/storefront-renderer"; $T="packages/storefront-theme"; $E="ecommerce-backend/backend"
function Read-Lines([string]$f,[int]$l=1,[int]$h=10000){$n=0;Get-Content -LiteralPath $f | ForEach-Object {$n++;if($n -ge $l -and $n -le $h){"$n $_"}}}
Read-Lines "$D/Seo/hooks/useHomepageSeo.js" 141 286; rg -n 'stale|update|save|draft|published' "$E/controllers" -g '*eo*' | Select-Object -First 62; rg -n 'orders|setOrders|load|fetch|error' "$W/account/page.jsx" "$S/components/account/CustomerTabs.jsx" | Select-Object -First 46; rg -n 'items.length|pagination|No notifications' "$D/Notifications.jsx"; Read-Lines "$D/orders/OrderList.jsx" 1 29; rg -n 'select|disabled|name=|aria-label|label' "$D/ShippingSettings/ShippingSettings.jsx" | Select-Object -First 30
```

### F23 · Exit 0

```powershell
$A="ecommerce-admin/src"; $D="$A/pages/dashboard"; $B="$D/StoreBuilder"; $S="ecommerce-storefront/src"; $W="$S/app/[subdomain]"; $R="packages/storefront-renderer"; $T="packages/storefront-theme"; $E="ecommerce-backend/backend"
function Read-Lines([string]$f,[int]$l=1,[int]$h=10000){$n=0;Get-Content -LiteralPath $f | ForEach-Object {$n++;if($n -ge $l -and $n -le $h){"$n $_"}}}
Read-Lines "$D/Seo/hooks/useHomepageSeo.js" 90 140; rg -n 'rebaseDraftOnLatest|discardDraft|conflict|draftStatus|publishing' "$D/Seo/HomepageSeoPage.jsx"; rg -n 'my-orders|getMyOrders|customerOrders' "$E/routes" "$E/controllers"; Read-Lines "$S/components/account/CustomerTabs.jsx" 8 130; rg -n 'API|deleting|busy|disabled|error|save' "$D/Seo/hooks/useHomepageSeo.js" | Select-Object -Last 30; rg -n 'disabled|onChange|value=|id=|label' "$D/ShippingSettings/DeliveryRateSettings.jsx" | Select-Object -First 20
```

### F24 · Exit 0

```powershell
$A="ecommerce-admin/src"; $D="$A/pages/dashboard"; $B="$D/StoreBuilder"; $S="ecommerce-storefront/src"; $W="$S/app/[subdomain]"; $R="packages/storefront-renderer"; $T="packages/storefront-theme"; $E="ecommerce-backend/backend"
function Read-Lines([string]$f,[int]$l=1,[int]$h=10000){$n=0;Get-Content -LiteralPath $f | ForEach-Object {$n++;if($n -ge $l -and $n -le $h){"$n $_"}}}
Read-Lines "$E/controllers/orderController.js" 184 211; Read-Lines "$S/components/account/CustomerTabs.jsx" 126 161; Read-Lines "$E/models/Order.js" 1 136; rg -n 'data\.|user|location|set|loading' "$D/Seo/HomepageSeoPage.jsx" | Select-Object -First 24; rg -n 'status|toast|setLoading|error|plan|No' "$D/overview.jsx" | Select-Object -First 32
```

### F25 · Exit 0

```powershell
$A="ecommerce-admin/src"; $D="$A/pages/dashboard"; $B="$D/StoreBuilder"; $S="ecommerce-storefront/src"; $W="$S/app/[subdomain]"; $R="packages/storefront-renderer"; $T="packages/storefront-theme"; $E="ecommerce-backend/backend"
function Read-Lines([string]$f,[int]$l=1,[int]$h=10000){$n=0;Get-Content -LiteralPath $f | ForEach-Object {$n++;if($n -ge $l -and $n -le $h){"$n $_"}}}
rg -n 'sanitizeOrdersForCustomer|sanitizeOrderForCustomer|const getCustomerOrders' "$E/services" "$E/controllers/orderController.js"; rg -n 'pricing:|subtotal|shippingCost|shipping:|discountAmount|total:|promotion:' "$E/models/Order.js"; Read-Lines "$D/Seo/HomepageSeoPage.jsx" 145 218; Read-Lines "$D/Seo/HomepageSeoPage.jsx" 231 274; rg -n 'getShopProducts|fetchProducts' "$E/controllers/productController.js" "$E/routes/storefrontRoutes.js"
```

### F26 · Exit 0

```powershell
$A="ecommerce-admin/src"; $D="$A/pages/dashboard"; $B="$D/StoreBuilder"; $S="ecommerce-storefront/src"; $W="$S/app/[subdomain]"; $R="packages/storefront-renderer"; $T="packages/storefront-theme"; $E="ecommerce-backend/backend"
function Read-Lines([string]$f,[int]$l=1,[int]$h=10000){$n=0;Get-Content -LiteralPath $f | ForEach-Object {$n++;if($n -ge $l -and $n -le $h){"$n $_"}}}
Read-Lines "$E/services/orderPrivacyService.js"; Read-Lines "$E/services/orders/orderQueryService.js" 1 49; Read-Lines "$E/models/Order.js" 344 390; Read-Lines "$E/models/Order.js" 513 531; rg -n 'topicsText|aliasesText|editSeoField|topics' "$D/Seo/HomepageSeoPage.jsx" "$D/Seo/hooks/useHomepageSeo.js"; Read-Lines "$E/controllers/productController.js" 413 498; rg -n 'product|discount|return|total|order' "$W/track/page.jsx" | Select-Object -Last 43
```

### F27 · Exit 0

```powershell
$A="ecommerce-admin/src"; $D="$A/pages/dashboard"; $B="$D/StoreBuilder"; $S="ecommerce-storefront/src"; $W="$S/app/[subdomain]"; $R="packages/storefront-renderer"; $T="packages/storefront-theme"; $E="ecommerce-backend/backend"
function Read-Lines([string]$f,[int]$l=1,[int]$h=10000){$n=0;Get-Content -LiteralPath $f | ForEach-Object {$n++;if($n -ge $l -and $n -le $h){"$n $_"}}}
rg -n 'createObjectURL|revokeObjectURL' "$A" "$S" | Select-Object -First 60; rg -n 'error|catch|onSubmit|toast|resend' "$A/components/ai" "$A/hooks/useAiOperation.js" "$S/app/VendorSignup.jsx" | Select-Object -First 50; rg -n 'BuilderTextarea|editSeoField' "$B/builderUi.jsx" "$A/utils" "$T"; Read-Lines "$D/Returns.jsx" 145 163; rg -n 'deleteReturn|Requested' "$D/Returns.jsx"
```

### F28 · Exit 0

```powershell
$A="ecommerce-admin/src"; $D="$A/pages/dashboard"; $B="$D/StoreBuilder"; $S="ecommerce-storefront/src"; $W="$S/app/[subdomain]"; $R="packages/storefront-renderer"; $T="packages/storefront-theme"; $E="ecommerce-backend/backend"
function Read-Lines([string]$f,[int]$l=1,[int]$h=10000){$n=0;Get-Content -LiteralPath $f | ForEach-Object {$n++;if($n -ge $l -and $n -le $h){"$n $_"}}}
Read-Lines "$E/controllers/orderController.js" 35 153; Read-Lines "$B/builderUi.jsx" 33 56; Read-Lines "$T/homepage-seo.cjs" 221 257; Read-Lines "$A/components/ai/GrowthCampaignEditor.jsx" 1 108; Read-Lines "$A/components/ai/AiPreferencesCard.jsx" 1 72; Read-Lines "$D/Seo/hooks/useHomepageSeo.js" 284 311; Read-Lines "$D/Seo/SeoAiPanel.jsx" 1 70; rg -n 'active|Publish|set|catch' "$A/hooks/useAiOperation.js"
```

### F29 · Exit 0

```powershell
$A="ecommerce-admin/src"; $D="$A/pages/dashboard"; $B="$D/StoreBuilder"; $S="ecommerce-storefront/src"; $W="$S/app/[subdomain]"; $R="packages/storefront-renderer"; $T="packages/storefront-theme"; $E="ecommerce-backend/backend"
function Read-Lines([string]$f,[int]$l=1,[int]$h=10000){$n=0;Get-Content -LiteralPath $f | ForEach-Object {$n++;if($n -ge $l -and $n -le $h){"$n $_"}}}
rg -n 'id=|href=|disabled=|loading' "$W/account/page.jsx" "$A/components/ai/AiPreferencesCard.jsx" | Select-Object -First 24; rg -n 'useState|useEffect|set[A-Z]|loading|status|message' "$A/pages/superadmin/SuperAdminShops.jsx" | Select-Object -First 39; rg -n 'isSaving|busy|locked|disabled|useState' "$D/Seo/HomepageSeoPage.jsx" | Select-Object -First 27; rg -n 'notify|message|if \(|success' "$A/api/api.js" | Select-Object -First 38; rg -n 'canRequestReturn|returnRequest|refund|amount|attributes' "$W/track/page.jsx" | Select-Object -First 29
```

### F30 · Exit 1

```powershell
$A="ecommerce-admin/src"; $D="$A/pages/dashboard"; $B="$D/StoreBuilder"; $S="ecommerce-storefront/src"; $W="$S/app/[subdomain]"; $R="packages/storefront-renderer"; $T="packages/storefront-theme"; $E="ecommerce-backend/backend"
function Read-Lines([string]$f,[int]$l=1,[int]$h=10000){$n=0;Get-Content -LiteralPath $f | ForEach-Object {$n++;if($n -ge $l -and $n -le $h){"$n $_"}}}
Read-Lines "$A/pages/superadmin/ShopDetail.jsx" 110 162; Read-Lines "$A/api/api.js" 50 86; rg -n 'toast|setError|catch|loading|disable' "$D/PrivacyRequests.jsx" "$D/CustomDomainPage.jsx" "$D/StaffPermissions.jsx" "$D/SupportCenter.jsx" "$D/TrustedBadge.jsx" "$D/Verification.jsx" "$D/ActivityLogs.jsx" "$D/settings/StoreBranding.jsx" "$D/settings/ShopSettings.jsx" | Select-Object -First 104; rg -n 'loading|error|success|resend|disabled' "$S/app/login/page.jsx" | Select-Object -First 21
```

### F31 · Exit 0

```powershell
$A="ecommerce-admin/src"; $D="$A/pages/dashboard"; $B="$D/StoreBuilder"; $S="ecommerce-storefront/src"; $W="$S/app/[subdomain]"; $R="packages/storefront-renderer"; $T="packages/storefront-theme"; $E="ecommerce-backend/backend"
function Read-Lines([string]$f,[int]$l=1,[int]$h=10000){$n=0;Get-Content -LiteralPath $f | ForEach-Object {$n++;if($n -ge $l -and $n -le $h){"$n $_"}}}
Read-Lines "$D/settings/ShopSettings.jsx" 29 126; Read-Lines "$D/settings/StoreBranding.jsx" 210 265; Read-Lines "$D/Overview.jsx" 42 119; Read-Lines "$D/ActivityLogs.jsx" 1 53; Read-Lines "$D/PrivacyRequests.jsx" 1 48; rg -n 'set[A-Za-z]+\(|toast\.' "$D/CustomDomainPage.jsx" "$D/SupportCenter.jsx" "$D/TrustedBadge.jsx" "$D/Verification.jsx" | Select-Object -First 39
```

### F32 · Exit 0

```powershell
$A="ecommerce-admin/src"; $D="$A/pages/dashboard"; $B="$D/StoreBuilder"; $S="ecommerce-storefront/src"; $W="$S/app/[subdomain]"; $R="packages/storefront-renderer"; $T="packages/storefront-theme"; $E="ecommerce-backend/backend"
function Read-Lines([string]$f,[int]$l=1,[int]$h=10000){$n=0;Get-Content -LiteralPath $f | ForEach-Object {$n++;if($n -ge $l -and $n -le $h){"$n $_"}}}
rg -n 'payment|Payment|cod|Bkash|Nag[a-z]+|rocket|provider|Cash|manual' "$D/settings/ShopSettings.jsx" "$R/presentation/CheckoutSections.jsx" "$W/checkout/page.jsx"; Read-Lines "$D/Overview.jsx" 116 167; Read-Lines "$D/settings/StoreBranding.jsx" 258 301; rg -n 'heroTitle|heroHidden|disabled=|heroSubtitle' "$D/settings/StoreBranding.jsx" | Select-Object -Last 24; rg -n 'page|limit|return' "$E/controllers" -g '*rivacy*' | Select-Object -First 18; rg -n 'status|payment|email|orderId|customerEmail' "$E/controllers/orderController.js" | Select-Object -Skip 28 -First 47
```

### F33 · Exit 0

```powershell
$A="ecommerce-admin/src"; $D="$A/pages/dashboard"; $B="$D/StoreBuilder"; $S="ecommerce-storefront/src"; $W="$S/app/[subdomain]"; $R="packages/storefront-renderer"; $T="packages/storefront-theme"; $E="ecommerce-backend/backend"
function Read-Lines([string]$f,[int]$l=1,[int]$h=10000){$n=0;Get-Content -LiteralPath $f | ForEach-Object {$n++;if($n -ge $l -and $n -le $h){"$n $_"}}}
rg -n 'additionalMethodsEnabled|paymentSettings|bkash|nagad|rocket' "$S" "$R" "$D/settings/ShopSettings.jsx" "$E" -g '!*.test.js' | Select-Object -First 57; Read-Lines "$D/PrivacyRequests.jsx" 47; Read-Lines "$E/controllers/privacyController.js" 53 89; Read-Lines "$E/controllers/orderController.js" 343 377; Read-Lines "$E/controllers/orderController.js" 407 445; Read-Lines "$R/presentation/CheckoutSections.jsx" 393 405; rg -n 'enabled|payments|display|locked|payment' "$D/settings/ShopSettings.jsx"
```

### F34 · Exit 0

```powershell
$A="ecommerce-admin/src"; $D="$A/pages/dashboard"; $B="$D/StoreBuilder"; $S="ecommerce-storefront/src"; $W="$S/app/[subdomain]"; $R="packages/storefront-renderer"; $T="packages/storefront-theme"; $E="ecommerce-backend/backend"
function Read-Lines([string]$f,[int]$l=1,[int]$h=10000){$n=0;Get-Content -LiteralPath $f | ForEach-Object {$n++;if($n -ge $l -and $n -le $h){"$n $_"}}}
Read-Lines "$D/settings/ShopSettings.jsx" 200 239; Read-Lines "$S/context/CartContext.jsx" 20 50; Read-Lines "$S/utils/analyticsTracker.js" 76 155; Read-Lines "$W/track/page.jsx" 565 646; Read-Lines "$A/pages/superadmin/ShopDetail.jsx" 203 216; Read-Lines "$D/Returns.jsx" 367 380; Read-Lines "$W/track/page.jsx" 894 907; Read-Lines "$D/StoreBuilder/hooks/useStoreBuilderDirtyState.js"; rg -n 'isDirty|setDraft|Save|Continue' "$A/pages/dashboard/StoreBuilder/StoreBuilderHeader.jsx"
```

### F35 · Exit 0

```powershell
$A="ecommerce-admin/src"; $D="$A/pages/dashboard"; $B="$D/StoreBuilder"; $S="ecommerce-storefront/src"; $W="$S/app/[subdomain]"; $R="packages/storefront-renderer"; $T="packages/storefront-theme"; $E="ecommerce-backend/backend"
function Read-Lines([string]$f,[int]$l=1,[int]$h=10000){$n=0;Get-Content -LiteralPath $f | ForEach-Object {$n++;if($n -ge $l -and $n -le $h){"$n $_"}}}
rg -n '(storewideDiscount|searchAliases|DomainEditor|setCustomDomain|setSearchAliases|discount|Discount)' "$B/StoreBuilderPage.jsx" | Select-Object -Last 39; rg -n 'summarizeThemeChanges|customDomain|searchAliases|storewideDiscount' "$B/storeBuilderThemeUtils.js"; Read-Lines "$B/StoreBuilderHeader.jsx" 58 119; rg -n 'paymentSettings|bkash|nagad|rocket|methods|payment' "$R" "$S" "$T" | Select-Object -First 44; rg -n '(email|notification|receipt)' "$E/services/orders/orderEmailService.js" | Select-Object -First 21; rg -n 'server.*revision|refresh|reload' "$D/settings/StoreBranding.jsx" "$B/StoreBuilderPage.jsx" | Select-Object -Last 15
```

### F36 · Exit 0

```powershell
$A="ecommerce-admin/src"; $D="$A/pages/dashboard"; $B="$D/StoreBuilder"; $S="ecommerce-storefront/src"; $W="$S/app/[subdomain]"; $R="packages/storefront-renderer"; $T="packages/storefront-theme"; $E="ecommerce-backend/backend"
function Read-Lines([string]$f,[int]$l=1,[int]$h=10000){$n=0;Get-Content -LiteralPath $f | ForEach-Object {$n++;if($n -ge $l -and $n -le $h){"$n $_"}}}
Read-Lines "$B/StoreBuilderPage.jsx" 1115 1137; Read-Lines "$B/StoreBuilderPage.jsx" 1720 1738; Read-Lines "$T/index.cjs" 1097 1124; rg -n 'storewideDiscount' "$E/services/storeBuilder" "$E/controllers/storeBuilderController.js" "$R" "$T" | Select-Object -First 64; rg -n 'desired|stock|products.length|limit|not found|cartCount|qty|remaining' "$E/services/products/productQueryService.js" | Select-Object -First 20; Read-Lines "$E/services/orders/orderEmailService.js" 101 134
```

### F37 · Exit 0

```powershell
$A="ecommerce-admin/src"; $D="$A/pages/dashboard"; $B="$D/StoreBuilder"; $S="ecommerce-storefront/src"; $W="$S/app/[subdomain]"; $R="packages/storefront-renderer"; $T="packages/storefront-theme"; $E="ecommerce-backend/backend"
function Read-Lines([string]$f,[int]$l=1,[int]$h=10000){$n=0;Get-Content -LiteralPath $f | ForEach-Object {$n++;if($n -ge $l -and $n -le $h){"$n $_"}}}
Read-Lines "$E/controllers/storeBuilderController.js" 158 231; Read-Lines "$E/services/storeBuilder/storeBuilderService.js" 350 407; rg -n 'loadBuilderTheme|seo|normalizeTheme' "$B/storeBuilderThemeUtils.js" "$B/StoreBuilderPage.jsx" | Select-Object -First 27; Read-Lines "$T/effective.cjs" 1 97; Read-Lines "$B/StoreBuilderHeader.jsx" 1 45; Read-Lines "$A/hooks/useProductImagePreviews.js" 1 27
```

### F38 · Exit 0

```powershell
$A="ecommerce-admin/src"; $D="$A/pages/dashboard"; $B="$D/StoreBuilder"; $S="ecommerce-storefront/src"; $W="$S/app/[subdomain]"; $R="packages/storefront-renderer"; $T="packages/storefront-theme"; $E="ecommerce-backend/backend"
function Read-Lines([string]$f,[int]$l=1,[int]$h=10000){$n=0;Get-Content -LiteralPath $f | ForEach-Object {$n++;if($n -ge $l -and $n -le $h){"$n $_"}}}
Read-Lines "$E/services/storeBuilder/storeBuilderService.js" 75 120; Read-Lines "$B/storeBuilderThemeUtils.js" 121 146; Read-Lines "$T/effective.cjs" 103 153; rg -n 'themeRevision|markModified|save\(' "$E/controllers/basicStoreSettingsController.js" "$E/controllers/storeBrandingController.js" "$E/services" -g '*randing*'; rg -n '(save\(|themeRevision|markModified)' "$E/controllers/basicStoreSettingsController.js"; rg -n '(currentUser|user\.|status|pending)' "$A/context/ProductSubmissionContext.jsx" | Select-Object -First 12; rg -n 'setData|setError|toast|set[A-Za-z]+\(' "$D/customers/CustomerList.jsx" | Select-Object -First 28
```

### F39 · Exit 0

```powershell
$A="ecommerce-admin/src"; $D="$A/pages/dashboard"; $B="$D/StoreBuilder"; $S="ecommerce-storefront/src"; $W="$S/app/[subdomain]"; $R="packages/storefront-renderer"; $T="packages/storefront-theme"; $E="ecommerce-backend/backend"
function Read-Lines([string]$f,[int]$l=1,[int]$h=10000){$n=0;Get-Content -LiteralPath $f | ForEach-Object {$n++;if($n -ge $l -and $n -le $h){"$n $_"}}}
rg -n 'themeRevision|post\(|pre\(|publish|revision' "$E/models/Shop.js" "$E/controllers/basicStoreSettingsController.js" "$E/controllers/storeBrandingController.js" "$E/services" -g '*randing*' -g 'Shop.js' -g 'basicStoreSettingsController.js'; Read-Lines "$E/controllers/basicStoreSettingsController.js" 97 175; rg -n 'update|version|save|invalidate' "$E/controllers/storeBrandingController.js" "$E/services" -g '*randing*' | Select-Object -First 43; rg -n 'currentTheme|seo\b|normalizedTheme' "$T/index.cjs" | Select-Object -First 23; rg -n 'StoreBuilder|basic-store-settings|store-branding' "$A/App.jsx" "$E/routes" | Select-Object -First 24
```

### F40 · Exit 0

```powershell
$A="ecommerce-admin/src"; $D="$A/pages/dashboard"; $B="$D/StoreBuilder"; $S="ecommerce-storefront/src"; $W="$S/app/[subdomain]"; $R="packages/storefront-renderer"; $T="packages/storefront-theme"; $E="ecommerce-backend/backend"
function Read-Lines([string]$f,[int]$l=1,[int]$h=10000){$n=0;Get-Content -LiteralPath $f | ForEach-Object {$n++;if($n -ge $l -and $n -le $h){"$n $_"}}}
rg -n 'themeRevision|ThemeRevision|theme-revision' "$E/controllers/storeController.js" "$E/routes/storefrontRoutes.js" "$E/controllers/storeBuilderController.js"; Read-Lines "$E/services/storeBuilder/effectiveThemeService.js"; Read-Lines "$B/storeBuilderThemeUtils.js" 1 61; rg -n 'defaultTheme|seo:' "$B/storeBuilderConstants.jsx" "$T/index.cjs" | Select-Object -First 12; Read-Lines "$T/index.cjs" 200 222; rg -n 'admin/privacy|PrivacyRequests|/privacy|ShopSettings' "$A/App.jsx" "$A/config/dashboardNavigation.jsx"; rg -n 'wantsSaleFilter|categoryDetails|pagination' "$E/controllers/productController.js" | Select-Object -First 20; Read-Lines "$S/components/storefront/StorefrontRevisionWatcher.jsx" 8 29
```

### F41 · Exit 0

```powershell
$A="ecommerce-admin/src"; $D="$A/pages/dashboard"; $B="$D/StoreBuilder"; $S="ecommerce-storefront/src"; $W="$S/app/[subdomain]"; $R="packages/storefront-renderer"; $T="packages/storefront-theme"; $E="ecommerce-backend/backend"
function Read-Lines([string]$f,[int]$l=1,[int]$h=10000){$n=0;Get-Content -LiteralPath $f | ForEach-Object {$n++;if($n -ge $l -and $n -le $h){"$n $_"}}}
rg -n 'stickyCheckoutButton|showBottomNavigation|compactHeader|heroComposition|theme\.mobile' "$B" "$T" "$R" "$S" | Select-Object -First 82; rg -n '(handleSave|save|publish|toast|result|body|expected)' "$D/CustomDomainPage.jsx" | Select-Object -First 32; Read-Lines "$D/StoreBuilder/editors/CheckoutEditor.jsx" 1 74; rg -n 'formData.email|user\?|setFormData|checkout-email' "$W/checkout" "$R/presentation/CheckoutSections.jsx" | Select-Object -First 23
```

### F42 · Exit 0

```powershell
$A="ecommerce-admin/src"; $D="$A/pages/dashboard"; $B="$D/StoreBuilder"; $S="ecommerce-storefront/src"; $W="$S/app/[subdomain]"; $R="packages/storefront-renderer"; $T="packages/storefront-theme"; $E="ecommerce-backend/backend"
function Read-Lines([string]$f,[int]$l=1,[int]$h=10000){$n=0;Get-Content -LiteralPath $f | ForEach-Object {$n++;if($n -ge $l -and $n -le $h){"$n $_"}}}
rg -n 'page|limit|pagination|refresh' "$B/shell/HistoryDrawer.jsx" "$D/PrivacyRequests.jsx"; rg -n 'setError|onError|set|track' "$S/components/product/SafeProductImage.jsx" "$R/presentation/SafeProductImage.jsx"; rg -n 'function|useEffect|onClick|set[A-Z]|disabled|error' "$S/components/storefront/StorefrontVariantPickerModal.jsx" | Select-Object -First 32; rg -n 'promotions|warnings|changeSummary|cacheWarning' "$E/services/storeBuilder/storeBuilderService.js" "$E/controllers/storeBuilderController.js" "$B/StoreBuilderPage.jsx" | Select-Object -Last 32; rg -n 'data.settings|themeRevision|bootstrap|fresh|cache' "$E/controllers/storeController.js" | Select-Object -First 24
```

### F43 · Exit 0

```powershell
$A="ecommerce-admin/src"; $D="$A/pages/dashboard"; $B="$D/StoreBuilder"; $S="ecommerce-storefront/src"; $W="$S/app/[subdomain]"; $R="packages/storefront-renderer"; $T="packages/storefront-theme"; $E="ecommerce-backend/backend"
function Read-Lines([string]$f,[int]$l=1,[int]$h=10000){$n=0;Get-Content -LiteralPath $f | ForEach-Object {$n++;if($n -ge $l -and $n -le $h){"$n $_"}}}
Read-Lines "$E/services/storeBuilder/storeBuilderService.js" 523 609; Read-Lines "$E/controllers/storeBuilderController.js" 235 271; rg -n 'publishWarnings|changeScope|REVISION' "$E/services/storeBuilder/storeBuilderService.js"; Read-Lines "$S/components/storefront/StorefrontVariantPickerModal.jsx" 1 103; Read-Lines "$S/components/storefront/SafeProductImage.jsx" 1 36; Read-Lines "$S/lib/storefrontRevisionCheck.js" 1 18; Read-Lines "$B/StoreBuilderPreviewPanel.jsx" 1 80
```

### F44 · Exit 0

```powershell
$A="ecommerce-admin/src"; $D="$A/pages/dashboard"; $B="$D/StoreBuilder"; $S="ecommerce-storefront/src"; $W="$S/app/[subdomain]"; $R="packages/storefront-renderer"; $T="packages/storefront-theme"; $E="ecommerce-backend/backend"
function Read-Lines([string]$f,[int]$l=1,[int]$h=10000){$n=0;Get-Content -LiteralPath $f | ForEach-Object {$n++;if($n -ge $l -and $n -le $h){"$n $_"}}}
Read-Lines "$E/services/storeBuilder/storeBuilderService.js" 314 333; Read-Lines "$E/services/storeBuilder/storeBuilderSeoService.js" 225 254; Read-Lines "$E/services/storeBuilder/storeBuilderService.js" 246 259; Read-Lines "$E/controllers/storeBuilderController.js" 36 78; Read-Lines "$R/reference/StorefrontComposition.jsx" 1 66; rg -n 'theme|StoreBuilder|Builder' "$A/config/dashboardNavigation.jsx" | Select-Object -First 12; Read-Lines "$E/services/storeBuilder/storeBuilderService.js" 510 524
```

### F45 · Exit 0

```powershell
$A="ecommerce-admin/src"; $D="$A/pages/dashboard"; $B="$D/StoreBuilder"; $S="ecommerce-storefront/src"; $W="$S/app/[subdomain]"; $R="packages/storefront-renderer"; $T="packages/storefront-theme"; $E="ecommerce-backend/backend"
function Read-Lines([string]$f,[int]$l=1,[int]$h=10000){$n=0;Get-Content -LiteralPath $f | ForEach-Object {$n++;if($n -ge $l -and $n -le $h){"$n $_"}}}
$targets = @(git ls-files ecommerce-admin/src ecommerce-storefront/src packages/storefront-renderer packages/storefront-theme | Where-Object { $_ -match '\.(jsx|mjs|js|cjs|css)$' })
$result = foreach ($file in $targets) { $body = Get-Content -LiteralPath $file -Raw; [pscustomobject]@{path=$file; lines=($body -split "`n").Count; calls=([regex]::Matches($body,'API\.(get|put|post|patch|delete)\(')).Count; catches=([regex]::Matches($body,'\bcatch\b')).Count; effects=([regex]::Matches($body,'\buseEffect\(')).Count; labels=([regex]::Matches($body,'aria-label|<label|htmlFor')).Count; acts=([regex]::Matches($body,'<button|<select|<input|<textarea')).Count; empty=([regex]::Matches($body,'onClick=\{\(\) => \{\}|href="#"')).Count } }
$result | Group-Object { ($_.path -split '/')[0] } | ForEach-Object { "$($_.Name) $($_.Count) implementation/style files and $(($_.Group | Measure-Object -Property lines -Sum).Sum) newline records" }
$result | Where-Object { ($_.acts -ge 4 -and $_.labels -eq 0) -or $_.empty -or ($_.calls -gt 2 -and $_.catches -eq 0) } | Format-Table -AutoSize
$result | Sort-Object -Property lines -Descending | Select-Object -First 12 | Format-Table -AutoSize
Read-Lines "$S/app/login/page.jsx" 1 47; Read-Lines "$E/controllers/storeBuilderController.js" 90 129; rg -n 'seo|full|conflict|StoreBuilder' "$E/services/storeBuilder/storeBuilderService.js" | Select-Object -First 15
```

### F46 · Exit 0

```powershell
$A="ecommerce-admin/src"; $D="$A/pages/dashboard"; $B="$D/StoreBuilder"; $S="ecommerce-storefront/src"; $W="$S/app/[subdomain]"; $R="packages/storefront-renderer"; $T="packages/storefront-theme"; $E="ecommerce-backend/backend"
function Read-Lines([string]$f,[int]$l=1,[int]$h=10000){$n=0;Get-Content -LiteralPath $f | ForEach-Object {$n++;if($n -ge $l -and $n -le $h){"$n $_"}}}
Read-Lines "$E/services/billing/storeBuilderPlanService.js" 1 110; Read-Lines "$B/StoreBuilderPage.jsx" 1894 1909; Read-Lines "$D/settings/ShopSettings.jsx" 171 204; rg -n 'useState|onSubmit|catch|toast.success|pending|navigate|disabled=' "$D/products/AddProduct.jsx" | Select-Object -Last 24; rg -n 'onSubmit|catch|toast.success|pending|navigate|disabled=|saveProduct' "$D/products/EditProduct.jsx" | Select-Object -First 44; rg -n 'Cart|cart|Summary' "$R/presentation/CartView.jsx" | Select-Object -First 26
```

### F47 · Exit 0

```powershell
$A="ecommerce-admin/src"; $D="$A/pages/dashboard"; $B="$D/StoreBuilder"; $S="ecommerce-storefront/src"; $W="$S/app/[subdomain]"; $R="packages/storefront-renderer"; $T="packages/storefront-theme"; $E="ecommerce-backend/backend"
function Read-Lines([string]$f,[int]$l=1,[int]$h=10000){$n=0;Get-Content -LiteralPath $f | ForEach-Object {$n++;if($n -ge $l -and $n -le $h){"$n $_"}}}
Read-Lines "$A/components/ui/Button.jsx" 1 68; Read-Lines "$D/products/EditProduct.jsx" 816 924; Read-Lines "$D/products/EditProduct.jsx" 960 992; Read-Lines "$D/products/AddProduct.jsx" 1228 1244; Read-Lines "$T/capabilities.cjs" 75 137; rg -n 'set[A-Z]([a-z]*)?\(.*\)|editable|disabled|flags' "$A/pages/dashboard/StoreBuilder/StoreBuilderPage.jsx" | Select-Object -Last 14
```

### F48 · Exit 1

```powershell
$A="ecommerce-admin/src"; $D="$A/pages/dashboard"; $B="$D/StoreBuilder"; $S="ecommerce-storefront/src"; $W="$S/app/[subdomain]"; $R="packages/storefront-renderer"; $T="packages/storefront-theme"; $E="ecommerce-backend/backend"
function Read-Lines([string]$f,[int]$l=1,[int]$h=10000){$n=0;Get-Content -LiteralPath $f | ForEach-Object {$n++;if($n -ge $l -and $n -le $h){"$n $_"}}}
Read-Lines "$T/capabilities.cjs" 131 168; Read-Lines "$T/index.cjs" 948 968; rg -n 'handleChange|setFormData|if \(isBusy' "$D/products/EditProduct.jsx" | Select-Object -First 21; rg -n 'stale|history|restore|load|SEO|draft' "$E/tests" -g '*builder*.test.js' | Select-Object -First 14; rg -n 'setState|payment|title|setResult|draft' "$A/pages/dashboard/StoreBuilder/hooks/useThemeMedia.js"
```

### F49 · Exit 0

```powershell
Get-ChildItem docs/audit/frontend* | Select-Object Name,Length
```

### F50 · Exit 0

```powershell
$issues=Get-Content -LiteralPath docs/audit/frontend.json -Encoding UTF8 -Raw | ConvertFrom-Json
$checked=0
foreach($i in $issues){foreach($ref in $i.refs){if($ref -match '^(.+):(\d+)(?:-(\d+))?$') { $path=$Matches[1];$start=[int]$Matches[2];$end=[int]$Matches[3];$lines=Get-Content -LiteralPath $path; if ($start -gt $lines.Count -or $end -gt $lines.Count -or ($end -and $start -gt $end)) {"Range failure $ref"} else {$checked++}} else {"Format failure $ref"}}}
"Entries $($issues.Count) references $checked"
$issues | Group-Object severity | Select-Object Name,Count
"Gate $(@($issues | Where-Object gate).Count) Effort $(($issues | Measure-Object -Property effort -Sum).Sum)"
```

### F51 · Exit 0

```powershell
$A="ecommerce-admin/src"; $D="$A/pages/dashboard"; $B="$D/StoreBuilder"; $S="ecommerce-storefront/src"; $W="$S/app/[subdomain]"; $R="packages/storefront-renderer"; $T="packages/storefront-theme"; $E="ecommerce-backend/backend"
function Read-Lines([string]$f,[int]$l=1,[int]$h=10000){$n=0;Get-Content -LiteralPath $f | ForEach-Object {$n++;if($n -ge $l -and $n -le $h){"$n $_"}}}
git ls-files ecommerce-admin ecommerce-storefront packages | Group-Object { ($_ -split '/')[0] } | Select-Object Name,Count
git ls-files ecommerce-admin/src ecommerce-storefront/src packages/storefront-renderer packages/storefront-theme | Where-Object { $_ -match '\.(jsx|mjs|js|cjs|css)$' } | Group-Object { ($_ -split '/')[0] } | Select-Object Name,Count
Read-Lines "$A/App.jsx" 181 189; Read-Lines "$S/components/storefront/StorefrontRevisionWatcher.jsx" 12 31; Read-Lines "$S/lib/storefrontPublishedSettings.js" 1 16; Read-Lines "$W/page.jsx" 18 40; Read-Lines "$T/effective.cjs" 123 141; Read-Lines "$S/components/storefront/StorefrontThemeProvider.jsx" 16 36; Read-Lines "$B/PreviewCommercePages.jsx" 12 50; Read-Lines "$B/hooks/useAutosaveRecovery.js" 57 80; Read-Lines "$D/products/AddProduct.jsx" 584 590; Read-Lines "$S/context/CartContext.jsx" 1 21; Read-Lines "$W/checkout/page.jsx" 45 58; Read-Lines "$W/checkout/page.jsx" 170 180; Read-Lines "$D/Billing.jsx" 619 654; Read-Lines "$B/hooks/useThemeMedia.js" 1 12
```

### F52 · Exit 0

```powershell
Select-String -LiteralPath 'C:\Users\user\.codex\attachments\f0aa832e-9184-47d0-88df-eb9a5d57b131\Pasted text.txt' -Pattern 'frontend|preview|storefront|theme|dashboard|accessibility|report|phase' | Select-Object -First 100 LineNumber,Line | Format-Table -Wrap
```

### F53 · Exit 0

```powershell
$A="ecommerce-admin/src"; $D="$A/pages/dashboard"; $B="$D/StoreBuilder"; $S="ecommerce-storefront/src"; $W="$S/app/[subdomain]"; $R="packages/storefront-renderer"; $T="packages/storefront-theme"; $E="ecommerce-backend/backend"
function Read-Lines([string]$f,[int]$l=1,[int]$h=10000){$n=0;Get-Content -LiteralPath $f | ForEach-Object {$n++;if($n -ge $l -and $n -le $h){"$n $_"}}}
Read-Lines 'C:\Users\user\.codex\attachments\f0aa832e-9184-47d0-88df-eb9a5d57b131\Pasted text.txt' 261 320; Read-Lines "$B/StorefrontPreview.jsx" 52 72; Read-Lines "$B/StorefrontPreview.jsx" 92 145; Read-Lines "$B/themes/buildPreviewTheme.js" 1 40; Read-Lines "$A/components/ui/Modal.jsx" 9 36; Read-Lines "$S/lib/storefrontRevisionCheck.js" 7 15; Read-Lines "$B/hooks/draftWriteQueue.js" 14 34; Read-Lines "$E/services/storeBuilder/effectiveThemeService.js" 1 17; Read-Lines "$D/orders/OrderList.jsx" 46 77; Read-Lines "$D/StoreBuilder/StoreBuilderPage.jsx" 1436 1472; Read-Lines "$S/hooks/useShopData.js" 1 66
```

### F54 · Exit 0

```powershell
$A="ecommerce-admin/src"; $D="$A/pages/dashboard"; $B="$D/StoreBuilder"; $S="ecommerce-storefront/src"; $W="$S/app/[subdomain]"; $R="packages/storefront-renderer"; $T="packages/storefront-theme"; $E="ecommerce-backend/backend"
function Read-Lines([string]$f,[int]$l=1,[int]$h=10000){$n=0;Get-Content -LiteralPath $f | ForEach-Object {$n++;if($n -ge $l -and $n -le $h){"$n $_"}}}
Read-Lines "$B/StorefrontPreview.jsx" 1 95; Read-Lines "$B/StoreBuilderPreviewPanel.jsx" 1 83; Read-Lines "$S/hooks/useShopData.js" 68 151; rg -n 'getReferenceThemeStyle|fontFamily|--sf-font|STOREFRONT_VIEWPORTS|NativeImage' "$R" "$B" -g '*.js' -g '*.jsx' | Select-Object -First 40; Read-Lines "$W/page.jsx" 111 123; rg -n 'PresentationRuntime|next/image' "$S/components/storefront" "$S/app" | Select-Object -First 22
```

### F55 · Exit 0

```powershell
$A="ecommerce-admin/src"; $D="$A/pages/dashboard"; $B="$D/StoreBuilder"; $S="ecommerce-storefront/src"; $W="$S/app/[subdomain]"; $R="packages/storefront-renderer"; $T="packages/storefront-theme"; $E="ecommerce-backend/backend"
function Read-Lines([string]$f,[int]$l=1,[int]$h=10000){$n=0;Get-Content -LiteralPath $f | ForEach-Object {$n++;if($n -ge $l -and $n -le $h){"$n $_"}}}
Read-Lines "$R/viewports.js" 1 21; Read-Lines "$R/reference/referenceCore.jsx" 189 205; Read-Lines "$R/reference/referenceCore.jsx" 296 318; Read-Lines "$B/StorefrontPreviewFrame.jsx" 1 88; Read-Lines "$W/StorefrontHomeClient.jsx" 350 409; Read-Lines "$W/layout.jsx" 20 50; Read-Lines "$T/capabilities.cjs" 25 30; Read-Lines "$B/editors/BasicEditors.jsx" 129 139; Read-Lines "$D/StoreBuilder/StoreBuilderPage.jsx" 457 489; Read-Lines "$E/services/storeBuilder/storeBuilderService.js" 350 401; Read-Lines "$A/services/productSubmissionManager.js" 247 257; Read-Lines "$A/context/ProductSubmissionContext.jsx" 24 28
```

### F56 · Exit 0

```powershell
Get-ChildItem docs/audit/frontend* | Select-Object Name,Length
Get-Content -LiteralPath docs/audit/frontend-review.md -Encoding UTF8 -TotalCount 3
$issues=Get-Content -LiteralPath docs/audit/frontend.json -Encoding UTF8 -Raw | ConvertFrom-Json
$issues | Group-Object confidence | Select-Object Name,Count
$issues | Where-Object gate | Select-Object id,phase,severity
Get-Content -LiteralPath docs/audit/frontend.json -TotalCount 6
```

### F57 · Exit 0

```powershell
$issues=Get-Content -LiteralPath docs/audit/frontend.json -Encoding UTF8 -Raw | ConvertFrom-Json
$issues | Group-Object confidence | ForEach-Object { "$($_.Name) $($_.Count)" }
$issues | Where-Object gate | ForEach-Object { "$($_.id) $($_.severity) $($_.phase)" }
"Keys $($issues[0].PSObject.Properties.Name -join ',')"
```

### F58 · Exit 0

```powershell
$ledger=Get-Content -LiteralPath docs/audit/frontend-commands.md -Encoding UTF8 -Raw
"Ledger characters $($ledger.Length) scripts $(([regex]::Matches($ledger,'(?m)^### F\d+ · Exit')).Count)"
Get-ChildItem -LiteralPath docs/audit -Filter 'frontend*' | ForEach-Object { "$($_.Name) $($_.Length)" }
```
