# Master issue register

153 distinct findings against commit 4eec48a. Sorted by severity, module and ID. A confirmed item is a demonstrated code property or local test outcome. Loss, customer impact and production access are not presumed. Reproductions are safe source walks or fixture specifications unless [report 10](10-TESTING-QA-REPORT.md) records execution. Each evidence range is relative to the repository root. Estimates include focused tests and are gross engineering days. All findings remain open.

## P0 · 3 findings

### Order payments

<a id="co-05"></a>

#### CO-05 · Non-COD orders can reach a zero-collection shipment without settlement

**P0 · Confirmed · Order payments · Before launch · Phase 2 · 7 engineer-days**

**Source** [ecommerce-backend/backend/validations/orderValidation.js:44-51](../../ecommerce-backend/backend/validations/orderValidation.js#L44-L51) · [ecommerce-backend/backend/controllers/publicController.js:642-645](../../ecommerce-backend/backend/controllers/publicController.js#L642-L645) · [ecommerce-backend/backend/controllers/orderController.js:390-393](../../ecommerce-backend/backend/controllers/orderController.js#L390-L393) · [ecommerce-backend/backend/controllers/orderController.js:622-637](../../ecommerce-backend/backend/controllers/orderController.js#L622-L637) · [ecommerce-backend/backend/services/redx/redxService.js:81-88](../../ecommerce-backend/backend/services/redx/redxService.js#L81-L88) · [ecommerce-backend/backend/services/pathaoSyncJobService.js:27-31](../../ecommerce-backend/backend/services/pathaoSyncJobService.js#L27-L31) · [ecommerce-backend/backend/services/returns/returnSettlementService.js:74-95](../../ecommerce-backend/backend/services/returns/returnSettlementService.js#L74-L95) · [ecommerce-admin/src/pages/dashboard/orders/PathaoSyncModal.jsx:67](../../ecommerce-admin/src/pages/dashboard/orders/PathaoSyncModal.jsx#L67)

| Review field | Assessment |
|---|---|
| Evidence | Both checkout paths accept non-COD methods as Pending. Both provider defaults collect zero for these methods. Delivery records a fact without a payment check. Refund caps use the order total. |
| Root cause | Order method is treated as a settlement instruction. No storefront capture, failure or COD reconciliation writer was found. |
| Expected behavior | Only explicitly supported methods can be submitted. Require authenticated settlement evidence or a verified COD liability before dispatch and reconcile refunds against collections. |
| Observed or predicted | The UI uses COD, but the server permits unpaid non-COD orders to progress to shipment and recognized delivery. COD has no observed transition to Paid. Actual courier acceptance and money movement are unverified. |
| Local check | Trace a synthetic unpaid order through the shipment payload builders and delivery transition with providers stubbed. Inspect collection and settlement preconditions. |
| Business impact | Possible full value loss on dispatched merchandise and incorrect balances. |
| Security impact | An unverified payment choice controls collection defaults. Merchant action is still required for shipment. |
| Recommended change | Restrict checkout to COD until additional methods have verified settlement. Enforce payable balance at dispatch, controlled overrides, payment and refund ledgers, and COD reconciliation. |
| Dependencies | Courier adapters, payment state model, returns and ledger migration |
| Regression coverage | Cover each method, unpaid fulfillment denial, paid COD, failed and duplicate confirmations, total collection, refunds and partial payouts. |

### Platform authorization

<a id="pl-10"></a>

#### PL-10 · Platform plan changes have inconsistent permission checks

**P0 · Confirmed · Platform authorization · Before launch · Phase 1 · 2 engineer-days**

**Source** [ecommerce-backend/backend/config/platformPermissions.js:95-122](../../ecommerce-backend/backend/config/platformPermissions.js#L95-L122) · [ecommerce-backend/backend/middlewares/auth.js:42-43](../../ecommerce-backend/backend/middlewares/auth.js#L42-L43) · [ecommerce-backend/backend/routes/superAdminRoutes.js:72-73](../../ecommerce-backend/backend/routes/superAdminRoutes.js#L72-L73) · [ecommerce-backend/backend/routes/superAdminRoutes.js:87-90](../../ecommerce-backend/backend/routes/superAdminRoutes.js#L87-L90) · [ecommerce-backend/backend/controllers/superAdminController.js:894-906](../../ecommerce-backend/backend/controllers/superAdminController.js#L894-L906) · [ecommerce-backend/backend/controllers/superAdminController.js:693-737](../../ecommerce-backend/backend/controllers/superAdminController.js#L693-L737)

| Review field | Assessment |
|---|---|
| Evidence | One route requires billing.subscriptions.modify. The generic shop-management handler delegates to the same mutation without that permission. PlatformOps has shop management but lacks the billing grant. |
| Root cause | Permission checks sit on individual routes while multiple routes invoke a shared privileged operation. |
| Expected behavior | Every plan change requires the same billing grant and recent authentication. |
| Observed or predicted | The authorization matrix permits a platform operations role to invoke a billing mutation beyond its declared scope. A reason and a recent login are still required. No deployed accounts or actions were checked. |
| Local check | Review the two guard sets and the shared service entry. Add a denial assertion using a synthetic shop-management principal without a billing grant and mocked persistence. |
| Business impact | Paid entitlements can change outside the authorized billing workflow. |
| Security impact | Confirmed source-level privilege boundary failure affecting merchant plans. This is a platform role issue, with no evidence of an ordinary merchant crossing tenants. |
| Recommended change | Centralize action authorization, retire redundant dispatch or enforce each delegated grant, and review plan-change audit history for unusual role combinations. |
| Dependencies | Platform policy, governance dispatch, billing service and audit events |
| Regression coverage | Enumerate all callers and platform roles. Assert denied calls never reach persistence and authorized recent billing callers retain the intended path. |

### Promotions

<a id="co-01"></a>

#### CO-01 · A promotion edit can transfer ownership across shops

**P0 · Confirmed · Promotions · Before launch · Phase 1 · 2 engineer-days**

**Source** [ecommerce-backend/backend/routes/promotionRoutes.js:37-45](../../ecommerce-backend/backend/routes/promotionRoutes.js#L37-L45) · [ecommerce-backend/backend/controllers/promotionController.js:33-48](../../ecommerce-backend/backend/controllers/promotionController.js#L33-L48) · [ecommerce-backend/backend/models/Promotion.js:9-14](../../ecommerce-backend/backend/models/Promotion.js#L9-L14) · [ecommerce-backend/backend/app.js:86-101](../../ecommerce-backend/backend/app.js#L86-L101) · [ecommerce-backend/backend/controllers/promotionController.js:18-24](../../ecommerce-backend/backend/controllers/promotionController.js#L18-L24)

| Review field | Assessment |
|---|---|
| Evidence | The selector includes shop_id, but the update spreads req.body. The owner is a normal writable ObjectId. Sanitization strips operator keys only. |
| Root cause | The initial ownership check does not constrain the resulting record. |
| Expected behavior | Shop ownership and counters remain server controlled. |
| Observed or predicted | A valid promotion can leave its original shop and become a record of another shop. A scoped lookup prevents directly editing an existing foreign record. No database mutation was attempted. |
| Local check | Review the payload builder against the schema, then specify a two-shop immutable-ownership test with disjoint coupon codes. |
| Business impact | A merchant could have an unexpected discount applied to its catalog. |
| Security impact | Unauthorized cross-tenant write. No read of another tenant’s existing coupon is demonstrated. |
| Recommended change | Allowlist editable fields, mark ownership immutable, validate related IDs within the shop and protect usage and plan fields on create and update. |
| Dependencies | Promotion schema and validation, tenant test harness |
| Regression coverage | Assert owner, counters and plan state are unchanged on foreign-field edits and destination shop is unchanged. |

## P1 · 84 findings

### AI

<a id="pl-26"></a>

#### PL-26 · Optional AI configuration can stop API and worker startup

**P1 · Confirmed · AI · Before launch · Phase 7 · 2 engineer-days**

**Source** [ecommerce-backend/backend/config/ai.js:1-27](../../ecommerce-backend/backend/config/ai.js#L1-L27) · [ecommerce-backend/backend/app.js:33](../../ecommerce-backend/backend/app.js#L33) · [ecommerce-backend/backend/routes/growthRoutes.js:11-18](../../ecommerce-backend/backend/routes/growthRoutes.js#L11-L18) · [ecommerce-backend/backend/controllers/growthController.js:27](../../ecommerce-backend/backend/controllers/growthController.js#L27) · [ecommerce-backend/backend/workers/index.js:193-201](../../ecommerce-backend/backend/workers/index.js#L193-L201) · [ecommerce-backend/backend/workers/index.js:264-267](../../ecommerce-backend/backend/workers/index.js#L264-L267)

| Review field | Assessment |
|---|---|
| Evidence | The Growth controller calls getAiConfig at module load. The worker calls it outside the recovery try block. Invalid integer bounds or model syntax throw before a provider call. |
| Root cause | Optional integration settings are parsed unconditionally in core service paths. |
| Expected behavior | Reject bad configuration during deployment checks and keep non-AI business work available at runtime when AI is disabled. |
| Observed or predicted | A malformed AI setting can prevent the API from mounting or cause the worker loop to exit even with generation disabled. Provider outages themselves are handled separately. |
| Local check | Follow module initialization and the worker condition using a fake out-of-range AI timeout with accounting disabled. No provider credentials are needed. |
| Business impact | A configuration error can disrupt checkout and unrelated notifications on a release. |
| Security impact | Availability impact across shops. |
| Recommended change | Run explicit preflight validation and isolate optional AI initialization behind an unavailable capability with a diagnostic health state. |
| Dependencies | Deployment readiness checks and runtime feature flags |
| Regression coverage | Use invalid AI configuration with the feature enabled and disabled. Confirm clear preflight failure, core liveness and bounded AI errors. |

### Billing

<a id="pl-04"></a>

#### PL-04 · Payment rejection changes subscription eligibility

**P1 · Confirmed · Billing · Before launch · Phase 2 · 2 engineer-days**

**Source** [ecommerce-backend/backend/services/billing/paymentVerificationService.js:221-232](../../ecommerce-backend/backend/services/billing/paymentVerificationService.js#L221-L232) · [ecommerce-backend/backend/services/billing/subscriptionService.js:469-510](../../ecommerce-backend/backend/services/billing/subscriptionService.js#L469-L510) · [ecommerce-backend/backend/services/billing/subscriptionAccessResolver.js:77-82](../../ecommerce-backend/backend/services/billing/subscriptionAccessResolver.js#L77-L82)

| Review field | Assessment |
|---|---|
| Evidence | Only operational active subscriptions preserve their state on rejection. All others become trialing or past_due with graceEndsAt set to now plus three days. |
| Root cause | Review result and entitlement lifecycle are coupled. |
| Expected behavior | Reject the payment without extending an existing grace deadline or undoing an independent cancellation. |
| Observed or predicted | Rejection during grace resets the deadline. A pending review rejected after cancellation can change cancelled to a potentially operational state. Shop-level suspension can still block entry. |
| Local check | Evaluate rejection with one hour of grace left, and with a cancelled subscription whose invoice was already submitted. |
| Business impact | Billing timelines become unpredictable and service can extend without payment. |
| Security impact | An independent restriction can be weakened by a billing decision. |
| Recommended change | Keep payment review fields separate. Apply expiry against immutable prior deadlines and never reopen terminal states on rejection. |
| Dependencies | Lifecycle policy and manual payment review |
| Regression coverage | Assert grace deadline, suspended status, cancellation and active renewal survive rejection. Include repeated and delayed reviews. |

<a id="pl-05"></a>

#### PL-05 · Lower-tier invoices skip scheduled downgrade and product choices

**P1 · Confirmed · Billing · Before launch · Phase 2 · 3 engineer-days**

**Source** [docs/billing-hardening-2026-10-23.md:7-8](../../docs/billing-hardening-2026-10-23.md#L7-L8) · [ecommerce-backend/backend/controllers/billingController.js:675-706](../../ecommerce-backend/backend/controllers/billingController.js#L675-L706) · [ecommerce-backend/backend/services/billing/paymentVerificationService.js:122-132](../../ecommerce-backend/backend/services/billing/paymentVerificationService.js#L122-L132) · [ecommerce-backend/backend/services/billing/subscriptionService.js:328-355](../../ecommerce-backend/backend/services/billing/subscriptionService.js#L328-L355) · [ecommerce-backend/backend/services/billing/subscriptionDowngradeService.js:152-184](../../ecommerce-backend/backend/services/billing/subscriptionDowngradeService.js#L152-L184) · [ecommerce-backend/backend/services/billing/subscriptionReconciliationService.js:478-487](../../ecommerce-backend/backend/services/billing/subscriptionReconciliationService.js#L478-L487)

| Review field | Assessment |
|---|---|
| Evidence | Vendor quotes accept any resolved tier. Approval assigns it immediately and cancels pending reconciliation. The scheduled path separately requires product selections when over quota. |
| Root cause | Plan direction is classified after activation, with no lower-tier eligibility check in pricing or approval. |
| Expected behavior | Respect the scheduled downgrade agreement, date and retention choices, including when paying ahead. |
| Observed or predicted | A reviewed lower-tier invoice can replace a higher paid plan immediately. Reconciliation can choose products without the vendor selection. |
| Local check | Compare a paid Growth shop with 150 products renewing on Starter through invoicing versus the downgrade preview and scheduler. |
| Business impact | Loss of prepaid features and unintended archival can interrupt sales. |
| Security impact | Plan transition policy differs by entry point. Payment still requires review. |
| Recommended change | Check transition direction at quote, submission and approval. Store future paid terms separately and apply selected products at the boundary. |
| Dependencies | Plan ordering, invoice service period, scheduler |
| Regression coverage | Cover old open quotes after an upgrade, prepaid downgrade, forced downgrade, retained IDs and same-plan day carry. |

<a id="pl-07"></a>

#### PL-07 · Invoice edits can make a pending payment impossible to approve

**P1 · Confirmed · Billing · Before launch · Phase 2 · 2 engineer-days**

**Source** [ecommerce-backend/backend/controllers/billingController.js:1206-1216](../../ecommerce-backend/backend/controllers/billingController.js#L1206-L1216) · [ecommerce-backend/backend/controllers/billingController.js:1225-1237](../../ecommerce-backend/backend/controllers/billingController.js#L1225-L1237) · [ecommerce-backend/backend/models/Invoice.js:44-48](../../ecommerce-backend/backend/models/Invoice.js#L44-L48) · [ecommerce-backend/backend/services/billing/paymentVerificationService.js:15-17](../../ecommerce-backend/backend/services/billing/paymentVerificationService.js#L15-L17) · [ecommerce-backend/backend/services/billing/paymentVerificationService.js:106-109](../../ecommerce-backend/backend/services/billing/paymentVerificationService.js#L106-L109)

| Review field | Assessment |
|---|---|
| Evidence | The invoice updater accepts zero and nonnegative fractional amounts on submitted invoices. Payment validation requires positive paisa precision and exact equality. |
| Root cause | The admin edit contract is broader than the payment contract. |
| Expected behavior | Freeze submitted monetary fields and validate all payable amounts using one representation. |
| Observed or predicted | An amount change after submission invalidates the matching payment. A zero or fractional-paisa invoice can be saved but cannot follow normal collection. |
| Local check | Compare validation for an unpaid invoice of 10.123 BDT and an amount edit on a submitted invoice with existing proof. |
| Business impact | Payment approval stalls and manual correction is required. |
| Security impact | Financial integrity risk limited to privileged edits. |
| Recommended change | Use integer minor units, freeze submitted terms and require explicit void and reissue. Give complimentary service a distinct audited action. |
| Dependencies | Invoice model and admin quote, edit and review actions |
| Regression coverage | Reject mismatched precision and submitted amount edits, allow safe notes and test simultaneous submit and edit. |

<a id="pl-13"></a>

#### PL-13 · Administrator invoices can be expired or mislabeled on creation

**P1 · Confirmed · Billing · Before launch · Phase 2 · 2 engineer-days**

**Source** [ecommerce-backend/backend/controllers/billingController.js:1119-1138](../../ecommerce-backend/backend/controllers/billingController.js#L1119-L1138) · [ecommerce-backend/backend/services/billing/invoiceService.js:31-51](../../ecommerce-backend/backend/services/billing/invoiceService.js#L31-L51) · [ecommerce-backend/backend/services/billing/paymentVerificationService.js:48-50](../../ecommerce-backend/backend/services/billing/paymentVerificationService.js#L48-L50) · [ecommerce-backend/backend/services/billing/paymentVerificationService.js:122-125](../../ecommerce-backend/backend/services/billing/paymentVerificationService.js#L122-L125)

| Review field | Assessment |
|---|---|
| Evidence | Admin creation forwards optional dueDate and plan labels alongside an independent plan ID. The service defaults the due date to now and missing labels to Starter. Verification uses plan ID first. |
| Root cause | Invoice identity and expiry defaults are not resolved from one canonical sale record. |
| Expected behavior | Create an invoice with a future payment window and a label matching the plan that will activate. |
| Observed or predicted | An omitted date expires by the time payment arrives. An ID-only quote for another plan can show Starter despite another amount and eventual entitlement. |
| Local check | Read the defaults for a Growth plan ID with omitted labels and date, then compare the payment due-date check and activation preference. |
| Business impact | Merchants can receive immediately unusable or confusing invoices. |
| Security impact | Privileged billing record integrity risk. |
| Recommended change | Load one active plan snapshot and derive labels, amount, currency and an explicit future due date. Reject conflicting fields. |
| Dependencies | Plan registry, invoice service and administrator client |
| Regression coverage | Check ID-only quotes, absent or past due dates, conflicting labels, exact entitlement on approval and unsupported currency. |

<a id="pl-33"></a>

#### PL-33 · Payment proof links leave platform custody

**P1 · Confirmed · Billing · Before launch · Phase 1 · 2 engineer-days**

**Source** [ecommerce-backend/backend/controllers/billingController.js:641-660](../../ecommerce-backend/backend/controllers/billingController.js#L641-L660) · [ecommerce-backend/backend/services/billing/paymentVerificationService.js:51-54](../../ecommerce-backend/backend/services/billing/paymentVerificationService.js#L51-L54) · [ecommerce-backend/backend/models/PaymentTransaction.js:52-57](../../ecommerce-backend/backend/models/PaymentTransaction.js#L52-L57) · [ecommerce-backend/backend/controllers/billingController.js:1004-1017](../../ecommerce-backend/backend/controllers/billingController.js#L1004-L1017) · [ecommerce-backend/backend/controllers/billingController.js:1036-1041](../../ecommerce-backend/backend/controllers/billingController.js#L1036-L1041)

| Review field | Assessment |
|---|---|
| Evidence | An optional screenshot URL is stored as text. The proof handler checks an HTTPS prefix and returns that URL. Recent authentication, access audit and no-store headers protect the platform response. |
| Root cause | The URL is a reference to an external source whose ownership, retention and integrity are unverified. |
| Expected behavior | Keep proofs private, immutable, attributable to the invoice and accessible to authorized reviewers for a bounded time. |
| Observed or predicted | A reviewer can be directed to external content whose availability and contents can change. The platform audit log does not bind a content digest. |
| Local check | Compare a synthetic proof record to the fields needed for an immutable review trail, using only local metadata and no navigation. |
| Business impact | Payment disputes can lack stable evidence and staff may be sent to untrusted destinations. |
| Security impact | Privacy and reviewer trust concern. No server-side fetch or actual misuse was established. |
| Recommended change | Disable external proof links or store vetted private uploads with scoped ownership, a digest, constrained rendering, short-lived access and deletion policy. |
| Dependencies | Private storage, invoice ownership and reviewer UI |
| Regression coverage | Assert foreign or expired assets are refused, contents remain tied to the review, non-reviewers lack access and access is audited. |

### Catalog

<a id="co-24"></a>

#### CO-24 · Published products hidden by bulk controls can reappear on stock restoration

**P1 · Confirmed · Catalog · Before launch · Phase 2 · 2 engineer-days**

**Source** [ecommerce-backend/backend/controllers/productController.js:1246-1253](../../ecommerce-backend/backend/controllers/productController.js#L1246-L1253) · [ecommerce-backend/backend/models/Product.js:235-248](../../ecommerce-backend/backend/models/Product.js#L235-L248) · [ecommerce-backend/backend/controllers/publicController.js:194-218](../../ecommerce-backend/backend/controllers/publicController.js#L194-L218) · [ecommerce-backend/backend/services/returns/returnSettlementService.js:47-53](../../ecommerce-backend/backend/services/returns/returnSettlementService.js#L47-L53)

| Review field | Assessment |
|---|---|
| Evidence | Bulk visibility can set a Published product inactive after saving. Every later product.save sets isActive true for Published, including cancellation and return restock. |
| Root cause | A general persistence hook treats publication and explicit visibility as one state. |
| Expected behavior | A stock-only operation must not change product visibility. |
| Observed or predicted | A hidden product can be offered again when an earlier customer cancels or returns it. |
| Local check | Trace a Published product hidden by a bulk action through a restock and a subsequent public lookup. |
| Business impact | Unintended listing of discontinued, embargoed or unready stock. |
| Security impact | Explicit merchant visibility is not preserved. No cross-shop access is implicated. |
| Recommended change | Separate publication state from visibility and limit transitions to explicit commands. Apply stock changes without side effects. |
| Dependencies | Catalog state model and stock reversal |
| Regression coverage | Hide, then cancel, return, edit metadata and change prices. Only an explicit unhide should make it public. |

<a id="co-25"></a>

#### CO-25 · Bulk price updates skip the catalog cost floor and simple-variant migration

**P1 · Confirmed · Catalog · Before launch · Phase 2 · 2 engineer-days**

**Source** [ecommerce-backend/backend/services/products/bulkProductUpdates.js:15-21](../../ecommerce-backend/backend/services/products/bulkProductUpdates.js#L15-L21) · [ecommerce-backend/backend/services/products/bulkProductUpdates.js:68-94](../../ecommerce-backend/backend/services/products/bulkProductUpdates.js#L68-L94) · [ecommerce-backend/backend/services/products/productVariantService.js:56-73](../../ecommerce-backend/backend/services/products/productVariantService.js#L56-L73) · [ecommerce-backend/backend/models/Product.js:148-152](../../ecommerce-backend/backend/models/Product.js#L148-L152) · [ecommerce-backend/backend/controllers/productController.js:1233-1247](../../ecommerce-backend/backend/controllers/productController.js#L1233-L1247) · [ecommerce-backend/backend/services/orders/orderPricingService.js:6-16](../../ecommerce-backend/backend/services/orders/orderPricingService.js#L6-L16)

| Review field | Assessment |
|---|---|
| Evidence | Bulk absolute edits merge pricing directly, and percentage adjustments omit the single-product cost check. Regular edits synchronize old simple variants and reject selling below cost. |
| Root cause | Multiple price mutators enforce different invariants. |
| Expected behavior | Every writer should apply the same cost policy and keep inherited legacy prices aligned. |
| Observed or predicted | A price cut can put selling price below buying price. With a copied simple-variant price, the catalog can show the new price but checkout uses the old override. |
| Local check | Use a 100 selling / 80 cost product. Preview a 30% cut, then a fixed new price with a sole legacy variant copied from the old base. |
| Business impact | Unexpected losses and stale checkout price overrides. |
| Security impact | No additional access. Financial validation differs by writer. |
| Recommended change | Route all edits through one pricing policy, including variant overrides and preview/commit parity. |
| Dependencies | CO-20, CO-21, legacy variant classification |
| Regression coverage | Test fixed and relative edits, copied vs custom variant values, simultaneous cost edits and prohibited losses. |

<a id="co-26"></a>

#### CO-26 · CSV import skips managed-image ownership validation

**P1 · Confirmed · Catalog · Before launch · Phase 1 · 2 engineer-days**

**Source** [ecommerce-backend/backend/controllers/productController.js:1374-1395](../../ecommerce-backend/backend/controllers/productController.js#L1374-L1395) · [ecommerce-backend/backend/services/products/catalogImport.js:2-18](../../ecommerce-backend/backend/services/products/catalogImport.js#L2-L18) · [ecommerce-backend/backend/services/products/productMediaService.js:110-124](../../ecommerce-backend/backend/services/products/productMediaService.js#L110-L124) · [ecommerce-backend/backend/models/Product.js:105-111](../../ecommerce-backend/backend/models/Product.js#L105-L111)

| Review field | Assessment |
|---|---|
| Evidence | The create importer stores the image string directly. The schema accepts strings and the normal media-ownership validator is absent. |
| Root cause | Import uses a separate write path without the ordinary product media checks. |
| Expected behavior | Imported images satisfy the same scheme, privacy and shop asset checks as individual product edits. |
| Observed or predicted | An unapproved managed media reference or invalid image string can persist. Access to private CDN content has not been demonstrated. |
| Local check | Compare the import dry-run and editor validation paths using a synthetic unsupported URL and a mocked unowned asset record. |
| Business impact | Broken listings and unmanaged media references. |
| Security impact | Managed asset provenance is unchecked in this path. A persisted URL alone does not prove cross-tenant content access. |
| Recommended change | Reuse media ownership validation and URL normalization in import preview and commit. Audit existing imported references. |
| Dependencies | Media ownership registry, CSV import and draft assets |
| Regression coverage | Cover malformed URLs, private assets, unowned managed media, valid retained media and allowed external hosts. |

### Checkout identity

<a id="co-02"></a>

#### CO-02 · Guest checkout links orders to an account by unverified email

**P1 · Confirmed · Checkout identity · Before launch · Phase 1 · 4 engineer-days**

**Source** [ecommerce-backend/backend/controllers/publicController.js:381-385](../../ecommerce-backend/backend/controllers/publicController.js#L381-L385) · [ecommerce-backend/backend/controllers/publicController.js:411-440](../../ecommerce-backend/backend/controllers/publicController.js#L411-L440) · [ecommerce-backend/backend/controllers/publicController.js:624-667](../../ecommerce-backend/backend/controllers/publicController.js#L624-L667) · [ecommerce-backend/backend/services/orders/orderEmailService.js:15-32](../../ecommerce-backend/backend/services/orders/orderEmailService.js#L15-L32) · [ecommerce-backend/backend/services/orders/orderEmailService.js:115-125](../../ecommerce-backend/backend/services/orders/orderEmailService.js#L115-L125) · [ecommerce-backend/backend/services/orders/orderQueryService.js:12-25](../../ecommerce-backend/backend/services/orders/orderQueryService.js#L12-L25)

| Review field | Assessment |
|---|---|
| Evidence | The existing Customer lookup uses shop and email only. The receipt worker sends order lines and delivery address to that profile. Proof covers a phone, not the mailbox. |
| Root cause | Guest contact and authenticated customer identity are treated as interchangeable. |
| Expected behavior | Only verified account owners can add to their order history. A guest’s details must remain private. |
| Observed or predicted | A mistyped existing email links a guest’s shipping data to an unrelated profile and can send that profile a receipt. |
| Local check | Trace a synthetic guest order with a typo matching another test profile. Check customer linkage and mocked receipt recipient. |
| Business impact | Customer history, coupon usage and order contacts become unreliable. |
| Security impact | Potential disclosure of guest address and order data inside one shop. |
| Recommended change | Keep guest orders separate until a mailbox or authenticated account is verified. Verify the recipient before sending detailed receipts. |
| Dependencies | Identity migration, checkout, transactional mail |
| Regression coverage | Cover existing, new, suspended and mistyped addresses, guest account claim and opt-in isolation. |

<a id="co-03"></a>

#### CO-03 · The guest phone proof can differ from the delivery contact

**P1 · Confirmed · Checkout identity · Before launch · Phase 1 · 2 engineer-days**

**Source** [ecommerce-backend/backend/controllers/publicController.js:336-378](../../ecommerce-backend/backend/controllers/publicController.js#L336-L378) · [ecommerce-backend/backend/controllers/publicController.js:411-418](../../ecommerce-backend/backend/controllers/publicController.js#L411-L418) · [ecommerce-backend/backend/controllers/publicController.js:636-641](../../ecommerce-backend/backend/controllers/publicController.js#L636-L641) · [ecommerce-backend/backend/services/orders/orderAccessService.js:101-118](../../ecommerce-backend/backend/services/orders/orderAccessService.js#L101-L118)

| Review field | Assessment |
|---|---|
| Evidence | The verified field is normalizedCustomerPhone. Shipping stores normalizedAddress.phone independently, even retaining an invalid value. Tracking checks the latter. |
| Root cause | Two fields represent the identity that controls order actions. |
| Expected behavior | Store a proven contact for tracking. Require separate verification if recipients can differ. |
| Observed or predicted | A guest may verify one phone and leave control of tracking, cancellation and returns tied to another or unreachable number. |
| Local check | Compare a guest fixture with distinct billing and recipient phones against the tracking OTP recipient rule. |
| Business impact | Wrong recipients and support escalations. |
| Security impact | Unverified authority over customer actions and contact privacy. |
| Recommended change | Persist a verified owner phone separately, or enforce normalized equality and reject invalid delivery phones. |
| Dependencies | CO-02, checkout OTP and tracking policy |
| Regression coverage | Check alternate formats, different valid numbers, invalid recipient and missing fields. |

<a id="co-04"></a>

#### CO-04 · Order replay lacks payload binding and returns internal order fields

**P1 · Confirmed · Checkout identity · Before launch · Phase 1 · 3 engineer-days**

**Source** [ecommerce-backend/backend/controllers/publicController.js:387-418](../../ecommerce-backend/backend/controllers/publicController.js#L387-L418) · [ecommerce-backend/backend/controllers/orderController.js:266-295](../../ecommerce-backend/backend/controllers/orderController.js#L266-L295) · [ecommerce-backend/backend/services/orderPrivacyService.js:13-21](../../ecommerce-backend/backend/services/orderPrivacyService.js#L13-L21) · [ecommerce-backend/backend/models/Order.js:298-310](../../ecommerce-backend/backend/models/Order.js#L298-L310) · [ecommerce-backend/backend/models/Order.js:500-503](../../ecommerce-backend/backend/models/Order.js#L500-L503) · [ecommerce-backend/backend/services/pathaoSyncJobService.js:84-95](../../ecommerce-backend/backend/services/pathaoSyncJobService.js#L84-L95)

| Review field | Assessment |
|---|---|
| Evidence | Guest replay returns sanitizeOrderForCustomer before phone proof or suspension checks. Only buyingPrice is removed. The authenticated replay also skips a cart fingerprint. |
| Root cause | Idempotency lookup doubles as an access decision. The unique key protects inserts only. |
| Expected behavior | Authorize replay separately, match a canonical fingerprint and return minimal receipt fields. |
| Observed or predicted | With an existing key and matching account, a changed checkout can report the old order as successful. Existing shipping data and raw provider fields can be returned. Key discovery is not established. |
| Local check | Specify an offline replay test with a known synthetic key, changed cart and a mock shipment, including suspended and expired-proof cases. |
| Business impact | Support may reconcile the wrong order or clear an unsent cart. |
| Security impact | Guest replay lacks independent authorization. Signed-in history also passes through internal data. |
| Recommended change | Bind keys to a verified principal or dedicated receipt capability, enforce fingerprint equality and project a customer DTO across responses. |
| Dependencies | CO-02, client retry protocol, existing partial unique index |
| Regression coverage | Identical replay returns one receipt, mismatch conflicts, unverified replay returns no data, history excludes provider payloads and deleted rows. |

### Checkout performance

<a id="co-39"></a>

#### CO-39 · Checkout has unbounded serial work and parallel reads on one transaction

**P1 · High-confidence finding · Checkout performance · Before launch · Phase 5 · 3 engineer-days**

**Source** [ecommerce-backend/backend/validations/orderValidation.js:64-72](../../ecommerce-backend/backend/validations/orderValidation.js#L64-L72) · [ecommerce-backend/backend/controllers/publicController.js:312-314](../../ecommerce-backend/backend/controllers/publicController.js#L312-L314) · [ecommerce-backend/backend/controllers/orderController.js:303-337](../../ecommerce-backend/backend/controllers/orderController.js#L303-L337) · [ecommerce-backend/backend/services/sales/scheduledSaleService.js:251-279](../../ecommerce-backend/backend/services/sales/scheduledSaleService.js#L251-L279) · [ecommerce-backend/backend/services/sales/scheduledSaleService.js:489-501](../../ecommerce-backend/backend/services/sales/scheduledSaleService.js#L489-L501) · [ecommerce-backend/backend/services/inventoryLowStockAlertService.js:200-216](../../ecommerce-backend/backend/services/inventoryLowStockAlertService.js#L200-L216)

| Review field | Assessment |
|---|---|
| Evidence | No logical basket size cap is defined. Each line loads a product, updates stock and may launch two concurrent queries sharing the session. Alerts also iterate serially after commit. |
| Root cause | Line-specific orchestration repeats catalog, plan and sale reads inside a long transaction. |
| Expected behavior | Bound line count and transaction duration, and use a consistent serialized transaction read plan. |
| Observed or predicted | Large baskets amplify database round trips and conflict risk. Driver-specific behavior of concurrent session reads needs runtime confirmation. HTTP body limits still apply. |
| Local check | Count operations on a 50-line eligible shop and compare against a single-line order. Use a disposable replica set to exercise contention later. |
| Business impact | Intermittent checkout failures, higher response times and capacity loss. |
| Security impact | Shared resource consumption risk. |
| Recommended change | Set line and quantity caps, batch scoped product and promotion reads, avoid concurrent operations on one session, and outbox alerts. |
| Dependencies | CO-15, CO-21, inventory contention tests |
| Regression coverage | Test maximum allowed lines, one over limit, sale-enabled baskets, conflict recovery and rollback. |

### Customer messaging

<a id="co-42"></a>

#### CO-42 · Retrying campaign creation can send an entire campaign twice

**P1 · High-confidence finding · Customer messaging · Before launch · Phase 3 · 2 engineer-days**

**Source** [ecommerce-backend/backend/controllers/emailController.js:172-198](../../ecommerce-backend/backend/controllers/emailController.js#L172-L198) · [ecommerce-backend/backend/services/customerEmailCampaignService.js:89-113](../../ecommerce-backend/backend/services/customerEmailCampaignService.js#L89-L113) · [ecommerce-backend/backend/services/customerEmailCampaignService.js:256-273](../../ecommerce-backend/backend/services/customerEmailCampaignService.js#L256-L273)

| Review field | Assessment |
|---|---|
| Evidence | Campaign creation allocates a new ID on every submission. Job and provider keys derive from that newly created ID. |
| Root cause | Recipient retry safety begins after campaign creation, leaving request retries uncorrelated. |
| Expected behavior | The same send action creates one campaign and one set of recipient submissions. |
| Observed or predicted | A lost HTTP response followed by a resubmission can queue a second valid campaign with distinct delivery keys. |
| Local check | Compare two identical creation attempts with provider stubs and a lost first response. Inspect generated operation and recipient identities. |
| Business impact | Duplicate marketing messages, additional spend and reputation loss. |
| Security impact | Bulk messaging abuse and customer trust risk within the authorized shop. |
| Recommended change | Require a per-shop operation key and payload digest, return previous campaign identity, and distinguish explicit resends. |
| Dependencies | Campaign form, recipient snapshot and provider keys |
| Regression coverage | Verify retry after network loss, concurrent submits, changed payload conflict and explicit resend with a new key. |

### Customers

<a id="co-31"></a>

#### CO-31 · Customers can be unsuspended by a retried suspension

**P1 · Confirmed · Customers · Before launch · Phase 3 · 2 engineer-days**

**Source** [ecommerce-backend/backend/routes/adminRoutes.js:1092-1098](../../ecommerce-backend/backend/routes/adminRoutes.js#L1092-L1098) · [ecommerce-backend/backend/controllers/userController.js:27-75](../../ecommerce-backend/backend/controllers/userController.js#L27-L75) · [ecommerce-backend/backend/middlewares/auth.js:32-53](../../ecommerce-backend/backend/middlewares/auth.js#L32-L53)

| Review field | Assessment |
|---|---|
| Evidence | The mutation toggles status, saves User, then separately updates ShopMembership. It does not assert the membership result or use a transaction. |
| Root cause | A retryable administrative action lacks an explicit target state and atomic identity synchronization. |
| Expected behavior | The same request repeated sets the same state. Identity records agree or the operation rolls back. |
| Observed or predicted | A lost success response followed by retry can reactivate a suspended user. A failed second write can leave records inconsistent. |
| Local check | Trace a subject initially Active through two identical requests and through a simulated membership write error. |
| Business impact | Bans can be unintentionally reversed and legitimate customers can remain locked out. |
| Security impact | Account state and access control may diverge within the shop. |
| Recommended change | Accept a desired status with version check, update all scoped identity records atomically and invalidate sessions consistently. |
| Dependencies | User, membership and session version policy |
| Regression coverage | Replay suspension, race reactivation, simulate missing membership and failed update, verify token behavior. |

### Database

<a id="ea-13"></a>

#### EA-13 · Domain and plan uniqueness declarations are invalid for MongoDB

**P1 · Confirmed · Database · Before launch · Phase 5 · 3 engineer-days**

**Source** [ecommerce-backend/backend/models/Shop.js:796-800](../../ecommerce-backend/backend/models/Shop.js#L796-L800) · [ecommerce-backend/backend/models/VendorPlan.js:111-117](../../ecommerce-backend/backend/models/VendorPlan.js#L111-L117) · [ecommerce-backend/backend/controllers/customDomainController.js:124-152](../../ecommerce-backend/backend/controllers/customDomainController.js#L124-L152)

| Review field | Assessment |
|---|---|
| Evidence | Mongoose retains sparse plus partial for customDomain.domain and $ne inside both partial filters. |
| Root cause | Schema options conflict with supported partial-index definitions. |
| Expected behavior | Unique nonempty domains and slugs are enforced by deployable indexes. |
| Observed or predicted | These definitions cannot establish the intended indexes as written. Deployed indexes and duplicates are unknown. |
| Local check | Inspect schema.indexes() offline and compare options with the MongoDB partial index manual. |
| Business impact | Failed migrations and ambiguous store or billing configuration. |
| Security impact | Domain uniqueness is a tenant boundary. No duplicate live domain was observed. |
| Recommended change | Normalize empties, check for existing collisions, remove sparse and use supported type and range predicates. Verify deployed indexes before routing. |
| Dependencies | Migration owner, domain registry and billing sync |
| Regression coverage | Create indexes on an empty replica set and a legacy fixture. Duplicates fail, missing values coexist. |

<a id="ea-14"></a>

#### EA-14 · Startup drops an existing email constraint before installing its replacement

**P1 · Confirmed · Database · Before launch · Phase 7 · 3 engineer-days**

**Source** [ecommerce-backend/backend/config/db.js:6-23](../../ecommerce-backend/backend/config/db.js#L6-L23) · [ecommerce-backend/backend/config/db.js:103-116](../../ecommerce-backend/backend/config/db.js#L103-L116) · [ecommerce-backend/backend/app.js:192-201](../../ecommerce-backend/backend/app.js#L192-L201) · [ecommerce-backend/backend/workers/index.js:167-171](../../ecommerce-backend/backend/workers/index.js#L167-L171)

| Review field | Assessment |
|---|---|
| Evidence | The shared connection helper lists and drops email_1 then creates the shop and email index. API and worker both call it. |
| Root cause | Schema migration is embedded in each process boot. |
| Expected behavior | Ordinary startup never alters persistent schema and migration failures preserve prior protections. |
| Observed or predicted | Parallel starts may race. If replacement fails after drop, the previous guard is gone unless another index protects it. |
| Local check | Read the call order for two cold processes and simulate failure of the final DDL in a mock collection. |
| Business impact | Boot failure or a temporary integrity gap. |
| Security impact | Production runtime needs unnecessary schema privileges. |
| Recommended change | Move DDL to a serialized preflight migration with duplicate detection, rollback and postcondition checks. Make readiness verify the required index. |
| Dependencies | EA-13, deployment job and backup |
| Regression coverage | New DB, absent legacy index, duplicate fixture and simultaneous app boots all have defined outcomes. |

### Fulfillment

<a id="co-10"></a>

#### CO-10 · Shipped orders can regress to Pending and regain cancellation eligibility

**P1 · Confirmed · Fulfillment · Before launch · Phase 2 · 3 engineer-days**

**Source** [ecommerce-backend/backend/controllers/orderController.js:622-637](../../ecommerce-backend/backend/controllers/orderController.js#L622-L637) · [ecommerce-backend/backend/services/orders/orderStatusService.js:1-5](../../ecommerce-backend/backend/services/orders/orderStatusService.js#L1-L5) · [ecommerce-backend/backend/controllers/publicController.js:1125-1141](../../ecommerce-backend/backend/controllers/publicController.js#L1125-L1141) · [ecommerce-backend/backend/controllers/publicController.js:1174-1182](../../ecommerce-backend/backend/controllers/publicController.js#L1174-L1182) · [ecommerce-admin/src/pages/dashboard/orders/OrderList.jsx:26](../../ecommerce-admin/src/pages/dashboard/orders/OrderList.jsx#L26)

| Review field | Assessment |
|---|---|
| Evidence | Only cancelled, returned and timestamped deliveries block backward transitions. The customer cancellation path requires just Pending and does not test shippedAt or a shipment. |
| Root cause | The update validates status names without a transition graph. |
| Expected behavior | Shipped goods cannot be restored as ordinary pending cancellations. |
| Observed or predicted | Shipped → Pending preserves shippedAt and permits a customer cancellation that credits stock while goods are in transit. Repeating Shipped overwrites the timestamp. |
| Local check | Trace a mock shipped order through the status guard and pending cancellation check, then inspect the resulting stock event. |
| Business impact | Phantom sellable inventory, uncollected deliveries and inaccurate dates. |
| Security impact | A merchant operator can unintentionally reactivate a customer action after shipment. |
| Recommended change | Use explicit state transitions, conditional writes and immutable first-event timestamps. Check shipment evidence on cancellation. |
| Dependencies | CO-05, courier state and cancellation workflow |
| Regression coverage | Deny backwards transitions and in-flight cancellation. Verify repeated shipment and delivery are idempotent. |

<a id="co-11"></a>

#### CO-11 · Vendors have no mounted cancellation route for failed orders

**P1 · Confirmed · Fulfillment · Before launch · Phase 2 · 3 engineer-days**

**Source** [ecommerce-backend/backend/routes/adminRoutes.js:1025-1076](../../ecommerce-backend/backend/routes/adminRoutes.js#L1025-L1076) · [ecommerce-backend/backend/controllers/orderController.js:477-495](../../ecommerce-backend/backend/controllers/orderController.js#L477-L495) · [ecommerce-backend/backend/controllers/orderController.js:613-619](../../ecommerce-backend/backend/controllers/orderController.js#L613-L619) · [ecommerce-backend/backend/routes/storefrontRoutes.js:250-255](../../ecommerce-backend/backend/routes/storefrontRoutes.js#L250-L255) · [ecommerce-backend/backend/controllers/publicController.js:1125-1132](../../ecommerce-backend/backend/controllers/publicController.js#L1125-L1132)

| Review field | Assessment |
|---|---|
| Evidence | The status controller requires a dedicated cancel endpoint. cancelOrder is exported but unreferenced in routes. Only the customer tracking cancellation is mounted. |
| Root cause | The controller and published API lifecycle diverged. |
| Expected behavior | A vendor can safely cancel an eligible, unshipped failed order once. |
| Observed or predicted | A confirmed order that cannot ship has no ordinary vendor path to cancel and release deducted stock. |
| Local check | Compare the router mounts with the exported handler and the dashboard status options. Model a rejected address after confirmation. |
| Business impact | Stranded orders and reserved merchandise require manual data repair. |
| Security impact | Manual adjustments can separate stock records from order history. |
| Recommended change | Mount a guarded cancellation command using a single transaction, explicit refund handling and job cancellation. Expose authorized UI controls. |
| Dependencies | CO-10, inventory logs and payment settlement |
| Regression coverage | Check rejection after confirmation, non-owner denial, duplicate cancellations, failed refund, and in-flight shipment. |

<a id="co-13"></a>

#### CO-13 · Courier workers do not coordinate dispatch with cancellation

**P1 · Confirmed · Fulfillment · Before launch · Phase 2 · 3 engineer-days**

**Source** [ecommerce-backend/backend/controllers/courierController.js:231-247](../../ecommerce-backend/backend/controllers/courierController.js#L231-L247) · [ecommerce-backend/backend/controllers/orderController.js:72-81](../../ecommerce-backend/backend/controllers/orderController.js#L72-L81) · [ecommerce-backend/backend/services/courierJobService.js:8-40](../../ecommerce-backend/backend/services/courierJobService.js#L8-L40) · [ecommerce-backend/backend/services/courierJobService.js:56-57](../../ecommerce-backend/backend/services/courierJobService.js#L56-L57) · [ecommerce-backend/backend/services/pathaoSyncJobService.js:39-71](../../ecommerce-backend/backend/services/pathaoSyncJobService.js#L39-L71) · [ecommerce-backend/backend/services/pathaoSyncJobService.js:94-95](../../ecommerce-backend/backend/services/pathaoSyncJobService.js#L94-L95) · [ecommerce-backend/backend/controllers/publicController.js:1134-1181](../../ecommerce-backend/backend/controllers/publicController.js#L1134-L1181)

| Review field | Assessment |
|---|---|
| Evidence | Workers fetch by shop, ID and deletion only. The job may run after a cancellation. A worker with a stale Pending order can also save Confirmed after dispatch. |
| Root cause | The order status, queued intent and worker claim are independent writes. |
| Expected behavior | Dispatch and cancellation are mutually exclusive once the courier handoff starts. |
| Observed or predicted | A cancelled order can still generate a parcel. A stale confirmation can coexist with an earlier stock reversal. |
| Local check | Mock enqueue, commit cancellation before processing, then invoke a fake worker. Repeat with a worker paused between load and provider reply. |
| Business impact | Unwanted dispatch and stock discrepancies. |
| Security impact | Customer addresses may be sent to a provider after cancellation. |
| Recommended change | Claim the order with a conditional eligible-state update, lock cancellation through handoff, and reconcile ambiguous outcomes without stale saves. |
| Dependencies | CO-10, CO-11, job queue and both providers |
| Regression coverage | Interleave cancellation, delivery and queued/processing workers. Assert no handoff after cancellation and no status resurrection. |

<a id="co-14"></a>

#### CO-14 · Courier submission has no durable single-shipment guarantee

**P1 · High-confidence finding · Fulfillment · Before launch · Phase 2 · 4 engineer-days**

**Source** [ecommerce-backend/backend/controllers/orderController.js:153-170](../../ecommerce-backend/backend/controllers/orderController.js#L153-L170) · [ecommerce-backend/backend/controllers/courierController.js:340-363](../../ecommerce-backend/backend/controllers/courierController.js#L340-L363) · [ecommerce-backend/backend/services/jobQueueService.js:15-48](../../ecommerce-backend/backend/services/jobQueueService.js#L15-L48) · [ecommerce-backend/backend/services/jobQueueService.js:145-160](../../ecommerce-backend/backend/services/jobQueueService.js#L145-L160) · [ecommerce-backend/backend/services/pathaoSyncJobService.js:65-108](../../ecommerce-backend/backend/services/pathaoSyncJobService.js#L65-L108) · [ecommerce-backend/backend/services/courierJobService.js:35-68](../../ecommerce-backend/backend/services/courierJobService.js#L35-L68)

| Review field | Assessment |
|---|---|
| Evidence | Both initial enqueues omit idempotencyKey. They precede the order save. Provider calls precede recording tracking, and errors can requeue. |
| Root cause | A queue claim serializes one job, not all attempts for the same order. Remote confirmation is a separate operation. |
| Expected behavior | One active fulfillment intent per order, even across providers and lost replies. |
| Observed or predicted | Parallel submissions or an accepted parcel followed by a timeout can repeat creation. Provider-side deduplication by merchant reference is unverified. |
| Local check | Stub an accepted request with lost response and parallel initial enqueues. Count distinct intents and provider calls. |
| Business impact | Possible duplicate shipping charges and conflicting tracking IDs. |
| Security impact | No new access identified. Duplicate disclosure to courier systems is possible. |
| Recommended change | Persist one uniquely keyed shipment intent and outbox with the order. Resolve unknown attempts by provider reference before a new create. |
| Dependencies | CO-13, provider lookup and idempotency contracts |
| Regression coverage | Exercise duplicate clicks, competing providers, crash after acceptance and retry with amended recipient. |

### HTTP policy

<a id="ea-09"></a>

#### EA-09 · Development origins remain allowed with production credentials

**P1 · Confirmed · HTTP policy · Before launch · Phase 3 · 2 engineer-days**

**Source** [ecommerce-backend/backend/app.js:52-56](../../ecommerce-backend/backend/app.js#L52-L56) · [ecommerce-backend/backend/app.js:116-146](../../ecommerce-backend/backend/app.js#L116-L146) · [ecommerce-backend/backend/middlewares/csrf.js:76-99](../../ecommerce-backend/backend/middlewares/csrf.js#L76-L99)

| Review field | Assessment |
|---|---|
| Evidence | Origin acceptance includes local, private LAN and wildcard platform hosts without an environment guard. Credentials are enabled. |
| Root cause | A shared policy covers production and local development. |
| Expected behavior | Production trusts only reviewed application origins and the intended storefront boundary. |
| Observed or predicted | The configured production list cannot narrow the hardcoded patterns. |
| Local check | Review the origin predicate in production mode against the approved deployment hosts. |
| Business impact | Harder to guarantee isolation as new domains are provisioned. |
| Security impact | Trust is broader than the explicit allowlist. Cookie partition and browser policy affect practical impact. |
| Recommended change | Gate development origins by environment, distinguish admin and storefront origins and verify the edge origin contract. |
| Dependencies | Domain registry, CSRF, browser cookie matrix |
| Regression coverage | Table-test approved production origins, localhost and unknown tenants. Preserve required custom storefront behavior. |

### Identity and privacy

<a id="ea-01"></a>

#### EA-01 · Customer sessions include private merchant plan and usage details

**P1 · Confirmed · Identity and privacy · Before launch · Phase 1 · 3 engineer-days**

**Source** [ecommerce-backend/backend/controllers/authController.js:127-158](../../ecommerce-backend/backend/controllers/authController.js#L127-L158) · [ecommerce-backend/backend/controllers/authController.js:902-922](../../ecommerce-backend/backend/controllers/authController.js#L902-L922) · [ecommerce-backend/backend/controllers/authController.js:1113-1125](../../ecommerce-backend/backend/controllers/authController.js#L1113-L1125) · [ecommerce-backend/backend/services/billing/subscriptionUsageService.js:9-25](../../ecommerce-backend/backend/services/billing/subscriptionUsageService.js#L9-L25)

| Review field | Assessment |
|---|---|
| Evidence | Both session responses include planAccess with paymentReviewStatus, staff, products and AI counters. |
| Root cause | One session serializer serves shoppers and dashboard operators. |
| Expected behavior | Only authorized merchant roles receive business telemetry. |
| Observed or predicted | A customer membership receives the shop's payment review and resource usage fields. |
| Local check | Read the Customer branch through the common session payload. Compare output keys with a public profile fixture. |
| Business impact | Discloses operational information and adds counts to customer requests. |
| Security impact | Excessive property disclosure within a shop. No unrelated shop read demonstrated. |
| Recommended change | Separate allowlisted customer, staff and owner responses before computing usage. |
| Dependencies | Session contract and usage service |
| Regression coverage | Customer login and restore omit commercial fields. Authorized owner still receives them. |

<a id="ea-02"></a>

#### EA-02 · Password changes leave issued sessions valid

**P1 · Confirmed · Identity and privacy · Before launch · Phase 3 · 3 engineer-days**

**Source** [ecommerce-backend/backend/controllers/authController.js:71-82](../../ecommerce-backend/backend/controllers/authController.js#L71-L82) · [ecommerce-backend/backend/controllers/authController.js:1049-1057](../../ecommerce-backend/backend/controllers/authController.js#L1049-L1057) · [ecommerce-backend/backend/controllers/authController.js:1149-1161](../../ecommerce-backend/backend/controllers/authController.js#L1149-L1161) · [ecommerce-backend/backend/services/passwordResetService.js:561-571](../../ecommerce-backend/backend/services/passwordResetService.js#L561-L571) · [ecommerce-backend/backend/middlewares/auth.js:31-40](../../ecommerce-backend/backend/middlewares/auth.js#L31-L40)

| Review field | Assessment |
|---|---|
| Evidence | Seven-day tokens carry a User sessionVersion. Both password writers update only hashes. Logout clears one cookie. |
| Root cause | Credential and session lifetimes are independent. |
| Expected behavior | Password recovery invalidates prior sessions across memberships and provides a clear logout policy. |
| Observed or predicted | An earlier current-version session remains eligible after a password change or reset. |
| Local check | Compare the decoded version predicate with the update documents for a fixture with two memberships. |
| Business impact | Recovery cannot end all existing access. |
| Security impact | Old sessions retain privileges until revoked elsewhere or expired. |
| Recommended change | Atomically advance all linked versions, rotate the current session when appropriate and implement explicit device revocation. |
| Dependencies | Account credential transaction and both clients |
| Regression coverage | Existing sessions fail after reset across two shops. Password change returns one fresh session. Logout behavior matches policy. |

<a id="ea-03"></a>

#### EA-03 · Password reset consumption is separate from credential writes

**P1 · High-confidence finding · Identity and privacy · Before launch · Phase 3 · 3 engineer-days**

**Source** [ecommerce-backend/backend/services/passwordResetService.js:539-571](../../ecommerce-backend/backend/services/passwordResetService.js#L539-L571) · [ecommerce-backend/backend/controllers/authController.js:1052-1057](../../ecommerce-backend/backend/controllers/authController.js#L1052-L1057)

| Review field | Assessment |
|---|---|
| Evidence | A findOne check precedes hashing, Account.updateOne, User.updateMany and a final record.save. |
| Root cause | No conditional single-use claim or transaction spans the writes. |
| Expected behavior | Exactly one completion can commit and all credential records agree. |
| Observed or predicted | Overlapping valid completions can both pass the initial check. A late error can leave an active reset and changed account. |
| Local check | Walk two mocked completions to the read barrier, then inject a failure at each subsequent write. |
| Business impact | Ambiguous reset results and conflicting passwords. |
| Security impact | Recovery proof lifetime can outlast a successful credential write. |
| Recommended change | Claim unconsumed proof with expiry and hash predicates in the same transaction as writes and revocation. |
| Dependencies | EA-02 and replica set |
| Regression coverage | Two contenders produce one commit. A fault at each write leaves all original state. |

<a id="ea-04"></a>

#### EA-04 · Registration rolls back failed OTP counters

**P1 · Confirmed · Identity and privacy · Before launch · Phase 3 · 2 engineer-days**

**Source** [ecommerce-backend/backend/controllers/authController.js:399-425](../../ecommerce-backend/backend/controllers/authController.js#L399-L425) · [ecommerce-backend/backend/controllers/authController.js:603-612](../../ecommerce-backend/backend/controllers/authController.js#L603-L612) · [ecommerce-backend/backend/services/registrationOtpService.js:66-98](../../ecommerce-backend/backend/services/registrationOtpService.js#L66-L98) · [ecommerce-backend/backend/services/otpService.js:176-202](../../ecommerce-backend/backend/services/otpService.js#L176-L202)

| Review field | Assessment |
|---|---|
| Evidence | The verification failure increment uses the registration session. The enclosing transaction aborts on mismatch. |
| Root cause | Failure accounting shares the transaction used for successful enrollment. |
| Expected behavior | Each rejected verification persists one attempt while registration stays atomic. |
| Observed or predicted | The failed transaction discards the attempt increment. Separate HTTP limits still exist. |
| Local check | Trace a failed validation in the transaction log of a fake session and inspect abort behavior. |
| Business impact | OTP policy and fraud reporting diverge. |
| Security impact | Per-proof attempt enforcement is weakened. |
| Recommended change | Persist failure counters separately with an atomic bound, keeping success consumption atomic with registration. |
| Dependencies | OTP and registration services |
| Regression coverage | Rejected enrollment increments exactly once for SMS and email. Successful enrollment consumes once. |

<a id="ea-05"></a>

#### EA-05 · Staff provisioning couples owners to a global account password

**P1 · Confirmed · Identity and privacy · Before launch · Phase 1 · 5 engineer-days**

**Source** [ecommerce-backend/backend/controllers/userController.js:155-198](../../ecommerce-backend/backend/controllers/userController.js#L155-L198) · [ecommerce-backend/backend/controllers/authController.js:767-812](../../ecommerce-backend/backend/controllers/authController.js#L767-L812) · [ecommerce-backend/backend/models/Account.js:5-13](../../ecommerce-backend/backend/models/Account.js#L5-L13)

| Review field | Assessment |
|---|---|
| Evidence | Staff creation compares the supplied password against the global account hash or creates one from the owner's input. |
| Root cause | A merchant provisions identity credentials instead of granting membership by invitation. |
| Expected behavior | An owner can invite a colleague without setting or knowing their personal password. |
| Observed or predicted | Existing users are told to supply their account password to staff management. New credentials are owner-selected. |
| Local check | Compare staff creation with the control flow for opaque support invitations using fictional identities. |
| Business impact | Onboarding stalls or encourages credential sharing. |
| Security impact | A credential shared for one membership can be valid for other shops. No impersonation test performed. |
| Recommended change | Send a single-use shop and role bound invitation. Require recipient sign-in or verified activation before granting access. |
| Dependencies | Membership and mail delivery, plan capacity reservation |
| Regression coverage | Existing and new recipients join without credential disclosure. Duplicate and expired invitations fail closed. |

<a id="ea-20"></a>

#### EA-20 · Phone verification can leave three identity records inconsistent

**P1 · High-confidence finding · Identity and privacy · Before launch · Phase 3 · 3 engineer-days**

**Source** [ecommerce-backend/backend/controllers/vendorVerificationController.js:288-296](../../ecommerce-backend/backend/controllers/vendorVerificationController.js#L288-L296) · [ecommerce-backend/backend/controllers/vendorVerificationController.js:402-437](../../ecommerce-backend/backend/controllers/vendorVerificationController.js#L402-L437) · [ecommerce-backend/backend/models/Account.js:26-37](../../ecommerce-backend/backend/models/Account.js#L26-L37)

| Review field | Assessment |
|---|---|
| Evidence | The send path checks other verified accounts. Confirmation consumes proof then saves Account, User and Shop separately. The account phone is not unique. |
| Root cause | Proof completion lacks an atomic commit and uniqueness constraint. |
| Expected behavior | A verified contact is unique under the stated rule and all identity projections agree. |
| Observed or predicted | Two pending verifications or failure after one save can leave duplicates or partial verification. |
| Local check | Use mocked pending verifications and interrupt the second save. Check proof and identity states. |
| Business impact | Manual repair and unreliable vendor status. |
| Security impact | Integrity of the verification badge and recovery contact. |
| Recommended change | Recheck eligibility on confirmation, index normalized verified phones under a reviewed uniqueness policy and transact proof and profile changes. |
| Dependencies | EA-13, identity migration and OTP proof |
| Regression coverage | Concurrent verified claims have one winner. Failed confirmation remains recoverable and records agree. |

<a id="ea-25"></a>

#### EA-25 · Legacy session format has incomplete revocation coverage

**P1 · Requires runtime verification · Identity and privacy · Before launch · Phase 3 · 2 engineer-days**

**Source** [ecommerce-backend/backend/middlewares/auth.js:91-127](../../ecommerce-backend/backend/middlewares/auth.js#L91-L127) · [ecommerce-backend/backend/controllers/authController.js:71-82](../../ecommerce-backend/backend/controllers/authController.js#L71-L82) · [ecommerce-backend/backend/middlewares/platformAuthorization.js:11-33](../../ecommerce-backend/backend/middlewares/platformAuthorization.js#L11-L33)

| Review field | Assessment |
|---|---|
| Evidence | The compatibility path rechecks active state and sessionVersion for vendor roles only. Current signing always includes accountId. |
| Root cause | Old-format principals follow a different lifecycle policy. |
| Expected behavior | All accepted session formats satisfy current revocation requirements. |
| Observed or predicted | If still-valid legacy sessions exist, other roles lack equivalent refresh checks. No current issuer of this older format was found. |
| Local check | Compare role branches against the current issuer and review migration expiry records offline. |
| Business impact | Uncertain deprovisioning guarantees during upgrades. |
| Security impact | Conditional stale authorization. No accepted invalid session demonstrated. |
| Recommended change | Retire the compatibility path after an explicit cutoff or rehydrate every principal using the same policy. |
| Dependencies | Deployment token rollover and membership migration |
| Regression coverage | Retired formats fail for each role and current sessions validate after migration. |

### Inventory

<a id="co-12"></a>

#### CO-12 · Deleting a product can block cancellation of a pending order

**P1 · Confirmed · Inventory · Before launch · Phase 2 · 2 engineer-days**

**Source** [ecommerce-backend/backend/controllers/productController.js:1076-1090](../../ecommerce-backend/backend/controllers/productController.js#L1076-L1090) · [ecommerce-backend/backend/controllers/publicController.js:194-218](../../ecommerce-backend/backend/controllers/publicController.js#L194-L218) · [ecommerce-backend/backend/controllers/publicController.js:1174-1182](../../ecommerce-backend/backend/controllers/publicController.js#L1174-L1182) · [ecommerce-backend/backend/controllers/publicController.js:1224-1229](../../ecommerce-backend/backend/controllers/publicController.js#L1224-L1229)

| Review field | Assessment |
|---|---|
| Evidence | Soft delete does not inspect live orders. Customer cancellation selects only nondeleted products and throws when a line is missing. |
| Root cause | Stock reversal depends on a sellable catalog record. |
| Expected behavior | A catalog removal must preserve reversibility of already placed orders. |
| Observed or predicted | Deleting one ordered product causes restoration of the complete order to abort. |
| Local check | Trace a pending, two-line order where one product was soft deleted before cancellation. |
| Business impact | Customer cancellation fails and other lines remain deducted. |
| Security impact | No added access identified. Order integrity is affected. |
| Recommended change | Block deletion until open obligations clear or credit an auditable, non-sellable inventory bucket for removed variants. |
| Dependencies | CO-11, deletion policy and stock history |
| Regression coverage | Verify transactions with deleted and archived products, one missing line, rollback and one successful reversal. |

<a id="co-44"></a>

#### CO-44 · Transaction conflicts are reported as exhausted stock

**P1 · Confirmed · Inventory · Before launch · Phase 2 · 2 engineer-days**

**Source** [ecommerce-backend/backend/services/inventoryStockService.js:12-20](../../ecommerce-backend/backend/services/inventoryStockService.js#L12-L20) · [ecommerce-backend/backend/services/inventoryStockService.js:75-100](../../ecommerce-backend/backend/services/inventoryStockService.js#L75-L100) · [ecommerce-backend/backend/services/inventoryStockService.js:108-113](../../ecommerce-backend/backend/services/inventoryStockService.js#L108-L113) · [ecommerce-backend/backend/controllers/orderController.js:244-247](../../ecommerce-backend/backend/controllers/orderController.js#L244-L247) · [ecommerce-backend/backend/controllers/orderController.js:459-466](../../ecommerce-backend/backend/controllers/orderController.js#L459-L466) · [ecommerce-backend/backend/controllers/publicController.js:724-735](../../ecommerce-backend/backend/controllers/publicController.js#L724-L735)

| Review field | Assessment |
|---|---|
| Evidence | The stock service translates write conflicts and transient transaction errors to OUT_OF_STOCK. Both checkouts manually start transactions and abort on errors. |
| Root cause | An optimistic concurrency failure is taken as proof that the stock predicate is false. |
| Expected behavior | Retry safe transient transactions or signal a retryable conflict, and only report stock loss after a fresh check. |
| Observed or predicted | Two buyers targeting a well-stocked product can see an insufficient-stock response during contention. The conditional decrement still protects against negative inventory. |
| Local check | Mock a transient write conflict with stock 100 and quantity one. Contrast with a genuine zero-match result. |
| Business impact | False stockouts, lost sales and poor behavior during bursts. |
| Security impact | No authorization issue or proven oversell. Availability is affected. |
| Recommended change | Use bounded transaction retries with consistent idempotency and map exhausting retries to a retriable response. Recheck stock independently. |
| Dependencies | CO-04, CO-39 and replica-set transactions |
| Regression coverage | Test concurrent demand below available stock and at the last unit, unrelated variant writes, retry exhaustion and one log per order. |

<a id="ea-16"></a>

#### EA-16 · Stock mutation lacks the subscription check during billing recovery

**P1 · Confirmed · Inventory · Before launch · Phase 1 · 4 engineer-days**

**Source** [ecommerce-backend/backend/middlewares/auth.js:61-68](../../ecommerce-backend/backend/middlewares/auth.js#L61-L68) · [ecommerce-backend/backend/routes/inventory.js:22-29](../../ecommerce-backend/backend/routes/inventory.js#L22-L29) · [ecommerce-backend/backend/middlewares/vendorVerificationGuard.js:16-28](../../ecommerce-backend/backend/middlewares/vendorVerificationGuard.js#L16-L28) · [ecommerce-backend/backend/controllers/inventory.js:15-52](../../ecommerce-backend/backend/controllers/inventory.js#L15-L52) · [docs/subscription-architecture.md:67-73](../../docs/subscription-architecture.md#L67-L73)

| Review field | Assessment |
|---|---|
| Evidence | Authentication intentionally permits recovery. The inventory write checks verification and staff permission only, then commits stock. |
| Root cause | Recovery access and operational access share the same principal without a mandatory write policy. |
| Expected behavior | A suspended subscription may use only approved recovery functions. |
| Observed or predicted | A billing-suspended merchant that passes verification can reach the stock write within its own shop. |
| Local check | Compare the recovery case against the stock middleware chain and the documented operational rule. |
| Business impact | Inconsistent suspension behavior and disputed service entitlements. |
| Security impact | Authorization gap within the tenant. No foreign stock access inferred. |
| Recommended change | Enforce the operational check centrally and explicitly allow recovery features. Audit each mutation against the resulting policy. |
| Dependencies | Billing resolver and inventory authorization |
| Regression coverage | Test active, grace, expired, verification suspended and billing recovery with owners and staff. Denial leaves no mutation. |

### Logging

<a id="ea-08"></a>

#### EA-08 · Request logs preserve invitation and confirmation URLs

**P1 · Confirmed · Logging · Before launch · Phase 1 · 2 engineer-days**

**Source** [ecommerce-backend/backend/middlewares/requestContext.js:10-25](../../ecommerce-backend/backend/middlewares/requestContext.js#L10-L25) · [ecommerce-backend/backend/middlewares/error.js:7-17](../../ecommerce-backend/backend/middlewares/error.js#L7-L17) · [ecommerce-backend/backend/services/logger.js:18-33](../../ecommerce-backend/backend/services/logger.js#L18-L33) · [ecommerce-backend/backend/routes/authRoutes.js:87-106](../../ecommerce-backend/backend/routes/authRoutes.js#L87-L106) · [ecommerce-backend/backend/routes/marketingRoutes.js:8-23](../../ecommerce-backend/backend/routes/marketingRoutes.js#L8-L23)

| Review field | Assessment |
|---|---|
| Evidence | Request and error middleware record originalUrl under path. Key-based redaction leaves ordinary path strings intact. |
| Root cause | Logging occurs without URL normalization. |
| Expected behavior | Only route templates and approved dimensions enter logs. |
| Observed or predicted | Dynamic token path segments and query data can reach normal request logs. |
| Local check | Pass a placeholder string through the logger redaction function as a path and compare output to policy. |
| Business impact | Increases incident-response and log-retention obligations. |
| Security impact | Access to retained logs can expose bearer links. Actual log destinations unknown. |
| Recommended change | Log route templates, drop raw query and path parameters and restrict existing log access. Review historical retention. |
| Dependencies | Request context, log sinks, invitation flows |
| Regression coverage | Snapshot success, failure and unmatched-route logs with synthetic canaries. No token or PII remains. |

### Merchant orders

<a id="fe-12"></a>

#### FE-12 · Failed status changes can leave an optimistic terminal order in the list

**P1 · Confirmed · Merchant orders · Before launch · Phase 4 · 2 engineer-days**

**Source** [ecommerce-admin/src/pages/dashboard/orders/OrderList.jsx:46-76](../../ecommerce-admin/src/pages/dashboard/orders/OrderList.jsx#L46-L76) · [ecommerce-admin/src/pages/dashboard/orders/OrderList.jsx:119-148](../../ecommerce-admin/src/pages/dashboard/orders/OrderList.jsx#L119-L148) · [ecommerce-admin/src/pages/dashboard/orders/OrderList.jsx:360-371](../../ecommerce-admin/src/pages/dashboard/orders/OrderList.jsx#L360-L371)

| Review field | Assessment |
|---|---|
| Evidence | setOrders changes the row before PATCH. The catch starts fetchOrders without rolling back. The fetch error path only raises a toast. Delivered rows disable the status selector. |
| Root cause | Rollback depends on a second request succeeding, and one shared busy ID represents all rows. |
| Expected behavior | On verified rejection, restore the original row. On uncertain outcomes, mark it unconfirmed until reconciled. |
| Observed or predicted | A rejected status change followed by a failed refresh leaves the optimistic value visible, potentially as a disabled Delivered row. |
| Local check | Mock an existing Shipped order, reject its Delivered update and also reject the list refresh. Inspect the displayed status after both settle. |
| Business impact | Staff can act on incorrect fulfillment information during an outage. There is no evidence the failed action changed persisted status. |
| Security impact | No direct security impact established by this UX review. |
| Recommended change | Track pending operations per order and preserve the previous row. Mark ambiguous results and retry a targeted read before further action. |
| Dependencies | Merchant list, status API and request cancellation |
| Regression coverage | Verify definite rejection, unknown response, failed reconciliation, two simultaneous row edits and outstanding search changes. |

### Notifications

<a id="co-41"></a>

#### CO-41 · New-order vendor notices can be lost between commit and enqueue

**P1 · High-confidence finding · Notifications · Before launch · Phase 2 · 2 engineer-days**

**Source** [ecommerce-backend/backend/controllers/orderController.js:431-440](../../ecommerce-backend/backend/controllers/orderController.js#L431-L440) · [ecommerce-backend/backend/controllers/publicController.js:695-704](../../ecommerce-backend/backend/controllers/publicController.js#L695-L704) · [ecommerce-backend/backend/services/shopEventNotificationService.js:17-25](../../ecommerce-backend/backend/services/shopEventNotificationService.js#L17-L25) · [ecommerce-backend/backend/services/shopEventNotificationService.js:109-130](../../ecommerce-backend/backend/services/shopEventNotificationService.js#L109-L130) · [ecommerce-backend/backend/services/orders/orderEmailService.js:102-112](../../ecommerce-backend/backend/services/orders/orderEmailService.js#L102-L112)

| Review field | Assessment |
|---|---|
| Evidence | The receipt job uses the checkout transaction. The vendor job is submitted later through setImmediate, after cache and alert work. |
| Root cause | Merchant order notification depends on process survival after commit. |
| Expected behavior | Once an order exists, there is a durable merchant notification intent with replay protection. |
| Observed or predicted | A process interruption before the scheduled callback leaves a valid order with no vendor job. The inline fallback handles enqueue exceptions only. |
| Local check | Model a process stop immediately after commit and check which job records would exist after restart. |
| Business impact | Delayed fulfillment even though the customer may receive a receipt. |
| Security impact | No new access identified. Notification reliability is affected. |
| Recommended change | Persist a minimal tenant-scoped vendor event with the order and deliver via an idempotent worker. |
| Dependencies | Queue, order receipt and entitlement behavior |
| Regression coverage | Simulate crash after commit, rollback, duplicate claim and delayed vendor mail delivery. |

### Operations

<a id="ea-15"></a>

#### EA-15 · Health returns success even with the database disconnected

**P1 · Confirmed · Operations · Before launch · Phase 7 · 2 engineer-days**

**Source** [ecommerce-backend/backend/app.js:147-157](../../ecommerce-backend/backend/app.js#L147-L157) · [ecommerce-backend/backend/railway.json:7-10](../../ecommerce-backend/backend/railway.json#L7-L10) · [ecommerce-backend/backend/config/db.js:1-5](../../ecommerce-backend/backend/config/db.js#L1-L5)

| Review field | Assessment |
|---|---|
| Evidence | The health handler always sets status 200, including for disconnected. Buffering is disabled. |
| Root cause | Liveness is used as deployment readiness. |
| Expected behavior | Only ready instances accept traffic and probe access is stable. |
| Observed or predicted | An outage after startup can leave probes green. Probes share the general limiter. |
| Local check | Read the response branch for readyState 0 versus 1 without starting a database. |
| Business impact | Checkout can fail while routing still considers the service healthy. |
| Security impact | Operational availability risk across all shops. |
| Recommended change | Separate live and ready checks, fail readiness on lost dependencies and drain on shutdown. Add worker health and heartbeat monitoring. |
| Dependencies | Service health settings and worker supervisor |
| Regression coverage | Simulate loss, recovery and termination with probe assertions and no customer traffic routed to an unready process. |

### Plan enforcement

<a id="co-19"></a>

#### CO-19 · Inventory routes omit the paid analytics feature checks

**P1 · Confirmed · Plan enforcement · Before launch · Phase 3 · 1 engineer-day**

**Source** [ecommerce-backend/backend/config/subscriptionPlans.js:59-70](../../ecommerce-backend/backend/config/subscriptionPlans.js#L59-L70) · [ecommerce-backend/backend/routes/inventory.js:22-35](../../ecommerce-backend/backend/routes/inventory.js#L22-L35) · [ecommerce-backend/backend/routes/analyticsRoutes.js:10-16](../../ecommerce-backend/backend/routes/analyticsRoutes.js#L10-L16) · [ecommerce-backend/backend/routes/adminRoutes.js:1164-1170](../../ecommerce-backend/backend/routes/adminRoutes.js#L1164-L1170) · [ecommerce-backend/backend/middlewares/permission.js:8-16](../../ecommerce-backend/backend/middlewares/permission.js#L8-L16)

| Review field | Assessment |
|---|---|
| Evidence | Beginner disables analytics and dashboardTopProducts. Inventory revenue handlers only check analytics permission. Top products checks inventoryRead. Vendor admins pass permission checks. |
| Root cause | Role permissions and plan entitlements are enforced independently on equivalent data. |
| Expected behavior | Plan-restricted reports require both feature availability and staff authorization on all routes. |
| Observed or predicted | A lower-tier owner can receive monthly revenue and profit through the inventory router even though the advanced analytics route checks the plan. |
| Local check | Compare the middleware chains and expected responses for synthetic Beginner and Starter owners. |
| Business impact | Lost plan differentiation and potential revenue leakage. |
| Security impact | Same-shop subscription authorization is inconsistent. |
| Recommended change | Enforce centralized report capabilities or retire duplicate inventory routes. Distinguish basic inventory ranking from paid dashboard metrics. |
| Dependencies | CO-18 and plan feature registry |
| Regression coverage | Test owners and staff at each plan, after downgrade and on suspended accounts. |

### Plan quotas

<a id="pl-08"></a>

#### PL-08 · Bulk catalog restores ignore the active product cap

**P1 · Confirmed · Plan quotas · Before launch · Phase 2 · 3 engineer-days**

**Source** [ecommerce-backend/backend/config/subscriptionPlans.js:143-159](../../ecommerce-backend/backend/config/subscriptionPlans.js#L143-L159) · [ecommerce-backend/backend/routes/adminRoutes.js:921-922](../../ecommerce-backend/backend/routes/adminRoutes.js#L921-L922) · [ecommerce-backend/backend/routes/adminRoutes.js:935-962](../../ecommerce-backend/backend/routes/adminRoutes.js#L935-L962) · [ecommerce-backend/backend/controllers/productController.js:890-908](../../ecommerce-backend/backend/controllers/productController.js#L890-L908) · [ecommerce-backend/backend/controllers/productController.js:1233-1248](../../ecommerce-backend/backend/controllers/productController.js#L1233-L1248) · [ecommerce-backend/backend/controllers/productController.js:1305-1313](../../ecommerce-backend/backend/controllers/productController.js#L1305-L1313) · [ecommerce-backend/backend/controllers/productController.js:1367-1393](../../ecommerce-backend/backend/controllers/productController.js#L1367-L1393) · [ecommerce-backend/backend/services/products/bulkProductUpdates.js:44](../../ecommerce-backend/backend/services/products/bulkProductUpdates.js#L44) · [ecommerce-backend/backend/services/products/catalogImport.js:17-21](../../ecommerce-backend/backend/services/products/catalogImport.js#L17-L21)

| Review field | Assessment |
|---|---|
| Evidence | Growth enables bulk tools with a cap of 500. Single restores reserve capacity. Bulk edits, import updates and undo write status without a matching reservation. |
| Root cause | Quota accounting is attached to selected entry points instead of active-count changes. |
| Expected behavior | Every increase in non-archived, non-deleted products must fit the same shop limit. |
| Observed or predicted | An archived listing can return to active count while capacity is already exhausted. |
| Local check | Trace a full synthetic Growth catalog and one archived listing through single restore, bulk status update, CSV update and undo. |
| Business impact | Subscription tiers become inconsistent and downgrade retention is undermined. |
| Security impact | Paid resource controls diverge within the same shop. |
| Recommended change | Compute a transactionally protected net count change and use one capacity service for individual and batch writes. |
| Dependencies | Catalog operations, plan counters and undo snapshots |
| Regression coverage | At cap and one below cap, test restore, mixed archive and restore, undo after a new creation, import retry and concurrent updates. |

<a id="pl-09"></a>

#### PL-09 · Quota reservations can end before their database write

**P1 · High-confidence finding · Plan quotas · Before launch · Phase 2 · 3 engineer-days**

**Source** [ecommerce-backend/backend/middlewares/billingGate.js:103-130](../../ecommerce-backend/backend/middlewares/billingGate.js#L103-L130) · [ecommerce-backend/backend/middlewares/billingGate.js:177-182](../../ecommerce-backend/backend/middlewares/billingGate.js#L177-L182) · [ecommerce-backend/backend/services/billing/planQuotaReservationService.js:4-18](../../ecommerce-backend/backend/services/billing/planQuotaReservationService.js#L4-L18) · [ecommerce-backend/backend/services/billing/planQuotaReservationService.js:26-45](../../ecommerce-backend/backend/services/billing/planQuotaReservationService.js#L26-L45) · [ecommerce-backend/backend/controllers/productController.js:669-714](../../ecommerce-backend/backend/controllers/productController.js#L669-L714)

| Review field | Assessment |
|---|---|
| Evidence | Committed and reserved counts are read separately. Both response close and finish release the slot. Creation commits independently of that listener. |
| Root cause | Reservation lifetime follows the connection and a five-minute TTL instead of the write outcome. |
| Expected behavior | A pending mutation holds capacity through commit or rollback, including when a client disconnects. |
| Observed or predicted | A close before the first commit can free the final slot while work continues. Another writer can also observe old committed usage and new reservation counts across a commit. |
| Local check | Sketch two writes competing for the last slot with the first response closed after its handler starts and before commit. Check the slot and product writes. |
| Business impact | Occasional over-allocation or spurious limit errors under contention. |
| Security impact | Per-tenant capacity integrity risk. |
| Recommended change | Use a shop resource counter with a conditional update in the same transaction, plus authoritative reconciliation. Treat the HTTP close only as an abort request. |
| Dependencies | Catalog, staff and media writes, transactional quota counters |
| Regression coverage | Exercise disconnect, slow upload, lost commit acknowledgement, concurrent final slot and failed transaction with a fresh retry. |

<a id="pl-17"></a>

#### PL-17 · Pausing scheduled products can undo plan archival

**P1 · Confirmed · Plan quotas · Before launch · Phase 2 · 2 engineer-days**

**Source** [ecommerce-backend/backend/services/billing/subscriptionReconciliationService.js:112-121](../../ecommerce-backend/backend/services/billing/subscriptionReconciliationService.js#L112-L121) · [ecommerce-backend/backend/services/billing/subscriptionReconciliationService.js:163-185](../../ecommerce-backend/backend/services/billing/subscriptionReconciliationService.js#L163-L185) · [ecommerce-backend/backend/services/billing/subscriptionReconciliationService.js:297-323](../../ecommerce-backend/backend/services/billing/subscriptionReconciliationService.js#L297-L323) · [ecommerce-backend/backend/services/billing/subscriptionUsageService.js:9-15](../../ecommerce-backend/backend/services/billing/subscriptionUsageService.js#L9-L15)

| Review field | Assessment |
|---|---|
| Evidence | Reconciliation archives excess products without changing publicationStatus. The next pause pass changes every scheduled product to Draft, including newly archived ones. Usage counts every non-Archived product. |
| Root cause | Publication state and plan archival are applied as incompatible sequential rewrites. |
| Expected behavior | An excluded listing remains archived when its scheduled publication is paused. |
| Observed or predicted | An excess scheduled listing becomes a counted Draft with an active planArchive marker. It remains inactive, but the downgraded shop can exceed quota. |
| Local check | Compare a shop retaining 100 listings and excluding one scheduled product when moving to a tier without scheduling. Follow status through both passes. |
| Business impact | Merchants may be blocked from creating products despite selecting a compliant catalog. |
| Security impact | Resource policy inconsistency without confirmed public exposure. |
| Recommended change | Calculate a single final state for each product, keep archive precedence and retain schedule metadata separately. |
| Dependencies | Catalog reconciliation, scheduled publishing and usage counting |
| Regression coverage | Check over-cap scheduled items, retained scheduled items, repeated runs and restoration on upgrade. |

### Plans

<a id="pl-06"></a>

#### PL-06 · Inactive plans are still advertised and quoted at fallback prices

**P1 · Confirmed · Plans · Before launch · Phase 2 · 2 engineer-days**

**Source** [ecommerce-backend/backend/controllers/superAdminController.js:1025-1028](../../ecommerce-backend/backend/controllers/superAdminController.js#L1025-L1028) · [ecommerce-backend/backend/services/billing/billingPlanService.js:82-101](../../ecommerce-backend/backend/services/billing/billingPlanService.js#L82-L101) · [ecommerce-backend/backend/controllers/publicPlanController.js:78-87](../../ecommerce-backend/backend/controllers/publicPlanController.js#L78-L87) · [ecommerce-backend/backend/controllers/billingController.js:701-706](../../ecommerce-backend/backend/controllers/billingController.js#L701-L706) · [ecommerce-backend/backend/controllers/billingController.js:726-735](../../ecommerce-backend/backend/controllers/billingController.js#L726-L735)

| Review field | Assessment |
|---|---|
| Evidence | The active-only lookup passes null to mergePlan, which returns canonical defaults. Public pricing builds all four plans. Invoice creation uses a fallback name and nullable plan ID. |
| Root cause | An intentionally disabled plan is treated like an unseeded plan. |
| Expected behavior | Exclude retired tiers from sales, maintain a separate, explicit grandfathering policy and reject invalid new selections. |
| Observed or predicted | A deactivated tier with customized pricing is advertised again at its default price and can produce a new quote. |
| Local check | Compare the active-only lookup with the fallback when a stored plan exists with isActive false. |
| Business impact | Unexpected prices and entitlement differences can create disputes. |
| Security impact | Administrative retirement does not reliably remove a paid offering. |
| Recommended change | Separate lookup for new sale from legacy entitlement resolution and require an active plan revision on new invoices. |
| Dependencies | Public pricing, vendor quotes, active subscriptions |
| Regression coverage | Exercise missing, disabled, renamed, inactive with a price override, and old paid invoices. |

### Platform authorization

<a id="pl-11"></a>

#### PL-11 · Shop summaries bundle billing, risk and audit details for support readers

**P1 · High-confidence finding · Platform authorization · Before launch · Phase 1 · 2 engineer-days**

**Source** [ecommerce-backend/backend/config/platformPermissions.js:136-156](../../ecommerce-backend/backend/config/platformPermissions.js#L136-L156) · [ecommerce-backend/backend/routes/superAdminRoutes.js:85-86](../../ecommerce-backend/backend/routes/superAdminRoutes.js#L85-L86) · [ecommerce-backend/backend/routes/superAdminRoutes.js:108-112](../../ecommerce-backend/backend/routes/superAdminRoutes.js#L108-L112) · [ecommerce-backend/backend/controllers/superAdminController.js:535-550](../../ecommerce-backend/backend/controllers/superAdminController.js#L535-L550) · [ecommerce-backend/backend/controllers/superAdminController.js:579-596](../../ecommerce-backend/backend/controllers/superAdminController.js#L579-L596) · [ecommerce-backend/backend/services/superAdmin/superAdminSerializers.js:209-229](../../ecommerce-backend/backend/services/superAdmin/superAdminSerializers.js#L209-L229) · [ecommerce-backend/backend/services/superAdmin/superAdminSerializers.js:420-440](../../ecommerce-backend/backend/services/superAdmin/superAdminSerializers.js#L420-L440)

| Review field | Assessment |
|---|---|
| Evidence | Shop read access includes latest payment, abuse notes and recent audit entries. Serializers retain transaction references, admin notes and actor emails. Support roles lack several corresponding detailed read grants. |
| Root cause | The combined response applies a single permission to multiple sensitive sections. |
| Expected behavior | Return field groups only under the matching permission or a documented support exception. |
| Observed or predicted | The code returns privileged detail to roles granted shop summaries. NID and phone masking and omission of proof images narrow exposure. Field-level support policy still needs confirmation. |
| Local check | Review synthetic response keys for a support role versus a billing reviewer and risk reviewer. Compare projected fields against the approved role matrix. |
| Business impact | Sensitive merchant and staff information is unnecessarily distributed. |
| Security impact | Least-privilege concern inside platform administration. Shop read access is deliberate, and field authorization intent needs confirmation. |
| Recommended change | Define per-section projections and gate both reads and serialization. Prefer case-scoped support summaries. |
| Dependencies | Platform policy, shop serializers, role-specific support UI |
| Regression coverage | Assert field absence for every restricted role, with mock internal notes and payment references. Preserve approved support fields. |

<a id="pl-12"></a>

#### PL-12 · Billing actions can clear an unrelated shop suspension

**P1 · Confirmed · Platform authorization · Before launch · Phase 1 · 3 engineer-days**

**Source** [ecommerce-backend/backend/services/billing/subscriptionService.js:26-29](../../ecommerce-backend/backend/services/billing/subscriptionService.js#L26-L29) · [ecommerce-backend/backend/services/billing/subscriptionService.js:376-382](../../ecommerce-backend/backend/services/billing/subscriptionService.js#L376-L382) · [ecommerce-backend/backend/services/billing/superAdminSubscriptionTransitionService.js:138-151](../../ecommerce-backend/backend/services/billing/superAdminSubscriptionTransitionService.js#L138-L151) · [ecommerce-backend/backend/services/billing/superAdminSubscriptionTransitionService.js:163-175](../../ecommerce-backend/backend/services/billing/superAdminSubscriptionTransitionService.js#L163-L175) · [ecommerce-backend/backend/controllers/superAdminController.js:653-678](../../ecommerce-backend/backend/controllers/superAdminController.js#L653-L678)

| Review field | Assessment |
|---|---|
| Evidence | Billing suspension is inferred from words in free text. Extension sets shop approval and clears suspension unless verification-specific, regardless of an independent shop restriction. |
| Root cause | One mutable reason represents independent billing, verification and platform decisions. |
| Expected behavior | An extension should affect the billing term only and preserve unrelated holds. |
| Observed or predicted | An active subscription on a shop suspended separately by operations can be extended and its shop reapproved. Payment activation can also misclassify a free-text hold. |
| Local check | Trace an active paid subscription with an independently suspended shop through the extension branch. Compare the conditions for keeping each hold. |
| Business impact | Risk or operations interventions may be unintentionally undone. |
| Security impact | An authorized billing action can weaken independent shop controls. |
| Recommended change | Use structured, independently owned holds. Derive availability from all active restrictions and clear only the hold owned by the action. |
| Dependencies | Shop status schema, policy migration and admin recovery screens |
| Regression coverage | Cover simultaneous billing and manual holds, verification holds, reason text changes, renewal and extension. |

### Platform operations

<a id="pl-16"></a>

#### PL-16 · Plan updates run an unbounded tenant migration in the HTTP request

**P1 · Confirmed · Platform operations · Before launch · Phase 5 · 5 engineer-days**

**Source** [ecommerce-backend/backend/controllers/superAdminController.js:1046-1099](../../ecommerce-backend/backend/controllers/superAdminController.js#L1046-L1099) · [ecommerce-backend/backend/controllers/superAdminController.js:1100-1126](../../ecommerce-backend/backend/controllers/superAdminController.js#L1100-L1126) · [ecommerce-backend/backend/services/events/domainEventBus.js:27-46](../../ecommerce-backend/backend/services/events/domainEventBus.js#L27-L46) · [ecommerce-backend/backend/services/billing/subscriptionEventHandlers.js:110-127](../../ecommerce-backend/backend/services/billing/subscriptionEventHandlers.js#L110-L127) · [ecommerce-backend/backend/services/billing/subscriptionReconciliationService.js:87-102](../../ecommerce-backend/backend/services/billing/subscriptionReconciliationService.js#L87-L102) · [ecommerce-backend/backend/services/billing/subscriptionReconciliationService.js:145-153](../../ecommerce-backend/backend/services/billing/subscriptionReconciliationService.js#L145-L153)

| Review field | Assessment |
|---|---|
| Evidence | The plan commits first. All affected subscriptions are loaded and processed serially. Each reconciliation reads the catalog and constructs one update per product. A caught failure can return status failed inside results while the controller counts only thrown errors. |
| Root cause | Post-commit tenant migration runs synchronously through in-process listeners without a durable batch cursor. |
| Expected behavior | Make plan edits bounded, restartable and observable with accurate progress and failure counts. |
| Observed or predicted | Request time and memory scale with tenants and catalogs. A process stop leaves unvisited shops unscheduled. Returned processed counts can include failed work. |
| Local check | Follow a plan save affecting two shops. Have the first fake reconciliation return a failed status and interrupt before the second listener. Check counters and durable pending work. |
| Business impact | Incorrect plan rollout status, long administrative requests and inconsistent entitlements. |
| Security impact | Time to apply restrictive changes is unbounded. |
| Recommended change | Transactionally persist a plan revision and rollout intent. Page through tenants, skip irrelevant changes, compare desired state and report durable progress. |
| Dependencies | Durable job runner, plan revisions, bounded bulk writes |
| Regression coverage | Fault-inject during enumeration and listener execution. Verify complete coverage, actual failure counts and bounded latency under representative catalog size. |

### Pricing

<a id="co-20"></a>

#### CO-20 · Two-decimal catalog prices are rounded to whole taka per unit

**P1 · Confirmed · Pricing · Before launch · Phase 2 · 4 engineer-days**

**Source** [ecommerce-backend/backend/services/products/bulkProductUpdates.js:40-41](../../ecommerce-backend/backend/services/products/bulkProductUpdates.js#L40-L41) · [ecommerce-backend/backend/services/orders/orderPricingService.js:6-16](../../ecommerce-backend/backend/services/orders/orderPricingService.js#L6-L16) · [ecommerce-backend/backend/controllers/publicController.js:504-524](../../ecommerce-backend/backend/controllers/publicController.js#L504-L524) · [ecommerce-backend/backend/services/sales/scheduledSaleService.js:297-311](../../ecommerce-backend/backend/services/sales/scheduledSaleService.js#L297-L311) · [ecommerce-backend/backend/services/orders/reportingMetrics.js:1-5](../../ecommerce-backend/backend/services/orders/reportingMetrics.js#L1-L5) · [packages/storefront-renderer/normalizeProduct.js:157-166](../../packages/storefront-renderer/normalizeProduct.js#L157-L166)

| Review field | Assessment |
|---|---|
| Evidence | Price changes preserve two decimals but checkout, display and scheduled discounts use Math.round in major units. Reporting converts to paisa later. |
| Root cause | Money precision is inconsistent between price entry, quoting and settlement. |
| Expected behavior | Enforce one currency precision at entry and use exact minor units through reports. |
| Observed or predicted | A stored 10.49 BDT unit at zero discount is sold at 10.00, losing 49 BDT across 100 units. The renderer also rounds. A whole-taka commercial policy was not supplied. |
| Local check | Trace 10.49 and 10.50 BDT unit fixtures from catalog to order line, total, receipt, delivery fact and refund. |
| Business impact | Unexpected margin changes or overcharges compared with entered price. |
| Security impact | No additional access. Monetary precision and customer trust are affected. |
| Recommended change | Use integer paisa and documented rounding. If prices must be whole taka, reject fractions consistently at entry. |
| Dependencies | Money policy, sale engine, receipt and reporting contracts |
| Regression coverage | Cover 0.49, 0.50, 10.49 × 100, fractional coupon, multi-line allocation, shipping and partial refunds. |

<a id="co-21"></a>

#### CO-21 · Checkout can commit a price the buyer never reviewed

**P1 · Confirmed · Pricing · Before launch · Phase 2 · 4 engineer-days**

**Source** [ecommerce-backend/backend/services/checkout/checkoutOtpService.js:20-40](../../ecommerce-backend/backend/services/checkout/checkoutOtpService.js#L20-L40) · [ecommerce-backend/backend/controllers/orderController.js:332-387](../../ecommerce-backend/backend/controllers/orderController.js#L332-L387) · [ecommerce-backend/backend/controllers/publicController.js:512-528](../../ecommerce-backend/backend/controllers/publicController.js#L512-L528) · [ecommerce-storefront/src/app/[subdomain]/checkout/page.jsx:252-288](../../ecommerce-storefront/src/app/[subdomain]/checkout/page.jsx#L252-L288) · [ecommerce-storefront/src/app/[subdomain]/checkout/page.jsx:323-358](../../ecommerce-storefront/src/app/[subdomain]/checkout/page.jsx#L323-L358)

| Review field | Assessment |
|---|---|
| Evidence | The OTP hash includes IDs and quantities only. Checkout recalculates prices but neither requires an accepted merchandise quote nor compares price versions. The UI retains only the returned order ID. |
| Root cause | A shipping quote protects delivery charges, while merchandise lacks an equivalent acceptance boundary. |
| Expected behavior | A price increase, sale expiry or promotion change requires reconfirmation before creating the order. |
| Observed or predicted | A sale that expires during phone verification can cause the order and COD balance to exceed the displayed total. Client-supplied totals do not override server calculations. |
| Local check | Freeze time around sale expiry in a mock checkout. Compare the accepted basket with the order snapshot and success state. |
| Business impact | Collection disputes and refused deliveries. |
| Security impact | Buyer consent does not bind the final payable amount. |
| Recommended change | Issue a short-lived server quote with versioned lines and discounts. Reprice on submit, return an updated quote on mismatch, and require affirmative acceptance. |
| Dependencies | CO-04, CO-20, storefront cart, promotions and OTP |
| Regression coverage | Cover price rise, price fall, coupon eligibility change, sale expiry, mixed carts and one successful re-confirmation. |

<a id="co-22"></a>

#### CO-22 · Competing scheduled sales are chosen at different price levels

**P1 · Confirmed · Pricing · Before launch · Phase 2 · 2 engineer-days**

**Source** [ecommerce-backend/backend/services/sales/scheduledSaleService.js:354-370](../../ecommerce-backend/backend/services/sales/scheduledSaleService.js#L354-L370) · [ecommerce-backend/backend/services/sales/scheduledSaleService.js:397-422](../../ecommerce-backend/backend/services/sales/scheduledSaleService.js#L397-L422) · [ecommerce-backend/backend/services/sales/scheduledSaleService.js:489-505](../../ecommerce-backend/backend/services/sales/scheduledSaleService.js#L489-L505) · [packages/storefront-renderer/normalizeProduct.js:157-166](../../packages/storefront-renderer/normalizeProduct.js#L157-L166)

| Review field | Assessment |
|---|---|
| Evidence | Product serialization selects a single winning sale using the base price. Checkout selects using variant price. The renderer applies the one supplied sale to the selected variant. |
| Root cause | A product-level winner is not necessarily the best sale on every SKU. |
| Expected behavior | Each variant displays its actual winning promotion and amount. |
| Observed or predicted | At base 100 and variant 400, fixed 30 wins for the base over 20%. The variant displays 370, while checkout selects 20% and charges 320. |
| Local check | Use the two simultaneously active sales and prices above. Compare product, cart and line-item decisions. |
| Business impact | Confusing offers, inconsistent campaign metrics and checkout discrepancies. |
| Security impact | No access-control effect. Pricing integrity is affected. |
| Recommended change | Return effective price and winning promotion per variant from a common quote service. |
| Dependencies | CO-21 and shared renderer |
| Regression coverage | Cover fixed vs percentage crossings, ties by priority, zero-price variants and cart refresh. |

### Privacy and retention

<a id="pl-23"></a>

#### PL-23 · Privacy requests are accepted on plans without an in-app review path

**P1 · Confirmed · Privacy and retention · Before launch · Phase 1 · 3 engineer-days**

**Source** [ecommerce-backend/backend/routes/storefrontRoutes.js:265-270](../../ecommerce-backend/backend/routes/storefrontRoutes.js#L265-L270) · [ecommerce-backend/backend/controllers/privacyController.js:17-46](../../ecommerce-backend/backend/controllers/privacyController.js#L17-L46) · [ecommerce-backend/backend/config/subscriptionPlans.js:77-83](../../ecommerce-backend/backend/config/subscriptionPlans.js#L77-L83) · [ecommerce-backend/backend/routes/adminRoutes.js:556-570](../../ecommerce-backend/backend/routes/adminRoutes.js#L556-L570) · [ecommerce-backend/backend/controllers/privacyController.js:100-136](../../ecommerce-backend/backend/controllers/privacyController.js#L100-L136) · [ecommerce-backend/backend/models/DataRequest.js:4-5](../../ecommerce-backend/backend/models/DataRequest.js#L4-L5)

| Review field | Assessment |
|---|---|
| Evidence | Customers can create export and deletion requests. Both merchant review actions require privacyRequests, disabled on Beginner. The status updater records a decision and note only. |
| Root cause | Intake is independent of the tier while fulfillment tools are treated as a premium feature. |
| Expected behavior | Every accepted request must have an accountable reviewer, a tracked fulfillment process and a completion record, regardless of plan. |
| Observed or predicted | An ordinary Beginner shop can collect requests but cannot use the review endpoints. Setting completed elsewhere is not evidence that export or deletion occurred. External manual handling is unknown. |
| Local check | Compare the capability decision for a Beginner owner with the storefront creation path. Follow a status update to all writes. |
| Business impact | Customer requests may sit unanswered while the storefront confirms acceptance. |
| Security impact | Privacy operations and completion evidence are incomplete. No legal determination made. |
| Recommended change | Provide a baseline or platform review queue, completion evidence, identity checks, hold handling and overdue alerts independently of premium analytics. |
| Dependencies | Privacy policy, support ownership, customer identification and audit retention |
| Regression coverage | Test every plan and expired status, a shop change, authorized manual completion, reopening and matching customer records. |

<a id="pl-24"></a>

#### PL-24 · No implemented tenant closure and cleanup workflow was located

**P1 · High-confidence finding · Privacy and retention · Before launch · Phase 7 · 8 engineer-days**

**Source** [docs/account-shop-deletion-audit/README.md:1-14](../../docs/account-shop-deletion-audit/README.md#L1-L14) · [ecommerce-backend/backend/routes/superAdminRoutes.js:85-90](../../ecommerce-backend/backend/routes/superAdminRoutes.js#L85-L90) · [ecommerce-backend/backend/controllers/privacyController.js:105-136](../../ecommerce-backend/backend/controllers/privacyController.js#L105-L136) · [ecommerce-backend/backend/workers/index.js:73-85](../../ecommerce-backend/backend/workers/index.js#L73-L85)

| Review field | Assessment |
|---|---|
| Evidence | The repository labels deletion guidance pre-implementation. Governance updates status and plans, customer requests track decisions, and the dispatch table has no tenant closure job. |
| Root cause | Available status transitions and retention sweeps do not constitute a tenant offboarding procedure. |
| Expected behavior | Provide an accountable closure process that preserves other shops, open orders, financial retention and verified storage obligations. |
| Observed or predicted | No durable shop-wide shutdown, cleanup progress or restoration fence was located in the application. An external runbook may exist. |
| Local check | Trace the available status actions, customer request model and worker registry against the documented pre-implementation plan. |
| Business impact | Offboarding, storage costs and recovery after a customer leaves depend on manual intervention. |
| Security impact | Retained data or later restoration could outlast the intended lifecycle. No live customer records were inspected. |
| Recommended change | Before launch establish a tested controlled offboarding runbook, holds and restoration checks. Automate with durable checkpoints, asset ownership and shared-account protection. |
| Dependencies | Ownership rules, retention approval, backup restore and external media inventory |
| Regression coverage | Close one of two shops sharing an account, retain unsettled orders, simulate failed asset cleanup and restore a pre-closure backup in isolation. |

### Promotions

<a id="co-07"></a>

#### CO-07 · First-order eligibility checks the coupon’s history only

**P1 · Confirmed · Promotions · Before launch · Phase 2 · 2 engineer-days**

**Source** [ecommerce-backend/backend/services/promotionService.js:116-120](../../ecommerce-backend/backend/services/promotionService.js#L116-L120) · [ecommerce-backend/backend/services/promotionService.js:189-216](../../ecommerce-backend/backend/services/promotionService.js#L189-L216) · [ecommerce-admin/src/pages/dashboard/Promotions.jsx:95](../../ecommerce-admin/src/pages/dashboard/Promotions.jsx#L95)

| Review field | Assessment |
|---|---|
| Evidence | The first-order rule reuses a count filtered by promotion.code. |
| Root cause | Per-code usage and customer order history are different predicates. |
| Expected behavior | A first-order offer applies to the first qualifying purchase under a defined cancellation policy. |
| Observed or predicted | A buyer with prior orders using no code or another code still qualifies. |
| Local check | Evaluate a prior delivered order without a code, then an otherwise valid first-order offer in a fixture. |
| Business impact | Unplanned acquisition discounts on repeat orders. |
| Security impact | Discount eligibility is weaker than the advertised rule. |
| Recommended change | Check qualifying customer orders independently and serialize redemption via a unique customer-level claim. |
| Dependencies | CO-02, promotion policy and order index |
| Regression coverage | Cover prior purchase, other code, cancelled-only history and concurrent first orders with different offers. |

<a id="co-08"></a>

#### CO-08 · Buy X Get Y treats zero percent as free and accepts unmet offers

**P1 · Confirmed · Promotions · Before launch · Phase 2 · 1 engineer-day**

**Source** [ecommerce-backend/backend/models/Promotion.js:91-96](../../ecommerce-backend/backend/models/Promotion.js#L91-L96) · [ecommerce-backend/backend/services/promotionService.js:250-294](../../ecommerce-backend/backend/services/promotionService.js#L250-L294) · [ecommerce-backend/backend/services/orders/orderPricingService.js:87-93](../../ecommerce-backend/backend/services/orders/orderPricingService.js#L87-L93) · [ecommerce-admin/src/pages/dashboard/Promotions.jsx:333](../../ecommerce-admin/src/pages/dashboard/Promotions.jsx#L333)

| Review field | Assessment |
|---|---|
| Evidence | The form and schema allow zero. Number(getDiscountPercent) &#124;&#124; 100 converts it to 100. The valid result is also unconditional after a missed quantity threshold. |
| Root cause | Falsy fallback conflates zero with missing configuration. No negative eligibility result is returned. |
| Expected behavior | Preserve zero or reject it. Reject an unqualified basket without consuming the code. |
| Observed or predicted | Buy one get one at zero percent gives away the cheaper unit. A one-item basket may use a redemption for no benefit. |
| Local check | Evaluate two 100 BDT items with an explicit zero discount, then a single item for the same offer. |
| Business impact | Margin loss or exhausted customer allowance. |
| Security impact | Financial eligibility and cap accounting are inconsistent. |
| Recommended change | Use explicit defaults and typed validation. Return ineligible before increment. Specify how multiple rewards and bundles stack. |
| Dependencies | Promotion model and admin form |
| Regression coverage | Cover zero, missing, 100%, insufficient quantity and differently priced qualifying items. |

<a id="co-09"></a>

#### CO-09 · Percentage validation differs across first-order, create and edit paths

**P1 · Confirmed · Promotions · Before launch · Phase 2 · 2 engineer-days**

**Source** [ecommerce-backend/backend/models/Promotion.js:200-225](../../ecommerce-backend/backend/models/Promotion.js#L200-L225) · [ecommerce-backend/backend/controllers/promotionController.js:33-44](../../ecommerce-backend/backend/controllers/promotionController.js#L33-L44) · [ecommerce-backend/backend/services/promotionService.js:236-244](../../ecommerce-backend/backend/services/promotionService.js#L236-L244) · [ecommerce-backend/backend/services/promotionService.js:283-294](../../ecommerce-backend/backend/services/promotionService.js#L283-L294) · [ecommerce-backend/backend/services/orders/reportingMetrics.js:36-40](../../ecommerce-backend/backend/services/orders/reportingMetrics.js#L36-L40) · [ecommerce-admin/src/pages/dashboard/Promotions.jsx:523-526](../../ecommerce-admin/src/pages/dashboard/Promotions.jsx#L523-L526) · [ecommerce-admin/src/pages/dashboard/Promotions.jsx:329-333](../../ecommerce-admin/src/pages/dashboard/Promotions.jsx#L329-L333)

| Review field | Assessment |
|---|---|
| Evidence | The save hook caps PERCENTAGE only. Query updates skip this document hook. FIRST_ORDER also applies a percentage, but its form label says discount value. The cap is the whole cart subtotal. |
| Root cause | Cross-field monetary rules live in a save hook and the wrong upper bound is used for eligible lines. |
| Expected behavior | Every percentage is in range and allocated discounts never exceed the eligible amount. |
| Observed or predicted | A first-order value above 100 can erase a full basket. With a restricted scope, the allocated discount can exceed eligible gross and produce negative line revenue. |
| Local check | Use a synthetic 100 BDT eligible line plus 200 BDT ineligible line, and a 150 first-order value. Trace 150 allocated against 100. |
| Business impact | Undercollection and incorrect product profit and refund caps. |
| Security impact | Promotion controls do not preserve financial invariants. |
| Recommended change | Use one validated command for create and edit. Cap discount by eligible subtotal and enforce per-line net at or above zero. |
| Dependencies | CO-01, CO-07, line allocation and admin labels |
| Regression coverage | Check create/edit at 0, 100, 101, scoped and full-cart offers, mixed eligibility, receipt and refund caps. |

<a id="co-23"></a>

#### CO-23 · Malformed scheduled-sale scope expands to all products

**P1 · Confirmed · Promotions · Before launch · Phase 2 · 1 engineer-day**

**Source** [ecommerce-backend/backend/services/sales/scheduledSaleService.js:72-91](../../ecommerce-backend/backend/services/sales/scheduledSaleService.js#L72-L91) · [ecommerce-backend/backend/services/sales/scheduledSaleService.js:208-218](../../ecommerce-backend/backend/services/sales/scheduledSaleService.js#L208-L218) · [ecommerce-backend/backend/services/sales/scheduledSaleService.js:320-325](../../ecommerce-backend/backend/services/sales/scheduledSaleService.js#L320-L325) · [ecommerce-backend/backend/controllers/scheduledSaleController.js:37-45](../../ecommerce-backend/backend/controllers/scheduledSaleController.js#L37-L45)

| Review field | Assessment |
|---|---|
| Evidence | Unrecognized scope defaults to all_products. Selected IDs are only required after that coercion. |
| Root cause | Invalid input is converted to the broadest possible discount audience. |
| Expected behavior | Unknown scopes must be rejected before a sale is persisted. |
| Observed or predicted | A misspelled limited audience becomes a storewide sale with no selected-ID checks. |
| Local check | Compare the normalized output of a deliberately misspelled selection enum to a valid targeted fixture. |
| Business impact | An operator or integration error can discount the entire store. |
| Security impact | Authorized requests have a wider financial effect than intended. |
| Recommended change | Reject unsupported scope and discount enums. Require explicit confirmation for all-product offers. |
| Dependencies | Sale editor and server validation |
| Regression coverage | Check absent, unknown, empty selection, all-product and edited scopes. |

### Quality

<a id="ea-31"></a>

#### EA-31 · Release workflow omits the database, admin regression and browser gates

**P1 · Confirmed · Quality · Before launch · Phase 6 · 6 engineer-days**

**Source** [.github/workflows/ci.yml:25-41](../../.github/workflows/ci.yml#L25-L41) · [.github/workflows/ci.yml:55-85](../../.github/workflows/ci.yml#L55-L85) · [ecommerce-backend/backend/package.json:16-30](../../ecommerce-backend/backend/package.json#L16-L30) · [ecommerce-admin/package.json:5-12](../../ecommerce-admin/package.json#L5-L12)

| Review field | Assessment |
|---|---|
| Evidence | CI runs backend static tests and frontend lint and builds. The admin test files and separate integration script are not invoked. |
| Root cause | The launch suite is separate from the required workflow. |
| Expected behavior | A failing admin regression or persistence invariant blocks release. |
| Observed or predicted | The observed admin failure would not be exercised by this workflow. No database transaction coverage runs there. |
| Local check | Compare the workflow steps with the test directory inventory and the local results. |
| Business impact | Green CI can precede a broken release. |
| Security impact | Tenant and payment regressions may escape review. |
| Recommended change | Add deterministic admin tests, guarded disposable replica-set tests and browser journeys with provider doubles. Require job success for releases. |
| Dependencies | Provisioned isolated CI services and fixture-only credentials |
| Regression coverage | A deliberately failing fixture blocks merge. Gates cannot access real services or clean non-ephemeral data. |

### Reporting

<a id="co-18"></a>

#### CO-18 · Inventory revenue and bestseller endpoints disagree with the ledger

**P1 · Confirmed · Reporting · Before launch · Phase 2 · 3 engineer-days**

**Source** [ecommerce-backend/backend/routes/inventory.js:30-35](../../ecommerce-backend/backend/routes/inventory.js#L30-L35) · [ecommerce-backend/backend/controllers/inventory.js:146-160](../../ecommerce-backend/backend/controllers/inventory.js#L146-L160) · [ecommerce-backend/backend/controllers/inventory.js:301-318](../../ecommerce-backend/backend/controllers/inventory.js#L301-L318) · [ecommerce-backend/backend/services/orders/salesReportService.js:42-54](../../ecommerce-backend/backend/services/orders/salesReportService.js#L42-L54) · [ecommerce-backend/backend/services/orders/salesReportService.js:61-77](../../ecommerce-backend/backend/services/orders/salesReportService.js#L61-L77) · [ecommerce-backend/backend/scripts/runAnalyticsRollup.js:46-64](../../ecommerce-backend/backend/scripts/runAnalyticsRollup.js#L46-L64)

| Review field | Assessment |
|---|---|
| Evidence | Legacy revenue sums pricing.total for every non-Cancelled order, including Pending and Returned. Bestsellers count all ORDER deductions. The offline rollup uses line totals and current status. |
| Root cause | Separate definitions exist for recognized sales, provisional stock and generated metrics. |
| Expected behavior | Published sales figures reconcile to delivered product net and completed refund facts. Booked value is labeled separately. |
| Observed or predicted | An undelivered 100 BDT order with 80 BDT shipping yields 180 revenue here and zero recognized product revenue in the ledger. A cancelled sale still contributes units to top products. |
| Local check | Compare a pending, cancelled, delivered-discounted and returned fixture against all report paths. |
| Business impact | Merchant or API consumers may base purchasing and profit decisions on inflated figures. |
| Security impact | No new access identified. Financial information is unreliable. |
| Recommended change | Remove or rename legacy fields. Reuse the financial facts for recognized metrics and rebuild rollups from event dates. |
| Dependencies | Report contract and historical rollup backfill |
| Regression coverage | Cross-check pending, cancellation, shipping, tax, coupon, next-period refund, soft delete and repeat rollup. |

<a id="co-49"></a>

#### CO-49 · Financial facts have no correction event for mistaken delivery

**P1 · Confirmed · Reporting · Before launch · Phase 2 · 5 engineer-days**

**Source** [ecommerce-backend/backend/models/FinancialFact.js:2-20](../../ecommerce-backend/backend/models/FinancialFact.js#L2-L20) · [ecommerce-backend/backend/controllers/orderController.js:623-636](../../ecommerce-backend/backend/controllers/orderController.js#L623-L636) · [ecommerce-backend/backend/services/orders/financialFactService.js:15-24](../../ecommerce-backend/backend/services/orders/financialFactService.js#L15-L24) · [ecommerce-backend/backend/services/orders/salesReportService.js:51-55](../../ecommerce-backend/backend/services/orders/salesReportService.js#L51-L55) · [docs/reporting-shipping-implementation.md:66](../../docs/reporting-shipping-implementation.md#L66)

| Review field | Assessment |
|---|---|
| Evidence | The only fact kinds are delivery, refund and restock. A first Delivered state creates a locked delivery fact, and delivery time blocks status correction. The implementation notes acknowledge the missing adjustment workflow. |
| Root cause | Append-only evidence is supported without an authorized compensating transaction. |
| Expected behavior | A mistaken fulfillment entry can be corrected while preserving the original fact and an audit trail. |
| Observed or predicted | An accidental early delivery remains recognized. Physical return and refund operations cannot faithfully represent an undelivered parcel. |
| Local check | Trace an accidental delivery from Pending and inspect allowed compensating fact types and reporting treatment. |
| Business impact | Revenue, historical dates and inventory can remain inaccurate or require privileged manual repair. |
| Security impact | No direct access issue. Manual database edits would weaken the audit trail. |
| Recommended change | Add a reasoned, role-restricted correction event, linked to the original and included in reports, with an operator reconciliation procedure. |
| Dependencies | CO-10, ledger schema, payment reconciliation and backfill review |
| Regression coverage | Test accidental delivery reversal, duplicate correction, closed-period policy, report reconciliation and unauthorized denial. |

### Returns

<a id="co-15"></a>

#### CO-15 · Duplicate checkout lines can make valid returns impossible

**P1 · Confirmed · Returns · Before launch · Phase 2 · 3 engineer-days**

**Source** [ecommerce-backend/backend/validations/orderValidation.js:64-72](../../ecommerce-backend/backend/validations/orderValidation.js#L64-L72) · [ecommerce-backend/backend/controllers/publicController.js:453-484](../../ecommerce-backend/backend/controllers/publicController.js#L453-L484) · [ecommerce-backend/backend/services/checkout/checkoutOtpService.js:20-34](../../ecommerce-backend/backend/services/checkout/checkoutOtpService.js#L20-L34) · [ecommerce-backend/backend/controllers/returnController.js:44-75](../../ecommerce-backend/backend/controllers/returnController.js#L44-L75) · [ecommerce-backend/backend/services/returns/returnSettlementService.js:15-37](../../ecommerce-backend/backend/services/returns/returnSettlementService.js#L15-L37)

| Review field | Assessment |
|---|---|
| Evidence | Checkout preserves repeated product/variant pairs. Receipt decisions must be unique and aggregate validation compares quantities with originals.find, which selects one row. |
| Root cause | Orders are line arrays while returns use product and variant as a unique key. |
| Expected behavior | All purchased units remain returnable within policy and caps. |
| Observed or predicted | Two one-unit lines for the same variant cannot both be received through the normal return workflow. A merged quantity of two exceeds the first line. |
| Local check | Use a two-line same-variant fixture, compare the order, generated return lines, receipt decision count and quantity cap. |
| Business impact | Valid refunds and inventory restoration are blocked. |
| Security impact | No new access identified. Financial integrity is affected. |
| Recommended change | Normalize duplicate lines before OTP and pricing or persist unique order-line IDs. Support legacy duplicate-line orders in settlement. |
| Dependencies | Checkout hashing, coupon allocation and return migrations |
| Regression coverage | Cover duplicate lines, partial and full returns, different coupon shares, repeated and competing receipts. |

<a id="co-17"></a>

#### CO-17 · Return closure can strand a pending refund

**P1 · Confirmed · Returns · Before launch · Phase 2 · 2 engineer-days**

**Source** [ecommerce-backend/backend/controllers/returnController.js:23-30](../../ecommerce-backend/backend/controllers/returnController.js#L23-L30) · [ecommerce-backend/backend/controllers/returnController.js:246-278](../../ecommerce-backend/backend/controllers/returnController.js#L246-L278) · [ecommerce-backend/backend/controllers/returnController.js:336-340](../../ecommerce-backend/backend/controllers/returnController.js#L336-L340) · [ecommerce-backend/backend/models/ReturnRequest.js:16-29](../../ecommerce-backend/backend/models/ReturnRequest.js#L16-L29) · [ecommerce-admin/src/pages/dashboard/Returns.jsx:14-22](../../ecommerce-admin/src/pages/dashboard/Returns.jsx#L14-L22)

| Review field | Assessment |
|---|---|
| Evidence | Received can transition directly to Closed. Closed has no next state. The refund handler only allows settlement from Received or Refunded. |
| Root cause | Ticket closure is independent of the refund obligation. |
| Expected behavior | Require a terminal financial disposition before closing or allow a controlled recovery. |
| Observed or predicted | A received return can be closed with a positive Pending refund that can no longer be marked Refunded by the normal handlers. |
| Local check | Trace a positive refund from Received to Closed, then check the refund predicate and transition table. |
| Business impact | Unsettled customer balances require manual repair. |
| Security impact | No additional access identified. Refund controls are incomplete. |
| Recommended change | Require completed settlement or an explicit reasoned no-refund decision and an audited reopen workflow. |
| Dependencies | CO-05 and returns UI |
| Regression coverage | Reject close with a pending or failed amount, allow proper dispositions, test recovery and repeated settlement. |

### Shipping

<a id="co-06"></a>

#### CO-06 · Unconfigured stores price shipping from a legacy zone

**P1 · Confirmed · Shipping · Before launch · Phase 2 · 1 engineer-day**

**Source** [ecommerce-backend/backend/services/orders/shippingRateService.js:52-62](../../ecommerce-backend/backend/services/orders/shippingRateService.js#L52-L62) · [ecommerce-backend/backend/controllers/publicController.js:408-409](../../ecommerce-backend/backend/controllers/publicController.js#L408-L409) · [ecommerce-backend/backend/controllers/orderController.js:286](../../ecommerce-backend/backend/controllers/orderController.js#L286) · [ecommerce-backend/backend/validations/orderValidation.js:30-39](../../ecommerce-backend/backend/validations/orderValidation.js#L30-L39)

| Review field | Assessment |
|---|---|
| Evidence | The compatibility path skips resolveRate and verifyQuote and returns 80 or 120 BDT from legacyZone alone. |
| Root cause | Default rate selection trusts the old zone label despite a supplied district. |
| Expected behavior | Default and custom rates derive from a validated district. Old clients cannot select a contradictory charge. |
| Observed or predicted | A mismatched district and legacy zone can understate delivery by 40 BDT. Configured rates do verify the signed quote. |
| Local check | Table-test default Dhaka settings with each district and both legacy labels. Compare with resolveRate. |
| Business impact | Recurring collection shortfalls or customer overcharges. |
| Security impact | A legacy checkout field influences a financial decision. |
| Recommended change | Resolve actual district for every request. Retire the legacy branch or require the derived zone to agree. |
| Dependencies | Both checkout contracts and legacy clients |
| Regression coverage | Test missing quote, district aliases, mismatches, configuration updates and expired quote. |

### Staff privacy

<a id="co-32"></a>

#### CO-32 · Notification recipients can see data outside their business permissions

**P1 · High-confidence finding · Staff privacy · Before launch · Phase 1 · 2 engineer-days**

**Source** [ecommerce-backend/backend/services/shopEventNotificationService.js:29-43](../../ecommerce-backend/backend/services/shopEventNotificationService.js#L29-L43) · [ecommerce-backend/backend/services/shopEventNotificationService.js:70-84](../../ecommerce-backend/backend/services/shopEventNotificationService.js#L70-L84) · [ecommerce-backend/backend/services/notificationService.js:4-11](../../ecommerce-backend/backend/services/notificationService.js#L4-L11) · [ecommerce-backend/backend/services/notificationService.js:30-45](../../ecommerce-backend/backend/services/notificationService.js#L30-L45) · [ecommerce-backend/backend/routes/adminRoutes.js:620-627](../../ecommerce-backend/backend/routes/adminRoutes.js#L620-L627) · [ecommerce-backend/backend/controllers/notificationController.js:13-35](../../ecommerce-backend/backend/controllers/notificationController.js#L13-L35) · [ecommerce-backend/backend/models/StaffPermission.js:8-15](../../ecommerce-backend/backend/models/StaffPermission.js#L8-L15)

| Review field | Assessment |
|---|---|
| Evidence | All active vendor staff are recipients. Customer email, name and order totals are included in metadata. Listing checks notifications only. |
| Root cause | Delivery rights are not intersected with the underlying order and customer access rules. |
| Expected behavior | Staff receive information allowed by their current business permissions and plan. |
| Observed or predicted | A notifications-only staff role may retrieve personal and order metadata it cannot otherwise view. The intended notification privilege needs confirmation. |
| Local check | Review a synthetic role with notifications enabled and customer and order access disabled against the generated documents and response projection. |
| Business impact | Merchant confidentiality and least-privilege obligations are at risk. |
| Security impact | Potential same-shop privilege overlap, including data retained after permission changes. |
| Recommended change | Minimize metadata and filter at both generation and read by current entity permissions. Apply a retention policy. |
| Dependencies | Role policy, plan features and existing notification migration |
| Regression coverage | Exercise notification-only staff, post-revocation reads, mixed roles and plan downgrade. |

<a id="co-43"></a>

#### CO-43 · Inventory reports include customer contacts outside the customer module

**P1 · High-confidence finding · Staff privacy · Before launch · Phase 1 · 1 engineer-day**

**Source** [ecommerce-backend/backend/controllers/orderController.js:350-362](../../ecommerce-backend/backend/controllers/orderController.js#L350-L362) · [ecommerce-backend/backend/controllers/publicController.js:558-568](../../ecommerce-backend/backend/controllers/publicController.js#L558-L568) · [ecommerce-backend/backend/controllers/inventory.js:71-82](../../ecommerce-backend/backend/controllers/inventory.js#L71-L82) · [ecommerce-backend/backend/routes/inventory.js:27-32](../../ecommerce-backend/backend/routes/inventory.js#L27-L32) · [ecommerce-backend/backend/routes/adminRoutes.js:1083-1090](../../ecommerce-backend/backend/routes/adminRoutes.js#L1083-L1090)

| Review field | Assessment |
|---|---|
| Evidence | Stock deductions store the buyer as user. The inventory report populates user.fullName and email for all rows, gated only by inventoryRead. |
| Root cause | An actor reference serves staff audit and customer transaction purposes without a field-level privacy policy. |
| Expected behavior | Inventory-only access should show operational movement fields and the permitted actor role, with customer identity protected. |
| Observed or predicted | An inventory-only role can receive buyer names and emails via stock logs. Whether this is intended access needs confirmation. |
| Local check | Trace a synthetic guest purchase into the inventory log projection for an inventory-only role. |
| Business impact | Unnecessary exposure of customer contact data to operational staff. |
| Security impact | Potential same-shop privilege overlap with independently gated customer data. |
| Recommended change | Distinguish customer from staff actors, omit customer contact fields, and gate authorized drill-down separately. |
| Dependencies | CO-32 and staff visibility policy |
| Regression coverage | Check both order types, staff adjustments, customer cancellation and revoked permissions. |

### Storage

<a id="ea-10"></a>

#### EA-10 · Document expiry metadata does not change the signed media URL

**P1 · Confirmed · Storage · Before launch · Phase 1 · 3 engineer-days**

**Source** [ecommerce-backend/backend/config/cloudinary.js:479-495](../../ecommerce-backend/backend/config/cloudinary.js#L479-L495) · [ecommerce-backend/backend/services/vendorVerificationPrivacyService.js:103-112](../../ecommerce-backend/backend/services/vendorVerificationPrivacyService.js#L103-L112) · [ecommerce-backend/backend/controllers/vendorVerificationController.js:247-253](../../ecommerce-backend/backend/controllers/vendorVerificationController.js#L247-L253) · [ecommerce-backend/backend/controllers/vendorVerificationController.js:638-645](../../ecommerce-backend/backend/controllers/vendorVerificationController.js#L638-L645)

| Review field | Assessment |
|---|---|
| Evidence | The code passes expires_at to url() and separately returns expiresAt. The locked SDK generated identical URLs for two different expiries offline. |
| Root cause | A regular delivery signature is treated as an expiring grant. |
| Expected behavior | Identity document access ends at the promised deadline. |
| Observed or predicted | The generated signature contains no corresponding expiry change. Actual provider enforcement was not tested. |
| Local check | Compare the two synthetic SDK outputs by equality only as recorded in the QA ledger. |
| Business impact | Document lifecycle assurances cannot be demonstrated. |
| Security impact | Anyone retaining a signed link may retain access beyond the intended window. |
| Recommended change | Use verified expiring delivery tokens or an authenticated short-lived download broker. Review previously issued links. |
| Dependencies | Cloudinary delivery policy, owner and reviewer access |
| Regression coverage | Offline signatures bind expiration. Approved staging checks reject access after expiry and on permission loss. |

<a id="ea-11"></a>

#### EA-11 · Support attachments and return evidence lack explicit private delivery

**P1 · High-confidence finding · Storage · Before launch · Phase 1 · 4 engineer-days**

**Source** [ecommerce-backend/backend/config/cloudinary.js:12-26](../../ecommerce-backend/backend/config/cloudinary.js#L12-L26) · [ecommerce-backend/backend/config/cloudinary.js:150-155](../../ecommerce-backend/backend/config/cloudinary.js#L150-L155) · [ecommerce-backend/backend/config/cloudinary.js:259-259](../../ecommerce-backend/backend/config/cloudinary.js#L259-L259) · [ecommerce-backend/backend/services/support/supportUtils.js:62-76](../../ecommerce-backend/backend/services/support/supportUtils.js#L62-L76) · [ecommerce-backend/backend/services/returns/returnProofService.js:8-21](../../ecommerce-backend/backend/services/returns/returnProofService.js#L8-L21) · [ecommerce-backend/backend/routes/storefrontRoutes.js:71-74](../../ecommerce-backend/backend/routes/storefrontRoutes.js#L71-L74)

| Review field | Assessment |
|---|---|
| Evidence | Ticket and return uploads use ordinary media options with stored secure_url values. NID uses authenticated delivery. |
| Root cause | Private evidence shares the pattern for public media. |
| Expected behavior | Reading evidence always requires an authorized party and limited grant. |
| Observed or predicted | Application code supplies durable delivery URLs without a private delivery policy. Provider-wide controls are unknown. |
| Local check | Compare synthetic option objects for ticket, return and verification media. Do not fetch an asset. |
| Business impact | Sensitive business and customer documents require remediation and retention controls. |
| Security impact | URL possession may outlive authorization. No external file read attempted. |
| Recommended change | Store private provider IDs and ownership, authorize reads, issue short-lived access and migrate retained media. |
| Dependencies | EA-10 and upload inventory |
| Regression coverage | Test ticket and return roles in two shops, revocation, retention deletion and expired delivery. |

<a id="ea-12"></a>

#### EA-12 · Return media is persisted before order access and eligibility checks

**P1 · Confirmed · Storage · Before launch · Phase 1 · 3 engineer-days**

**Source** [ecommerce-backend/backend/routes/storefrontRoutes.js:257-263](../../ecommerce-backend/backend/routes/storefrontRoutes.js#L257-L263) · [ecommerce-backend/backend/controllers/publicController.js:1236-1288](../../ecommerce-backend/backend/controllers/publicController.js#L1236-L1288) · [ecommerce-backend/backend/config/cloudinary.js:178-210](../../ecommerce-backend/backend/config/cloudinary.js#L178-L210)

| Review field | Assessment |
|---|---|
| Evidence | returnProofUpload runs before createTrackedReturnRequest, where order, proof and eligibility are checked. |
| Root cause | Provider writes precede business validation without compensation for controller rejections. |
| Expected behavior | Only an eligible return retains private evidence. |
| Observed or predicted | A rejected request can leave uploaded media outside a return record. |
| Local check | Use a stub storage adapter and a rejected eligibility fixture. Compare recorded upload and cleanup calls. |
| Business impact | Orphan storage cost and missing retention records. |
| Security impact | Rejected personal evidence may persist beyond policy. |
| Recommended change | Authorize a short-lived return intent before uploads and sweep uncommitted objects on expiry. |
| Dependencies | EA-11, tracking and return lifecycle |
| Regression coverage | Rejected intent writes nothing. Timeouts and validation failure after staging leave zero orphan assets. |

<a id="ea-27"></a>

#### EA-27 · Upload buffering multiplies memory across storefront proxy and API

**P1 · Confirmed · Storage · Before launch · Phase 5 · 4 engineer-days**

**Source** [ecommerce-storefront/src/app/api/[...path]/route.js:108-119](../../ecommerce-storefront/src/app/api/[...path]/route.js#L108-L119) · [ecommerce-backend/backend/config/cloudinary.js:178-194](../../ecommerce-backend/backend/config/cloudinary.js#L178-L194) · [ecommerce-backend/backend/config/cloudinary.js:302-304](../../ecommerce-backend/backend/config/cloudinary.js#L302-L304) · [ecommerce-backend/backend/config/cloudinary.js:386-396](../../ecommerce-backend/backend/config/cloudinary.js#L386-L396) · [ecommerce-backend/backend/routes/adminSupportRoutes.js:27-36](../../ecommerce-backend/backend/routes/adminSupportRoutes.js#L27-L36)

| Review field | Assessment |
|---|---|
| Evidence | Proxy reads an entire request into an ArrayBuffer. Storage collects chunks then concatenates. Support accepts six items at a 30 MiB per-file ceiling. |
| Root cause | No common aggregate budget or backpressure across both layers. |
| Expected behavior | Total body, concurrency and provider time are bounded before allocation. |
| Observed or predicted | Per-file ceilings alone allow near 180 MiB of support content before overhead. Peak RSS depends on overlap and edge limits. |
| Local check | Sum configured byte limits and compare allocation lifetimes in code. Do not upload large files. |
| Business impact | A few concurrent large transfers can impair all storefronts. |
| Security impact | Resource availability. No load test was run. |
| Recommended change | Enforce route-level total limits, stream or stage privately, limit concurrency and add upstream deadlines and cancellation. |
| Dependencies | Gateway body policy, EA-11 and media provider |
| Regression coverage | Small synthetic streams reject at the aggregate limit. Cancellation stops upstream work and releases buffers. |

### Store builder

<a id="ea-17"></a>

#### EA-17 · Publishing can erase another editor's newer saved draft

**P1 · High-confidence finding · Store builder · Before launch · Phase 2 · 3 engineer-days**

**Source** [ecommerce-backend/backend/services/storeBuilder/storeBuilderService.js:261-265](../../ecommerce-backend/backend/services/storeBuilder/storeBuilderService.js#L261-L265) · [ecommerce-backend/backend/services/storeBuilder/storeBuilderService.js:351-358](../../ecommerce-backend/backend/services/storeBuilder/storeBuilderService.js#L351-L358) · [ecommerce-backend/backend/services/storeBuilder/storeBuilderService.js:499-513](../../ecommerce-backend/backend/services/storeBuilder/storeBuilderService.js#L499-L513) · [ecommerce-admin/src/pages/dashboard/StoreBuilder/StoreBuilderPage.jsx:1437-1450](../../ecommerce-admin/src/pages/dashboard/StoreBuilder/StoreBuilderPage.jsx#L1437-L1450)

| Review field | Assessment |
|---|---|
| Evidence | Saves have draft versions. Full publish passes a live revision and deletes a draft by shop alone. |
| Root cause | Draft and live revision concurrency are checked independently. |
| Expected behavior | Publishing one snapshot must preserve any later edit or report a conflict. |
| Observed or predicted | An earlier tab can publish against an unchanged live revision after another editor saves. Cleanup targets the newer draft. |
| Local check | Model two snapshots at live revision 4. Save B after A loads, then evaluate A's publish cleanup predicate. |
| Business impact | Loss of unpublished design work and recovery effort. |
| Security impact | Same-shop integrity risk. Published history does not necessarily contain the draft. |
| Recommended change | Include the presented draft version in publish and restore transactions. Preserve or branch unmatched drafts and surface a conflict. |
| Dependencies | Draft autosave contract and revision restore |
| Regression coverage | Two-tab save then publish, publish then save, SEO-only publish and historic restore retain newer drafts. |

### Store Builder

<a id="fe-28"></a>

#### FE-28 · Reset styling also resets homepage search metadata

**P1 · Confirmed · Store Builder · Before launch · Phase 4 · 2 engineer-days**

**Source** [ecommerce-admin/src/pages/dashboard/StoreBuilder/StoreBuilderHeader.jsx:106](../../ecommerce-admin/src/pages/dashboard/StoreBuilder/StoreBuilderHeader.jsx#L106) · [ecommerce-admin/src/pages/dashboard/StoreBuilder/StoreBuilderPage.jsx:1117-1136](../../ecommerce-admin/src/pages/dashboard/StoreBuilder/StoreBuilderPage.jsx#L1117-L1136) · [ecommerce-admin/src/pages/dashboard/StoreBuilder/storeBuilderThemeUtils.js:24-34](../../ecommerce-admin/src/pages/dashboard/StoreBuilder/storeBuilderThemeUtils.js#L24-L34) · [ecommerce-admin/src/pages/dashboard/StoreBuilder/storeBuilderThemeUtils.js:128-133](../../ecommerce-admin/src/pages/dashboard/StoreBuilder/storeBuilderThemeUtils.js#L128-L133) · [packages/storefront-theme/index.cjs:205-222](../../packages/storefront-theme/index.cjs#L205-L222) · [ecommerce-admin/src/pages/dashboard/StoreBuilder/StoreBuilderPage.jsx:1441-1450](../../ecommerce-admin/src/pages/dashboard/StoreBuilder/StoreBuilderPage.jsx#L1441-L1450) · [ecommerce-backend/backend/services/storeBuilder/storeBuilderService.js:366-385](../../ecommerce-backend/backend/services/storeBuilder/storeBuilderService.js#L366-L385)

| Review field | Assessment |
|---|---|
| Evidence | The reset prompt promises to keep content. Its reconstruction omits seo, so loadBuilderTheme fills it from defaultTheme. The default contains blank titles, descriptions and verification values. Publish submits the resulting complete theme. |
| Root cause | A styling command rebuilds a partial content snapshot over defaults. |
| Expected behavior | A visual reset should preserve all nonvisual content and independent SEO settings. |
| Observed or predicted | A previously customized homepage title and search metadata are replaced by defaults in the draft and can be published that way. The review may list a generic SEO change. |
| Local check | Start a full-plan fixture with a custom title and description. Select Reset styling. Compare the SEO object before reset, in the draft and in the patch payload. |
| Business impact | A design adjustment can unexpectedly discard merchant search and sharing work. |
| Security impact | No direct security impact established by this UX review. |
| Recommended change | Reset an explicit allowlist of visual fields over the current snapshot. Exclude metadata and store-level commercial fields, including the independently reset discount. |
| Dependencies | Theme defaults, builder reset and publication snapshot |
| Regression coverage | Assert byte-equivalent content, SEO, pricing settings and verification metadata before and after visual reset, including undo and publish. |

<a id="fe-29"></a>

#### FE-29 · History previews a different result from restoring an SEO revision

**P1 · Confirmed · Store Builder · Before launch · Phase 4 · 2 engineer-days**

**Source** [ecommerce-backend/backend/services/storeBuilder/storeBuilderService.js:207](../../ecommerce-backend/backend/services/storeBuilder/storeBuilderService.js#L207) · [ecommerce-backend/backend/services/storeBuilder/storeBuilderService.js:314-329](../../ecommerce-backend/backend/services/storeBuilder/storeBuilderService.js#L314-L329) · [ecommerce-backend/backend/services/storeBuilder/storeBuilderSeoService.js:231-245](../../ecommerce-backend/backend/services/storeBuilder/storeBuilderSeoService.js#L231-L245) · [ecommerce-admin/src/pages/dashboard/StoreBuilder/shell/HistoryDrawer.jsx:16-23](../../ecommerce-admin/src/pages/dashboard/StoreBuilder/shell/HistoryDrawer.jsx#L16-L23) · [ecommerce-admin/src/pages/dashboard/StoreBuilder/StoreBuilderPage.jsx:1261-1272](../../ecommerce-admin/src/pages/dashboard/StoreBuilder/StoreBuilderPage.jsx#L1261-L1272) · [ecommerce-backend/backend/services/storeBuilder/storeBuilderService.js:576-601](../../ecommerce-backend/backend/services/storeBuilder/storeBuilderService.js#L576-L601)

| Review field | Assessment |
|---|---|
| Evidence | The bootstrap projection omits changeScope. History labels unknown scope as Storefront. Preview loads the entire snapshot, while direct restore of homepage-seo preserves the latest theme except SEO and restores aliases. |
| Root cause | Preview and restoration have separate scope rules, and the drawer lacks scope in its data. |
| Expected behavior | Both actions should label SEO entries correctly and preview exactly the changes that Restore would apply. |
| Observed or predicted | After later layout changes, previewing an older SEO revision replaces the draft layout. Restoring the same revision directly preserves the newer layout. Publishing the full preview can revert unrelated design changes. |
| Local check | Create offline revision fixtures with an SEO edit at layout A and a subsequent layout B. Compare Preview, Preview then Publish and direct Restore payloads. |
| Business impact | Misleading rollback previews can undo unrelated active storefront design work. |
| Security impact | No direct security impact established by this UX review. |
| Recommended change | Include changeScope in bootstrap. Share a scope-aware revision resolver between preview and restore, and show the exact intended diff before publish. |
| Dependencies | Revision summary projection, history drawer and restore service |
| Regression coverage | Compare SEO-only and full revisions across changed layouts, aliases and store settings. Assert that preview and restore agree. |

### Storefront cart

<a id="fe-01"></a>

#### FE-01 · Quick Add can put an unchosen variant in an order

**P1 · Confirmed · Storefront cart · Before launch · Phase 4 · 3 engineer-days**

**Source** [ecommerce-backend/backend/services/publicProductSerializer.js:13-42](../../ecommerce-backend/backend/services/publicProductSerializer.js#L13-L42) · [packages/storefront-renderer/reference/StorefrontProductCard.jsx:117-126](../../packages/storefront-renderer/reference/StorefrontProductCard.jsx#L117-L126) · [ecommerce-storefront/src/app/[subdomain]/StorefrontHomeClient.jsx:275-277](../../ecommerce-storefront/src/app/[subdomain]/StorefrontHomeClient.jsx#L275-L277) · [ecommerce-storefront/src/hooks/useStorefrontProductActions.js:41-57](../../ecommerce-storefront/src/hooks/useStorefrontProductActions.js#L41-L57) · [ecommerce-storefront/src/hooks/useStorefrontProductActions.js:103-144](../../ecommerce-storefront/src/hooks/useStorefrontProductActions.js#L103-L144) · [ecommerce-storefront/src/app/[subdomain]/checkout/page.jsx:135-157](../../ecommerce-storefront/src/app/[subdomain]/checkout/page.jsx#L135-L157) · [packages/storefront-renderer/presentation/CheckoutSections.jsx:542-591](../../packages/storefront-renderer/presentation/CheckoutSections.jsx#L542-L591)

| Review field | Assessment |
|---|---|
| Evidence | Public cards carry variantCount and aggregate stock. Add stores no option on these cards. Buy Now has a picker. resolveCartVariantId falls back to the first active item, then variants[0]. |
| Root cause | Card actions use different selection rules and checkout fills in a missing decision. |
| Expected behavior | Collect a specific sellable option before adding multi-option goods. Show the selected attributes through checkout. |
| Observed or predicted | A color or size can be chosen implicitly, with no option label in checkout. The first active option may even have zero stock. |
| Local check | In a mocked catalog use one shirt with two sizes. Follow Add through the cart and the batch product response into buildCheckoutItems. Compare Buy Now. |
| Business impact | Wrong-size shipments, checkout rejection and avoidable returns. |
| Security impact | No direct security impact established by this UX review. |
| Recommended change | Share one option resolver for Add and Buy Now. Require explicit selection for multiple options, reject unresolved cart lines and show the option at checkout. |
| Dependencies | Product cards, variant picker, cart persistence, checkout batch data |
| Regression coverage | Cover homepage, category, collection and cart recommendations with multiple options, a sold-out first option and an old unresolved cart. |

### Storefront checkout

<a id="fe-02"></a>

#### FE-02 · Applied coupon and displayed total outlive the inputs that earned them

**P1 · Confirmed · Storefront checkout · Before launch · Phase 4 · 2 engineer-days**

**Source** [ecommerce-storefront/src/app/[subdomain]/checkout/hooks/useCheckoutCoupon.js:29-80](../../ecommerce-storefront/src/app/[subdomain]/checkout/hooks/useCheckoutCoupon.js#L29-L80) · [ecommerce-storefront/src/app/[subdomain]/checkout/hooks/useCheckoutTotals.js:5-20](../../ecommerce-storefront/src/app/[subdomain]/checkout/hooks/useCheckoutTotals.js#L5-L20) · [packages/storefront-renderer/presentation/CheckoutSections.jsx:433-448](../../packages/storefront-renderer/presentation/CheckoutSections.jsx#L433-L448) · [ecommerce-storefront/src/app/[subdomain]/checkout/page.jsx:269](../../ecommerce-storefront/src/app/[subdomain]/checkout/page.jsx#L269) · [ecommerce-storefront/src/app/[subdomain]/checkout/page.jsx:311](../../ecommerce-storefront/src/app/[subdomain]/checkout/page.jsx#L311) · [ecommerce-backend/backend/controllers/promotionController.js:128-151](../../ecommerce-backend/backend/controllers/promotionController.js#L128-L151)

| Review field | Assessment |
|---|---|
| Evidence | The hook stores the last preview until another validation settles. Both submissions send promotionPreview?.code &#124;&#124; promotionCode. The input setter only updates text. |
| Root cause | There is no preview fingerprint, invalidation on edit or ordering guard for delayed validation. |
| Expected behavior | The amount shown and submitted promotion should match the shoppers latest valid code, basket and email. |
| Observed or predicted | Deleting an applied code leaves the discount in place and still submits that code. Changed quantities retain the old amount. Unapplied text can also be submitted. |
| Local check | Stub a 10% coupon for a 100-unit cart. Apply, double the quantity, then erase the code. Compare the preview and both submission branches. |
| Business impact | Checkout surprises or rejected orders. This does not establish incorrect persisted charges. |
| Security impact | No direct security impact established by this UX review. |
| Recommended change | Bind the preview to a basket, price, email and code fingerprint. Discard stale responses, clear previews on edits and submit only a current validated code. |
| Dependencies | Promotion validation response, order summary, guest and customer submitters |
| Regression coverage | Apply and remove, edit address email or quantity, reverse response order, refresh a sale price and test both submitters. |

<a id="fe-03"></a>

#### FE-03 · Checkout treats missing product checks as current cart data

**P1 · Confirmed · Storefront checkout · Before launch · Phase 4 · 3 engineer-days**

**Source** [ecommerce-storefront/src/app/[subdomain]/checkout/hooks/useCheckoutCartProducts.js:10-38](../../ecommerce-storefront/src/app/[subdomain]/checkout/hooks/useCheckoutCartProducts.js#L10-L38) · [packages/storefront-renderer/normalizeProduct.js:26-36](../../packages/storefront-renderer/normalizeProduct.js#L26-L36) · [ecommerce-storefront/src/app/[subdomain]/checkout/page.jsx:78-82](../../ecommerce-storefront/src/app/[subdomain]/checkout/page.jsx#L78-L82) · [ecommerce-storefront/src/app/[subdomain]/checkout/page.jsx:135-151](../../ecommerce-storefront/src/app/[subdomain]/checkout/page.jsx#L135-L151) · [ecommerce-storefront/src/app/[subdomain]/checkout/page.jsx:205-221](../../ecommerce-storefront/src/app/[subdomain]/checkout/page.jsx#L205-L221) · [packages/storefront-renderer/presentation/CheckoutSections.jsx:573-585](../../packages/storefront-renderer/presentation/CheckoutSections.jsx#L573-L585)

| Review field | Assessment |
|---|---|
| Evidence | An unsuccessful batch fetch only logs. Missing products or selected variants preserve item snapshots, and quantity increments have no current stock limit. The checkout intent checks cart length, policies and delivery. |
| Root cause | The product hook exposes a plain map without pending, failed or missing states. |
| Expected behavior | Mark availability and price as pending until checked. Block obsolete lines and offer retry or removal. |
| Observed or predicted | A stored variant ID can continue through the UI with old pricing after the product disappears, a refresh fails or quantity exceeds stock. |
| Local check | In an offline component fixture, preload a cart with an identified option, then return an empty batch or reject it. Review the visible price, quantity controls and submit state. |
| Business impact | Late failures interrupt conversion and shoppers may see prices different from the eventual order. No server acceptance is assumed. |
| Security impact | No direct security impact established by this UX review. |
| Recommended change | Represent each line as pending, ready, changed or unavailable. Reconcile prices and stock by variant and require fresh confirmation when prices change. |
| Dependencies | Batch product response, cart state, checkout and delivery controls |
| Regression coverage | Exercise timeout, deleted product, archived option, stale price, unavailable units and repeated additions of the last unit. |

<a id="fe-24"></a>

#### FE-24 · Storage exceptions can turn a successful order into conflicting feedback

**P1 · High-confidence finding · Storefront checkout · Before launch · Phase 4 · 2 engineer-days**

**Source** [ecommerce-storefront/src/context/CartContext.jsx:20-48](../../ecommerce-storefront/src/context/CartContext.jsx#L20-L48) · [ecommerce-storefront/src/app/[subdomain]/checkout/hooks/useCheckoutCoupon.js:15-27](../../ecommerce-storefront/src/app/[subdomain]/checkout/hooks/useCheckoutCoupon.js#L15-L27) · [ecommerce-storefront/src/app/[subdomain]/checkout/page.jsx:354-374](../../ecommerce-storefront/src/app/[subdomain]/checkout/page.jsx#L354-L374)

| Review field | Assessment |
|---|---|
| Evidence | After the order response, setIsSuccess runs before sessionStorage.removeItem. If removal throws, clearCart is skipped and the general checkout catch emits an error. Cart getItem and setItem are also unguarded. |
| Root cause | Optional browser persistence executes in the critical success path without an independent failure boundary. |
| Expected behavior | A successful order should always clear in-memory cart state and show one confirmation even when storage is unavailable. |
| Observed or predicted | If storage fails during cleanup the shopper can see a confirmation and an error with the cart still populated. Earlier storage exceptions can break loading. |
| Local check | In a fixture let initial reads succeed, return an order ID, then throw only on removeItem. Verify success state, cart state and error feedback. |
| Business impact | Conflicting feedback risks a duplicate shopping attempt. No duplicate persisted order was demonstrated. |
| Security impact | No direct security impact established by this UX review. |
| Recommended change | Separate confirmed order handling from best-effort storage cleanup. Guard reads and writes and provide an in-memory fallback with a clear persistence warning. |
| Dependencies | Cart context, browser storage adapter and order submission |
| Regression coverage | Inject read, quota and cleanup exceptions separately. Assert one confirmed state, empty in-memory cart and no order failure toast. |

### Storefront synchronization

<a id="fe-27"></a>

#### FE-27 · Basic settings and branding updates do not notify open storefronts or stale editors

**P1 · High-confidence finding · Storefront synchronization · Before launch · Phase 4 · 4 engineer-days**

**Source** [ecommerce-admin/src/pages/dashboard/settings/ShopSettings.jsx:75-82](../../ecommerce-admin/src/pages/dashboard/settings/ShopSettings.jsx#L75-L82) · [ecommerce-backend/backend/controllers/basicStoreSettingsController.js:119-167](../../ecommerce-backend/backend/controllers/basicStoreSettingsController.js#L119-L167) · [ecommerce-backend/backend/controllers/storeBrandingController.js:162-176](../../ecommerce-backend/backend/controllers/storeBrandingController.js#L162-L176) · [ecommerce-backend/backend/controllers/storeController.js:120-125](../../ecommerce-backend/backend/controllers/storeController.js#L120-L125) · [ecommerce-storefront/src/lib/storefrontRevisionCheck.js:9-14](../../ecommerce-storefront/src/lib/storefrontRevisionCheck.js#L9-L14) · [ecommerce-admin/src/pages/dashboard/StoreBuilder/StoreBuilderPage.jsx:195-212](../../ecommerce-admin/src/pages/dashboard/StoreBuilder/StoreBuilderPage.jsx#L195-L212) · [ecommerce-backend/backend/services/storeBuilder/storeBuilderService.js:351-366](../../ecommerce-backend/backend/services/storeBuilder/storeBuilderService.js#L351-L366) · [ecommerce-backend/backend/services/storeBuilder/storeBuilderService.js:383-401](../../ecommerce-backend/backend/services/storeBuilder/storeBuilderService.js#L383-L401)

| Review field | Assessment |
|---|---|
| Evidence | Basic settings replaces shop.theme and saves without advancing themeRevision. Branding changes increment branding.version. The public watcher and builder use only themeRevision. Full builder publication replaces the theme at the expected revision. |
| Root cause | Independent settings writers do not share a publication version. Cache invalidation does not inform mounted clients. |
| Expected behavior | Every relevant public settings change should invalidate open views, and an old builder snapshot should never silently reverse a later policy edit. |
| Observed or predicted | A basic policy update can go unnoticed by the revision poll. A subsequent full builder publish from an older snapshot can restore earlier text without meeting the revision conflict condition. A fresh page can see changed settings. |
| Local check | Model an open storefront and builder at revision 7. Save a different refund policy through basic settings, compare revision responses, then trace a full builder color edit using the old snapshot. |
| Business impact | Published policy or brand changes can appear inconsistent. Concurrent editors may inadvertently undo important content. |
| Security impact | No direct security impact established by this UX review. |
| Recommended change | Share a monotonic public revision and expected-version checks across editor paths. Merge only owned fields and refresh public and editor snapshots on changes. |
| Dependencies | Basic settings, branding, revision API, settings cache and builder publish |
| Regression coverage | Verify two-tab policy and design changes, active-page branding refresh, cold reload, one revision increment per change and a conflict on stale publication. |

### Subscriptions

<a id="pl-01"></a>

#### PL-01 · Cancelled subscriptions can still take new orders on platform subdomains

**P1 · Confirmed · Subscriptions · Before launch · Phase 2 · 3 engineer-days**

**Source** [ecommerce-backend/backend/services/billing/superAdminSubscriptionTransitionService.js:135-138](../../ecommerce-backend/backend/services/billing/superAdminSubscriptionTransitionService.js#L135-L138) · [ecommerce-backend/backend/services/billing/superAdminSubscriptionTransitionService.js:163-175](../../ecommerce-backend/backend/services/billing/superAdminSubscriptionTransitionService.js#L163-L175) · [ecommerce-backend/backend/services/billing/subscriptionAccessResolver.js:77-82](../../ecommerce-backend/backend/services/billing/subscriptionAccessResolver.js#L77-L82) · [ecommerce-backend/backend/middlewares/tenant.js:111-136](../../ecommerce-backend/backend/middlewares/tenant.js#L111-L136) · [ecommerce-backend/backend/controllers/publicController.js:66-86](../../ecommerce-backend/backend/controllers/publicController.js#L66-L86) · [ecommerce-backend/backend/controllers/publicController.js:323-329](../../ecommerce-backend/backend/controllers/publicController.js#L323-L329) · [ecommerce-backend/backend/controllers/publicController.js:624-648](../../ecommerce-backend/backend/controllers/publicController.js#L624-L648) · [ecommerce-backend/backend/routes/storefrontRoutes.js:204-209](../../ecommerce-backend/backend/routes/storefrontRoutes.js#L204-L209) · [ecommerce-backend/backend/controllers/orderController.js:244-264](../../ecommerce-backend/backend/controllers/orderController.js#L244-L264) · [ecommerce-backend/backend/controllers/orderController.js:379-387](../../ecommerce-backend/backend/controllers/orderController.js#L379-L387)

| Review field | Assessment |
|---|---|
| Evidence | Cancel sets subscription.status to cancelled. Only suspend deactivates the shop. The resolver denies cancelled access, while both checkout entry points use active shop identity without checking that decision. |
| Root cause | Billing and order admission have different sources of truth. |
| Expected behavior | End new sales at the agreed cut-off and preserve access to existing orders and returns. |
| Observed or predicted | A previously approved shop remains active after cancellation. Neither order creator checks subscription eligibility before writing an order. Custom domains have a separate feature check. |
| Local check | Trace an active approved platform subdomain through cancellation, then inspect each order creator with valid synthetic customer, stock and verification data. |
| Business impact | Customers can commit to orders a closed merchant may no longer service. |
| Security impact | Subscription enforcement gap within one shop. No cross-shop access shown. |
| Recommended change | Enforce a shared sales eligibility decision at order commit with explicit grace and cancellation policy. Keep recovery and after-sales workflows separate. |
| Dependencies | Billing policy, checkout transactions, shop status |
| Regression coverage | Assert both checkout paths reject ended plans without stock or OTP side effects. Check grace, worker offline, renewed, custom domain and historical order access. |

<a id="pl-02"></a>

#### PL-02 · Reactivating a suspended trial creates an active plan with no expiry

**P1 · Confirmed · Subscriptions · Before launch · Phase 2 · 2 engineer-days**

**Source** [ecommerce-backend/backend/services/billing/subscriptionService.js:128-143](../../ecommerce-backend/backend/services/billing/subscriptionService.js#L128-L143) · [ecommerce-backend/backend/services/billing/superAdminSubscriptionTransitionService.js:22-30](../../ecommerce-backend/backend/services/billing/superAdminSubscriptionTransitionService.js#L22-L30) · [ecommerce-backend/backend/services/billing/superAdminSubscriptionTransitionService.js:120-134](../../ecommerce-backend/backend/services/billing/superAdminSubscriptionTransitionService.js#L120-L134) · [ecommerce-backend/backend/services/billing/subscriptionAccessResolver.js:69-82](../../ecommerce-backend/backend/services/billing/subscriptionAccessResolver.js#L69-L82) · [ecommerce-backend/backend/services/billing/billingLifecycleService.js:34-42](../../ecommerce-backend/backend/services/billing/billingLifecycleService.js#L34-L42)

| Review field | Assessment |
|---|---|
| Evidence | A new trial has trialEndsAt only. Reactivate checks currentPeriodEnd only when present and sets status active. Active access explicitly allows a missing currentPeriodEnd. |
| Root cause | The suspension record loses the previous entitlement state and reactivation presumes a paid term. |
| Expected behavior | Resume the original trial until its deadline, or require a bounded new term with authorization. |
| Observed or predicted | An administrator suspending and restoring a trial can unintentionally remove its time limit. The active expiry query looks for dates. |
| Local check | Compare the trial document shape against both transition branches and evaluate the resolver after trialEndsAt. |
| Business impact | Trial access and renewal forecasts become unreliable. |
| Security impact | An authorized platform action can grant excess entitlement. |
| Recommended change | Save prior state and deadlines, resolve them at reactivation, and review existing active rows without a period end. |
| Dependencies | Platform action service, migration and policy for legacy perpetual grants |
| Regression coverage | Test suspend and reactivate before and after trial expiry, active paid, expired paid, grace and explicit perpetual grants. |

<a id="pl-03"></a>

#### PL-03 · Lifecycle writes can overwrite an approved renewal

**P1 · High-confidence finding · Subscriptions · Before launch · Phase 2 · 4 engineer-days**

**Source** [ecommerce-backend/backend/services/billing/billingLifecycleService.js:114-164](../../ecommerce-backend/backend/services/billing/billingLifecycleService.js#L114-L164) · [ecommerce-backend/backend/services/billing/subscriptionService.js:339-382](../../ecommerce-backend/backend/services/billing/subscriptionService.js#L339-L382) · [ecommerce-backend/backend/services/billing/subscriptionService.js:441-448](../../ecommerce-backend/backend/services/billing/subscriptionService.js#L441-L448) · [ecommerce-backend/backend/services/billing/subscriptionService.js:566-590](../../ecommerce-backend/backend/services/billing/subscriptionService.js#L566-L590) · [ecommerce-backend/backend/models/Subscription.js:143-149](../../ecommerce-backend/backend/models/Subscription.js#L143-L149)

| Review field | Assessment |
|---|---|
| Evidence | A batch loads expiring subscriptions before applying transitions. markPastDue and suspendForBilling save those documents without an explicit version or deadline predicate. Shop deactivation is a later write. |
| Root cause | The worker lease excludes other lifecycle runs but does not serialize payment approval. The subscription schema enables timestamps without full optimistic concurrency. |
| Expected behavior | A paid renewal supersedes expiry work for the previous term. |
| Observed or predicted | A worker holding an old document can mark a newly paid tenant past due or suspended. Failure after saving suspended can also leave the shop active and outside future expiry batches. |
| Local check | Model a barrier after the expiry scan, approve a renewal, then resume the stale transition. Separately model a failure between the subscription and shop writes. |
| Business impact | Paid merchants may lose access and require manual reconciliation. |
| Security impact | Billing state is no longer a reliable policy input. |
| Recommended change | Condition the transition on old status, entitlement revision and expiry. Update both records and an event intent in one transaction. Re-read on conflict. |
| Dependencies | Replica-set transactions, subscription and shop state machine |
| Regression coverage | Interleave renewal, cancellation, manual extension and expiry. Assert the newest term survives and faults leave both records unchanged. |

<a id="pl-14"></a>

#### PL-14 · Plan changes and scheduled downgrades overwrite the same work record

**P1 · Confirmed · Subscriptions · Before launch · Phase 2 · 4 engineer-days**

**Source** [ecommerce-backend/backend/services/billing/subscriptionDowngradeService.js:170-197](../../ecommerce-backend/backend/services/billing/subscriptionDowngradeService.js#L170-L197) · [ecommerce-backend/backend/services/billing/subscriptionDowngradeService.js:221-237](../../ecommerce-backend/backend/services/billing/subscriptionDowngradeService.js#L221-L237) · [ecommerce-backend/backend/controllers/superAdminController.js:1089-1112](../../ecommerce-backend/backend/controllers/superAdminController.js#L1089-L1112) · [ecommerce-backend/backend/services/billing/subscriptionEventHandlers.js:94-116](../../ecommerce-backend/backend/services/billing/subscriptionEventHandlers.js#L94-L116) · [ecommerce-backend/backend/services/billing/subscriptionReconciliationService.js:465-501](../../ecommerce-backend/backend/services/billing/subscriptionReconciliationService.js#L465-L501)

| Review field | Assessment |
|---|---|
| Evidence | A downgrade saves its date and retained IDs in subscription.reconciliation. The quota-change handler replaces that object with fresh work and an empty selection. The cancellation lookup checks status only. |
| Root cause | Independent dated transitions and immediate repairs share a mutable single slot. |
| Expected behavior | Preserve scheduled changes across unrelated edits and scope cancellation to the intended operation. |
| Observed or predicted | A global plan edit before a scheduled downgrade replaces its target and selections. A cancellation can also cancel a pending quota repair. |
| Local check | Model a scheduled future downgrade with retained IDs, then a price-only save of the active plan. Compare the reconciliation object before and after event delivery. |
| Business impact | Vendors can lose their chosen downgrade or planned catalog selection. |
| Security impact | Entitlement repairs can be omitted for an individual shop. |
| Recommended change | Persist distinct operation records keyed by shop, type and revision. Require type and operation identity on claim, completion and cancellation. |
| Dependencies | Subscription migration, event dispatch, downgrade scheduler |
| Regression coverage | Combine price updates, quota repairs, cancellation, delayed messages and two scheduled changes. Preserve exactly one valid scheduled target. |

<a id="pl-15"></a>

#### PL-15 · Interrupted plan reconciliation cannot be reclaimed

**P1 · Confirmed · Subscriptions · Before launch · Phase 2 · 4 engineer-days**

**Source** [ecommerce-backend/backend/services/billing/subscriptionDowngradeService.js:256-282](../../ecommerce-backend/backend/services/billing/subscriptionDowngradeService.js#L256-L282) · [ecommerce-backend/backend/services/billing/subscriptionDowngradeService.js:293-330](../../ecommerce-backend/backend/services/billing/subscriptionDowngradeService.js#L293-L330) · [ecommerce-backend/backend/services/billing/subscriptionDowngradeService.js:385-399](../../ecommerce-backend/backend/services/billing/subscriptionDowngradeService.js#L385-L399) · [ecommerce-backend/backend/services/billing/subscriptionReconciliationService.js:509-535](../../ecommerce-backend/backend/services/billing/subscriptionReconciliationService.js#L509-L535) · [ecommerce-backend/backend/services/billing/subscriptionReconciliationService.js:593-606](../../ecommerce-backend/backend/services/billing/subscriptionReconciliationService.js#L593-L606) · [ecommerce-backend/backend/controllers/superAdminOperationsController.js:325-346](../../ecommerce-backend/backend/controllers/superAdminOperationsController.js#L325-L346)

| Review field | Assessment |
|---|---|
| Evidence | Both claimers mark running with a start time. Their scans select only pending or failed. The administrator retry accepts failed or cancelled, excluding stale running work. |
| Root cause | These claims have no expiry or ownership recovery comparable to regular jobs. |
| Expected behavior | A crashed worker must leave resumable work with bounded retries and consistent final ownership. |
| Observed or predicted | Termination after claim can strand a partially reconciled catalog indefinitely with a running record. |
| Local check | Inspect a synthetic record marked running an hour earlier against each claim filter and the retry filter. |
| Business impact | Partial changes to listings, staff or paid capabilities can persist across restarts. |
| Security impact | Residual access and stale policy are possible while reconciliation is incomplete. |
| Recommended change | Add expiring claims, fencing tokens, idempotent checkpoints, explicit recovery controls and a stale-running alert. |
| Dependencies | Durable operation storage, worker and platform operations |
| Regression coverage | Interrupt each stage, resume from a second worker, reject stale completion and assert a fully reconciled shop. |

### Support

<a id="ea-23"></a>

#### EA-23 · Support invitation acceptance is not atomic

**P1 · Confirmed · Support · Before launch · Phase 3 · 3 engineer-days**

**Source** [ecommerce-backend/backend/controllers/supportController.js:846-895](../../ecommerce-backend/backend/controllers/supportController.js#L846-L895)

| Review field | Assessment |
|---|---|
| Evidence | Active Account, User and SupportStaffProfile are created separately before saving invitation consumption. |
| Root cause | No transaction or durable recovery marker spans provisioning. |
| Expected behavior | A grant creates a complete identity once or leaves the invitation usable. |
| Observed or predicted | A profile or invitation write failure can leave active records and a retry blocked by the existing account check. |
| Local check | Inject a mocked profile write failure after the user creation. Compare grant and invite state. |
| Business impact | Manual recovery of partially provisioned support accounts. |
| Security impact | Privileged account state can diverge from the approved invitation. |
| Recommended change | Conditionally consume the pending invitation and create all identity artifacts in one transaction, with an audited repair path. |
| Dependencies | Platform authorization and Mongo transactions |
| Regression coverage | Duplicate acceptance and faults after every write produce one complete account or none. |

<a id="pl-30"></a>

#### PL-30 · Support leads and technical support lack the ticket reader grant used by detail views

**P1 · Confirmed · Support · Before launch · Phase 3 · 1 engineer-day**

**Source** [ecommerce-backend/backend/middlewares/supportAuth.js:3-48](../../ecommerce-backend/backend/middlewares/supportAuth.js#L3-L48) · [ecommerce-backend/backend/middlewares/supportAuth.js:62-71](../../ecommerce-backend/backend/middlewares/supportAuth.js#L62-L71) · [ecommerce-backend/backend/routes/supportRoutes.js:51-60](../../ecommerce-backend/backend/routes/supportRoutes.js#L51-L60)

| Review field | Assessment |
|---|---|
| Evidence | Lead and technical roles receive readAll but not readAssigned. The permission helper checks exact membership or wildcard. Dashboard, list and detail demand readAssigned. |
| Root cause | The route layer assumes a permission hierarchy the resolver does not implement. |
| Expected behavior | A role permitted to read every ticket can load the dashboard and ticket detail while assigned readers remain restricted. |
| Observed or predicted | These two roles can pass the broad queue guard yet receive a denial on dashboard and individual ticket reads. |
| Local check | Evaluate the permission helper against the three reader roles and the dashboard, queue and detail requirements. |
| Business impact | Escalation and triage workflows can stall. |
| Security impact | Availability of authorized support operations. No additional data access was established. |
| Recommended change | Define explicit permission implication for readAll or grant both keys, preserving ticket-level assignment for narrower roles. |
| Dependencies | Support role matrix, controller ownership checks and support UI |
| Regression coverage | Table-test every support role against dashboard, queue and ticket detail, including unassigned and assigned records. |

### Tenancy

<a id="ea-24"></a>

#### EA-24 · Session binding assumes legacy and membership shop records agree

**P1 · High-confidence finding · Tenancy · Before launch · Phase 1 · 3 engineer-days**

**Source** [ecommerce-backend/backend/middlewares/auth.js:24-57](../../ecommerce-backend/backend/middlewares/auth.js#L24-L57) · [ecommerce-backend/backend/middlewares/auth.js:71-87](../../ecommerce-backend/backend/middlewares/auth.js#L71-L87) · [ecommerce-backend/backend/models/ShopMembership.js:37-47](../../ecommerce-backend/backend/models/ShopMembership.js#L37-L47) · [ecommerce-backend/backend/models/User.js:77-96](../../ecommerce-backend/backend/models/User.js#L77-L96)

| Review field | Assessment |
|---|---|
| Evidence | The membership is checked against account and legacy ID and its shop is loaded. Non-storefront requests then use legacyUser.shop_id. |
| Root cause | No equality invariant compares both shop IDs and role sources on this path. |
| Expected behavior | Reject inconsistent records before assigning authority. |
| Observed or predicted | A corrupt or partially migrated pair could validate one shop and select another. No mismatched pair or existing cross-shop access was observed. |
| Local check | Construct an offline invariant test with disagreeing fixture records and require rejection before any downstream operation. |
| Business impact | Identity migrations require extra reconciliation. |
| Security impact | Conditional tenant boundary risk. A proven foreign operation would escalate to P0. |
| Recommended change | Bind identity to a single validated membership, require a matching role and account link, and quarantine inconsistent records. |
| Dependencies | Identity migration, role policy, membership joins |
| Regression coverage | Mismatched shop, role, user, account or disabled membership always denies. Valid multi-shop principals still work. |

### Workers

<a id="pl-18"></a>

#### PL-18 · Renewals can cancel queued courier work without changing shipment status

**P1 · Confirmed · Workers · Before launch · Phase 2 · 3 engineer-days**

**Source** [ecommerce-backend/backend/services/jobQueueService.js:26-39](../../ecommerce-backend/backend/services/jobQueueService.js#L26-L39) · [ecommerce-backend/backend/services/billing/subscriptionService.js:339-361](../../ecommerce-backend/backend/services/billing/subscriptionService.js#L339-L361) · [ecommerce-backend/backend/workers/index.js:87-99](../../ecommerce-backend/backend/workers/index.js#L87-L99) · [ecommerce-backend/backend/workers/index.js:126-149](../../ecommerce-backend/backend/workers/index.js#L126-L149) · [ecommerce-backend/backend/services/workers/jobEntitlementService.js:54-68](../../ecommerce-backend/backend/services/workers/jobEntitlementService.js#L54-L68) · [ecommerce-backend/backend/controllers/courierController.js:340-370](../../ecommerce-backend/backend/controllers/courierController.js#L340-L370) · [ecommerce-backend/backend/controllers/superAdminOperationsController.js:122-141](../../ecommerce-backend/backend/controllers/superAdminOperationsController.js#L122-L141)

| Review field | Assessment |
|---|---|
| Evidence | Jobs retain entitlementVersion. Renewal increments it. Courier jobs are version checked and a mismatch cancels the job before dispatch. The queued order is not updated, and job retry keeps the old version. |
| Root cause | Version changes are treated as automatic revocation irrespective of the current capability and domain state. |
| Expected behavior | Re-evaluate the actual action, run still-valid work once, and make suppression visible and recoverable. |
| Observed or predicted | A routine renewal between enqueue and claim leaves the shipment queued and its job cancelled. An operator retry can be cancelled again. |
| Local check | Model a queued parcel on a still-active plan, advance entitlementVersion by renewal, then follow both worker admission and retry against a mock handler. |
| Business impact | Orders can miss dispatch while the merchant sees a queued shipment. |
| Security impact | Fresh policy must still block genuinely revoked work. |
| Recommended change | Reauthorize each job against present policy, refresh the version on safe continuation and atomically reflect cancellation in the order. Reconcile provider state before retries. |
| Dependencies | Courier state, job schema, renewal policy and operations UI |
| Regression coverage | Exercise same-plan renewal, a true suspension, approval after retry and provider acceptance before acknowledgement. |

<a id="pl-19"></a>

#### PL-19 · A busy worker can starve timers and audit recovery

**P1 · Confirmed · Workers · Before launch · Phase 7 · 3 engineer-days**

**Source** [ecommerce-backend/backend/workers/index.js:202-220](../../ecommerce-backend/backend/workers/index.js#L202-L220) · [ecommerce-backend/backend/workers/index.js:221-253](../../ecommerce-backend/backend/workers/index.js#L221-L253) · [ecommerce-backend/backend/workers/index.js:264-267](../../ecommerce-backend/backend/workers/index.js#L264-L267) · [ecommerce-backend/backend/services/sales/scheduledSaleService.js:252-265](../../ecommerce-backend/backend/services/sales/scheduledSaleService.js#L252-L265)

| Review field | Assessment |
|---|---|
| Evidence | Only the empty-queue branch runs audit recovery, overdue-product scans, sale transitions, retention and general plan repair. Several tasks have no local error handler and can exit the worker. |
| Root cause | Periodic maintenance shares the idle path of a single serial job loop. |
| Expected behavior | Critical scans should run within a bounded interval regardless of backlog and isolate independent failures. |
| Observed or predicted | Continuous ready jobs defer maintenance indefinitely. Billing lifecycle and AI recovery have separate timers. Sale queries also use effective dates, so delayed transitions alone do not prove wrong checkout prices. |
| Local check | Walk a sequence of always-successful queue claims and mark which timed tasks run. Separately model a rejected maintenance scan. |
| Business impact | Stale records, delayed publishing recovery and missing audit materialization can accumulate during high traffic. |
| Security impact | Risk of delayed audit visibility and retention obligations. |
| Recommended change | Give sweeps a bounded time budget or independent leased workers, isolate errors and alert on lag and last successful run. |
| Dependencies | Worker topology, distributed leases, scheduler health metrics |
| Regression coverage | Maintain continuous queue pressure for multiple intervals, inject one failed scan and verify all independent deadlines and liveness. |

<a id="pl-31"></a>

#### PL-31 · A slow mail provider can monopolize the shared worker

**P1 · High-confidence finding · Workers · Before launch · Phase 7 · 2 engineer-days**

**Source** [ecommerce-backend/backend/workers/index.js:183-196](../../ecommerce-backend/backend/workers/index.js#L183-L196) · [ecommerce-backend/backend/workers/index.js:202-220](../../ecommerce-backend/backend/workers/index.js#L202-L220) · [ecommerce-backend/backend/services/mail/campaignReconciliationService.js:8-27](../../ecommerce-backend/backend/services/mail/campaignReconciliationService.js#L8-L27) · [ecommerce-backend/backend/services/mail/campaignReconciliationService.js:53-67](../../ecommerce-backend/backend/services/mail/campaignReconciliationService.js#L53-L67) · [ecommerce-backend/backend/services/mail/providers/resendProvider.js:35-40](../../ecommerce-backend/backend/services/mail/providers/resendProvider.js#L35-L40)

| Review field | Assessment |
|---|---|
| Evidence | Before claiming ordinary jobs, the loop awaits two serial polls of up to 20 records each with ten-second request timeouts. It sets the next poll one minute from the start. |
| Root cause | Slow remote reconciliation runs inline with billing and dispatch on a shared worker. |
| Expected behavior | Limit reconciliation time independently so new orders, notifications and other queues progress during a provider outage. |
| Observed or predicted | With 40 eligible timed-out lookups the configured timeout budget can approach 400 seconds per pass. A large backlog may trigger another poll after just one ordinary job. This is arithmetic, not a measurement. |
| Local check | Use a mock clock and a provider that consumes its timeout for every eligible row. Compare the next scheduled timestamp with the next ordinary job claim. |
| Business impact | Delayed order receipts and courier dispatch during a mail incident. |
| Security impact | External provider failures can affect unrelated tenant workloads. |
| Recommended change | Isolate provider recovery, cap elapsed time per pass, use bounded parallelism and back off on persistent provider failure. |
| Dependencies | Worker scheduling, provider timeout policy and backlog metrics |
| Regression coverage | Simulate 40 timeouts and sustained backlog. Assert bounded lag for a concurrent ordinary job and independent billing scans. |

## P2 · 61 findings

### AI

<a id="pl-25"></a>

#### PL-25 · AI request replay ignores uploaded image fields

**P2 · Confirmed · AI · Before launch · Phase 3 · 1 engineer-day**

**Source** [ecommerce-backend/backend/routes/adminRoutes.js:319-332](../../ecommerce-backend/backend/routes/adminRoutes.js#L319-L332) · [ecommerce-backend/backend/controllers/productController.js:267-283](../../ecommerce-backend/backend/controllers/productController.js#L267-L283) · [ecommerce-backend/backend/services/ai/aiOperationIdentity.js:28-31](../../ecommerce-backend/backend/services/ai/aiOperationIdentity.js#L28-L31) · [ecommerce-backend/backend/services/ai/aiGenerationPolicyService.js:27-32](../../ecommerce-backend/backend/services/ai/aiGenerationPolicyService.js#L27-L32) · [ecommerce-backend/backend/services/ai/aiGenerationPolicyService.js:45-52](../../ecommerce-backend/backend/services/ai/aiGenerationPolicyService.js#L45-L52) · [ecommerce-backend/backend/controllers/productController.js:315-317](../../ecommerce-backend/backend/controllers/productController.js#L315-L317)

| Review field | Assessment |
|---|---|
| Evidence | The multipart route populates req.files.image and req.files.images. The input hash only includes req.file.buffer. Duplicate comparison happens before provider context binding. |
| Root cause | Operation identity and actual image extraction use different request shapes. |
| Expected behavior | Operation identity must include every effective image in order. A changed image must conflict with a prior operation ID. |
| Observed or predicted | With the same body and ID a different uploaded image can replay old generated content. The shop and feature remain in scope. |
| Local check | Compare the two hash inputs for fixtures differing only in one file buffer, then follow the completed replay branch. |
| Business impact | Incorrect product copy or image descriptions can be reused silently. |
| Security impact | Within-shop result integrity risk. No cross-shop replay was shown. |
| Recommended change | Normalize the effective upload list once and bind ordered content digests and MIME types into the operation hash. Version the contract. |
| Dependencies | Multipart parser, image normalization and retry client |
| Regression coverage | Test single and multiple files, reordered photos, changed bytes with equal metadata, same bytes repeated and different shops. |

<a id="pl-27"></a>

#### PL-27 · Successful-generation limits do not bound provider spend

**P2 · Confirmed · AI · Before launch · Phase 7 · 3 engineer-days**

**Source** [ecommerce-backend/backend/config/subscriptionPlans.js:185-191](../../ecommerce-backend/backend/config/subscriptionPlans.js#L185-L191) · [ecommerce-backend/backend/services/ai/aiGenerationPolicyService.js:70-76](../../ecommerce-backend/backend/services/ai/aiGenerationPolicyService.js#L70-L76) · [ecommerce-backend/backend/services/ai/aiGenerationPolicyService.js:93-102](../../ecommerce-backend/backend/services/ai/aiGenerationPolicyService.js#L93-L102) · [ecommerce-backend/backend/services/ai/openaiProviderAdapter.js:125-134](../../ecommerce-backend/backend/services/ai/openaiProviderAdapter.js#L125-L134) · [ecommerce-backend/backend/services/ai/openaiProviderAdapter.js:151-162](../../ecommerce-backend/backend/services/ai/openaiProviderAdapter.js#L151-L162) · [ecommerce-backend/backend/services/ai/aiHealthService.js:27-34](../../ecommerce-backend/backend/services/ai/aiHealthService.js#L27-L34) · [ecommerce-backend/backend/routes/adminRoutes.js:347-355](../../ecommerce-backend/backend/routes/adminRoutes.js#L347-L355)

| Review field | Assessment |
|---|---|
| Evidence | Only a provider-sourced completion consumes a unit. Fallback, mixed and failed cases release it. A product operation can include research and two writing attempts. Pro has no weekly unit ceiling. Health reports tokens and a null provider cost. |
| Root cause | Product quota and cost control are separate concerns. The application limits concurrent requests and per-operation work but has no cumulative attempt or token budget. |
| Expected behavior | Cap variable provider exposure independently of merchant-visible success credits. |
| Observed or predicted | Repeated non-consuming attempts can still involve provider work. Account-level budgets and actual spend were not checked. |
| Local check | With a mock adapter, count attempts and reported tokens across weak output, fallback, timeout and success. Compare these with consumed units. |
| Business impact | Merchant activity can create costs beyond the unit plan. Actual charge magnitude is unknown. |
| Security impact | Resource-consumption risk across a shared provider account. |
| Recommended change | Set provider budget alerts and enforce per-shop and global attempt or token budgets. Include unknown outcomes and tool costs separately from success credits. |
| Dependencies | AI accounting, provider spend policy and operations telemetry |
| Regression coverage | Exercise unknown usage, tool calls, retries, concurrency, multiple replicas and a budget cut-off while checkout remains available. |

<a id="pl-28"></a>

#### PL-28 · AI content for deleted products continues occupying unusable slots

**P2 · Confirmed · AI · Deferrable · Phase 5 · 2 engineer-days**

**Source** [ecommerce-backend/backend/controllers/productController.js:1076-1094](../../ecommerce-backend/backend/controllers/productController.js#L1076-L1094) · [ecommerce-backend/backend/services/ai/aiEntityService.js:4-9](../../ecommerce-backend/backend/services/ai/aiEntityService.js#L4-L9) · [ecommerce-backend/backend/services/ai/aiContentHistoryService.js:8-13](../../ecommerce-backend/backend/services/ai/aiContentHistoryService.js#L8-L13) · [ecommerce-backend/backend/services/ai/aiCampaignDraftService.js:8-21](../../ecommerce-backend/backend/services/ai/aiCampaignDraftService.js#L8-L21) · [ecommerce-backend/backend/controllers/aiMerchantContentController.js:18-22](../../ecommerce-backend/backend/controllers/aiMerchantContentController.js#L18-L22) · [ecommerce-backend/backend/services/ai/aiContentStorage.js:23-33](../../ecommerce-backend/backend/services/ai/aiContentStorage.js#L23-L33)

| Review field | Assessment |
|---|---|
| Evidence | History and campaign deletion load a live, non-deleted product. Removing a product sets isDeleted. The fixed 50 slots count all unexpired saved entries regardless of product availability. |
| Root cause | Removal reuses the live-product read check for a tenant-owned saved record. |
| Expected behavior | Merchants should be able to discard or reclaim saved content for removed products safely. |
| Observed or predicted | Saved entries remain inaccessible through normal review and deletion yet consume capacity until expiration. |
| Local check | Trace deletion of a product with saved history and a campaign draft, then evaluate slot allocation at capacity. |
| Business impact | AI tools can appear full without a recoverable merchant workflow. |
| Security impact | Retention extends beyond product removal until the configured expiry. |
| Recommended change | Allow scoped disposal by saved record and shop, or enqueue cleanup after product deletion under retention policy. |
| Dependencies | Product soft deletion, AI saved records and retention |
| Regression coverage | Fill slots on a synthetic shop, delete products, reclaim content, reject foreign record IDs and verify TTL fallback. |

### Analytics

<a id="ea-18"></a>

#### EA-18 · Growth conversion counts cart lines as orders

**P2 · Confirmed · Analytics · Deferrable · Phase 2 · 2 engineer-days**

**Source** [ecommerce-storefront/src/app/[subdomain]/checkout/page.jsx:333-352](../../ecommerce-storefront/src/app/[subdomain]/checkout/page.jsx#L333-L352) · [ecommerce-backend/backend/controllers/growthController.js:206-244](../../ecommerce-backend/backend/controllers/growthController.js#L206-L244)

| Review field | Assessment |
|---|---|
| Evidence | The client emits order_placed inside cartItems.forEach. Growth sums one for every matching event. |
| Root cause | Line and order events have the same grain. |
| Expected behavior | One checkout contributes exactly one conversion, with separate per-product metrics. |
| Observed or predicted | Three distinct cart lines add three orders to the aggregate if all events arrive. |
| Local check | Trace a three-line fixture with one order identifier through the group sum. |
| Business impact | Misleading conversion and marketing spend decisions. This does not prove ledger revenue triples. |
| Security impact | Analytics integrity only. |
| Recommended change | Emit one server-confirmed order event, store separate item events, deduplicate by shop and order and annotate historical metrics. |
| Dependencies | Event schema and checkout outbox |
| Regression coverage | A multi-item order and retried event contribute exactly one conversion while product participation is retained. |

<a id="ea-19"></a>

#### EA-19 · Anonymous telemetry accepts unverified business and identity references

**P2 · Confirmed · Analytics · Before launch · Phase 3 · 3 engineer-days**

**Source** [ecommerce-backend/backend/controllers/analyticsEventController.js:20-34](../../ecommerce-backend/backend/controllers/analyticsEventController.js#L20-L34) · [ecommerce-backend/backend/controllers/analyticsEventController.js:63-112](../../ecommerce-backend/backend/controllers/analyticsEventController.js#L63-L112) · [ecommerce-backend/backend/controllers/growthController.js:159-175](../../ecommerce-backend/backend/controllers/growthController.js#L159-L175)

| Review field | Assessment |
|---|---|
| Evidence | The controller resolves a public store selector and casts optional customer, order and product IDs. Metadata is stored as supplied. |
| Root cause | Activity collection has no distinction between browser claims and verified server events. |
| Expected behavior | Business events are authoritative and foreign references cannot enter tenant metrics. |
| Observed or predicted | Syntactically valid IDs and values are recorded with no ownership lookup at this boundary. |
| Local check | Review the input-to-document mapping for a synthetic event containing an unresolvable reference. |
| Business impact | Recommendations can be based on unverifiable signals. |
| Security impact | Integrity and data minimization risk. A public event is not proof of a private read. |
| Recommended change | Allowlist minimal browser fields and validate tenant-owned references. Derive authoritative order and identity fields on the server. |
| Dependencies | EA-18 and consent policy |
| Regression coverage | Ignore unverified order claims and unrelated references, enforce metadata size and preserve anonymous browsing. |

### Billing reports

<a id="pl-32"></a>

#### PL-32 · Subscription refund reporting uses mutable timestamps and full payment amounts

**P2 · Confirmed · Billing reports · Before launch · Phase 2 · 3 engineer-days**

**Source** [ecommerce-backend/backend/controllers/billingController.js:790-808](../../ecommerce-backend/backend/controllers/billingController.js#L790-L808) · [ecommerce-backend/backend/controllers/billingController.js:841-845](../../ecommerce-backend/backend/controllers/billingController.js#L841-L845) · [ecommerce-backend/backend/models/PaymentTransaction.js:37-42](../../ecommerce-backend/backend/models/PaymentTransaction.js#L37-L42) · [ecommerce-backend/backend/models/PaymentTransaction.js:58-85](../../ecommerce-backend/backend/models/PaymentTransaction.js#L58-L85) · [ecommerce-backend/backend/routes/superAdminBillingRoutes.js:33-46](../../ecommerce-backend/backend/routes/superAdminBillingRoutes.js#L33-L46) · [docs/billing-hardening-2026-10-23.md:37](../../docs/billing-hardening-2026-10-23.md#L37)

| Review field | Assessment |
|---|---|
| Evidence | Net collected subtracts payment amounts where status is refunded and updatedAt falls in the month. The payment schema stores no refund amount or event time. The billing routes expose approval and rejection only. |
| Root cause | Status snapshots substitute for immutable refund entries. |
| Expected behavior | Base monthly net collections on immutable dated full and partial refunds or clearly label refunds unsupported. |
| Observed or predicted | An edited refunded record can shift months and only a full payment can be subtracted. No current refund write flow was found. Historical data and external procedures are unknown. |
| Local check | Compare a synthetic partial refund and a refund edited after a month boundary against the grouping formula. |
| Business impact | Net subscription collection reports cannot reliably support refund reconciliation. |
| Security impact | Financial auditability gap without evidence of live losses. |
| Recommended change | Add refund facts with effective date, amount, currency, immutable source identity and approved actor. Until then disclose the limitation in reporting. |
| Dependencies | Finance definitions, payment history and monthly reporting timezone |
| Regression coverage | Test full, partial, repeated and cross-month refunds, note-only edits, timezone boundaries and a reconciled closing total. |

### Caching

<a id="co-40"></a>

#### CO-40 · Stock-changing orders do not invalidate storefront bootstrap snapshots

**P2 · Confirmed · Caching · Deferrable · Phase 5 · 1 engineer-day**

**Source** [ecommerce-backend/backend/controllers/storeController.js:33](../../ecommerce-backend/backend/controllers/storeController.js#L33) · [ecommerce-backend/backend/controllers/storeController.js:184-201](../../ecommerce-backend/backend/controllers/storeController.js#L184-L201) · [ecommerce-backend/backend/controllers/storeController.js:360-384](../../ecommerce-backend/backend/controllers/storeController.js#L360-L384) · [ecommerce-backend/backend/controllers/orderController.js:431-434](../../ecommerce-backend/backend/controllers/orderController.js#L431-L434) · [ecommerce-backend/backend/controllers/publicController.js:695-698](../../ecommerce-backend/backend/controllers/publicController.js#L695-L698) · [ecommerce-backend/backend/controllers/publicController.js:1181-1185](../../ecommerce-backend/backend/controllers/publicController.js#L1181-L1185) · [ecommerce-backend/backend/controllers/returnController.js:280-283](../../ecommerce-backend/backend/controllers/returnController.js#L280-L283) · [ecommerce-backend/backend/controllers/inventory.js:60-61](../../ecommerce-backend/backend/controllers/inventory.js#L60-L61)

| Review field | Assessment |
|---|---|
| Evidence | Order, cancellation and return paths invalidate overview only. Manual inventory updates also invalidate storefront entries. Bootstrap stores product cards for 60 seconds. |
| Root cause | Stock invalidation is defined separately per mutation path. |
| Expected behavior | A committed stock movement should invalidate affected availability snapshots consistently. |
| Observed or predicted | A warmed bootstrap can still show a last unit sold or a restocked product as unavailable until expiry. Checkout still checks stock. |
| Local check | Read the cache key and TTL, then trace a last-unit purchase and a cancellation with no shop revision change. |
| Business impact | Customers encounter disappointing checkout failures or miss newly available stock. |
| Security impact | No cross-tenant pollution is indicated. This is a same-shop freshness problem. |
| Recommended change | Publish one post-commit inventory invalidation event or use a per-shop stock revision for shared snapshots. |
| Dependencies | Shared cache policy and inventory event delivery |
| Regression coverage | Check last unit, cancellation, return and manual edits on multiple app instances. |

<a id="pl-22"></a>

#### PL-22 · Process-local caching retains expired entries and misses peer invalidations

**P2 · Confirmed · Caching · Deferrable · Phase 5 · 2 engineer-days**

**Source** [ecommerce-backend/backend/services/cacheService.js:1-10](../../ecommerce-backend/backend/services/cacheService.js#L1-L10) · [ecommerce-backend/backend/services/cacheService.js:20-56](../../ecommerce-backend/backend/services/cacheService.js#L20-L56) · [ecommerce-backend/backend/services/cacheService.js:73-94](../../ecommerce-backend/backend/services/cacheService.js#L73-L94) · [ecommerce-backend/backend/controllers/storeController.js:184-201](../../ecommerce-backend/backend/controllers/storeController.js#L184-L201) · [ecommerce-backend/backend/controllers/storeController.js:384](../../ecommerce-backend/backend/controllers/storeController.js#L384) · [ecommerce-backend/backend/services/orders/orderAnalyticsService.js:133-134](../../ecommerce-backend/backend/services/orders/orderAnalyticsService.js#L133-L134)

| Review field | Assessment |
|---|---|
| Evidence | Without REDIS_URL the fallback Map removes expired entries only on a matching read or explicit invalidation. Keys include filters, queries or dates. Redis pattern deletion queues every matching key in one pipeline. |
| Root cause | No capacity bound or periodic eviction for the local fallback, and no invalidation transport across processes. |
| Expected behavior | Keep memory bounded and ensure worker writes propagate to readers within a defined freshness budget. |
| Observed or predicted | One-off searches leave expired values allocated. Local invalidation cannot reach other replicas. Redis mode avoids this Map but each pattern scan traverses the keyspace. |
| Local check | Trace two process-local caches through a write and invalidate. Then consider many distinct expired search keys that are never reused. |
| Business impact | Stale pages until TTL and memory pressure under varied searches. |
| Security impact | Availability concern. Keys inspected contain a shop ID and no cross-tenant cache hit was shown. |
| Recommended change | Disable caching on multi-replica deployments without shared storage or use a bounded TTL cache. Prefer revision-based keys and bounded scan batches. |
| Dependencies | Cache configuration, worker and API replicas |
| Regression coverage | Vary filters across shops, expire entries without rereading, invalidate from a worker and simulate Redis loss. |

### Catalog

<a id="co-28"></a>

#### CO-28 · Category rename disconnects category-scoped coupons

**P2 · Confirmed · Catalog · Deferrable · Phase 2 · 2 engineer-days**

**Source** [ecommerce-backend/backend/controllers/categoryController.js:319-353](../../ecommerce-backend/backend/controllers/categoryController.js#L319-L353) · [ecommerce-backend/backend/models/Promotion.js:63-68](../../ecommerce-backend/backend/models/Promotion.js#L63-L68) · [ecommerce-backend/backend/services/promotionService.js:72-76](../../ecommerce-backend/backend/services/promotionService.js#L72-L76)

| Review field | Assessment |
|---|---|
| Evidence | Category rename updates product labels and redirect history only. Coupon matching compares category text. |
| Root cause | The offer stores a denormalized mutable category name. |
| Expected behavior | Existing category offers should follow a rename or require explicit re-selection. |
| Observed or predicted | A rename changing the normalized category leaves old offer labels unmatched. Reusing the old label may apply them to different products. |
| Local check | Rename a fixture category used by one promotion and inspect the eligible product set before and after. |
| Business impact | Merchant campaigns fail or become attached to the wrong merchandise. |
| Security impact | No new access identified. Discount scope can drift. |
| Recommended change | Use stable category IDs or migrate in-scope promotion references in the rename transaction. |
| Dependencies | Promotion scope and category migration |
| Regression coverage | Cover normalized rename, label reuse, merchant separation, active offers and rollback. |

<a id="co-29"></a>

#### CO-29 · Product cards expose internal media state and disagree on restricted images

**P2 · Confirmed · Catalog · Before launch · Phase 3 · 2 engineer-days**

**Source** [ecommerce-backend/backend/services/publicProductSerializer.js:13-25](../../ecommerce-backend/backend/services/publicProductSerializer.js#L13-L25) · [ecommerce-backend/backend/services/publicProductSerializer.js:112-148](../../ecommerce-backend/backend/services/publicProductSerializer.js#L112-L148) · [ecommerce-backend/backend/services/products/productQueryService.js:172-196](../../ecommerce-backend/backend/services/products/productQueryService.js#L172-L196) · [ecommerce-backend/backend/controllers/productController.js:513-531](../../ecommerce-backend/backend/controllers/productController.js#L513-L531) · [ecommerce-backend/backend/controllers/publicController.js:790-824](../../ecommerce-backend/backend/controllers/publicController.js#L790-L824) · [ecommerce-backend/backend/services/billing/subscriptionReconciliationService.js:135-143](../../ecommerce-backend/backend/services/billing/subscriptionReconciliationService.js#L135-L143)

| Review field | Assessment |
|---|---|
| Evidence | The common projection includes entitlementMedia. Product list sends pagedProducts directly, while legacy shop projection omits the marker before sanitization. The serializer needs it to enforce visibility and then removes it. |
| Root cause | Public endpoints return different projections and apply the media policy inconsistently. |
| Expected behavior | Expose only approved media and no plan metadata on every public product surface. |
| Observed or predicted | The list can reveal plan and media restriction fields. A first image outside the allowed set can survive a list projection. Edits may retain stale visibleSources until reconciliation. |
| Local check | Compare a restricted fixture with cover and first image differing across list, detail, bootstrap and legacy shop responses. |
| Business impact | Inconsistent branding and downgrade behavior. |
| Security impact | Unnecessary plan metadata exposure and inconsistent media restrictions inside one store. |
| Recommended change | Apply one allowlisted DTO to all public outputs. Recompute permitted media on edits before choosing card thumbnails. |
| Dependencies | Entitlement reconciliation, product editor and renderer |
| Regression coverage | Compare every public representation after downgrade, replacing images, hidden variants and covering with a non-first image. |

<a id="co-30"></a>

#### CO-30 · Stock and discount filters disagree between bootstrap, lists and collections

**P2 · Confirmed · Catalog · Deferrable · Phase 4 · 2 engineer-days**

**Source** [ecommerce-backend/backend/controllers/storeController.js:221-250](../../ecommerce-backend/backend/controllers/storeController.js#L221-L250) · [ecommerce-backend/backend/services/products/productQueryService.js:145-150](../../ecommerce-backend/backend/services/products/productQueryService.js#L145-L150) · [ecommerce-backend/backend/services/publicProductSerializer.js:1-11](../../ecommerce-backend/backend/services/publicProductSerializer.js#L1-L11) · [ecommerce-backend/backend/controllers/productController.js:489-501](../../ecommerce-backend/backend/controllers/productController.js#L489-L501) · [ecommerce-backend/backend/services/collections/collectionProductFilters.js:8-16](../../ecommerce-backend/backend/services/collections/collectionProductFilters.js#L8-L16)

| Review field | Assessment |
|---|---|
| Evidence | The initial stock filter sums all variants, while card projections count active variants. Collection sale filtering falls back to sellingPrice. Main list compares against zero if compareAt is absent. Bootstrap filters base price before sales. |
| Root cause | Multiple paths implement different definitions of availability and discount. |
| Expected behavior | The same filters return the same eligible products across landing, list and collection pages. |
| Observed or predicted | An unavailable variant with stock can hide a sold-out product from the out-of-stock query. A normal product discount may count as a sale only in collections. |
| Local check | Compare an active zero-stock variant plus archived stock, then a discounted product with no scheduled sale, across all three paths. |
| Business impact | Missed merchandise, contradictory counts and confusing navigation. |
| Security impact | No added access identified. |
| Recommended change | Standardize active-variant stock, compare-at and effective-price expressions before pagination. |
| Dependencies | CO-22 and product filtering queries |
| Regression coverage | Check inactive stock, single discounts, scheduled overlaps, min/max filters and page continuity. |

<a id="co-46"></a>

#### CO-46 · The product API accepts tax and quantity policies that checkout ignores

**P2 · Confirmed · Catalog · Before launch · Phase 2 · 2 engineer-days**

**Source** [ecommerce-backend/backend/validations/productValidation.js:54-73](../../ecommerce-backend/backend/validations/productValidation.js#L54-L73) · [ecommerce-backend/backend/models/Product.js:63-96](../../ecommerce-backend/backend/models/Product.js#L63-L96) · [ecommerce-backend/backend/services/inventoryStockService.js:67-92](../../ecommerce-backend/backend/services/inventoryStockService.js#L67-L92) · [ecommerce-backend/backend/controllers/publicController.js:618-634](../../ecommerce-backend/backend/controllers/publicController.js#L618-L634) · [ecommerce-backend/backend/controllers/orderController.js:376-388](../../ecommerce-backend/backend/controllers/orderController.js#L376-L388) · [ecommerce-backend/backend/models/Order.js:365-369](../../ecommerce-backend/backend/models/Order.js#L365-L369)

| Review field | Assessment |
|---|---|
| Evidence | Variant tax rate, taxable, trackQuantity and allowOversell can be configured. Checkout always performs stock checks and deductions. Guest tax is zero and authenticated tax defaults to zero. |
| Root cause | Stored variant settings do not drive the order policy. |
| Expected behavior | Reject or clearly disable unsupported settings. If enabled, use them consistently during quoting and ordering. |
| Observed or predicted | An explicitly configured rate has no effect on tax. A nontracked product still requires stock. No particular tax obligation is inferred. |
| Local check | Compare fixtures with and without nondefault settings through the same pricing and stock branches. |
| Business impact | Merchants relying on the API may misconfigure inventory or expect charges the app does not compute. |
| Security impact | No added access. Commercial configuration is misleading. |
| Recommended change | Document supported policies and reject unsupported combinations until implemented. Establish tax-inclusive or exclusive accounting before launch. |
| Dependencies | Merchant product policy and tax configuration decision |
| Regression coverage | Check nontracked, reserved, oversell and taxable scenarios against the published API contract. |

### Catalog performance

<a id="co-38"></a>

#### CO-38 · Storefront filtering loads entire catalogs before slicing a page

**P2 · Confirmed · Catalog performance · Deferrable · Phase 5 · 4 engineer-days**

**Source** [ecommerce-backend/backend/controllers/productController.js:452-486](../../ecommerce-backend/backend/controllers/productController.js#L452-L486) · [ecommerce-backend/backend/controllers/productController.js:489-516](../../ecommerce-backend/backend/controllers/productController.js#L489-L516) · [ecommerce-backend/backend/controllers/collectionController.js:357-371](../../ecommerce-backend/backend/controllers/collectionController.js#L357-L371) · [ecommerce-backend/backend/services/sales/scheduledSaleService.js:270-290](../../ecommerce-backend/backend/services/sales/scheduledSaleService.js#L270-L290) · [ecommerce-backend/backend/controllers/publicController.js:740-745](../../ecommerce-backend/backend/controllers/publicController.js#L740-L745)

| Review field | Assessment |
|---|---|
| Evidence | Sale, price and stock filters remove aggregation pagination before in-process filtering. Membership scans use repeated array includes. The legacy page size is not capped. |
| Root cause | Computed pricing and stock are unavailable to the first-stage paginated query. |
| Expected behavior | Page cost should remain bounded by a controlled candidate set and indexed effective fields. |
| Observed or predicted | A nine-product response can require fetching and pricing every match plus collection membership. Large merchants can consume disproportionate memory and CPU. |
| Local check | Compare query stages for unfiltered and price-sorted fixtures with 10,000 candidates. Count documents before the final slice. |
| Business impact | Response latency and shared API capacity degrade at higher catalog sizes. |
| Security impact | Resource consumption risk. No load test was performed. |
| Recommended change | Use indexed effective-price snapshots or server aggregation, bounded cursor pagination and a Set for membership matching. Cap legacy limits. |
| Dependencies | CO-22, CO-30, scheduled sale invalidation and query plans |
| Regression coverage | Verify complete stable pages, matched filters and memory at multiple catalog sizes. |

### Customer account

<a id="fe-17"></a>

#### FE-17 · Customer order history reports an empty account after a failed fetch

**P2 · Confirmed · Customer account · Deferrable · Phase 4 · 1 engineer-day**

**Source** [ecommerce-storefront/src/app/[subdomain]/account/page.jsx:32-33](../../ecommerce-storefront/src/app/[subdomain]/account/page.jsx#L32-L33) · [ecommerce-storefront/src/app/[subdomain]/account/page.jsx:76-94](../../ecommerce-storefront/src/app/[subdomain]/account/page.jsx#L76-L94) · [ecommerce-storefront/src/app/[subdomain]/account/page.jsx:216-221](../../ecommerce-storefront/src/app/[subdomain]/account/page.jsx#L216-L221) · [ecommerce-storefront/src/components/account/CustomerDashboard.jsx:39](../../ecommerce-storefront/src/components/account/CustomerDashboard.jsx#L39) · [ecommerce-storefront/src/components/account/CustomerTabs.jsx:23-31](../../ecommerce-storefront/src/components/account/CustomerTabs.jsx#L23-L31)

| Review field | Assessment |
|---|---|
| Evidence | The order list starts empty. A failed my-orders GET only logs and ends loading. OrderHistoryTab uses a zero-length array to claim the shopper has never placed an order. |
| Root cause | The list has no error state or retry callback. |
| Expected behavior | Show order history unavailable on failure. Reserve the empty state for a successful empty result. |
| Observed or predicted | A shopper with a real order sees a prompt to start shopping when retrieval fails. |
| Local check | Use an account fixture with an existing order and a rejected initial history request. Compare it with a 200 response containing no orders. |
| Business impact | Shoppers can mistake a lookup problem for a failed order and contact support or reorder. |
| Security impact | No direct security impact established by this UX review. |
| Recommended change | Pass an error state and retry action to the history tab and retain prior data with a freshness warning. |
| Dependencies | Account page and customer dashboard |
| Regression coverage | Check initial failure, successful empty history, refresh failure, recovery, and switching account views. |

<a id="fe-18"></a>

#### FE-18 · Order history loses option details and cannot explain discounted totals

**P2 · Confirmed · Customer account · Deferrable · Phase 4 · 1 engineer-day**

**Source** [ecommerce-storefront/src/components/account/CustomerTabs.jsx:112-151](../../ecommerce-storefront/src/components/account/CustomerTabs.jsx#L112-L151) · [ecommerce-backend/backend/models/Order.js:32-57](../../ecommerce-backend/backend/models/Order.js#L32-L57) · [ecommerce-backend/backend/models/Order.js:518-524](../../ecommerce-backend/backend/models/Order.js#L518-L524) · [ecommerce-backend/backend/services/orderPrivacyService.js:7-21](../../ecommerce-backend/backend/services/orderPrivacyService.js#L7-L21) · [ecommerce-backend/backend/controllers/orderController.js:191-200](../../ecommerce-backend/backend/controllers/orderController.js#L191-L200)

| Review field | Assessment |
|---|---|
| Evidence | Order items expose attributes at the item root. The tab reads item.variant.attributes. The summary shows subtotal &#124;&#124; total and shipping but omits discount and tax. |
| Root cause | The presentation model and the order snapshot have different field shapes and pricing conventions. |
| Expected behavior | Show the purchased attributes, actual zero subtotal and applicable financial adjustments. |
| Observed or predicted | For a subtotal of 100, discount of 20 and shipping of 10, the visible lines show 100 and 10 with a total of 90. A zero subtotal with shipping falls back to the total. |
| Local check | Render a stored order with item.attributes, a coupon and shipping. Repeat with free merchandise and nonzero shipping. |
| Business impact | Shoppers cannot reconcile a bill or verify which option they purchased. The stored order is unaffected. |
| Security impact | No direct security impact established by this UX review. |
| Recommended change | Define a typed order display adapter and display each nonzero pricing adjustment. Use nullish fallback on zero-valued fields. |
| Dependencies | Customer order response and order history view |
| Regression coverage | Compare order summary with persisted snapshot for discounts, free items, tax, shipping and two variants of one product. |

### Customer messaging

<a id="co-48"></a>

#### CO-48 · Campaign and customer requests materialize full tenant populations

**P2 · Confirmed · Customer messaging · Deferrable · Phase 5 · 4 engineer-days**

**Source** [ecommerce-backend/backend/controllers/userController.js:82-114](../../ecommerce-backend/backend/controllers/userController.js#L82-L114) · [ecommerce-backend/backend/services/customerEmailCampaignService.js:72-107](../../ecommerce-backend/backend/services/customerEmailCampaignService.js#L72-L107) · [ecommerce-backend/backend/services/customerEmailCampaignService.js:226-230](../../ecommerce-backend/backend/services/customerEmailCampaignService.js#L226-L230) · [ecommerce-backend/backend/services/customerEmailCampaignService.js:239-269](../../ecommerce-backend/backend/services/customerEmailCampaignService.js#L239-L269) · [ecommerce-backend/backend/services/orders/orderQueryService.js:12-17](../../ecommerce-backend/backend/services/orders/orderQueryService.js#L12-L17)

| Review field | Assessment |
|---|---|
| Evidence | Customer listing without pagination fetches all profiles. Campaign snapshotting loads every recipient before batching inserts. The worker again loads all pending recipients and checks them serially. Customer history has no page cap. |
| Root cause | Interactive and worker paths lack bounded iteration for large shops. |
| Expected behavior | Use bounded page sizes, streaming snapshots and resumable worker batches. |
| Observed or predicted | Large lists retain customer data and hydrated recipient documents in memory across slow provider calls. Actual memory costs are unmeasured. |
| Local check | Count loaded documents and loop operations for a synthetic 50,000-recipient campaign with no outbound mail. |
| Business impact | Higher worker latency and uneven service between merchants. |
| Security impact | Excess customer data resides in memory and failures can delay other jobs. |
| Recommended change | Require pagination, project minimal fields, stream recipient selection and split campaigns into resumable claim batches while rechecking consent. |
| Dependencies | CO-42, API clients, job lease and provider throttling |
| Regression coverage | Exercise large lists, bounded heap, cancellation, mid-campaign opt-out and retry after lease expiry. |

### Dashboard access

<a id="ea-06"></a>

#### EA-06 · Users with several merchant roles cannot select a shop on admin login

**P2 · Confirmed · Dashboard access · Deferrable · Phase 4 · 3 engineer-days**

**Source** [ecommerce-backend/backend/controllers/authController.js:852-863](../../ecommerce-backend/backend/controllers/authController.js#L852-L863) · [ecommerce-backend/backend/controllers/authController.js:888-901](../../ecommerce-backend/backend/controllers/authController.js#L888-L901) · [ecommerce-admin/src/auth/LoginForm.jsx:20-37](../../ecommerce-admin/src/auth/LoginForm.jsx#L20-L37)

| Review field | Assessment |
|---|---|
| Evidence | Login returns 409 for multiple admin memberships without a shop. The form sends email and password only. |
| Root cause | No membership selection flow. |
| Expected behavior | After identification the operator can select one authorized workspace. |
| Observed or predicted | Repeating the dashboard form repeats the conflict. |
| Local check | Walk a fixture containing two active vendor memberships through the filter and form submit. |
| Business impact | Staff working for multiple merchants cannot enter through the normal form. |
| Security impact | Avoid exposing shop membership before credential verification. |
| Recommended change | Offer a verified membership chooser and bind the selected membership server-side. |
| Dependencies | EA-05, dashboard session bootstrap |
| Regression coverage | One merchant plus customer selects the merchant. Two vendors show a chooser and enforce the selection. |

### Frontend sessions

<a id="ea-29"></a>

#### EA-29 · Cached CSRF tokens cause a failed write after expiry or rotation

**P2 · Confirmed · Frontend sessions · Deferrable · Phase 3 · 2 engineer-days**

**Source** [ecommerce-backend/backend/middlewares/csrf.js:16-31](../../ecommerce-backend/backend/middlewares/csrf.js#L16-L31) · [ecommerce-admin/src/api/api.js:26-41](../../ecommerce-admin/src/api/api.js#L26-L41) · [ecommerce-admin/src/api/api.js:60-68](../../ecommerce-admin/src/api/api.js#L60-L68) · [ecommerce-storefront/src/api/api.js:40-53](../../ecommerce-storefront/src/api/api.js#L40-L53) · [ecommerce-storefront/src/api/api.js:74-86](../../ecommerce-storefront/src/api/api.js#L74-L86)

| Review field | Assessment |
|---|---|
| Evidence | Both clients reuse a memory token until a 403 clears it. The cookie lifetime is two hours. |
| Root cause | Client cache lifetime is independent of the CSRF cookie. |
| Expected behavior | An open editor recovers from token refresh without losing the operation. |
| Observed or predicted | The first write using an expired or replaced pair rejects and the next can refresh. |
| Local check | Advance a synthetic cookie clock past two hours while retaining the in-memory token. |
| Business impact | Avoidable failed submissions and repeated work. |
| Security impact | No CSRF bypass implied. |
| Recommended change | Refresh proactively or retry once only on an explicit pre-handler token rejection, preserving idempotency keys. |
| Dependencies | Client interceptors and server error code |
| Regression coverage | Two tabs rotate a token. One mutation succeeds exactly once. Other 403 responses are not replayed. |

<a id="ea-38"></a>

#### EA-38 · Late session checks can replace a more recent sign-in

**P2 · High-confidence finding · Frontend sessions · Deferrable · Phase 4 · 2 engineer-days**

**Source** [ecommerce-storefront/src/context/AuthContext.js:36-51](../../ecommerce-storefront/src/context/AuthContext.js#L36-L51) · [ecommerce-storefront/src/context/AuthContext.js:53-88](../../ecommerce-storefront/src/context/AuthContext.js#L53-L88)

| Review field | Assessment |
|---|---|
| Evidence | Idle and critical-page checks set user on completion or clear it on any failure. Login sets user independently. |
| Root cause | No generation counter or cancellation coordinates outstanding session reads with mutations. |
| Expected behavior | Only the latest authenticated state may commit. Connectivity loss stays distinguishable from sign-out. |
| Observed or predicted | An earlier delayed check can clear a newer login. Network errors are displayed as guest state. |
| Local check | Use a deferred response for the initial check and resolve it after a successful mock login. |
| Business impact | Shoppers can be steered into guest checkout or prompted to log in again. |
| Security impact | UI identity confusion. Backend authorization is unaffected. |
| Recommended change | Invalidate outstanding reads on identity or tenant changes and model an unknown state separately. |
| Dependencies | Storefront AuthProvider and checkout |
| Regression coverage | Reorder completion of restoration, login, navigation and logout. Preserve newest state and display retryable failures. |

### Homepage SEO

<a id="fe-15"></a>

#### FE-15 · SEO conflict recovery acknowledges a refresh that failed

**P2 · Confirmed · Homepage SEO · Deferrable · Phase 4 · 1 engineer-day**

**Source** [ecommerce-admin/src/pages/dashboard/Seo/hooks/useHomepageSeo.js:111-137](../../ecommerce-admin/src/pages/dashboard/Seo/hooks/useHomepageSeo.js#L111-L137) · [ecommerce-admin/src/pages/dashboard/Seo/hooks/useHomepageSeo.js:265-281](../../ecommerce-admin/src/pages/dashboard/Seo/hooks/useHomepageSeo.js#L265-L281) · [ecommerce-admin/src/pages/dashboard/Seo/HomepageSeoPage.jsx:151-158](../../ecommerce-admin/src/pages/dashboard/Seo/HomepageSeoPage.jsx#L151-L158) · [ecommerce-admin/src/pages/dashboard/Seo/HomepageSeoPage.jsx:181-188](../../ecommerce-admin/src/pages/dashboard/Seo/HomepageSeoPage.jsx#L181-L188) · [ecommerce-admin/src/pages/dashboard/Seo/HomepageSeoPage.jsx:203-212](../../ecommerce-admin/src/pages/dashboard/Seo/HomepageSeoPage.jsx#L203-L212)

| Review field | Assessment |
|---|---|
| Evidence | load catches errors without returning a failure signal. rebaseDraftOnLatest immediately clears the conflict and emits Latest revision loaded. The full-page error is gated on missing bootstrap. |
| Root cause | Conflict actions cannot tell refresh success from failure. Discard also has no rejection handler at its two button call sites. |
| Expected behavior | Keep the warning until the latest revision is actually available and show any failed action inline. |
| Observed or predicted | A timeout with an existing bootstrap produces a positive toast and clears the warning while preserving an old revision. A rejected discard offers no local recovery message. |
| Local check | From a simulated conflict, reject the refresh. Check current revision, toast and publish button. Reject discard in a separate case. |
| Business impact | Merchants can retry an obsolete publish or misunderstand whether a draft has been discarded. |
| Security impact | No direct security impact established by this UX review. |
| Recommended change | Return a typed result or propagate failures. Keep conflict state on failure, surface retry next to the current draft, and catch discard errors. |
| Dependencies | SEO editor, draft and bootstrap endpoints |
| Regression coverage | Test successful rebase, stale draft, timeout with prior data, rejected discard and successful retry. |

<a id="fe-16"></a>

#### FE-16 · SEO topics editor strips spaces and commas as they are typed

**P2 · Confirmed · Homepage SEO · Deferrable · Phase 4 · 1 engineer-day**

**Source** [ecommerce-admin/src/pages/dashboard/Seo/HomepageSeoPage.jsx:50-51](../../ecommerce-admin/src/pages/dashboard/Seo/HomepageSeoPage.jsx#L50-L51) · [ecommerce-admin/src/pages/dashboard/Seo/HomepageSeoPage.jsx:269-274](../../ecommerce-admin/src/pages/dashboard/Seo/HomepageSeoPage.jsx#L269-L274) · [ecommerce-admin/src/pages/dashboard/Seo/hooks/useHomepageSeo.js:198-200](../../ecommerce-admin/src/pages/dashboard/Seo/hooks/useHomepageSeo.js#L198-L200) · [ecommerce-admin/src/pages/dashboard/StoreBuilder/builderUi.jsx:42-45](../../ecommerce-admin/src/pages/dashboard/StoreBuilder/builderUi.jsx#L42-L45) · [packages/storefront-theme/homepage-seo.cjs:233-240](../../packages/storefront-theme/homepage-seo.cjs#L233-L240)

| Review field | Assessment |
|---|---|
| Evidence | The controlled value joins the topics array. Every keystroke immediately splits on commas, trims strings and removes empty parts. |
| Root cause | A partially typed delimiter or trailing space cannot survive a render. |
| Expected behavior | Allow ordinary typing of comma-separated multiword topics. |
| Observed or predicted | Entering a space after the first word or a comma after the first topic removes that character. Pasting a finished list can still work. |
| Local check | Type the example bridal jewellery, handmade accessories character by character and compare with pasting it. |
| Business impact | Merchants cannot reliably enter the intended SEO and suggestion inputs. |
| Security impact | No direct security impact established by this UX review. |
| Recommended change | Keep raw text while editing and normalize on blur or save. Preserve the caret and enforce limits on committed topics. |
| Dependencies | SEO form and shared theme field mapper |
| Regression coverage | Type, paste, edit mid-list, enter Bangla text and verify saved topic and keyword arrays. |

### HTTP policy

<a id="ea-26"></a>

#### EA-26 · Malformed request errors inherit a generic 500 and raw messages

**P2 · Confirmed · HTTP policy · Before launch · Phase 3 · 2 engineer-days**

**Source** [ecommerce-backend/backend/app.js:107-115](../../ecommerce-backend/backend/app.js#L107-L115) · [ecommerce-backend/backend/middlewares/error.js:18-44](../../ecommerce-backend/backend/middlewares/error.js#L18-L44)

| Review field | Assessment |
|---|---|
| Evidence | Default response status 200 maps to 500. The handler uses err.message and recognizes a few Mongoose cases but ignores general err.status. |
| Root cause | No uniform parser or application error contract. |
| Expected behavior | Invalid JSON and oversized payloads return safe 400 and 413 envelopes with request ID. |
| Observed or predicted | Parser errors entering this path are mislabeled and production can echo unreviewed messages. |
| Local check | Unit-test the middleware with synthetic parser error objects and a fresh response double. |
| Business impact | Misleading incident alerts and client retries. |
| Security impact | Messages may disclose diagnostic details. No sensitive production response observed. |
| Recommended change | Map approved status codes and stable client messages, handle sent headers, and redact internal diagnostics. |
| Dependencies | Shared API error contract |
| Regression coverage | Malformed JSON, oversize body, validation, conflict and unknown fault return the documented codes and no internals. |

<a id="ea-28"></a>

#### EA-28 · Public traffic shares local rate counters and marketing is counted twice

**P2 · Confirmed · HTTP policy · Before launch · Phase 7 · 2 engineer-days**

**Source** [ecommerce-backend/backend/app.js:58-84](../../ecommerce-backend/backend/app.js#L58-L84) · [ecommerce-backend/backend/app.js:147-167](../../ecommerce-backend/backend/app.js#L147-L167) · [ecommerce-backend/backend/middlewares/otpRateLimiter.js:11-20](../../ecommerce-backend/backend/middlewares/otpRateLimiter.js#L11-L20) · [ecommerce-backend/backend/routes/marketingRoutes.js:6-20](../../ecommerce-backend/backend/routes/marketingRoutes.js#L6-L20)

| Review field | Assessment |
|---|---|
| Evidence | The same limiter instance is mounted at both public prefixes. Public GETs, marketing and events share it. No distributed store is selected. |
| Root cause | Overlapping mounts and per-process counters model different traffic classes as one. |
| Expected behavior | Per-class quotas count each request once across replicas. |
| Observed or predicted | Marketing requests pass through the public limiter twice. Browsing can consume write capacity. Replicas maintain separate counters. |
| Local check | Walk the two matching mount prefixes and compare synthetic request counts on two app instances. |
| Business impact | Unreliable throttling and avoidable failed consent actions. |
| Security impact | Availability and abuse-control drift. Real proxy topology is unknown. |
| Recommended change | Separate read, event and sensitive write buckets and back them with coordinated storage. Validate trusted proxy hops. |
| Dependencies | Redis, proxy forwarding and outage policy |
| Regression coverage | Each request consumes one intended quota. Test two nodes, NAT clients and storage failure. |

<a id="ea-37"></a>

#### EA-37 · The storefront forwards a broader API surface than the shopper needs

**P2 · Confirmed · HTTP policy · Deferrable · Phase 3 · 2 engineer-days**

**Source** [ecommerce-storefront/src/app/api/[...path]/route.js:35-65](../../ecommerce-storefront/src/app/api/[...path]/route.js#L35-L65) · [ecommerce-storefront/src/app/api/[...path]/route.js:108-136](../../ecommerce-storefront/src/app/api/[...path]/route.js#L108-L136) · [ecommerce-backend/backend/app.js:161-182](../../ecommerce-backend/backend/app.js#L161-L182)

| Review field | Assessment |
|---|---|
| Evidence | The proxy builds a backend path from the catch-all, forwards credentials, drops Origin and forwards response cookies for five methods. |
| Root cause | Proxy scope is independent of the storefront API contract. |
| Expected behavior | Only declared storefront and shared identity operations are forwarded and headers are explicitly mapped. |
| Observed or predicted | Administrative paths are also forwardable. Backend authorization and CSRF checks still apply. |
| Local check | Compare the catch-all contract with the storefront client call inventory statically. |
| Business impact | A larger proxy contract increases operational testing and incident scope. |
| Security impact | An extra trust boundary exists. No authorization bypass is established by forwarding alone. |
| Recommended change | Allowlist paths, verbs and headers by client purpose, verify host identity and preserve required CSRF and cookie behavior. |
| Dependencies | Next proxy and client contract |
| Regression coverage | All storefront workflows succeed via the proxy while unrelated administrative operations are unavailable there. |

### Identity and privacy

<a id="ea-07"></a>

#### EA-07 · Most platform roles lack self-service password recovery

**P2 · Confirmed · Identity and privacy · Deferrable · Phase 3 · 2 engineer-days**

**Source** [ecommerce-backend/backend/services/passwordResetService.js:83-84](../../ecommerce-backend/backend/services/passwordResetService.js#L83-L84) · [ecommerce-backend/backend/services/passwordResetService.js:213-245](../../ecommerce-backend/backend/services/passwordResetService.js#L213-L245) · [ecommerce-backend/backend/config/platformPermissions.js:95-139](../../ecommerce-backend/backend/config/platformPermissions.js#L95-L139) · [ecommerce-backend/backend/controllers/authController.js:818-838](../../ecommerce-backend/backend/controllers/authController.js#L818-L838)

| Review field | Assessment |
|---|---|
| Evidence | Platform login recognizes all platform roles. Reset special-cases SuperAdmin then searches vendor or customer memberships. |
| Root cause | Recovery audience predates narrower platform roles. |
| Expected behavior | Each supported role has a documented secure recovery path. |
| Observed or predicted | A platform-only support or operations account cannot match a reset target. |
| Local check | Compare role sets for a support-only fixture with no shop membership. |
| Business impact | Locked operators require manual assistance. |
| Security impact | Ad hoc recovery adds identity risk. |
| Recommended change | Provide audited platform recovery with stronger verification or an explicit managed-only policy. |
| Dependencies | Platform directory and recovery policy |
| Regression coverage | Test every platform role without a shop and verify generic responses for ineligible identities. |

### Inventory

<a id="co-27"></a>

#### CO-27 · CSV import can report success with missing stock history or ignored edits

**P2 · Confirmed · Inventory · Before launch · Phase 2 · 2 engineer-days**

**Source** [ecommerce-backend/backend/controllers/productController.js:680-695](../../ecommerce-backend/backend/controllers/productController.js#L680-L695) · [ecommerce-backend/backend/controllers/productController.js:1374-1402](../../ecommerce-backend/backend/controllers/productController.js#L1374-L1402) · [ecommerce-backend/backend/services/products/catalogImport.js:2-18](../../ecommerce-backend/backend/services/products/catalogImport.js#L2-L18) · [ecommerce-backend/backend/services/products/catalogImport.js:20-42](../../ecommerce-backend/backend/services/products/catalogImport.js#L20-L42)

| Review field | Assessment |
|---|---|
| Evidence | Import creates variants with opening stock but only persists product and CatalogImport entries. The parser accepts stock, totalStock, description, image and sku during updates without applying those fields. |
| Root cause | Summary import and ordinary product creation have different write contracts. |
| Expected behavior | Every stock change produces a matching movement. Unsupported update columns are explicitly reported. |
| Observed or predicted | A product with ten opening units can have no opening log. Accepted but unsupported update columns can be silently ignored. |
| Local check | Compare the planned fixture for a ten-unit import with ordinary creation, then inspect the preview of a stock-only update. |
| Business impact | Inventory history does not reconcile to physical counts and users can assume omitted edits succeeded. |
| Security impact | Stock auditability is reduced. |
| Recommended change | Write opening movements in the import transaction. Mark read-only columns and reject unsupported changes with row diagnostics. |
| Dependencies | Import model, inventory log and CSV guidance |
| Regression coverage | Compare imported vs manual opening logs, dry-run no writes, replay and ignored columns. |

<a id="co-34"></a>

#### CO-34 · Repeated manual low-stock crossings can lose later notifications

**P2 · High-confidence finding · Inventory · Deferrable · Phase 2 · 2 engineer-days**

**Source** [ecommerce-backend/backend/controllers/inventory.js:60-61](../../ecommerce-backend/backend/controllers/inventory.js#L60-L61) · [ecommerce-backend/backend/services/inventoryLowStockAlertService.js:149-187](../../ecommerce-backend/backend/services/inventoryLowStockAlertService.js#L149-L187) · [ecommerce-backend/backend/services/jobQueueService.js:40-54](../../ecommerce-backend/backend/services/jobQueueService.js#L40-L54) · [ecommerce-backend/backend/models/Job.js:82-94](../../ecommerce-backend/backend/models/Job.js#L82-L94)

| Review field | Assessment |
|---|---|
| Evidence | Without a client key the manual action uses product, variant and final quantity as a job reference. That key repeats after replenishment. Job uniqueness persists after completion. |
| Root cause | An alert is identified by stock level instead of a unique stock event. |
| Expected behavior | Each genuine downward crossing schedules one event and retries of that event schedule none. |
| Observed or predicted | Repeated 6→5 crossings around a restock can collide with a previously completed job. The enqueue error is logged and swallowed or an old job is returned. |
| Local check | Simulate 6→5, 5→6, 6→5 without request keys. Compare the generated job identity and stored completed job. |
| Business impact | Missed replenishment warnings and lost sales. |
| Security impact | No additional access identified. |
| Recommended change | Persist the stock log ID as the stable crossing ID, queue atomically and reconcile undelivered alerts. |
| Dependencies | Inventory log, alert state and queue deduplication |
| Regression coverage | Check threshold zero, repeated cycles, replay, queue failure and dead-job recovery. |

<a id="co-47"></a>

#### CO-47 · Dashboard and inventory reports disagree on day and low-stock boundaries

**P2 · Confirmed · Inventory · Deferrable · Phase 2 · 1 engineer-day**

**Source** [ecommerce-backend/backend/controllers/inventory.js:100-110](../../ecommerce-backend/backend/controllers/inventory.js#L100-L110) · [ecommerce-backend/backend/controllers/inventory.js:230-242](../../ecommerce-backend/backend/controllers/inventory.js#L230-L242) · [ecommerce-backend/backend/services/orders/orderAnalyticsService.js:103-114](../../ecommerce-backend/backend/services/orders/orderAnalyticsService.js#L103-L114) · [ecommerce-backend/backend/services/orders/orderAnalyticsService.js:161-170](../../ecommerce-backend/backend/services/orders/orderAnalyticsService.js#L161-L170)

| Review field | Assessment |
|---|---|
| Evidence | Inventory movement omits the dashboard’s Asia/Dhaka timezone. Number(threshold) &#124;&#124; 5 discards an explicit zero and the query includes inactive variants. Dashboard uses per-variant thresholds. |
| Root cause | Reporting endpoints duplicate calendar and threshold rules. |
| Expected behavior | A stock event lands on one business date. Zero means zero, and threshold semantics are explicit. |
| Observed or predicted | A movement just after local midnight can appear on different dates. A zero threshold returns variants up to five units. |
| Local check | Compare 00:30 Dhaka movements and a threshold-zero fixture containing archived stock against both reports. |
| Business impact | Incorrect replenishment planning and support confusion. |
| Security impact | No new access identified. |
| Recommended change | Adopt a shared business timezone and use validated nullable threshold overrides with the same eligibility predicate. |
| Dependencies | CO-30 and shared time/stock helpers |
| Regression coverage | Test local midnight, zero threshold, inactive variants and per-variant overrides. |

<a id="ea-22"></a>

#### EA-22 · Purchase-order module is not mounted

**P2 · Confirmed · Inventory · Deferrable · Phase 8 · 2 engineer-days**

**Source** [ecommerce-backend/backend/routes/purchaseOrderRoutes.js:14-19](../../ecommerce-backend/backend/routes/purchaseOrderRoutes.js#L14-L19) · [ecommerce-backend/backend/app.js:161-182](../../ecommerce-backend/backend/app.js#L161-L182) · [ecommerce-admin/src/pages/dashboard/StaffPermissions.jsx:17](../../ecommerce-admin/src/pages/dashboard/StaffPermissions.jsx#L17) · [ecommerce-admin/src/utils/staffPermissions.js:54-56](../../ecommerce-admin/src/utils/staffPermissions.js#L54-L56)

| Review field | Assessment |
|---|---|
| Evidence | Three purchasing permissions and routes exist. The active Express stack contains no corresponding router. |
| Root cause | Standalone implementation has no application mount or identified screen. |
| Expected behavior | Advertised permissions map to available operations or remain hidden until rollout. |
| Observed or predicted | Granting purchasing permissions does not make receiving operational. |
| Local check | Compare the router inventory to the offline Express registration count and the permission labels. |
| Business impact | Confusing staff setup and incomplete stock receiving workflow. |
| Security impact | No exposed operation through these three dormant routes. |
| Recommended change | Hide unused permissions or finish the reviewed workflow with quantity, idempotency and entitlement checks before enabling it. |
| Dependencies | Inventory product strategy |
| Regression coverage | Permission UI matches deployed features. If enabled, register list, create and receive with tenant tests. |

<a id="ea-36"></a>

#### EA-36 · Stock decrement and manual adjustments disagree on reservations

**P2 · Requires runtime verification · Inventory · Deferrable · Phase 2 · 2 engineer-days**

**Source** [ecommerce-backend/backend/services/inventoryStockService.js:51-93](../../ecommerce-backend/backend/services/inventoryStockService.js#L51-L93) · [ecommerce-backend/backend/controllers/inventory.js:42-46](../../ecommerce-backend/backend/controllers/inventory.js#L42-L46) · [ecommerce-backend/backend/models/Product.js:56-66](../../ecommerce-backend/backend/models/Product.js#L56-L66) · [ecommerce-backend/backend/services/products/productVariantService.js:82-87](../../ecommerce-backend/backend/services/products/productVariantService.js#L82-L87)

| Review field | Assessment |
|---|---|
| Evidence | Manual adjustments protect reservedStock. A mocked checkout with five on hand, four reserved and two requested returned three on hand. |
| Root cause | Checkout compares only physical stock. The normal creation path initializes reservations to zero. |
| Expected behavior | Every stock writer respects the same definition of available quantity. |
| Observed or predicted | A positive existing reservation may be consumed. No production writer creating a nonzero reservation was established. |
| Local check | Use the in-memory fixture in report 10. Check the filter constructed for the mock update separately from Mongo behavior. |
| Business impact | Potential shortfall for reserved commitments if reservations are in use. |
| Security impact | Data integrity only. No live overselling observed. |
| Recommended change | Either retire the unused reservation field or enforce available stock in the atomic update before activating reservations. |
| Dependencies | Inventory policy and data review |
| Regression coverage | Exercise zero, partial and fully reserved cases and concurrent checkout versus adjustment on an isolated replica set. |

### Merchant forms

<a id="fe-25"></a>

#### FE-25 · Pending saves can discard edits made before the response arrives

**P2 · High-confidence finding · Merchant forms · Deferrable · Phase 4 · 2 engineer-days**

**Source** [ecommerce-admin/src/pages/dashboard/settings/ShopSettings.jsx:75-86](../../ecommerce-admin/src/pages/dashboard/settings/ShopSettings.jsx#L75-L86) · [ecommerce-admin/src/pages/dashboard/settings/ShopSettings.jsx:121-126](../../ecommerce-admin/src/pages/dashboard/settings/ShopSettings.jsx#L121-L126) · [ecommerce-admin/src/pages/dashboard/settings/StoreBranding.jsx:249-267](../../ecommerce-admin/src/pages/dashboard/settings/StoreBranding.jsx#L249-L267) · [ecommerce-admin/src/pages/dashboard/settings/StoreBranding.jsx:437-453](../../ecommerce-admin/src/pages/dashboard/settings/StoreBranding.jsx#L437-L453) · [ecommerce-admin/src/components/ai/AiPreferencesCard.jsx:17-39](../../ecommerce-admin/src/components/ai/AiPreferencesCard.jsx#L17-L39) · [ecommerce-admin/src/pages/dashboard/Seo/hooks/useHomepageSeo.js:224-245](../../ecommerce-admin/src/pages/dashboard/Seo/hooks/useHomepageSeo.js#L224-L245) · [ecommerce-admin/src/pages/dashboard/Seo/HomepageSeoPage.jsx:233-241](../../ecommerce-admin/src/pages/dashboard/Seo/HomepageSeoPage.jsx#L233-L241) · [ecommerce-admin/src/pages/dashboard/products/EditProduct.jsx:865-880](../../ecommerce-admin/src/pages/dashboard/products/EditProduct.jsx#L865-L880) · [ecommerce-admin/src/pages/dashboard/products/EditProduct.jsx:900-905](../../ecommerce-admin/src/pages/dashboard/products/EditProduct.jsx#L900-L905) · [ecommerce-admin/src/pages/dashboard/products/EditProduct.jsx:981-991](../../ecommerce-admin/src/pages/dashboard/products/EditProduct.jsx#L981-L991)

| Review field | Assessment |
|---|---|
| Evidence | Field handlers remain enabled during the write. A successful response replaces the live form or draft with the submitted server snapshot. |
| Root cause | The editor does not track local changes made after submission or lock fields while awaiting acknowledgement. |
| Expected behavior | Preserve later edits as unsaved or prevent changes during save. |
| Observed or predicted | Typing a newer title or brand description while saving can leave only the older submitted value visible after the success notification. Product editing also navigates away after saving the earlier values. |
| Local check | Delay a mocked save, edit the field again and resolve with the original submitted value. Repeat for settings, branding, brand voice and SEO. |
| Business impact | Merchants can lose recent edits and believe the latest wording was saved. |
| Security impact | No direct security impact established by this UX review. |
| Recommended change | Record a submission version and merge only unchanged fields on completion, or temporarily disable the affected form until save and refresh settle. |
| Dependencies | Shared form pattern, product editor and four settings views |
| Regression coverage | Check edits during save, failed save, delayed reload and a second save of the retained edits. |

### Merchant request queue

<a id="fe-21"></a>

#### FE-21 · The privacy request inbox silently stops after 20 matching rows

**P2 · Confirmed · Merchant request queue · Before launch · Phase 4 · 1 engineer-day**

**Source** [ecommerce-admin/src/pages/dashboard/PrivacyRequests.jsx:13-33](../../ecommerce-admin/src/pages/dashboard/PrivacyRequests.jsx#L13-L33) · [ecommerce-admin/src/pages/dashboard/PrivacyRequests.jsx:85-136](../../ecommerce-admin/src/pages/dashboard/PrivacyRequests.jsx#L85-L136) · [ecommerce-backend/backend/controllers/privacyController.js:59-86](../../ecommerce-backend/backend/controllers/privacyController.js#L59-L86)

| Review field | Assessment |
|---|---|
| Evidence | The API defaults to 20 rows sorted newest first and returns pagination. The UI sends status and type only, stores data alone and renders no page controls. |
| Root cause | Pagination was omitted from the consumer. |
| Expected behavior | Provide a path to every matching request and show total work remaining. |
| Observed or predicted | For 21 outstanding requests of the same type, the oldest one is absent from every list query with those filters. |
| Local check | Feed a fixture of 21 same-status, same-type requests. Confirm the second page exists in the mock and trace available UI parameters. |
| Business impact | Operators may overlook longstanding requests and underestimate the backlog. |
| Security impact | No direct security impact established by this UX review. |
| Recommended change | Use the existing pagination bar, reset on filter changes and move to a valid page after a status update. |
| Dependencies | Data request list API, PaginationBar and filter state |
| Regression coverage | Verify 0, 20, 21 and 41 records, filtering, last-row updates and failed navigation. |

### Merchant returns

<a id="fe-13"></a>

#### FE-13 · Return deletion reports success when no return changed

**P2 · Confirmed · Merchant returns · Before launch · Phase 4 · 1 engineer-day**

**Source** [ecommerce-admin/src/pages/dashboard/Returns.jsx:150-158](../../ecommerce-admin/src/pages/dashboard/Returns.jsx#L150-L158) · [ecommerce-admin/src/pages/dashboard/Returns.jsx:237-239](../../ecommerce-admin/src/pages/dashboard/Returns.jsx#L237-L239) · [ecommerce-backend/backend/controllers/returnController.js:462-490](../../ecommerce-backend/backend/controllers/returnController.js#L462-L490)

| Review field | Assessment |
|---|---|
| Evidence | The API returns HTTP 200 and a deletedCount based on modifiedCount. The dashboard ignores the body and always displays Return request deleted on a resolved request. |
| Root cause | Transport success is treated as proof of a state transition. |
| Expected behavior | Tell staff whether the requested deletion happened or the record had already changed. |
| Observed or predicted | When another operator advances the return before deletion, the status predicate no longer matches and the toast still claims deletion. |
| Local check | Stub a Requested row followed by a successful response carrying deletedCount of zero. Follow the toast and reload. |
| Business impact | Operators can believe a live return was removed and miss follow-up work. |
| Security impact | No direct security impact established by this UX review. |
| Recommended change | Check deletedCount for the single selected ID and distinguish already changed from removed. Refresh the affected row on a no-op. |
| Dependencies | Return list and delete response |
| Regression coverage | Exercise one deletion, zero changes, a stale row, double click and rejected request. |

### Merchant shipping

<a id="fe-14"></a>

#### FE-14 · City and zone changes can display out-of-date pickup options

**P2 · High-confidence finding · Merchant shipping · Deferrable · Phase 4 · 1 engineer-day**

**Source** [ecommerce-admin/src/pages/dashboard/ShippingSettings/ShippingSettings.jsx:157-178](../../ecommerce-admin/src/pages/dashboard/ShippingSettings/ShippingSettings.jsx#L157-L178) · [ecommerce-admin/src/pages/dashboard/ShippingSettings/ShippingSettings.jsx:195-200](../../ecommerce-admin/src/pages/dashboard/ShippingSettings/ShippingSettings.jsx#L195-L200) · [ecommerce-admin/src/pages/dashboard/ShippingSettings/ShippingSettings.jsx:410-423](../../ecommerce-admin/src/pages/dashboard/ShippingSettings/ShippingSettings.jsx#L410-L423)

| Review field | Assessment |
|---|---|
| Evidence | Both dependent requests set their arrays unconditionally. Changing a nonempty parent clears IDs but leaves old options mounted and selectable. A rejection silently empties the list. |
| Root cause | Results have no parent key, abort cleanup, load state or child-level error feedback. |
| Expected behavior | Show selectable options only for the current city and zone. Explain lookup failures and allow retry. |
| Observed or predicted | A slow earlier response can replace newer options or a late rejection can erase them. |
| Local check | In a fixture, choose city A and B rapidly and resolve B before A. Repeat with two zones and a late error. |
| Business impact | Pickup configuration can be blocked or inconsistent and require manual re-entry. |
| Security impact | No direct security impact established by this UX review. |
| Recommended change | Clear child lists immediately, bind responses to the selected parent and disable selections until the latest results arrive. |
| Dependencies | Pathao pickup form and location lookups |
| Regression coverage | Verify reversed responses, clear selection, request failure, valid retry and child reset after changing parent. |

### Operations

<a id="ea-30"></a>

#### EA-30 · Courier data encryption can depend on the login signing key

**P2 · High-confidence finding · Operations · Before launch · Phase 7 · 3 engineer-days**

**Source** [ecommerce-backend/backend/utils/secretCrypto.js:5-14](../../ecommerce-backend/backend/utils/secretCrypto.js#L5-L14) · [ecommerce-backend/backend/utils/secretCrypto.js:23-41](../../ecommerce-backend/backend/utils/secretCrypto.js#L23-L41) · [ecommerce-backend/backend/.env.example:79-81](../../ecommerce-backend/backend/.env.example#L79-L81)

| Review field | Assessment |
|---|---|
| Evidence | The cipher derives one unversioned key from COURIER_SECRET or a signing secret. Old plaintext values are accepted. |
| Root cause | Storage encryption and session keys can share a rotation lifecycle. |
| Expected behavior | Each encrypted credential carries a key version and survives planned signing-key rollover. |
| Observed or predicted | Installations using the fallback risk losing access to saved courier settings on rotation. Active configuration was not inspected. |
| Local check | Trace decryption of a synthetic credential through a configuration rollover without invoking any provider. |
| Business impact | Shipping integrations can stop across tenants. |
| Security impact | Coupled secret domains and uncertain migration state. |
| Recommended change | Require a dedicated key with a managed keyring. Inventory legacy values and use a staged re-encryption and rollback plan. |
| Dependencies | Secret management and encrypted backup restore |
| Regression coverage | Synthetic old and new versions decrypt during rotation. Unrecognized formats fail closed after migration. |

<a id="ea-33"></a>

#### EA-33 · Production configuration has different fallback destinations across clients

**P2 · High-confidence finding · Operations · Before launch · Phase 7 · 2 engineer-days**

**Source** [ecommerce-storefront/src/lib/storefrontServer.js:3-9](../../ecommerce-storefront/src/lib/storefrontServer.js#L3-L9) · [ecommerce-storefront/src/app/page.jsx:121-137](../../ecommerce-storefront/src/app/page.jsx#L121-L137) · [ecommerce-storefront/src/app/api/[...path]/route.js:21-33](../../ecommerce-storefront/src/app/api/[...path]/route.js#L21-L33) · [ecommerce-storefront/src/proxy.js:3-14](../../ecommerce-storefront/src/proxy.js#L3-L14) · [ecommerce-backend/backend/app.js:52-56](../../ecommerce-backend/backend/app.js#L52-L56)

| Review field | Assessment |
|---|---|
| Evidence | The storefront SSR and proxy default to a named production API. The platform plans page defaults to localhost. The proxy and CORS recognize a fixed root domain. |
| Root cause | Different components resolve domains and API targets separately. |
| Expected behavior | Each environment selects one explicit backend and domain contract at startup. |
| Observed or predicted | An incomplete deployment can mix fallback pricing, live backend responses and unexpected domain routing. |
| Local check | Compare pure URL resolution with absent synthetic configuration. Do not send a request. |
| Business impact | Wrong prices or environment mix-ups in previews and staging. |
| Security impact | Risk of unintentionally routing test traffic to a real service. |
| Recommended change | Require environment-specific targets and one shared domain policy. Fail closed on missing production values and isolate preview credentials. |
| Dependencies | Hosting, DNS and build-time environment validation |
| Regression coverage | Dev, staging and production tables resolve consistently. Missing targets fail preflight before any request. |

<a id="ea-35"></a>

#### EA-35 · Repository deployment settings may leave the worker unsupervised

**P2 · Suspected · Operations · Deferrable · Phase 7 · 2 engineer-days**

**Source** [ecommerce-backend/backend/Dockerfile:23-27](../../ecommerce-backend/backend/Dockerfile#L23-L27) · [ecommerce-backend/backend/package.json:21-35](../../ecommerce-backend/backend/package.json#L21-L35) · [railway.json:1-7](../../railway.json#L1-L7) · [ecommerce-backend/backend/workers/index.js:167-172](../../ecommerce-backend/backend/workers/index.js#L167-L172) · [README.md:131-140](../../README.md#L131-L140)

| Review field | Assessment |
|---|---|
| Evidence | The image runs the API by default. The worker needs a separate start command and the checked-in root descriptor specifies only the image build. |
| Root cause | Worker service topology depends on hosting configuration outside the repository. |
| Expected behavior | Deployment evidence includes a supervised queue consumer and health signal. |
| Observed or predicted | If the hosting project has no second service, jobs accumulate while the API appears healthy. Hosting was not inspected. |
| Local check | Compare the default command with the documented worker entry point and request deployment evidence before launch. |
| Business impact | Delayed notifications, courier dispatch and lifecycle changes. |
| Security impact | No direct confidentiality impact. Operational recovery depends on the worker. |
| Recommended change | Codify a separate worker deployment and alerts for heartbeat, oldest job age and dead letters. Close this finding if existing infrastructure proves equivalent. |
| Dependencies | Deployment manifests and queue telemetry |
| Regression coverage | Observe a synthetic job complete after worker restart and verify a stopped consumer raises an alert. |

### Order tracking

<a id="fe-19"></a>

#### FE-19 · Order tracking provides no direct way to request a replacement code

**P2 · Confirmed · Order tracking · Deferrable · Phase 4 · 1 engineer-day**

**Source** [ecommerce-storefront/src/app/[subdomain]/track/page.jsx:144-150](../../ecommerce-storefront/src/app/[subdomain]/track/page.jsx#L144-L150) · [ecommerce-storefront/src/app/[subdomain]/track/page.jsx:180-217](../../ecommerce-storefront/src/app/[subdomain]/track/page.jsx#L180-L217) · [ecommerce-storefront/src/app/[subdomain]/track/page.jsx:340-389](../../ecommerce-storefront/src/app/[subdomain]/track/page.jsx#L340-L389)

| Review field | Assessment |
|---|---|
| Evidence | After one successful send, accessOtpSent stays true. The next submission always verifies, and only changes to the ID or phone reset this flag. |
| Root cause | The tracking form has no resend or restart transition following expiry or non-delivery. |
| Expected behavior | Offer a clear retry when a code expires or is lost without making shoppers change a correct field. |
| Observed or predicted | A shopper remains in Verify and track until an input edit or page reload resets the state. |
| Local check | In an offline fixture, acknowledge the send action but omit the message. Inspect available actions, then return an expired-code error. |
| Business impact | Customers may be unable to track an order or start a time-sensitive cancellation. |
| Security impact | No direct security impact established by this UX review. |
| Recommended change | Add a resend action with a visible wait time and an explicit reset. Preserve correct identifying fields. |
| Dependencies | Tracking form and delivery status responses |
| Regression coverage | Exercise non-delivery, expiry, cooldown, replacement and switching orders. |

### Platform dashboard

<a id="fe-26"></a>

#### FE-26 · Shop detail actions can reject without showing an error

**P2 · Confirmed · Platform dashboard · Deferrable · Phase 4 · 1 engineer-day**

**Source** [ecommerce-admin/src/pages/superadmin/ShopDetail.jsx:48-81](../../ecommerce-admin/src/pages/superadmin/ShopDetail.jsx#L48-L81) · [ecommerce-admin/src/pages/superadmin/ShopDetail.jsx:108-129](../../ecommerce-admin/src/pages/superadmin/ShopDetail.jsx#L108-L129) · [ecommerce-admin/src/pages/superadmin/ShopDetail.jsx:157-158](../../ecommerce-admin/src/pages/superadmin/ShopDetail.jsx#L157-L158) · [ecommerce-admin/src/pages/superadmin/ShopDetail.jsx:206-211](../../ecommerce-admin/src/pages/superadmin/ShopDetail.jsx#L206-L211) · [ecommerce-admin/src/api/api.js:55-77](../../ecommerce-admin/src/api/api.js#L55-L77)

| Review field | Assessment |
|---|---|
| Evidence | The reason dialog catches failed actions. Direct approval and ordinary feature changes await run from bare click handlers. The Axios interceptor returns a rejected promise. |
| Root cause | The shared confirmation path is also the only local error boundary for these actions. |
| Expected behavior | All actions should display their outcome, with pending and retry feedback on failure. |
| Observed or predicted | An ordinary network or server failure can leave the operator with no visible explanation and a rejected event-handler promise. |
| Local check | In a mock shop detail screen, reject a direct approval and a direct feature update. Compare the handled modal path. |
| Business impact | Platform staff may repeat an action or leave a requested change incomplete. |
| Security impact | No direct security impact established by this UX review. |
| Recommended change | Route direct and confirmed actions through a common pending, catch and reconcile helper. |
| Dependencies | Shop detail, action dialog and API error handling |
| Regression coverage | Reject direct and modal actions, simulate a timeout and ensure one request per click, visible failure and no unhandled rejection. |

### Pricing

<a id="co-45"></a>

#### CO-45 · The order schema computes an expected total without enforcing it

**P2 · Confirmed · Pricing · Before launch · Phase 2 · 1 engineer-day**

**Source** [ecommerce-backend/backend/models/Order.js:509-533](../../ecommerce-backend/backend/models/Order.js#L509-L533) · [ecommerce-backend/backend/controllers/orderController.js:376-388](../../ecommerce-backend/backend/controllers/orderController.js#L376-L388) · [ecommerce-backend/backend/controllers/publicController.js:618-634](../../ecommerce-backend/backend/controllers/publicController.js#L618-L634)

| Review field | Assessment |
|---|---|
| Evidence | The pre-validation hook checks that expectedTotal and total are finite but never compares them or reconciles line sums. |
| Root cause | A defensive invariant is calculated but unused. |
| Expected behavior | Reject mismatches between line totals, subtotal, discounts, shipping, tax and the final amount. |
| Observed or predicted | A malformed internal order with inconsistent finite totals can validate. Both active checkout controllers still recompute totals. |
| Local check | Validate a synthetic in-memory order where the item sum is 100, shipping 80 and total 120. No database access is required. |
| Business impact | Other writers and imports can introduce inconsistent historical records. |
| Security impact | No direct client total override demonstrated. Defense in depth is missing. |
| Recommended change | Reconcile validated minor-unit components at the shared write boundary. Preserve an explicit legacy remediation path. |
| Dependencies | CO-20, historical discrepancy review |
| Regression coverage | Reject inconsistent subtotal, allocation, total and discount. Permit valid zero and partial discounts. |

### Privacy and retention

<a id="pl-21"></a>

#### PL-21 · Activity retention repeatedly scans the same ineligible records

**P2 · Confirmed · Privacy and retention · Deferrable · Phase 5 · 2 engineer-days**

**Source** [ecommerce-backend/backend/services/billing/activityLogRetentionService.js:10-40](../../ecommerce-backend/backend/services/billing/activityLogRetentionService.js#L10-L40) · [ecommerce-backend/backend/workers/index.js:230-233](../../ecommerce-backend/backend/workers/index.js#L230-L233) · [ecommerce-backend/backend/models/VendorPlan.js:33-39](../../ecommerce-backend/backend/models/VendorPlan.js#L33-L39)

| Review field | Assessment |
|---|---|
| Evidence | The sweep reads only the oldest 500 entries older than seven days before resolving per-shop retention. It preserves ineligible and orphaned rows and has no cursor. |
| Root cause | A global fixed window precedes tenant-specific eligibility. The schema also accepts retention below seven days. |
| Expected behavior | Every expired row should be reached within a bounded cleanup interval. |
| Observed or predicted | Five hundred older long-retention records can hide expired short-retention entries. Orphaned entries can permanently occupy the first page. |
| Local check | Order a synthetic batch with 500 ten-day-old thirty-day records before one nine-day-old seven-day record. Step through two sweeps. |
| Business impact | Retention promises and storage planning become unreliable. |
| Security impact | Audit information can outlive the configured retention policy. |
| Recommended change | Index explicit retention eligibility or page through all candidates with durable cursors. Separate orphan and legal-hold review. |
| Dependencies | Plan retention policy, audit schema, worker |
| Regression coverage | Mix retention durations, orphan shops, holds and changed plans. Assert eligible rows are reached without deleting retained data. |

### Query performance

<a id="ea-21"></a>

#### EA-21 · Customer order history lacks pagination

**P2 · Confirmed · Query performance · Deferrable · Phase 5 · 3 engineer-days**

**Source** [ecommerce-backend/backend/services/orders/orderQueryService.js:12-24](../../ecommerce-backend/backend/services/orders/orderQueryService.js#L12-L24) · [ecommerce-backend/backend/controllers/orderController.js:186-200](../../ecommerce-backend/backend/controllers/orderController.js#L186-L200)

| Review field | Assessment |
|---|---|
| Evidence | The customer history query sorts and retrieves all matching order documents and sanitizes the entire array. |
| Root cause | The history response predates the paginated admin listing. |
| Expected behavior | Lists have sensible defaults, stable cursors and maximum sizes. |
| Observed or predicted | A customer with a large history loads every document even for the first visit. |
| Local check | Read the query chain with a fixture representing several thousand past orders. |
| Business impact | Large responses slow the account page and consume API memory. |
| Security impact | Availability risk. Customer orders are still scoped by shop and user. |
| Recommended change | Require bounded limits, projected fields and deterministic cursor order. Move full export to an asynchronous task. |
| Dependencies | Client list contract and compound indexes |
| Regression coverage | Test omitted, invalid and oversized limits and equal timestamps. Verify no duplicate or skipped records across pages. |

### Reporting

<a id="co-37"></a>

#### CO-37 · Reporting work grows with full history and repeats legacy lookups

**P2 · Confirmed · Reporting · Deferrable · Phase 5 · 5 engineer-days**

**Source** [ecommerce-backend/backend/services/orders/orderAnalyticsService.js:92-100](../../ecommerce-backend/backend/services/orders/orderAnalyticsService.js#L92-L100) · [ecommerce-backend/backend/services/orders/salesReportService.js:14-25](../../ecommerce-backend/backend/services/orders/salesReportService.js#L14-L25) · [ecommerce-backend/backend/services/orders/salesReportService.js:51-54](../../ecommerce-backend/backend/services/orders/salesReportService.js#L51-L54) · [ecommerce-backend/backend/services/orders/salesReportService.js:81-94](../../ecommerce-backend/backend/services/orders/salesReportService.js#L81-L94) · [ecommerce-backend/backend/services/orders/salesReportService.js:109-128](../../ecommerce-backend/backend/services/orders/salesReportService.js#L109-L128) · [ecommerce-backend/backend/controllers/growthController.js:159-176](../../ecommerce-backend/backend/controllers/growthController.js#L159-L176) · [ecommerce-backend/backend/controllers/growthController.js:284-312](../../ecommerce-backend/backend/controllers/growthController.js#L284-L312)

| Review field | Assessment |
|---|---|
| Evidence | One statistics endpoint reads all time. Cursors feed maps and seen-ID sets, and each legacy refund can perform additional reads. Comparisons and product detail repeat report work. |
| Root cause | Financial aggregation and deduplication are largely performed in process. |
| Expected behavior | Compute bounded tenant-period metrics with predictable database calls. |
| Observed or predicted | Larger histories increase CPU, retained IDs, distinct-buyer lists and legacy lookups. No latency was measured. |
| Local check | Estimate cardinality for 1,000 and 100,000 deliveries, plus N legacy refunds. Count cursor passes and per-refund queries. |
| Business impact | Slower dashboards, memory pressure and contention for unrelated shops. |
| Security impact | Shared availability risk. |
| Recommended change | Backfill reviewed facts, preaggregate tenant-day totals with correction support, push product filters down, and bound all-time queries. |
| Dependencies | CO-18, legacy coverage report and data backfill |
| Regression coverage | Compare raw and materialized reports on later refunds, partial restocks and historical unknown costs. Measure query counts and memory. |

### Returns

<a id="co-16"></a>

#### CO-16 · Return creation does not reserve eligibility atomically

**P2 · High-confidence finding · Returns · Deferrable · Phase 2 · 2 engineer-days**

**Source** [ecommerce-backend/backend/controllers/publicController.js:1267-1301](../../ecommerce-backend/backend/controllers/publicController.js#L1267-L1301) · [ecommerce-backend/backend/controllers/returnController.js:157-195](../../ecommerce-backend/backend/controllers/returnController.js#L157-L195) · [ecommerce-backend/backend/models/ReturnRequest.js:74-79](../../ecommerce-backend/backend/models/ReturnRequest.js#L74-L79) · [ecommerce-backend/backend/services/returns/returnSettlementService.js:27-37](../../ecommerce-backend/backend/services/returns/returnSettlementService.js#L27-L37)

| Review field | Assessment |
|---|---|
| Evidence | The public flow reads active requests, checks eligibility then creates separately. The index is nonunique. Merchant creation does not require delivery. |
| Root cause | Request creation and settlement enforce different eligibility rules. |
| Expected behavior | Public retries result in one active request. Merchant exceptions are explicit and auditable. |
| Observed or predicted | Concurrent submissions can create duplicate open tickets. A merchant request can be opened before receipt is possible. Settlement still checks delivery and cumulative units. |
| Local check | Model two requests reading no active row before either insert, plus a merchant request against a pending order. |
| Business impact | Duplicate work, misleading refund estimates and blocked follow-up requests. |
| Security impact | No repeated refund is asserted. Workflow integrity is affected. |
| Recommended change | Serialize public creation on the order, require an operation key and validate remaining lines. Document any merchant override. |
| Dependencies | CO-15, return policy and active-request index |
| Regression coverage | Race duplicate requests, test expired windows and pre-delivery requests, verify distinct partial returns remain supported. |

### Reviews

<a id="co-36"></a>

#### CO-36 · Staff reviews and hidden reviews can influence badge eligibility

**P2 · Confirmed · Reviews · Before launch · Phase 3 · 2 engineer-days**

**Source** [ecommerce-backend/backend/routes/storefrontRoutes.js:179-184](../../ecommerce-backend/backend/routes/storefrontRoutes.js#L179-L184) · [ecommerce-backend/backend/controllers/reviewController.js:31-57](../../ecommerce-backend/backend/controllers/reviewController.js#L31-L57) · [ecommerce-backend/backend/services/reviews/reviewService.js:5-12](../../ecommerce-backend/backend/services/reviews/reviewService.js#L5-L12) · [ecommerce-backend/backend/models/Review.js:22-24](../../ecommerce-backend/backend/models/Review.js#L22-L24) · [ecommerce-backend/backend/services/badges/badgeEligibilityService.js:52-66](../../ecommerce-backend/backend/services/badges/badgeEligibilityService.js#L52-L66) · [ecommerce-backend/backend/services/badges/badgeEligibilityService.js:168-179](../../ecommerce-backend/backend/services/badges/badgeEligibilityService.js#L168-L179)

| Review field | Assessment |
|---|---|
| Evidence | The review route authenticates without requiring a customer role or purchase. New reviews are visible. Badge eligibility aggregates all reviews by shop without the public visibility predicate. |
| Root cause | Review eligibility and reputation calculations do not share a trust policy. |
| Expected behavior | Badge inputs reflect eligible visible reviews, with explicit separation of merchant staff and buyers. |
| Observed or predicted | Staff can contribute ratings to their own shop. Existing hidden or deleted rows can still influence the badge checklist. A badge is not granted automatically by this alone. |
| Local check | Compare a fixture with staff, hidden, deleted and visible buyer reviews against the displayed average and badge statistics. |
| Business impact | Misleading trust signals for shoppers. |
| Security impact | Reputation integrity is weaker than the public eligibility rules. |
| Recommended change | Use one visible-review predicate, exclude merchant-affiliated reviews from trust metrics and document purchase-verification requirements. |
| Dependencies | Review migration and badge eligibility policy |
| Regression coverage | Check staff review denial, verified/unverified buyer policy, hidden and deleted rows, rating recalculation. |

### Scheduling

<a id="co-35"></a>

#### CO-35 · The overdue publication sweep can starve later stores

**P2 · High-confidence finding · Scheduling · Deferrable · Phase 5 · 2 engineer-days**

**Source** [ecommerce-backend/backend/services/products/scheduledProductService.js:96-113](../../ecommerce-backend/backend/services/products/scheduledProductService.js#L96-L113) · [ecommerce-backend/backend/services/products/scheduledProductService.js:123-131](../../ecommerce-backend/backend/services/products/scheduledProductService.js#L123-L131) · [ecommerce-backend/backend/services/products/scheduledProductService.js:177-205](../../ecommerce-backend/backend/services/products/scheduledProductService.js#L177-L205) · [ecommerce-backend/backend/workers/index.js:228](../../ecommerce-backend/backend/workers/index.js#L228)

| Review field | Assessment |
|---|---|
| Evidence | The recovery sweep always selects the earliest 25 scheduled products. Blocked stores can remain scheduled, and schedulePlanBlockedAt is excluded by the publish predicate but not by the scan. |
| Root cause | Non-progressing items remain at the head of a global fixed-size selection. |
| Expected behavior | Every eligible missed job should eventually receive a recovery attempt. |
| Observed or predicted | A full batch of older blocked rows can repeatedly consume the recovery window. The normal per-product job may still publish later items. |
| Local check | Use 25 older blocked fixtures and one eligible product whose job was lost. Trace two recovery iterations. |
| Business impact | Launch campaigns may miss their publishing window across unrelated shops. |
| Security impact | Availability risk across shared workers. No cross-tenant data access is implied. |
| Recommended change | Exclude blocked records until their retry time, advance a cursor or assign next-attempt timestamps, and monitor oldest eligible lag. |
| Dependencies | Scheduler recovery and entitlement reconciliation |
| Regression coverage | Simulate suspended shops, expired plans, restored access and eligible work behind a blocked batch. |

### Staff privacy

<a id="co-33"></a>

#### CO-33 · Low-stock messages can fall back to a platform mailbox

**P2 · Requires runtime verification · Staff privacy · Before launch · Phase 1 · 1 engineer-day**

**Source** [ecommerce-backend/backend/services/vendorNotificationEmailService.js:5-15](../../ecommerce-backend/backend/services/vendorNotificationEmailService.js#L5-L15) · [ecommerce-backend/backend/services/inventoryLowStockAlertService.js:332-365](../../ecommerce-backend/backend/services/inventoryLowStockAlertService.js#L332-L365) · [ecommerce-backend/backend/services/inventoryLowStockAlertService.js:371-383](../../ecommerce-backend/backend/services/inventoryLowStockAlertService.js#L371-L383)

| Review field | Assessment |
|---|---|
| Evidence | When no active admin address is available, the worker chooses the configured application sender mailbox and includes product, SKU and inventory counts. |
| Root cause | A delivery failure is redirected to a global recipient. |
| Expected behavior | Only approved recipients for the originating shop receive inventory detail. |
| Observed or predicted | If that configuration and missing-recipient condition coincide, shop-level operational data is sent to an address outside the normal vendor recipient list. Ownership and approval of the mailbox are unverified. |
| Local check | Stub an empty vendor recipient list and a synthetic sender address. Inspect the mocked recipient decision without contacting the provider. |
| Business impact | Tenant confidentiality and notification reliability are uncertain. |
| Security impact | Potential disclosure to platform operators. Another tenant receiving data is not established. |
| Recommended change | Fail closed when there is no approved destination. Send platform support only redacted failure metadata. |
| Dependencies | Recipient policy and mail configuration |
| Regression coverage | Mock no admins, inactive admin, missing sender and valid vendor recipients. Assert no global fallback with inventory data. |

### Store Builder

<a id="fe-09"></a>

#### FE-09 · Newly published revisions have unusable history actions until reloaded

**P2 · Confirmed · Store Builder · Before launch · Phase 4 · 1 engineer-day**

**Source** [ecommerce-admin/src/pages/dashboard/StoreBuilder/StoreBuilderPage.jsx:1471-1477](../../ecommerce-admin/src/pages/dashboard/StoreBuilder/StoreBuilderPage.jsx#L1471-L1477) · [ecommerce-admin/src/pages/dashboard/StoreBuilder/StoreBuilderPage.jsx:1732](../../ecommerce-admin/src/pages/dashboard/StoreBuilder/StoreBuilderPage.jsx#L1732) · [ecommerce-admin/src/pages/dashboard/StoreBuilder/shell/HistoryDrawer.jsx:20-24](../../ecommerce-admin/src/pages/dashboard/StoreBuilder/shell/HistoryDrawer.jsx#L20-L24) · [ecommerce-admin/src/pages/dashboard/StoreBuilder/StoreBuilderPage.jsx:1261-1285](../../ecommerce-admin/src/pages/dashboard/StoreBuilder/StoreBuilderPage.jsx#L1261-L1285) · [ecommerce-backend/backend/controllers/storeBuilderController.js:671-689](../../ecommerce-backend/backend/controllers/storeBuilderController.js#L671-L689) · [ecommerce-backend/backend/services/storeBuilder/storeBuilderService.js:573-575](../../ecommerce-backend/backend/services/storeBuilder/storeBuilderService.js#L573-L575)

| Review field | Assessment |
|---|---|
| Evidence | The publishing path inserts an entry with _id equal to revision-${nextRevision}. History passes that string to both endpoints, where the backend looks up a stored _id. |
| Root cause | A display identifier stands in for the persistent revision identifier without a history refresh. |
| Expected behavior | Preview and restore should work immediately after publication for every displayed revision. |
| Observed or predicted | An entry created in this session targets an invalid identifier. Reopening the builder refreshes the list from storage. |
| Local check | After a mocked successful publish, open Version history in the same mount. Inspect the ID passed by each action against the stored revision ID fixture. |
| Business impact | Merchants may be unable to preview or roll back a recent publication when urgently needed. |
| Security impact | No direct security impact established by this UX review. |
| Recommended change | Return the real revision record from publish or refresh history before enabling actions. Retain the previous history on refresh error. |
| Dependencies | Publication response, history drawer, revision API |
| Regression coverage | Publish twice without reloading, preview both rows, restore the first and handle a failed history refresh. |

<a id="fe-10"></a>

#### FE-10 · Discarded or restored local drafts can reappear in the recovery prompt

**P2 · Confirmed · Store Builder · Deferrable · Phase 4 · 1 engineer-day**

**Source** [ecommerce-admin/src/pages/dashboard/StoreBuilder/hooks/useAutosaveRecovery.js:15-20](../../ecommerce-admin/src/pages/dashboard/StoreBuilder/hooks/useAutosaveRecovery.js#L15-L20) · [ecommerce-admin/src/pages/dashboard/StoreBuilder/hooks/useAutosaveRecovery.js:74-80](../../ecommerce-admin/src/pages/dashboard/StoreBuilder/hooks/useAutosaveRecovery.js#L74-L80) · [ecommerce-admin/src/pages/dashboard/StoreBuilder/StoreBuilderPage.jsx:222-230](../../ecommerce-admin/src/pages/dashboard/StoreBuilder/StoreBuilderPage.jsx#L222-L230) · [ecommerce-admin/src/pages/dashboard/StoreBuilder/StoreBuilderPage.jsx:1187-1206](../../ecommerce-admin/src/pages/dashboard/StoreBuilder/StoreBuilderPage.jsx#L1187-L1206) · [ecommerce-admin/src/pages/dashboard/StoreBuilder/StoreBuilderPage.jsx:1742-1755](../../ecommerce-admin/src/pages/dashboard/StoreBuilder/StoreBuilderPage.jsx#L1742-L1755)

| Review field | Assessment |
|---|---|
| Evidence | The recovery snapshot is memoized by shopKey. Discard removes storage and clears recoveryDraft. The effect sees the same cached value when recoveryDraft becomes null. |
| Root cause | Recovery is re-evaluated on prompt dismissal without invalidating the original memoized snapshot. |
| Expected behavior | Consuming or discarding a recovery candidate should close it for that session. |
| Observed or predicted | A same-revision snapshot different from the published state can immediately trigger another prompt, even after a successful discard. |
| Local check | Mount with a matching local draft and no server draft. Click Discard, resolve the mocked deletion and advance timers. Repeat for Restore. |
| Business impact | Confusing re-prompts can lead merchants to restore edits they intended to discard. |
| Security impact | No direct security impact established by this UX review. |
| Recommended change | Track the consumed candidate by shop, revision and version. Reset the in-memory candidate together with persistent storage. |
| Dependencies | Builder autosave and bootstrap |
| Regression coverage | Test local-only, duplicate local and server candidates, successful discard, failed delete, restore and a newer revision. |

<a id="fe-11"></a>

#### FE-11 · Preview omits live promotional banners and sale overlays

**P2 · Confirmed · Store Builder · Deferrable · Phase 4 · 2 engineer-days**

**Source** [ecommerce-admin/src/pages/dashboard/StoreBuilder/StorefrontPreview.jsx:96-130](../../ecommerce-admin/src/pages/dashboard/StoreBuilder/StorefrontPreview.jsx#L96-L130) · [packages/storefront-renderer/reference/StorefrontHome.jsx:47-51](../../packages/storefront-renderer/reference/StorefrontHome.jsx#L47-L51) · [packages/storefront-renderer/reference/StorefrontHome.jsx:154-165](../../packages/storefront-renderer/reference/StorefrontHome.jsx#L154-L165) · [ecommerce-storefront/src/app/[subdomain]/StorefrontHomeClient.jsx:393-407](../../ecommerce-storefront/src/app/[subdomain]/StorefrontHomeClient.jsx#L393-L407) · [ecommerce-backend/backend/controllers/storeController.js:356-368](../../ecommerce-backend/backend/controllers/storeController.js#L356-L368)

| Review field | Assessment |
|---|---|
| Evidence | Live home passes afterHeroContent for banners and mounts the active sale dialog. The builder uses the same home renderer but leaves the slot null and does not mount the dialog. |
| Root cause | Promotions are composed outside the shared renderer and have no equivalent preview adapter. |
| Expected behavior | Preview the active promotional layout or make the omission explicit at review time. |
| Observed or predicted | The shared theme can match while the actual page includes extra vertical content and an overlay absent from the preview. |
| Local check | Compare fixture trees for a shop with one active banner and one popup in the builder and storefront at mobile width. |
| Business impact | Merchants cannot anticipate how marketing content affects a published layout. |
| Security impact | No direct security impact established by this UX review. |
| Recommended change | Expose an optional promotion preview with the same rendering components or show a clear exclusion notice in preview and publish review. |
| Dependencies | Preview bootstrap, live promotion views, theme gallery |
| Regression coverage | Compare no promotion, active banner and popup at phone, tablet and desktop widths. Ensure preview never persists dismissals or fires live actions. |

<a id="fe-30"></a>

#### FE-30 · Discard all draft changes resets the screen but keeps the autosaved draft

**P2 · Confirmed · Store Builder · Deferrable · Phase 4 · 1 engineer-day**

**Source** [ecommerce-admin/src/pages/dashboard/StoreBuilder/StoreBuilderHeader.jsx:107](../../ecommerce-admin/src/pages/dashboard/StoreBuilder/StoreBuilderHeader.jsx#L107) · [ecommerce-admin/src/pages/dashboard/StoreBuilder/StoreBuilderPage.jsx:1726-1729](../../ecommerce-admin/src/pages/dashboard/StoreBuilder/StoreBuilderPage.jsx#L1726-L1729) · [ecommerce-admin/src/pages/dashboard/StoreBuilder/StoreBuilderPage.jsx:1174-1185](../../ecommerce-admin/src/pages/dashboard/StoreBuilder/StoreBuilderPage.jsx#L1174-L1185) · [ecommerce-admin/src/pages/dashboard/StoreBuilder/StoreBuilderPage.jsx:173-183](../../ecommerce-admin/src/pages/dashboard/StoreBuilder/StoreBuilderPage.jsx#L173-L183) · [ecommerce-admin/src/pages/dashboard/StoreBuilder/StoreBuilderPage.jsx:496-508](../../ecommerce-admin/src/pages/dashboard/StoreBuilder/StoreBuilderPage.jsx#L496-L508) · [ecommerce-admin/src/pages/dashboard/StoreBuilder/hooks/useAutosaveRecovery.js:57-80](../../ecommerce-admin/src/pages/dashboard/StoreBuilder/hooks/useAutosaveRecovery.js#L57-L80)

| Review field | Assessment |
|---|---|
| Evidence | Discard all invokes restorePublishedVersion, which only applies the initial snapshot. Once clean, autosave is disabled. clearRecovery is never called along this action. |
| Root cause | An in-memory undo is presented as a persistent discard. |
| Expected behavior | After a confirmed discard, remove the exact autosaved draft and local recovery copy or tell the merchant that deletion failed. |
| Observed or predicted | Reopening the builder can offer a draft the merchant explicitly discarded. This occurs even after a full reload and is separate from a memoized prompt in an open tab. |
| Local check | Allow autosave to complete in a fixture. Use Discard all and remount with the unchanged server draft. Compare the separate Discard and reload path. |
| Business impact | Unwanted content remains available for accidental restoration and confusing later edits. |
| Security impact | No direct security impact established by this UX review. |
| Recommended change | Use the existing version-aware clearRecovery flow before acknowledging discard. Preserve newer shared drafts and display conflicts. |
| Dependencies | Versioned draft queue, recovery UI and bootstrap |
| Regression coverage | Test successful discard across remount, a pending save, failed deletion and a conflicting second editor. |

<a id="fe-31"></a>

#### FE-31 · Publish and restore suppress reconciliation warnings

**P2 · Confirmed · Store Builder · Deferrable · Phase 4 · 1 engineer-day**

**Source** [ecommerce-backend/backend/controllers/storeBuilderController.js:237-250](../../ecommerce-backend/backend/controllers/storeBuilderController.js#L237-L250) · [ecommerce-backend/backend/services/storeBuilder/storeBuilderService.js:512-523](../../ecommerce-backend/backend/services/storeBuilder/storeBuilderService.js#L512-L523) · [ecommerce-backend/backend/services/storeBuilder/storeBuilderService.js:564-570](../../ecommerce-backend/backend/services/storeBuilder/storeBuilderService.js#L564-L570) · [ecommerce-admin/src/pages/dashboard/StoreBuilder/StoreBuilderPage.jsx:1481-1488](../../ecommerce-admin/src/pages/dashboard/StoreBuilder/StoreBuilderPage.jsx#L1481-L1488) · [ecommerce-admin/src/pages/dashboard/StoreBuilder/StoreBuilderPage.jsx:1302-1306](../../ecommerce-admin/src/pages/dashboard/StoreBuilder/StoreBuilderPage.jsx#L1302-L1306)

| Review field | Assessment |
|---|---|
| Evidence | A successful response may contain CACHE_INVALIDATION_PENDING or DRAFT_CLEANUP_PENDING. The UI checks whether a theme was returned but does not display these warnings. |
| Root cause | The response contract includes partial outcomes that are lost at the presentation boundary. |
| Expected behavior | Acknowledge saved changes separately from pending public refresh or draft cleanup. |
| Observed or predicted | A merchant can see a fully positive confirmation while cleanup or invalidation needs follow-up. This does not prove that the public page is stale. |
| Local check | Supply a successful publish response containing each warning. Compare the rendered toast and history with a clean response. |
| Business impact | Operators may receive a confusing recovery prompt or overlook delayed changes. |
| Security impact | No direct security impact established by this UX review. |
| Recommended change | Display a nonblocking warning and safe refresh or status action. Keep the saved revision and avoid submitting a second publish. |
| Dependencies | Publication and restoration responses, status UI |
| Regression coverage | Verify successful saves with cache, cleanup and retention warnings as well as a complete success and an actual failure. |

<a id="fe-32"></a>

#### FE-32 · Builder version history omits up to half the retained revisions

**P2 · Confirmed · Store Builder · Deferrable · Phase 4 · 1 engineer-day**

**Source** [ecommerce-backend/backend/services/storeBuilder/storeBuilderService.js:42](../../ecommerce-backend/backend/services/storeBuilder/storeBuilderService.js#L42) · [ecommerce-backend/backend/services/storeBuilder/storeBuilderService.js:207](../../ecommerce-backend/backend/services/storeBuilder/storeBuilderService.js#L207) · [ecommerce-backend/backend/services/storeBuilder/storeBuilderService.js:545-553](../../ecommerce-backend/backend/services/storeBuilder/storeBuilderService.js#L545-L553) · [ecommerce-backend/backend/controllers/storeBuilderController.js:651-665](../../ecommerce-backend/backend/controllers/storeBuilderController.js#L651-L665) · [ecommerce-admin/src/pages/dashboard/StoreBuilder/StoreBuilderPage.jsx:488](../../ecommerce-admin/src/pages/dashboard/StoreBuilder/StoreBuilderPage.jsx#L488) · [ecommerce-admin/src/pages/dashboard/StoreBuilder/StoreBuilderPage.jsx:1471-1477](../../ecommerce-admin/src/pages/dashboard/StoreBuilder/StoreBuilderPage.jsx#L1471-L1477) · [ecommerce-admin/src/pages/dashboard/StoreBuilder/shell/HistoryDrawer.jsx:4-29](../../ecommerce-admin/src/pages/dashboard/StoreBuilder/shell/HistoryDrawer.jsx#L4-L29)

| Review field | Assessment |
|---|---|
| Evidence | The service retains 20 revisions. Bootstrap and local publish both restrict the list to ten. The drawer maps only the passed array, despite a paged revisions endpoint. |
| Root cause | The first history page is used as the entire available history. |
| Expected behavior | Allow browsing all retained publications or clearly describe a shorter visible window. |
| Observed or predicted | The eleventh through twentieth most recent retained revisions cannot be selected from the history UI. |
| Local check | Mock 15 revisions and an initial page of ten. Inspect the available controls for the five older entries. |
| Business impact | Merchants may be unable to reach a known-good rollback point without support. |
| Security impact | No direct security impact established by this UX review. |
| Recommended change | Connect pagination or Load more to the existing endpoint and deduplicate records by persistent ID. |
| Dependencies | Revisions endpoint, history drawer and post-publish refresh |
| Regression coverage | Exercise 0, 10, 11 and 20 entries, including loading more after publication. |

### Store settings

<a id="fe-22"></a>

#### FE-22 · Store settings advertise mobile payment choices absent from checkout

**P2 · Confirmed · Store settings · Before launch · Phase 4 · 1 engineer-day**

**Source** [ecommerce-admin/src/pages/dashboard/settings/ShopSettings.jsx:204-226](../../ecommerce-admin/src/pages/dashboard/settings/ShopSettings.jsx#L204-L226) · [ecommerce-backend/backend/controllers/basicStoreSettingsController.js:140-167](../../ecommerce-backend/backend/controllers/basicStoreSettingsController.js#L140-L167) · [ecommerce-admin/src/pages/dashboard/StoreBuilder/editors/CheckoutEditor.jsx:21-35](../../ecommerce-admin/src/pages/dashboard/StoreBuilder/editors/CheckoutEditor.jsx#L21-L35) · [packages/storefront-renderer/presentation/CheckoutSections.jsx:305-320](../../packages/storefront-renderer/presentation/CheckoutSections.jsx#L305-L320) · [ecommerce-storefront/src/app/[subdomain]/checkout/page.jsx:266-269](../../ecommerce-storefront/src/app/[subdomain]/checkout/page.jsx#L266-L269)

| Review field | Assessment |
|---|---|
| Evidence | Settings provides active switches labeled Show configured mobile payment choices. The builder calls them Coming Soon and disables them. Checkout only renders Cash on Delivery. |
| Root cause | The settings UI treats stored preferences as supported payment presentation. |
| Expected behavior | Describe available sales methods consistently and avoid implying inactive providers appear to customers. |
| Observed or predicted | Selecting the switches does not change the payment choices at checkout. Merchant subscription billing is a separate workflow. |
| Local check | Render checkout with each saved provider flag enabled and compare the basic settings and builder descriptions. |
| Business impact | Merchants may promise unsupported payment options and lose orders. |
| Security impact | No direct security impact established by this UX review. |
| Recommended change | Until an end-to-end method is supported, disable or hide these switches consistently and state that checkout supports COD. |
| Dependencies | Payment capability configuration, basic settings and checkout views |
| Regression coverage | Verify every provider flag leaves no unsupported claim and both checkout modes communicate the actual available method. |

### Storefront accessibility

<a id="fe-08"></a>

#### FE-08 · Phone verification and search accessibility depend on visual theme

**P2 · Confirmed · Storefront accessibility · Before launch · Phase 4 · 2 engineer-days**

**Source** [packages/storefront-renderer/presentation/CheckoutSections.jsx:555-585](../../packages/storefront-renderer/presentation/CheckoutSections.jsx#L555-L585) · [packages/storefront-renderer/presentation/CheckoutSections.jsx:877-891](../../packages/storefront-renderer/presentation/CheckoutSections.jsx#L877-L891) · [packages/storefront-renderer/presentation/CheckoutSections.jsx:910-913](../../packages/storefront-renderer/presentation/CheckoutSections.jsx#L910-L913) · [packages/storefront-renderer/presentation/CheckoutSections.jsx:950-952](../../packages/storefront-renderer/presentation/CheckoutSections.jsx#L950-L952) · [ecommerce-storefront/src/components/search/SearchModal.jsx:17-20](../../ecommerce-storefront/src/components/search/SearchModal.jsx#L17-L20) · [ecommerce-storefront/src/components/search/SearchModal.jsx:62-80](../../ecommerce-storefront/src/components/search/SearchModal.jsx#L62-L80) · [packages/storefront-renderer/atelier/useAtelierDialog.js:24-66](../../packages/storefront-renderer/atelier/useAtelierDialog.js#L24-L66)

| Review field | Assessment |
|---|---|
| Evidence | Only Atelier opts into dialog focus handling. Checkout icon button labels, error linkage and search modal semantics are conditional on the presentation variant. |
| Root cause | Behavior and accessible names are coupled to a visual preset. |
| Expected behavior | Every theme should provide named controls, linked messages, managed focus and Escape handling when idle. |
| Observed or predicted | Other presets render quantity icons without explicit accessible names and lack the shared modal keyboard boundary. |
| Local check | Compare the default and Atelier component branches. In a keyboard fixture, open each dialog, traverse controls both ways and close it. |
| Business impact | Keyboard and screen reader users can struggle to complete checkout or search. |
| Security impact | No direct security impact established by this UX review. |
| Recommended change | Apply one accessible dialog primitive and unconditional names and error associations across all variants. |
| Dependencies | Shared renderer, search modal, dialog hook |
| Regression coverage | Run keyboard, focus restore, error announcement and accessible-name assertions for every presentation variant. |

### Storefront checkout

<a id="fe-23"></a>

#### FE-23 · Signed-in checkout requires an editable email that the receipt path ignores

**P2 · Confirmed · Storefront checkout · Deferrable · Phase 4 · 1 engineer-day**

**Source** [packages/storefront-renderer/presentation/CheckoutSections.jsx:214-228](../../packages/storefront-renderer/presentation/CheckoutSections.jsx#L214-L228) · [ecommerce-storefront/src/app/[subdomain]/checkout/page.jsx:89-94](../../ecommerce-storefront/src/app/[subdomain]/checkout/page.jsx#L89-L94) · [ecommerce-storefront/src/app/[subdomain]/checkout/page.jsx:252-296](../../ecommerce-storefront/src/app/[subdomain]/checkout/page.jsx#L252-L296) · [ecommerce-backend/backend/controllers/orderController.js:261-264](../../ecommerce-backend/backend/controllers/orderController.js#L261-L264) · [ecommerce-backend/backend/controllers/orderController.js:414-420](../../ecommerce-backend/backend/controllers/orderController.js#L414-L420) · [ecommerce-backend/backend/services/orders/orderEmailService.js:115-125](../../ecommerce-backend/backend/services/orders/orderEmailService.js#L115-L125)

| Review field | Assessment |
|---|---|
| Evidence | The same required email field is shown to all shoppers. Validation passes the typed email, while the signed-in submitter omits it and the receipt worker loads the customer record. |
| Root cause | The checkout form does not distinguish guest contact collection from an account receipt destination. |
| Expected behavior | Show the account email used for receipts, keep guest collection separate and align the coupon preview with the same customer context. |
| Observed or predicted | Signed-in shoppers must type an address that does not determine receipt delivery. |
| Local check | Use an account fixture with one email, enter a different valid address and compare promotion preview, signed-in payload and receipt recipient selection. |
| Business impact | Customers may expect confirmation at a different address or abandon checkout after a redundant form step. |
| Security impact | No direct security impact established by this UX review. |
| Recommended change | Show the existing recipient for signed-in shoppers with an appropriate account-edit link and use that context consistently. |
| Dependencies | Customer context, checkout form, promotion preview and receipt worker |
| Regression coverage | Cover guest and signed-in receipt labels, changed account details and coupon validation with distinct email inputs. |

### Storefront discovery

<a id="fe-04"></a>

#### FE-04 · Header search reports false negatives outside the first 12 products

**P2 · Confirmed · Storefront discovery · Deferrable · Phase 4 · 2 engineer-days**

**Source** [ecommerce-storefront/src/components/storefront/Navbar.jsx:31-45](../../ecommerce-storefront/src/components/storefront/Navbar.jsx#L31-L45) · [ecommerce-storefront/src/components/storefront/Navbar.jsx:59-63](../../ecommerce-storefront/src/components/storefront/Navbar.jsx#L59-L63) · [ecommerce-storefront/src/components/search/SearchModal.jsx:28-40](../../ecommerce-storefront/src/components/search/SearchModal.jsx#L28-L40) · [ecommerce-storefront/src/components/search/SearchModal.jsx:135-142](../../ecommerce-storefront/src/components/search/SearchModal.jsx#L135-L142) · [ecommerce-backend/backend/services/publicProductSerializer.js:13-42](../../ecommerce-backend/backend/services/publicProductSerializer.js#L13-L42)

| Review field | Assessment |
|---|---|
| Evidence | The navbar requests limit 12 once and the modal filters that array locally. The card projection also omits description. A failed request only logs. |
| Root cause | A suggestions sample doubles as the complete search index. |
| Expected behavior | Search the visible catalog by query and distinguish pending, empty and failed searches. |
| Observed or predicted | The modal can report No products found for existing items, while loading or after fetch failure. |
| Local check | Provide 13 products, place the only matching title on page two, then compare modal results with full catalog search. |
| Business impact | Shoppers miss products and merchants receive misleading search signals. |
| Security impact | No direct security impact established by this UX review. |
| Recommended change | Keep suggestions separate from debounced, paginated server results with loading, retry and stale-response handling. |
| Dependencies | Catalog search and shared header |
| Regression coverage | Cover items beyond page one, query changes, empty results, initial latency and failed requests. |

<a id="fe-06"></a>

#### FE-06 · Catalog load errors can appear as missing pages or an unavailable shop

**P2 · Confirmed · Storefront discovery · Deferrable · Phase 4 · 2 engineer-days**

**Source** [ecommerce-storefront/src/app/[subdomain]/categories/[slug]/page.jsx:91-101](../../ecommerce-storefront/src/app/[subdomain]/categories/[slug]/page.jsx#L91-L101) · [ecommerce-storefront/src/app/[subdomain]/categories/[slug]/page.jsx:139-156](../../ecommerce-storefront/src/app/[subdomain]/categories/[slug]/page.jsx#L139-L156) · [ecommerce-storefront/src/app/[subdomain]/collections/[slug]/page.jsx:57-66](../../ecommerce-storefront/src/app/[subdomain]/collections/[slug]/page.jsx#L57-L66) · [ecommerce-storefront/src/app/[subdomain]/collections/[slug]/page.jsx:108-111](../../ecommerce-storefront/src/app/[subdomain]/collections/[slug]/page.jsx#L108-L111) · [ecommerce-storefront/src/hooks/useShopData.js:99-122](../../ecommerce-storefront/src/hooks/useShopData.js#L99-L122) · [ecommerce-storefront/src/app/[subdomain]/StorefrontHomeClient.jsx:349-357](../../ecommerce-storefront/src/app/[subdomain]/StorefrontHomeClient.jsx#L349-L357)

| Review field | Assessment |
|---|---|
| Evidence | Category and collection fetchers return null on backend errors. A filtered product error also replaces the entire home body with Store Unavailable. |
| Root cause | Resource absence, network failure and filter refresh failure share error states. |
| Expected behavior | Use a missing page only for confirmed absence. Keep valid content during a failed refresh with a visible retry. |
| Observed or predicted | A temporary product-list failure can produce notFound or strand a shopper without the controls needed to clear a filter. |
| Local check | Reject a collection fetch with a timeout and a filtered home fetch with a 503 while keeping the layout available. Trace the rendered branches. |
| Business impact | Temporary catalog faults resemble removed content and block browsing. |
| Security impact | No direct security impact established by this UX review. |
| Recommended change | Preserve typed errors and last good data. Provide an inline retry for product filters and a distinct route error for outages. |
| Dependencies | Storefront server fetchers, useShopData, Next route error UI |
| Regression coverage | Separate 404, 503, timeout, offline, stale-filter recovery and successful retry. |

### Storefront rendering

<a id="fe-07"></a>

#### FE-07 · Dismissed sale popups can produce different server and client markup

**P2 · High-confidence finding · Storefront rendering · Deferrable · Phase 4 · 1 engineer-day**

**Source** [ecommerce-storefront/src/app/[subdomain]/StorefrontHomeClient.jsx:279-307](../../ecommerce-storefront/src/app/[subdomain]/StorefrontHomeClient.jsx#L279-L307) · [ecommerce-storefront/src/app/[subdomain]/StorefrontHomeClient.jsx:401-406](../../ecommerce-storefront/src/app/[subdomain]/StorefrontHomeClient.jsx#L401-L406) · [ecommerce-storefront/src/app/[subdomain]/page.jsx:108-118](../../ecommerce-storefront/src/app/[subdomain]/page.jsx#L108-L118)

| Review field | Assessment |
|---|---|
| Evidence | During render isSalePopupDismissed returns false on the server but reads browser storage immediately on the client. The dialog is conditional on that result. |
| Root cause | Browser-only state changes the first render before hydration. |
| Expected behavior | Use the same initial state on both sides and apply stored dismissals after hydration. |
| Observed or predicted | A returning visitor with an existing dismissal can receive popup markup that the client omits. Actual hydration recovery has not been observed. |
| Local check | Render a once-per-day popup in an SSR fixture. Hydrate with today already recorded as dismissed and capture recoverable errors. |
| Business impact | A visible flash or rerender can interrupt storefront interaction. |
| Security impact | No direct security impact established by this UX review. |
| Recommended change | Resolve dismissal in a client effect or a store with a stable server snapshot and handle unavailable storage. |
| Dependencies | Sale popup data and initial rendering |
| Regression coverage | Hydrate daily, session and every-visit variants with and without persisted dismissals. Check for warnings and duplicate dialogs. |

### Storefront routing

<a id="fe-05"></a>

#### FE-05 · Renamed category links fall through to the missing-page branch

**P2 · Confirmed · Storefront routing · Deferrable · Phase 4 · 1 engineer-day**

**Source** [ecommerce-storefront/src/app/[subdomain]/categories/[slug]/page.jsx:142-156](../../ecommerce-storefront/src/app/[subdomain]/categories/[slug]/page.jsx#L142-L156) · [ecommerce-backend/backend/controllers/storeController.js:605-622](../../ecommerce-backend/backend/controllers/storeController.js#L605-L622) · [ecommerce-storefront/src/lib/storefrontServer.js:189-199](../../ecommerce-storefront/src/lib/storefrontServer.js#L189-L199)

| Review field | Assessment |
|---|---|
| Evidence | The route calls permanentRedirect inside a catch-all try and then calls notFound. The installed Next redirect.js at lines 55–56 throws to signal permanent redirects. |
| Root cause | The catch absorbs Next navigation control flow along with lookup errors. |
| Expected behavior | Navigate historical category URLs to the current published slug. |
| Observed or predicted | Even when currentSlug is returned, the redirect exception is caught and the missing category branch runs. |
| Local check | Stub a missing old category with a valid currentSlug. Follow the throw in permanentRedirect through the catch and notFound call. |
| Business impact | Existing links to renamed categories and indexed entry points can stop working. |
| Security impact | No direct security impact established by this UX review. |
| Recommended change | Catch only the history lookup and call permanentRedirect outside the try block. |
| Dependencies | Next App Router, category history lookup |
| Regression coverage | Assert redirect for a renamed category, 404 for unknown slugs and a transient failure state for lookup outages. |

### Workers

<a id="pl-20"></a>

#### PL-20 · Asynchronous duplicate inserts escape the queue replay handler

**P2 · Confirmed · Workers · Before launch · Phase 2 · 1 engineer-day**

**Source** [ecommerce-backend/backend/services/jobQueueService.js:42-54](../../ecommerce-backend/backend/services/jobQueueService.js#L42-L54) · [ecommerce-backend/backend/models/Job.js:90-94](../../ecommerce-backend/backend/models/Job.js#L90-L94) · [ecommerce-backend/backend/controllers/courierController.js:340-352](../../ecommerce-backend/backend/controllers/courierController.js#L340-L352) · [ecommerce-backend/backend/services/customerEmailCampaignService.js:105-112](../../ecommerce-backend/backend/services/customerEmailCampaignService.js#L105-L112)

| Review field | Assessment |
|---|---|
| Evidence | The no-session branch returns Job.create(data) without awaiting it inside the try block. The catch intended to recover duplicate key errors only sees synchronous failures there. |
| Root cause | Promise rejection occurs after leaving the guarded scope. |
| Expected behavior | The same idempotent enqueue returns the original compatible job or a defined conflict. |
| Observed or predicted | An asynchronous duplicate insert can surface as a caller error even though the unique index prevented a duplicate row. |
| Local check | Use a fake Job.create returning a rejected promise with a duplicate-key code and compare the catch branch to a synchronous throw. |
| Business impact | Retrying callers see misleading failure or leave related records incomplete. |
| Security impact | Reliability issue. No duplicate persisted job is inferred. |
| Recommended change | Await the write inside the guard or use an atomic identity upsert. Verify queue, shop and payload identity on replay. Handle transactional duplicate errors outside aborted transactions. |
| Dependencies | Job identity index and callers |
| Regression coverage | Run simultaneous equivalent enqueues, conflicting input, different shops and an aborted transactional insert with a fake repository. |

## P3 · 5 findings

### AI

<a id="pl-29"></a>

#### PL-29 · AI title history cannot verify a saved title

**P3 · Confirmed · AI · Deferrable · Phase 4 · 1 engineer-day**

**Source** [ecommerce-backend/backend/services/ai/aiContentHistoryService.js:5-6](../../ecommerce-backend/backend/services/ai/aiContentHistoryService.js#L5-L6) · [ecommerce-backend/backend/services/ai/aiContentHistoryService.js:42-56](../../ecommerce-backend/backend/services/ai/aiContentHistoryService.js#L42-L56) · [ecommerce-backend/backend/services/ai/aiEntityService.js:6-12](../../ecommerce-backend/backend/services/ai/aiEntityService.js#L6-L12)

| Review field | Assessment |
|---|---|
| Evidence | History allows productTitle. The current product text projection does not include it. Save confirmation requires every chosen field to match that projection. |
| Root cause | Generated fields and comparison fields are maintained separately. |
| Expected behavior | Compare the saved product title to its corresponding accepted suggestion. |
| Observed or predicted | A saved title-containing entry cannot advance from applied_to_form to saved when that field is selected. |
| Local check | Compare a title-only saved suggestion with an unchanged product title via the projection. Verify whether the current UI offers this history action on the chosen product. |
| Business impact | Misleading acceptance analytics for title-bearing history. |
| Security impact | No independent security impact identified. |
| Recommended change | Map title to productTitle consistently in current snapshots and use one field contract. |
| Dependencies | AI history, product save and editor |
| Regression coverage | Verify title-only, title with description, edited fields, a stale product and successful post-commit confirmation. |

### Frontend sessions

<a id="ea-34"></a>

#### EA-34 · Nested cart providers create a redundant storage namespace

**P3 · Confirmed · Frontend sessions · Deferrable · Phase 8 · 1 engineer-day**

**Source** [ecommerce-storefront/src/app/layout.jsx:35-40](../../ecommerce-storefront/src/app/layout.jsx#L35-L40) · [ecommerce-storefront/src/app/[subdomain]/layout.jsx:38-55](../../ecommerce-storefront/src/app/[subdomain]/layout.jsx#L38-L55) · [ecommerce-storefront/src/context/CartContext.jsx:10-25](../../ecommerce-storefront/src/context/CartContext.jsx#L10-L25) · [ecommerce-storefront/src/context/CartContext.jsx:43-49](../../ecommerce-storefront/src/context/CartContext.jsx#L43-L49)

| Review field | Assessment |
|---|---|
| Evidence | The root mounts CartProvider without a subdomain. The tenant layout mounts a second one with a subdomain. |
| Root cause | Two boundaries initialize the same responsibility. |
| Expected behavior | Only the store-scoped provider initializes cart persistence. |
| Observed or predicted | The outer provider reads and writes an undefined-suffix key. The inner provider protects normal tenant consumers. |
| Local check | Trace the provider nesting and compare the two computed keys in a virtual storage fixture. |
| Business impact | Extra storage work and confusing behavior during maintenance. |
| Security impact | No cross-store cart exposure established. |
| Recommended change | Retain one provider in the tenant layout or make the outer layer explicitly inert. |
| Dependencies | Tenant layout and global toaster |
| Regression coverage | Landing pages do not touch cart storage. Store switching retains only the correct items. |

### Merchant overview

<a id="fe-33"></a>

#### FE-33 · Dashboard refresh feedback is unreachable

**P3 · Confirmed · Merchant overview · Deferrable · Phase 8 · 1 engineer-day**

**Source** [ecommerce-admin/src/pages/dashboard/Overview.jsx:72-81](../../ecommerce-admin/src/pages/dashboard/Overview.jsx#L72-L81) · [ecommerce-admin/src/pages/dashboard/Overview.jsx:117-135](../../ecommerce-admin/src/pages/dashboard/Overview.jsx#L117-L135) · [ecommerce-admin/src/pages/dashboard/Overview.jsx:160-166](../../ecommerce-admin/src/pages/dashboard/Overview.jsx#L160-L166)

| Review field | Assessment |
|---|---|
| Evidence | The loading guard returns before both the refreshing banner and the loading state on PageRefreshButton can render. |
| Root cause | One flag drives initial loading and refresh while the first guard ignores hasDashboardData. |
| Expected behavior | Keep the requested refresh state visible when usable data is already available. |
| Observed or predicted | A refresh replaces the entire dashboard with the initial loading skeleton. The intended inline feedback can never appear. |
| Local check | Load an overview fixture and hold the refresh request pending. Follow the first loading guard. |
| Business impact | Merchants briefly lose their place and context on each refresh. |
| Security impact | No direct security impact established by this UX review. |
| Recommended change | Separate initial load from refresh. Label any retained data with its period and freshness. |
| Dependencies | Overview and report period state |
| Regression coverage | Test initial loading, same-period refresh, changed-period loading and failed refresh. |

### Quality

<a id="ea-32"></a>

#### EA-32 · The admin activity test disagrees with processing copy

**P3 · Confirmed · Quality · Before launch · Phase 6 · 1 engineer-day**

**Source** [ecommerce-admin/tests/product-activity.test.mjs:19-22](../../ecommerce-admin/tests/product-activity.test.mjs#L19-L22) · [ecommerce-admin/src/utils/productActivity.js:28-31](../../ecommerce-admin/src/utils/productActivity.js#L28-L31)

| Review field | Assessment |
|---|---|
| Evidence | The test expects still processing. The implementation says Product Activity will check for confirmation automatically. |
| Root cause | Copy and behavior assertions drifted. |
| Expected behavior | In-progress state is distinct from success and failure and the suite confirms it. |
| Observed or predicted | One assertion fails. Its failure alone does not show a failed product submission. |
| Local check | Run the local admin node test command in report 10. |
| Business impact | Red suite obscures future regressions. |
| Security impact | No direct security impact. |
| Recommended change | Agree on the copy, assert the semantic pending state and separately verify polling behavior. |
| Dependencies | EA-31 and product submission manager |
| Regression coverage | The exact failing scenario passes with pending, timed-out, success and failure states covered. |

### Return media

<a id="fe-20"></a>

#### FE-20 · Return proof previews create new object URLs on every render

**P3 · Confirmed · Return media · Deferrable · Phase 4 · 1 engineer-day**

**Source** [ecommerce-admin/src/pages/dashboard/Returns.jsx:371-379](../../ecommerce-admin/src/pages/dashboard/Returns.jsx#L371-L379) · [ecommerce-storefront/src/app/[subdomain]/track/page.jsx:894-906](../../ecommerce-storefront/src/app/[subdomain]/track/page.jsx#L894-L906) · [ecommerce-admin/src/hooks/useProductImagePreviews.js:6-23](../../ecommerce-admin/src/hooks/useProductImagePreviews.js#L6-L23)

| Review field | Assessment |
|---|---|
| Evidence | Each return form calls URL.createObjectURL inside its file map. Neither form revokes those URLs. The product preview hook already has explicit cleanup. |
| Root cause | File URL lifetime follows rendering instead of file selection and removal. |
| Expected behavior | Allocate once per file and release on removal, submission, modal close and unmount. |
| Observed or predicted | Unrelated form edits allocate more references to the same files until document teardown. Memory growth was not measured. |
| Local check | Use a fixture with a mocked URL API, add a proof image, type several characters, remove the file and unmount. Count creation and revocation calls. |
| Business impact | Repeated return workflows can increase browser memory usage on low-memory devices. |
| Security impact | No direct security impact established by this UX review. |
| Recommended change | Reuse the lifetime management pattern from useProductImagePreviews in both forms. |
| Dependencies | Customer and merchant proof previews |
| Regression coverage | Check URL allocation balance across rerenders, file replacement, cancellation, success and unmount. |
