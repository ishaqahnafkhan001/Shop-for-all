# Multi-tenancy audit

**Release blocked.** CO-01 violates the shop ownership invariant for promotion edits. PL-10 permits a plan mutation under a broader platform grant. These conclusions concern server code. No live merchant access or alteration was attempted. No arbitrary foreign order, customer or financial record read was proven.

## Identity flow

1. **Merchant.** The Vite client uses credentialed requests (`ecommerce-admin/src/api/api.js:9-16`). The API reads a cookie first, then a bearer token. The normal path verifies the JWT, active Account and User, session version and active ShopMembership. Shop availability is checked with recovery exceptions. Staff permissions prefer a membership record scoped by shop, falling back to the active user's embedded flags (`middlewares/auth.js:10-87`, `middlewares/permission.js:5-47`). Membership shop and legacy shop must agree even after historical imports. EA-24 is conditional on inconsistent documents. EA-25 requires validating old token retirement. Vendor rights are never established merely by a React route guard.
2. **Storefront.** `ecommerce-storefront/src/proxy.js:23-53` rewrites tenant hosts. The Next proxy and SSR helper can sign a host and timestamp. `middlewares/tenant.js:31-99` accepts a five-minute time window with a configured shared secret. A missing production secret discards the forwarded claim. Host and public route fallback remain. A signed platform subdomain must match the route. A custom domain uses the verified host instead of the route label. Domain ownership and routing verification are checked in `utils/domainUtils.js:129-146`. The shop is read afresh and verification refreshed, with plan checking for custom domains. Pending, expired, suspended and cancelled are distinct states. PL-01 and EA-16 show why active shop status is insufficient.
3. **Customers.** Session-protected store routes resolve the tenant before the session. Normal membership mismatch rejects. The middleware checks presence of a session, not a universal Customer role. CO-36 covers staff reviews. My orders queries bind customer and shop. Customer sessions expose internal properties under EA-01. Guest checkout and the legacy public shop/product/tracking family independently select an active shop in `controllers/publicController.js:66-89`. Cross-check public discovery separately from access to private fields. Phone and order proof are scoped but guest identity linking and replay require CO-02–04.
4. **Platform.** Platform roles are intentionally cross-shop and receive no default merchant tenant. Super-admin subrouters inherit protection and platform-role checks. Per-action capabilities and recent authentication are distinct. Support uses its own roles. Support child messages inherit a scoped parent ticket, including a vendor/internal-note distinction. Reconcile PL-10, PL-11, PL-30 and EA-23 before granting operational seats.
5. **Asynchronous data.** Jobs must bind persisted job identity, shop, feature and the target record at execution. Registration welcome records additionally match shop, account, channel and active owner membership (`services/registrationNotificationService.js:274-279`). Review lifecycle and stale job handling in PL-14–22, CO-13–14 and CO-35. Provider webhooks verify the raw message and use correlated delivery records. Public analytics accepts browser references (EA-19). No authorized deletion cascade was evidenced (PL-24).
6. **Caching and files.** Bootstrap keys contain shop ID, live revision, shop update timestamp, access, features, page and filters (`controllers/storeController.js:184-208`). Domain authorization is read again. Incorrect invalidation and isolated in-process caches are freshness risks, not proof of a foreign hit. The scoped cart provider shadows the root one (EA-34). Draft and essential branding paths contain shop IDs, and publish checks asset ownership. Check import exceptions (CO-26), visibility (CO-29), support media, proof retention and NID expiry (EA-10–12). A folder name alone does not authorize delivery.

## Database operation matrix

[All detected database operations](persistence.md) lists 1,433 static candidates in controllers, middleware, services, scripts and startup, including document methods, aggregations, references and transactions. [Handler traces](handler-traces.md) joins API rows to candidate downstream lines. [Model inventory](models.md) covers all 74 files. These are evidence indexes. They do not establish that every dynamic branch or database predicate was executed or proven safe.

| Pattern | Review result and required assertion |
|---|---|
| Scoped selector and update | Confirm both prior and resulting owner. CO-01 fails the latter. Check related product, category and media IDs independently. |
| Shop by ID | Accept only server session or verified public resolution for merchant paths. Platform paths require separate capability and minimal projection. |
| Embedded and populated refs | Parent ownership is necessary. Check legacy orphan and cross-link fixtures for order customers, stock products, ticket messages, drafts and stored campaign recipients. |
| Variables and aggregate pipelines | Follow query construction, first match, lookups, post-filtering, exports and counts. A shop variable alone is not proof of an effective predicate. |
| Global uniqueness | Account email, shop subdomain, platform plan and provider identifiers have different scopes. Reconcile EA-13 and EA-14 before deploying constraints. |
| Jobs and scripts | Use explicit platform authority for repair jobs. Partition scans, persist cursors, reauthorize effects and verify idempotency before any replay. |
| Media and edge | Verify private grants expire, custom-domain reassignment evicts old state and browser storage state never becomes server authority. |

## Mandatory isolation test protocol

Use disposable stores A and B with equal display names, SKU and coupon codes. Include a single-shop owner, an operator in both shops, staff with disjoint permissions, a customer, a suspended membership and each platform role. For **each row** exercise permitted use, absent session where required, mismatched object scope, expired subscription, and a change of membership between enqueue and execution. Assert response fields, unchanged unrelated documents, queue, cache, audit trail, receipts and media. Scope public browsing separately. A trusted platform workflow must have a named capability and leave an attributable audit record. Test custom-domain transfer, missing proxy configuration, stale assets, an interrupted migration and concurrent plan changes. No integration test data was created.

## Matrix vocabulary

Backend paths in this report are relative to `ecommerce-backend/backend/`. Open* means no required user JWT in routing. Proof, signature, OTP, validation and CSRF rules may remain. Use report 07 for the exact role and permission chain.

| Scope | Selection and obligation |
|---|---|
| member shop | Session → current user and membership → shop. Verify target predicate and mutation ownership. |
| identity | Identifier, membership, challenge or current account depending on action. No general tenant middleware. |
| platform | Cross-shop administrative scope by design. Check exact capability and field policy. |
| store host + route | Resolve current store. For a session also compare membership. Validate dependent resources. |
| global | Application health or landing response. |
| event selector | Public store lookup. Browser event references unverified. |
| provider | Signed provider event → event ID and recipient/delivery scope. |
| public selector | Public shop identifier → active shop lookup. No common host resolver. |
| signed action | Signed customer and shop action via marketing service. |
| discovery | Public plans or searchable store directory. |
| forwarded | Signed host if configured. Backend owns policy and record access. |
| store SEO | Store rewrite and server metadata lookup. Public output only. |
| platform SEO | Static public site metadata. |

## Endpoint isolation matrix

The controller lines column identifies direct persistence lines in the corresponding handler file in [report 07](07-BACKEND-API-AUDIT.md). For indirect calls use the same ID in [handler traces](handler-traces.md). Related IDs include business issues at this boundary. Global session, storage and HTTP findings apply separately.

| Key | Operation | Session | Scope | Handler | Direct DB lines | Related findings |
|---|---|---|---|---|---|---|
| B001 | GET /api/health | open* | global | inline | — | EA-15, EA-28 |
| B002 | GET /api/auth/csrf-token | open* | identity | issueCsrfToken | — | EA-09, EA-29 |
| B003 | GET /api/auth/check-subdomain | open* | identity | checkSubdomain | — | — |
| B004 | POST /api/auth/register | open* | identity | registerVendor | 355, 356, 362, 383, 391, 422, 428, 431, 439, 442, 449, 455, 463, 480, 505, 528, 561 | EA-02, EA-04, EA-25, PL-02 |
| B005 | POST /api/auth/register-customer | open* | identity | registerCustomer | 581, 582, 588, 610, 619, 625, 628, 637, 645, 655, 671, 693, 700, 716, 737 | EA-02, EA-04, EA-25 |
| B006 | POST /api/auth/send-otp | open* | identity | sendOTP | — | — |
| B007 | POST /api/auth/super-admin-registration/verify | open* | identity | inspect | 53 | — |
| B008 | POST /api/auth/super-admin-registration | open* | identity | register | 66, 68, 72 | — |
| B009 | POST /api/auth/login | open* | identity | login | 767, 775, 819, 825, 859, 859, 859 | EA-01, EA-02, EA-05, EA-06, EA-07, EA-25, PL-12 |
| B010 | POST /api/auth/step-up | session | identity | stepUpAuthentication | 1174, 1175 | EA-02, EA-25 |
| B011 | GET /api/auth/support-invitations/:token | open* | identity | getSupportInvitation | 829 | EA-08 |
| B012 | POST /api/auth/support-invitations/:token/accept | open* | identity | acceptSupportInvitation | 848, 856, 860, 870, 882, 895 | EA-08, EA-23 |
| B013 | POST /api/auth/forgot-password | open* | identity | forgotPassword | — | EA-08 |
| B014 | POST /api/auth/verify-reset-otp | open* | identity | verifyResetOtp | — | — |
| B015 | POST /api/auth/reset-password | open* | identity | resetPassword | — | EA-02, EA-03 |
| B016 | PUT /api/auth/update-password | session | identity | updatePassword | 1029, 1035, 1053, 1054, 1056 | EA-02, EA-03 |
| B017 | POST /api/auth/logout | open* | identity | logout | — | EA-02 |
| B018 | GET /api/auth/me | optional | identity | getMe | 1103, 1114 | EA-01 |
| B019 | GET /api/admin/onboarding | session | member shop | getVendorOnboarding | 33, 36, 37, 38 | — |
| B020 | GET /api/admin/announcements | session | member shop | getVendorAnnouncements | 134 | — |
| B021 | GET /api/admin/ai/history | session | member shop | historyList | — | — |
| B022 | POST /api/admin/ai/history | session | member shop | historySave | — | — |
| B023 | GET /api/admin/ai/history/:id/review | session | member shop | historyReview | — | — |
| B024 | POST /api/admin/ai/history/:id/apply | session | member shop | historyApply | — | PL-29 |
| B025 | PUT /api/admin/ai/history/:id/feedback | session | member shop | historyFeedback | 15 | PL-28 |
| B026 | DELETE /api/admin/ai/history/:id | session | member shop | historyDelete | 18 | PL-28 |
| B027 | GET /api/admin/ai/preferences | session | member shop | get | — | — |
| B028 | PUT /api/admin/ai/preferences | session | member shop | save | 14 | — |
| B029 | GET /api/admin/basic-store-settings | session | member shop | getBasicStoreSettings | 79 | — |
| B030 | PATCH /api/admin/basic-store-settings | session | member shop | updateBasicStoreSettings | 91, 166 | FE-22, FE-27 |
| B031 | POST /api/admin/basic-store-settings/brand-asset | session | member shop | uploadBasicStoreBrandAsset | 199, 210 | — |
| B032 | GET /api/admin/store-branding | session | member shop | getStoreBranding | 91 | — |
| B033 | GET /api/admin/store-branding/destinations | session | member shop | getStoreBrandingDestinations | 109, 115, 121 | — |
| B034 | PATCH /api/admin/store-branding | session | member shop | updateStoreBranding | 157, 162 | FE-27 |
| B035 | POST /api/admin/store-branding/logo | session | member shop | uploadStoreBrandingAsset | 236, 250, 269, 295 | — |
| B036 | DELETE /api/admin/store-branding/logo | session | member shop | removeStoreBrandingAsset | 327, 331 | — |
| B037 | POST /api/admin/store-branding/favicon | session | member shop | uploadStoreBrandingAsset | 236, 250, 269, 295 | — |
| B038 | DELETE /api/admin/store-branding/favicon | session | member shop | removeStoreBrandingAsset | 327, 331 | — |
| B039 | POST /api/admin/store-branding/hero | session | member shop | uploadStoreBrandingAsset | 236, 250, 269, 295 | — |
| B040 | DELETE /api/admin/store-branding/hero | session | member shop | removeStoreBrandingAsset | 327, 331 | — |
| B041 | POST /api/admin/store-branding/reset | session | member shop | resetStoreBranding | 397, 404 | — |
| B042 | GET /api/admin/vendor-verification/status | session | member shop | getVendorVerificationStatus | — | — |
| B043 | POST /api/admin/vendor-verification/submit | session | member shop | submitVendorVerification | 188, 188 | — |
| B044 | GET /api/admin/vendor-verification/document/:type | session | member shop | getVendorVerificationDocument | 234 | EA-10 |
| B045 | POST /api/admin/vendor-verification/phone/send-otp | session | member shop | sendVendorPhoneOtp | 276, 288, 340, 346, 356 | EA-20 |
| B046 | POST /api/admin/vendor-verification/phone/verify-otp | session | member shop | verifyVendorPhoneOtp | 391, 423, 429, 437, 439, 449 | EA-04, EA-20 |
| B047 | GET /api/admin/privacy/data-requests | session | member shop | getAdminDataRequests | 68, 68, 68, 75 | FE-21 |
| B048 | PATCH /api/admin/privacy/data-requests/:id | session | member shop | updateAdminDataRequest | 112 | PL-23, PL-24 |
| B049 | GET /api/admin/registration/welcome-deliveries | session | member shop | getWelcomeDeliveryStatus | 5 | — |
| B050 | POST /api/admin/customers/send-email | session | member shop | sendEmailToCustomer | 40, 48 | — |
| B051 | POST /api/admin/customers/email-campaigns | session | member shop | createCustomerEmailCampaign | — | CO-42, CO-48, PL-20 |
| B052 | GET /api/admin/customers/email-campaigns | session | member shop | listCustomerEmailCampaigns | 94, 98 | — |
| B053 | GET /api/admin/customers/email-campaigns/:id/recipients | session | member shop | getCustomerEmailCampaignRecipients | 109, 114, 117 | — |
| B054 | PATCH /api/admin/customers/:id/marketing-suppression | session | member shop | setCustomerMarketingSuppression | 137, 151 | — |
| B055 | POST /api/admin/customers/product-email-campaigns | session | member shop | createProductEmailCampaign | — | CO-42, CO-48, PL-20 |
| B056 | GET /api/admin/notifications | session | member shop | getNotifications | 24, 29 | CO-32 |
| B057 | GET /api/admin/notifications/unread-count | session | member shop | getUnreadCount | 45 | — |
| B058 | PATCH /api/admin/notifications/read-all | session | member shop | markAllNotificationsRead | 81 | — |
| B059 | PATCH /api/admin/notifications/:id/read | session | member shop | markNotificationRead | 59 | — |
| B060 | DELETE /api/admin/notifications/:id | session | member shop | deleteNotification | 101 | — |
| B061 | GET /api/admin/returns | session | member shop | getReturns | 114, 114, 114, 121 | — |
| B062 | GET /api/admin/returns/:id | session | member shop | getReturnById | 137, 137, 137 | — |
| B063 | POST /api/admin/returns | session | member shop | createReturn | 168, 181 | CO-15, CO-16, CO-32, EA-11 |
| B064 | PATCH /api/admin/returns/:id/status | session | member shop | updateReturnStatus | 230, 235, 236, 278, 311 | CO-05, CO-15, CO-16, CO-17, CO-24, CO-32, CO-39, CO-40, PL-22 |
| B065 | PATCH /api/admin/returns/:id/refund | session | member shop | updateReturnRefund | 320, 325, 326, 375, 409 | CO-05, CO-17, CO-32, CO-39, PL-22 |
| B066 | PATCH /api/admin/returns/:id | session | member shop | updateReturn | 425 | — |
| B067 | DELETE /api/admin/returns | session | member shop | deleteReturns | 462 | FE-13 |
| B068 | GET /api/admin/audit-logs | session | member shop | getAuditLogs | 22, 27 | — |
| B069 | POST /api/admin/settings/pathao-link | session | member shop | linkExistingPathaoAccount | 950, 967 | EA-30 |
| B070 | POST /api/admin/settings/pathao-store | session | member shop | setupVendorPathaoStore | 830, 862, 887 | — |
| B071 | POST /api/admin/settings/pathao-store/check | session | member shop | checkPendingPathaoStore | 908, 924 | — |
| B072 | GET /api/admin/shipping/rates | session | member shop | getRates | 6 | — |
| B073 | PUT /api/admin/shipping/rates | session | member shop | saveRates | 15 | — |
| B074 | GET /api/admin/shipping/couriers | session | member shop | getCourierSettings | — | — |
| B075 | POST /api/admin/shipping/couriers/redx/configure | session | member shop | configureRedxCourier | 105 | — |
| B076 | PATCH /api/admin/shipping/couriers/redx | session | member shop | configureRedxCourier | 105 | — |
| B077 | POST /api/admin/shipping/couriers/redx/areas/search | session | member shop | searchRedxAreas | — | — |
| B078 | GET /api/admin/shipping/couriers/redx/pickup-stores | session | member shop | getRedxPickupStoreList | — | — |
| B079 | POST /api/admin/shipping/couriers/redx/pickup-store | session | member shop | createRedxPickupStoreAndConfigure | 181 | — |
| B080 | DELETE /api/admin/shipping/couriers/redx | session | member shop | disconnectRedxCourier | 121 | — |
| B081 | POST /api/admin/shipping/couriers/default | session | member shop | setDefaultCourier | 219 | — |
| B082 | GET /api/admin/pathao/cities | session | member shop | getCities | — | — |
| B083 | GET /api/admin/pathao/cities/:cityId/zones | session | member shop | getZones | — | — |
| B084 | GET /api/admin/pathao/zones/:zoneId/areas | session | member shop | getAreas | — | — |
| B085 | POST /api/admin/generate-description | session | member shop | generateDescription | — | PL-25, PL-27 |
| B086 | POST /api/admin/products/ai/content-suggest | session | member shop | generateProductContent | — | PL-25, PL-27 |
| B087 | GET /api/admin/products | session | member shop | getShopProducts | 461, 474, 476, 477 | CO-29, CO-30, CO-38 |
| B088 | GET /api/admin/catalog/activity | session | member shop | getCatalogActivity | 1297 | PL-08 |
| B089 | POST /api/admin/catalog/activity/:id/undo | session | member shop | undoCatalogOperation | 1303, 1305, 1306, 1309, 1312, 1313, 1316 | PL-08 |
| B090 | GET /api/admin/catalog/products | session | member shop | getCatalogProducts | 406, 407 | CO-29 |
| B091 | GET /api/admin/products/export.csv | session | member shop | exportProductsCsv | 1140 | CO-29 |
| B092 | POST /api/admin/products/bulk-import | session | member shop | bulkImportProducts | 1337, 1347, 1354, 1356, 1368, 1375, 1392, 1393, 1395, 1405 | CO-26, CO-27, PL-08 |
| B093 | PATCH /api/admin/products/bulk | session | member shop | bulkUpdateProducts | 1220, 1221, 1223, 1247, 1250, 1257, 1260, 1261, 1287 | CO-24, CO-25, PL-08 |
| B094 | GET /api/admin/product-submissions/:key | session | member shop | getProductSubmission | 35, 40 | — |
| B095 | GET /api/admin/product-drafts/:draftId/photos | session | member shop | listDraftPhotos | — | — |
| B096 | POST /api/admin/product-drafts/:draftId/photos/:photoKey | session | member shop | stageDraftPhoto | 42, 47 | — |
| B097 | GET /api/admin/products/:id | session | member shop | getSingleProduct | 547 | — |
| B098 | POST /api/admin/products | session | member shop | createProduct | 572, 573, 589, 606, 628, 635, 639, 675, 696, 700, 712, 746 | CO-26, CO-27, PL-09 |
| B099 | PATCH /api/admin/products/:id | session | member shop | updateProduct | 767, 768, 779, 803, 832, 852, 866, 882, 886, 903, 911, 1003, 1004, 1008, 1027, 1031, 1061 | CO-25, CO-26, CO-39, PL-08, PL-09 |
| B100 | DELETE /api/admin/products/:id | session | member shop | deleteProduct | 1078 | CO-12, PL-28 |
| B101 | GET /api/admin/orders | session | member shop | getShopOrders | — | CO-11 |
| B102 | PATCH /api/admin/orders/:id/status | session | member shop | updateOrderStatus | 602, 622, 623, 631, 635, 638 | CO-05, CO-10, CO-11, CO-49, PL-22 |
| B103 | POST /api/admin/orders/:id/pathao | session | member shop | syncOrderToPathao | 61, 73, 142, 170 | CO-11, CO-13, CO-14, CO-34, PL-18, PL-20 |
| B104 | POST /api/admin/orders/:id/courier | session | member shop | createCourierShipment | 238, 325, 363 | CO-11, CO-13, CO-14, CO-34, PL-18, PL-20 |
| B105 | GET /api/admin/orders/:id/courier/track | session | member shop | trackCourierShipment | — | CO-11 |
| B106 | GET /api/admin/orders/:id/courier/info | session | member shop | getCourierShipmentInfo | — | CO-11 |
| B107 | GET /api/admin/customers | session | member shop | getShopCustomers | 106, 119, 125 | CO-43, CO-48 |
| B108 | PATCH /api/admin/customers/:id/status | session | member shop | toggleCustomerStatus | 33, 46, 49 | CO-31 |
| B109 | GET /api/admin/staff/summary | session | member shop | getStaffSummary | — | — |
| B110 | GET /api/admin/users | session | member shop | getShopUsers | 244 | — |
| B111 | POST /api/admin/users | session | member shop | createShopUser | 155, 156, 160, 172, 182, 215, 233 | EA-05 |
| B112 | PATCH /api/admin/users/:id/permissions | session | member shop | updateShopUserPermissions | — | — |
| B113 | PATCH /api/admin/users/:id | session | member shop | updateShopUser | — | — |
| B114 | DELETE /api/admin/users/:id | session | member shop | removeShopStaff | 477, 478, 479, 496, 499, 514, 546 | — |
| B115 | GET /api/admin/dashboard-overview | session | member shop | getDashboardOverview | — | CO-47, PL-22 |
| B116 | GET /api/admin/dashboard-stats | session | member shop | getDashboardStats | — | CO-19, CO-37 |
| B117 | GET /api/storefront/:subdomain/shipping/quote | open* | store host + route | quote | 23 | — |
| B118 | GET /api/storefront/:subdomain/shipping/rates | open* | store host + route | getRates | 6 | — |
| B119 | GET /api/storefront/:subdomain/bootstrap | open* | store host + route | getStorefrontBootstrap | 180, 240, 240, 245, 252, 253, 259, 260, 272, 307, 328, 336 | CO-30, CO-40, FE-11, PL-22 |
| B120 | GET /api/storefront/:subdomain/theme-revision | open* | store host + route | getStorefrontThemeRevision | 123 | FE-27 |
| B121 | GET /api/storefront/:subdomain/info | open* | store host + route | getStoreInfo | 133 | — |
| B122 | GET /api/storefront/:subdomain/seo/sitemap | open* | store host + route | getStorefrontSitemapData | 479, 495, 513, 518, 519 | — |
| B123 | GET /api/storefront/:subdomain/seo/redirect/:type/:slug | open* | store host + route | getStorefrontSlugRedirect | 590, 599, 606 | FE-05 |
| B124 | GET /api/storefront/:subdomain/collections | open* | store host + route | getPublicCollections | 296 | — |
| B125 | GET /api/storefront/:subdomain/collections/:slug | open* | store host + route | getPublicCollectionBySlug | 326, 341, 359, 365 | CO-30, CO-38 |
| B126 | GET /api/storefront/:subdomain/products | open* | store host + route | getShopProducts | 461, 474, 476, 477 | CO-29, CO-30, CO-38 |
| B127 | GET /api/storefront/:subdomain/products/batch | open* | store host + route | getBatchProducts | 639 | — |
| B128 | GET /api/storefront/:subdomain/recommendations/cart | open* | store host + route | getCartRecommendations | 677, 704, 714 | — |
| B129 | GET /api/storefront/:subdomain/products/:id | open* | store host + route | getSingleProduct | 427, 433, 446 | CO-29 |
| B130 | GET /api/storefront/:subdomain/products/:id/reviews | open* | store host + route | getProductReviews | — | — |
| B131 | POST /api/storefront/:subdomain/products/:id/reviews | session | store host + route | addProductReview | 45 | CO-36 |
| B132 | POST /api/storefront/:subdomain/checkout/send-otp | open* | store host + route | sendCheckoutOtp | 22 | — |
| B133 | POST /api/storefront/:subdomain/checkout/verify-otp | open* | store host + route | verifyCheckoutOtp | — | — |
| B134 | POST /api/storefront/:subdomain/orders | session | store host + route | createOrder | 245, 246, 251, 262, 267, 275, 304, 379, 404, 429, 431, 460 | CO-04, CO-05, CO-06, CO-08, CO-09, CO-15, CO-20, CO-21, CO-22, CO-25, CO-39, CO-40, CO-41, CO-43, CO-44, CO-45, CO-46, EA-36, FE-23, PL-01, PL-22 |
| B135 | GET /api/storefront/:subdomain/my-orders | session | store host + route | getMyOrders | — | CO-02, CO-48, EA-21, FE-18 |
| B136 | GET /api/storefront/:subdomain/my-orders/:orderId | session | store host + route | getOrderById | — | CO-02, CO-04, EA-21, FE-18 |
| B137 | GET /api/storefront/:subdomain/track-order/:orderId | open* | store host + route | trackPublicOrder | 1002, 1002, 1023, 1028 | PL-01 |
| B138 | POST /api/storefront/:subdomain/orders/:orderId/access/send-otp | open* | store host + route | sendTrackedOrderAccessOtp | — | CO-03 |
| B139 | POST /api/storefront/:subdomain/orders/:orderId/access/verify-otp | open* | store host + route | verifyTrackedOrderAccessOtp | — | — |
| B140 | POST /api/storefront/:subdomain/orders/:orderId/cancel | open* | store host + route | cancelTrackedOrder | 1088, 1089, 1098, 1103, 1107, 1110, 1121, 1126, 1135, 1166, 1181, 1225 | CO-10, CO-11, CO-12, CO-13, CO-24, CO-32, CO-39, CO-40, PL-22 |
| B141 | POST /api/storefront/:subdomain/orders/:orderId/returns | open* | store host + route | createTrackedReturnRequest | 1251, 1267, 1287 | CO-16, CO-32, EA-11, EA-12 |
| B142 | POST /api/storefront/:subdomain/privacy/data-requests | session | store host + route | createCustomerDataRequest | 22 | PL-23 |
| B143 | GET /api/public/plans | open* | discovery | getPublicPlans | — | PL-06 |
| B144 | GET /api/public/stores/search | open* | discovery | searchStores | — | — |
| B145 | GET /api/public/shop/:subdomain | open* | public selector | getPublicShopDetails | 748, 785, 807, 808 | CO-29, CO-38, PL-01 |
| B146 | GET /api/public/products/:id | open* | public selector | getPublicProduct | 846 | CO-29, PL-01 |
| B147 | GET /api/public/track-order/:orderId | open* | public selector | trackPublicOrder | 1002, 1002, 1023, 1028 | PL-01 |
| B148 | POST /api/public/orders | open* | public selector | createPublicOrder | 277, 278, 381, 388, 396, 428, 465, 624, 651, 673, 692, 695, 725 | CO-02, CO-03, CO-04, CO-05, CO-06, CO-07, CO-08, CO-09, CO-15, CO-20, CO-21, CO-22, CO-39, CO-40, CO-41, CO-43, CO-44, CO-45, CO-46, EA-36, FE-18, PL-01, PL-22 |
| B149 | GET /api/public/marketing/unsubscribe | open* | signed action | inline | — | EA-08, EA-28 |
| B150 | POST /api/public/marketing/unsubscribe | open* | signed action | inline | — | EA-08, EA-28 |
| B151 | GET /api/public/marketing/confirm | open* | signed action | inline | — | EA-08, EA-28 |
| B152 | POST /api/public/marketing/confirm | open* | signed action | inline | — | EA-08, EA-28 |
| B153 | POST /api/webhooks/resend | open* | provider | inline | — | — |
| B154 | POST /api/analytics/event | open* | event selector | trackAnalyticsEvent | 81, 96 | EA-19 |
| B155 | PATCH /api/admin/inventory/stock | session | member shop | updateStock | 26, 29, 31, 39, 46, 47, 52 | CO-19, CO-34, CO-40, CO-43, EA-16, EA-36, PL-22 |
| B156 | GET /api/admin/inventory/logs | session | member shop | getInventoryLogs | 76, 76, 76 | CO-19, CO-43, EA-16 |
| B157 | GET /api/admin/inventory/movement | session | member shop | getStockMovement | 100 | CO-18, CO-19, CO-43, CO-47 |
| B158 | GET /api/admin/inventory/top-products | session | member shop | getTopProducts | 146 | CO-18, CO-19, CO-43 |
| B159 | GET /api/admin/inventory/low-stock | session | member shop | getLowStock | 236 | CO-18, CO-19, CO-43, CO-47 |
| B160 | GET /api/admin/inventory/adjustments | session | member shop | getStockAdjustments | 260 | CO-18, CO-19 |
| B161 | GET /api/admin/inventory/revenue | session | member shop | getRevenueOverview | 305 | CO-18, CO-19 |
| B162 | GET /api/admin/inventory/revenue/analytics | session | member shop | getRevenueAnalytics | — | CO-18, CO-19 |
| B163 | GET /api/banners/storefront/:subdomain/active | open* | store host + route | getActiveBanners | 243, 243 | — |
| B164 | GET /api/banners | session | member shop | getAllBanners | 215, 215 | — |
| B165 | POST /api/banners | session | member shop | createBanner | 179 | — |
| B166 | DELETE /api/banners/:id | session | member shop | deleteBanner | 265 | — |
| B167 | PATCH /api/banners/:id/toggle | session | member shop | toggleBannerStatus | 289, 299 | — |
| B168 | GET /api/store-builder/admin | session | member shop | getStoreBuilderSettings | — | FE-29, FE-32 |
| B169 | GET /api/store-builder/admin/bootstrap | session | member shop | getStoreBuilderSettings | — | FE-29, FE-32 |
| B170 | GET /api/store-builder/admin/seo/bootstrap | session | member shop | getStoreBuilderSeoBootstrap | — | — |
| B171 | PUT /api/store-builder/admin/seo/draft | session | member shop | saveStoreBuilderSeoDraft | — | — |
| B172 | DELETE /api/store-builder/admin/seo/draft | session | member shop | deleteStoreBuilderSeoDraft | — | — |
| B173 | POST /api/store-builder/admin/seo/publish | session | member shop | publishStoreBuilderSeo | — | FE-29 |
| B174 | POST /api/store-builder/admin/seo/ai-suggest | session | member shop | suggestStoreSeo | 273, 298, 303 | PL-25, PL-27 |
| B175 | PATCH /api/store-builder/admin | session | member shop | updateStoreBuilderSettings | 162 | EA-17, FE-27, FE-28, FE-31, FE-32, PL-22 |
| B176 | GET /api/store-builder/admin/draft | session | member shop | getStoreBuilderDraft | 597, 598 | — |
| B177 | PUT /api/store-builder/admin/draft | session | member shop | saveStoreBuilderDraft | — | EA-17 |
| B178 | DELETE /api/store-builder/admin/draft | session | member shop | deleteStoreBuilderDraft | 642, 644 | — |
| B179 | GET /api/store-builder/admin/revisions | session | member shop | getStoreBuilderRevisions | 656, 659 | FE-32 |
| B180 | GET /api/store-builder/admin/revisions/:id | session | member shop | getStoreBuilderRevision | 673 | FE-09 |
| B181 | POST /api/store-builder/admin/revisions/:id/restore | session | member shop | restoreStoreBuilderRevision | — | FE-09, FE-29 |
| B182 | POST /api/store-builder/admin/custom-domain/check | session | member shop | checkVendorCustomDomainDns | 181 | EA-13 |
| B183 | GET /api/store-builder/admin/reviews | session | member shop | getStoreBuilderReviews | 469 | — |
| B184 | POST /api/store-builder/admin/logo | session | member shop | uploadStoreBuilderLogo | — | — |
| B185 | POST /api/store-builder/admin/image | session | member shop | uploadStoreBuilderImage | — | — |
| B186 | DELETE /api/store-builder/admin/assets/:id | session | member shop | deleteStoreBuilderAsset | — | — |
| B187 | GET /api/store-builder/storefront/:subdomain | open* | store host + route | getPublicStorefrontSettings | 719 | PL-22 |
| B188 | GET /api/promotions/admin | session | member shop | getPromotions | 7 | — |
| B189 | POST /api/promotions/admin | session | member shop | createPromotion | 20 | CO-01 |
| B190 | PATCH /api/promotions/admin/:id | session | member shop | updatePromotion | 40 | CO-01, CO-09 |
| B191 | DELETE /api/promotions/admin/:id | session | member shop | deletePromotion | 57 | — |
| B192 | POST /api/promotions/storefront/:subdomain/validate | open* | store host + route | validatePromotion | 107 | CO-07, CO-08, CO-09, FE-02 |
| B193 | GET /api/admin/scheduled-sales | session | member shop | listScheduledSales | — | — |
| B194 | GET /api/admin/scheduled-sales/collections | session | member shop | listSaleCollections | — | — |
| B195 | POST /api/admin/scheduled-sales | session | member shop | createScheduledSale | — | CO-23 |
| B196 | PATCH /api/admin/scheduled-sales/:id | session | member shop | updateScheduledSale | — | — |
| B197 | DELETE /api/admin/scheduled-sales/:id | session | member shop | cancelScheduledSale | — | — |
| B198 | GET /api/admin/collections | session | member shop | getCollections | 172, 172 | — |
| B199 | POST /api/admin/collections/ai/suggest | session | member shop | suggestCollectionAi | 190, 192 | PL-25, PL-27 |
| B200 | POST /api/admin/collections | session | member shop | createCollection | 390, 392, 412, 415, 422, 428, 433 | — |
| B201 | PATCH /api/admin/collections/:id | session | member shop | updateCollection | 441, 443, 444, 474, 485, 490, 497, 506, 511 | — |
| B202 | DELETE /api/admin/collections/:id | session | member shop | deleteCollection | 517, 519, 520, 527, 532, 538, 542 | — |
| B203 | GET /api/admin/categories | session | member shop | getCategories | 88 | — |
| B204 | GET /api/admin/categories/images | session | member shop | getCategoryProductImages | 109 | — |
| B205 | POST /api/admin/categories/cover | session | member shop | saveCategoryCover | 164, 185, 198 | — |
| B206 | PUT /api/admin/categories/seo | session | member shop | saveCategorySeo | 258 | — |
| B207 | PUT /api/admin/categories/metadata | session | member shop | updateCategoryMetadata | 281, 282, 287, 298, 308, 313, 317, 334, 344, 353, 357 | CO-28 |
| B208 | DELETE /api/admin/categories/:id/cover | session | member shop | removeCategoryCover | 227, 235 | — |
| B209 | GET /api/admin/growth/campaign-drafts | session | member shop | campaignList | — | PL-28 |
| B210 | POST /api/admin/growth/campaign-drafts | session | member shop | campaignSave | — | PL-28 |
| B211 | PUT /api/admin/growth/campaign-drafts/:id | session | member shop | campaignSave | — | PL-28 |
| B212 | POST /api/admin/growth/campaign-drafts/:id/duplicate | session | member shop | campaignDuplicate | — | PL-28 |
| B213 | DELETE /api/admin/growth/campaign-drafts/:id | session | member shop | campaignDelete | 22 | PL-28 |
| B214 | GET /api/admin/growth/overview | session | member shop | getGrowthOverview | 206 | CO-37, EA-18, EA-19 |
| B215 | GET /api/admin/growth/products | session | member shop | getGrowthProducts | — | CO-37, EA-19 |
| B216 | GET /api/admin/growth/products/:productId | session | member shop | getGrowthProductDetail | 274, 290 | CO-37, EA-19 |
| B217 | GET /api/admin/growth/search | session | member shop | getGrowthSearch | 360 | — |
| B218 | GET /api/admin/growth/recommendations | session | member shop | getGrowthRecommendations | — | CO-37, EA-19 |
| B219 | POST /api/admin/growth/generate-ad-copy | session | member shop | generateAdCopy | 449, 464 | CO-37, EA-19, PL-25, PL-27 |
| B220 | GET /api/admin/analytics | session | member shop | getAdvancedAnalytics | 13 | CO-19, CO-37, CO-47 |
| B221 | GET /api/admin/billing/current | session | member shop | getVendorBillingCurrent | 232, 237, 240, 246 | PL-06 |
| B222 | GET /api/admin/billing/usage | session | member shop | getVendorBillingUsage | — | EA-01, PL-17 |
| B223 | POST /api/admin/billing/downgrade/preview | session | member shop | previewVendorDowngrade | — | — |
| B224 | POST /api/admin/billing/downgrade/schedule | session | member shop | scheduleVendorDowngrade | — | PL-05, PL-14 |
| B225 | POST /api/admin/billing/downgrade/cancel | session | member shop | cancelVendorDowngrade | — | PL-14 |
| B226 | GET /api/admin/billing/downgrade/status | session | member shop | getVendorDowngradeStatus | 405 | — |
| B227 | GET /api/admin/billing/conversion/prompt | session | member shop | getVendorConversionPrompt | — | — |
| B228 | POST /api/admin/billing/conversion/prompts/:category/dismiss | session | member shop | dismissVendorConversionPrompt | — | — |
| B229 | POST /api/admin/billing/upgrade-intents | session | member shop | createVendorUpgradeIntent | — | — |
| B230 | GET /api/admin/billing/upgrade-intents/:token | session | member shop | getVendorUpgradeIntent | — | — |
| B231 | GET /api/admin/billing/timeline | session | member shop | getVendorSubscriptionTimeline | — | — |
| B232 | POST /api/admin/billing/events/upgrade-clicked | session | member shop | trackVendorUpgradeClicked | — | PL-06 |
| B233 | GET /api/admin/billing/invoices | session | member shop | getVendorInvoices | 598, 599 | — |
| B234 | POST /api/admin/billing/invoices | session | member shop | createVendorInvoice | 672, 701, 711, 714, 715, 717, 724 | CO-32, PL-05, PL-06, PL-13 |
| B235 | GET /api/admin/billing/payments | session | member shop | getVendorPayments | 620, 625 | — |
| B236 | POST /api/admin/billing/payments/manual-submit | session | member shop | submitVendorManualPayment | — | PL-13, PL-33 |
| B237 | POST /api/admin/billing/invoices/:invoiceId/submit-payment | session | member shop | submitVendorManualPayment | — | PL-13, PL-33 |
| B238 | GET /api/vendor/billing/usage | session | member shop | getVendorBillingUsage | — | EA-01, PL-17 |
| B239 | GET /api/admin/badges/status | session | member shop | getVendorBadgeStatus | 86, 87 | — |
| B240 | POST /api/admin/badges/request | session | member shop | requestVendorBadge | 131, 144 | CO-32 |
| B241 | GET /api/admin/badges/applications | session | member shop | getVendorBadgeApplications | 178 | — |
| B242 | GET /api/admin/support/overview | session | member shop | getVendorSupportOverview | 160, 161, 162, 163, 164 | — |
| B243 | GET /api/admin/support/known-issues | session | member shop | getVendorKnownIssues | 415 | — |
| B244 | GET /api/admin/support/announcements | session | member shop | getVendorKnownIssues | 415 | — |
| B245 | GET /api/admin/support/tickets | session | member shop | getVendorTickets | 265, 266, 266 | — |
| B246 | POST /api/admin/support/tickets | session | member shop | createVendorTicket | 195, 215 | EA-11, EA-27 |
| B247 | GET /api/admin/support/tickets/:ticketNumber | session | member shop | getVendorTicketByNumber | 285, 285 | — |
| B248 | POST /api/admin/support/tickets/:ticketNumber/messages | session | member shop | addVendorTicketMessage | 300, 314, 326 | EA-11, EA-27 |
| B249 | POST /api/admin/support/tickets/:ticketNumber/confirm-resolution | session | member shop | confirmVendorResolution | 336, 349, 351 | — |
| B250 | POST /api/admin/support/tickets/:ticketNumber/reopen | session | member shop | reopenVendorTicket | 363, 378, 380 | — |
| B251 | GET /api/support/dashboard | session | platform | getPlatformSupportDashboard | 421, 422, 423, 424, 425, 426, 427, 427 | PL-30 |
| B252 | GET /api/support/tickets | session | platform | getPlatformTickets | 459, 460, 460, 460 | PL-30 |
| B253 | GET /api/support/queue | session | platform | getPlatformTickets | 459, 460, 460, 460 | PL-30 |
| B254 | POST /api/support/queue/assign-next | session | platform | assignNextPlatformTicket | — | PL-30 |
| B255 | GET /api/support/tickets/:ticketNumber | session | platform | getPlatformTicketByNumber | 482, 482, 486, 486, 486, 486 | PL-30 |
| B256 | POST /api/support/tickets/:ticketNumber/messages | session | platform | addPlatformTicketMessage | 505, 521, 533 | EA-11, EA-27, PL-30 |
| B257 | POST /api/support/tickets/:ticketNumber/internal-notes | session | platform | addPlatformTicketMessage | 505, 521, 533 | EA-11, EA-27 |
| B258 | PATCH /api/support/tickets/:ticketNumber/status | session | platform | updatePlatformTicketStatus | 596, 616, 618 | — |
| B259 | PATCH /api/support/tickets/:ticketNumber/priority | session | platform | updatePlatformTicketPriority | 663, 673 | — |
| B260 | POST /api/support/tickets/:ticketNumber/assign | session | platform | assignPlatformTicket | 558 | — |
| B261 | POST /api/support/tickets/:ticketNumber/reassign | session | platform | assignPlatformTicket | 558 | — |
| B262 | POST /api/support/tickets/:ticketNumber/escalate | session | platform | escalatePlatformTicket | 691, 708 | — |
| B263 | POST /api/support/tickets/:ticketNumber/resolve | session | platform | resolvePlatformTicket | — | — |
| B264 | POST /api/support/tickets/:ticketNumber/close | session | platform | closePlatformTicket | — | — |
| B265 | GET /api/support/staff | session | platform | getSupportStaff | 738, 738 | — |
| B266 | POST /api/support/staff/invitations | session | platform | createSupportStaffInvitation | 774, 778 | — |
| B267 | PATCH /api/support/staff/:id | session | platform | updateSupportStaffProfile | 909, 922, 923, 925 | — |
| B268 | PATCH /api/support/staff/:id/availability | session | platform | updateSupportStaffProfile | 909, 922, 923, 925 | — |
| B269 | PATCH /api/support/staff/:id/capacity | session | platform | updateSupportStaffProfile | 909, 922, 923, 925 | — |
| B270 | GET /api/support/known-issues | session | platform | getKnownIssuesPlatform | 940 | — |
| B271 | POST /api/support/known-issues | session | platform | createKnownIssuePlatform | 945 | — |
| B272 | PATCH /api/support/known-issues/:id | session | platform | updateKnownIssuePlatform | 969, 987 | — |
| B273 | POST /api/super-admin/registration-invitations | session | platform | issue | 37, 38 | — |
| B274 | GET /api/super-admin/overview | session | platform | getPlatformOverview | 392, 393, 394, 395, 396, 397, 411, 413, 414, 415, 425, 426, 426 | — |
| B275 | GET /api/super-admin/subscription-timeline | session | platform | getSuperAdminSubscriptionTimeline | — | — |
| B276 | GET /api/super-admin/subscription-analytics | session | platform | getSuperAdminSubscriptionAnalytics | — | — |
| B277 | GET /api/super-admin/notifications | session | platform | getSuperAdminNotifications | 21, 26, 27 | — |
| B278 | PATCH /api/super-admin/notifications/read-all | session | platform | markAllSuperAdminNotificationsRead | 69 | — |
| B279 | PATCH /api/super-admin/notifications/:id/read | session | platform | markSuperAdminNotificationRead | 48 | — |
| B280 | GET /api/super-admin/billing/overview | session | platform | getSuperAdminBillingOverview | 767, 768, 769, 770, 790, 800, 817, 818, 819 | PL-32 |
| B281 | GET /api/super-admin/billing/subscriptions | session | platform | getSuperAdminSubscriptions | 868, 868, 868, 868, 875, 880, 884 | PL-02, PL-32 |
| B282 | GET /api/super-admin/billing/invoices | session | platform | getSuperAdminInvoices | 938, 938, 938, 939, 941 | PL-11, PL-32 |
| B283 | GET /api/super-admin/billing/payments | session | platform | getSuperAdminPayments | 976, 976, 976, 987 | PL-11, PL-32 |
| B284 | GET /api/super-admin/billing/payments/:id/proof | session | platform | getSuperAdminPaymentProof | 1006 | PL-32, PL-33 |
| B285 | PATCH /api/super-admin/billing/subscriptions/:id/status | session | platform | updateSuperAdminSubscriptionStatus | — | PL-01, PL-02, PL-12, PL-32 |
| B286 | POST /api/super-admin/billing/subscriptions/:id/actions/extend | session | platform | executeSuperAdminSubscriptionAction | — | PL-01, PL-02, PL-12, PL-32 |
| B287 | POST /api/super-admin/billing/subscriptions/:id/actions/:action | session | platform | executeSuperAdminSubscriptionAction | — | PL-01, PL-02, PL-12, PL-32 |
| B288 | POST /api/super-admin/billing/subscriptions/:id/force-downgrade | session | platform | forceSuperAdminDowngrade | 518 | PL-05, PL-14, PL-32 |
| B289 | POST /api/super-admin/billing/invoices | session | platform | createSuperAdminInvoice | — | CO-32, PL-13, PL-32 |
| B290 | PATCH /api/super-admin/billing/invoices/:id | session | platform | updateSuperAdminInvoice | 1177, 1227 | PL-07, PL-32 |
| B291 | PATCH /api/super-admin/billing/payments/:id/verify | session | platform | verifySuperAdminPayment | — | PL-05, PL-07, PL-11, PL-13, PL-32 |
| B292 | PATCH /api/super-admin/billing/payments/:id/reject | session | platform | rejectSuperAdminPayment | — | PL-04, PL-11, PL-32 |
| B293 | POST /api/super-admin/billing/lifecycle/check | session | platform | runSuperAdminBillingLifecycleCheck | — | PL-03, PL-32 |
| B294 | GET /api/super-admin/badges | session | platform | getSuperAdminBadgeApplications | 196, 196, 201, 202, 213 | — |
| B295 | GET /api/super-admin/badges/:id | session | platform | getSuperAdminBadgeApplicationById | 243, 243, 243, 243, 243 | — |
| B296 | PATCH /api/super-admin/badges/:id/approve | session | platform | approveBadgeApplication | 266, 289, 315 | CO-32 |
| B297 | PATCH /api/super-admin/badges/:id/reject | session | platform | rejectBadgeApplication | 381, 394 | CO-32 |
| B298 | PATCH /api/super-admin/badges/:id/revoke | session | platform | revokeBadgeApplication | 458, 471, 494 | CO-32 |
| B299 | POST /api/super-admin/badges/:id/rerun-analysis | session | platform | rerunBadgeAnalysis | 543, 557 | CO-14, CO-34, PL-18, PL-20 |
| B300 | GET /api/super-admin/shops | session | platform | getShops | 491, 497, 502, 502, 505 | PL-11, PL-24 |
| B301 | GET /api/super-admin/shops/:shopId | session | platform | getShopDetail | 536, 539, 540, 544, 545, 546, 546, 549, 550 | PL-11, PL-24 |
| B302 | PATCH /api/super-admin/shops/:shopId/status | session | platform | updateShopStatus | 642, 681 | PL-10, PL-12, PL-24 |
| B303 | PATCH /api/super-admin/shops/:shopId/plan | session | platform | updateShopPlan | 695, 711, 715, 719, 731, 736 | CO-33, PL-06, PL-10, PL-24 |
| B304 | PATCH /api/super-admin/shops/:shopId/feature-flags | session | platform | updateShopFeatureFlags | 816, 871 | PL-06, PL-10, PL-24 |
| B305 | PATCH /api/super-admin/shops/:id | session | platform | updateShopGovernance | — | PL-10, PL-12, PL-24 |
| B306 | GET /api/super-admin/vendor-verifications | session | platform | getVendorVerifications | 528, 529, 546, 551, 551, 551, 551, 560 | — |
| B307 | GET /api/super-admin/vendor-verifications/:id/document/:type | session | platform | getSuperAdminVendorVerificationDocument | — | EA-10 |
| B308 | GET /api/super-admin/vendor-verifications/:id | session | platform | getVendorVerificationById | 578, 578, 578, 578 | — |
| B309 | PATCH /api/super-admin/vendor-verifications/:id/approve | session | platform | approveVendorVerification | 667 | — |
| B310 | PATCH /api/super-admin/vendor-verifications/:id/reject | session | platform | rejectVendorVerification | 750 | — |
| B311 | GET /api/super-admin/plans | session | platform | getPlans | 927 | — |
| B312 | POST /api/super-admin/plans | session | platform | upsertPlan | 950, 1049, 1056, 1089, 1096 | PL-06, PL-14, PL-16 |
| B313 | GET /api/super-admin/domains | session | platform | getDomains | 1154, 1175, 1180 | — |
| B314 | POST /api/super-admin/domains/:shopId/check-dns | session | platform | checkSuperAdminCustomDomainDns | 210 | EA-13 |
| B315 | PATCH /api/super-admin/domains/:shopId | session | platform | updateDomain | 1209 | — |
| B316 | GET /api/super-admin/failed-payments | session | platform | getFailedPayments | 1306, 1316, 1316, 1316, 1323 | — |
| B317 | GET /api/super-admin/announcements | session | platform | getAnnouncements | 1373, 1377 | — |
| B318 | POST /api/super-admin/announcements | session | platform | createAnnouncement | 1488 | — |
| B319 | PATCH /api/super-admin/announcements/:id/publish | session | platform | publishAnnouncement | 1555 | — |
| B320 | PATCH /api/super-admin/announcements/:id/unpublish | session | platform | unpublishAnnouncement | 1586 | — |
| B321 | PATCH /api/super-admin/announcements/:id | session | platform | updateAnnouncement | 1518 | — |
| B322 | DELETE /api/super-admin/announcements/:id | session | platform | archiveAnnouncement | 1617 | — |
| B323 | GET /api/super-admin/abuse-reports | session | platform | getAbuseReports | 1654, 1666, 1666, 1672 | PL-11 |
| B324 | GET /api/super-admin/abuse-reports/:id | session | platform | getAbuseReportById | 1687, 1687 | PL-11 |
| B325 | PATCH /api/super-admin/abuse-reports/:id/status | session | platform | updateAbuseReportStatus | 1712, 1712 | PL-11 |
| B326 | PATCH /api/super-admin/abuse-reports/:id | session | platform | updateAbuseReport | — | PL-11 |
| B327 | GET /api/super-admin/audit-logs | session | platform | getPlatformAuditLogs | 1783, 1783, 1789 | PL-11 |
| B328 | GET /api/super-admin/jobs | session | platform | getJobs | 90, 90, 97, 98 | — |
| B329 | POST /api/super-admin/jobs/:id/retry | session | platform | retryJob | 127 | PL-18 |
| B330 | POST /api/super-admin/jobs/:id/cancel | session | platform | cancelJob | 180 | — |
| B331 | POST /api/super-admin/jobs/:id/release-lock | session | platform | releaseJobLock | 231 | — |
| B332 | GET /api/super-admin/reconciliations | session | platform | getReconciliations | 290, 302, 302, 308 | — |
| B333 | POST /api/super-admin/reconciliations/:id/retry | session | platform | retryReconciliation | 333, 358 | PL-15 |
| B334 | GET /api/super-admin/lifecycle | session | platform | getLifecycleMonitor | 384, 385, 386, 390, 391 | — |
| B335 | GET /api/super-admin/shipping | session | platform | getShippingOperations | 421, 427 | — |
| B336 | GET /api/super-admin/alerts | session | platform | getOperationalAlerts | 480, 481, 482, 483, 484, 485, 486, 487 | — |
| B337 | GET /api/super-admin/registry | session | platform | getPlatformRegistry | — | — |
| B338 | GET /api/super-admin/roles | session | platform | getPlatformRegistry | — | — |
| B339 | GET /api/super-admin/sessions | session | platform | getPlatformSessions | 537, 543 | — |
| B340 | POST /api/super-admin/sessions/:id/revoke | session | platform | revokePlatformSessions | 576 | — |
| B341 | GET /api/super-admin/reports | session | platform | getPlatformReports | 628, 629, 630, 634, 638, 642, 643 | — |
| B342 | GET /api/super-admin/settings | session | platform | getPlatformSettings | — | — |
| B343 | GET / | open* | global | inline | — | — |
| N001 | GET /api/[...path] | upstream | forwarded | Next | — | EA-27, EA-33, EA-37 |
| N002 | POST /api/[...path] | upstream | forwarded | Next | — | EA-27, EA-33, EA-37 |
| N003 | PUT /api/[...path] | upstream | forwarded | Next | — | EA-27, EA-33, EA-37 |
| N004 | PATCH /api/[...path] | upstream | forwarded | Next | — | EA-27, EA-33, EA-37 |
| N005 | DELETE /api/[...path] | upstream | forwarded | Next | — | EA-27, EA-33, EA-37 |
| N006 | GET /robots.txt | open | platform SEO | Next | — | — |
| N007 | GET /sitemap.xml | open | platform SEO | Next | — | — |
| N008 | GET /[subdomain]/robots.txt | open | store SEO | Next | — | — |
| N009 | GET /[subdomain]/sitemap.xml | open | store SEO | Next | — | — |
| N010 | GET /[subdomain]/sitemaps/[name] | open | store SEO | Next | — | — |
