# Schema and index inventory

Backend-relative paths. Explicit schema.index keys with line numbers. U indicates unique, P partial and TTL expiration. Final column lists inline index, uniqueness or expiry declarations by line. Embedded properties can also contribute. This is source evidence only.

| Path | Shop key signal | References | Compound or explicit declarations | Inline lines |
|---|---|---|---|---|
| models/AbandonedCart.js | shop_id | Shop, Product, Order | 43 { shop_id: 1, updatedAt: -1 } | 9, 35 |
| models/AbuseReport.js | shop_id | Shop | 47 { status: 1, createdAt: -1 } · 48 { shop_id: 1, status: 1, createdAt: -1 } | 8, 31 |
| models/Account.js | indirect or global | — | — | 9 |
| models/AiCampaignDraft.js | shopId | — | 15 { shopId: 1, slot: 1 } U · 16 { shopId: 1, productId: 1, updatedAt: -1 } · 17 { expiresAt: 1 } TTL | 15 |
| models/AiContentHistory.js | shopId | — | 16 { shopId: 1, slot: 1 } U · 17 { shopId: 1, feature: 1, operationId: 1 } U · 18 { shopId: 1, entityId: 1, createdAt: -1 } · 19 { expiresAt: 1 } TTL | 16, 17 |
| models/AiGenerationRequest.js | shopId | Shop | 67 { shopId: 1, feature: 1, requestId: 1 } U · 71 { accountingVersion: 1, createdAt: -1 } · 72 { expiresAt: 1 } TTL · 73 { accountingVersion: 1, receiptPrunedAt: 1, deadline: 1 } | 8, 25, 69 |
| models/AnalyticsEvent.js | shop_id | Shop, User, Product, Order | 117 { shop_id: 1, createdAt: -1 } · 118 { shop_id: 1, eventType: 1, createdAt: -1 } · 119 { shop_id: 1, product_id: 1, createdAt: -1 } · 120 { sessionId: 1, createdAt: -1 } · 121 { expiresAt: 1 } TTL | 25, 32, 38, 44, 50, 60, 111 |
| models/AuditLog.js | shop_id | Shop, User | 24 { shop_id: 1, createdAt: -1 } · 25 { shop_id: 1, entityType: 1, entityId: 1, createdAt: -1 } · 26 { createdAt: 1, shop_id: 1 } | 5, 12, 13, 14, 16 |
| models/BadgeApplication.js | shopId | Shop, Account, Job, Account, Account | 101 { shopId: 1, status: 1, createdAt: -1 } · 102 { status: 1, recommendation: 1, createdAt: -1 } | 9, 30, 53, 75 |
| models/Banner.js | shop_id | Shop, Product | 97 { shop_id: 1, isActive: 1, startsAt: 1, endsAt: 1, createdAt: -1 } · 98 { shop_id: 1, type: 1, scheduledProduct: 1 } | 10, 27, 33, 70, 75 |
| models/CatalogImport.js | shop_id | — | 9 { shop_id: 1, operationId: 1 } U | 9 |
| models/CatalogOperation.js | shop_id | — | — | 3 |
| models/Category.js | shop_id | Shop | 34 { shop_id: 1, normalizedName: 1 } U | 9, 34 |
| models/Collection.js | shop_id | Shop, Product | 52 { shop_id: 1, slug: 1 } U | 9, 52 |
| models/ConsentLog.js | shop_id | Shop, User, Order | 56 { shop_id: 1, customer_id: 1, type: 1, acceptedAt: -1 } · 57 { shop_id: 1, order_id: 1, type: 1 } | 11, 17, 23, 29, 40 |
| models/CustomerEmailCampaign.js | shopId | Shop, User, Product | 36 { shopId: 1, createdAt: -1 } | 5, 11, 30 |
| models/CustomerEmailRecipient.js | shopId | Shop, CustomerEmailCampaign, User | 30 { shopId: 1, campaignId: 1, customerId: 1 } U · 31 { shopId: 1, campaignId: 1, email: 1 } U · 32 { shopId: 1, campaignId: 1, status: 1, nextAttemptAt: 1 } · 33 { providerMessageId: 1 } · 34 { provider: 1, status: 1, lastReconciledAt: 1 } | 5, 6, 14, 18, 30, 31 |
| models/CustomerProfile.js | shop_id | Account, ShopMembership, Shop, User | 49 { shop_id: 1, account_id: 1 } U | 9, 15, 21, 27, 49 |
| models/DataRequest.js | shop_id | Shop, User, User | 79 { shop_id: 1, status: 1, requestedAt: -1 } · 80 { shop_id: 1, customer_id: 1, requestedAt: -1 } | 12, 18, 24, 30, 54 |
| models/EmailWebhookEvent.js | shopId | Shop, CustomerEmailCampaign, CustomerEmailRecipient, RegistrationWelcomeDelivery | 15 { shopId: 1, campaignId: 1, createdAt: -1 } | 5 |
| models/FinancialFact.js | shop_id | — | 12 { shop_id: 1, key: 1 } U · 13 { shop_id: 1, occurredAt: 1, kind: 1 } · 14 { shop_id: 1, 'snapshot.customer': 1, kind: 1, occurredAt: 1 } | 12 |
| models/InventoryLog.js | shop_id | Shop, Product, User | 74 {productId: 1, createdAt: -1} · 75 {shop_id: 1, createdAt: -1} · 76 { shop_id: 1, idempotencyKey: 1 } U P | 10, 79 |
| models/InventoryMutation.js | shop_id | Shop, InventoryLog | 37 { shop_id: 1, idempotencyKey: 1 } U | 9, 20, 39 |
| models/Invoice.js | shopId | Shop, Subscription, VendorPlan, UpgradeIntent, PaymentTransaction | 79 { shopId: 1, status: 1 } · 80 { dueDate: 1, status: 1 } · 81 { status: 1, paidAt: 1 } | 8, 14, 36, 41, 63 |
| models/Job.js | shop_id | Shop | 90 { status: 1, runAt: 1, queue: 1 } · 91 { idempotencyKey: 1 } U P | 11, 17, 28, 39, 54, 86, 93 |
| models/Notification.js | shop_id | Shop, User | 23 { shop_id: 1, recipient_user_id: 1, isDeleted: 1, readAt: 1, createdAt: -1 } · 24 { shop_id: 1, isDeleted: 1, createdAt: -1 } | 5, 6, 11, 16, 18, 20 |
| models/OTP.js | indirect or global | — | 91 { email: 1, purpose: 1 } U · 92 { key: 1 } U · 93 { identifier: 1, purpose: 1, channel: 1 } | 29, 83, 91, 92 |
| models/Order.js | shop_id | Product, ScheduledSale, FinancialFact, Shop, User | 492 { shop_id: 1, createdAt: -1 } · 493 { createdAt: -1 } · 494 { shop_id: 1, status: 1 } · 495 { customer: 1, createdAt: -1 } · 496 { shop_id: 1, isDeleted: 1 } · 497 { 'payment.status': 1, updatedAt: -1 } · 498 { shop_id: 1, isDeleted: 1, createdAt: -1 } · 499 { shop_id: 1, isDeleted: 1, status: 1, createdAt: -1 } · 500 { shop_id: 1, customer: 1, checkoutIdempotencyKey: 1 } U P · 535 { shop_id: 1, 'shipping.deliveredAt': 1 } | 287, 325, 332, 400, 420, 443, 451, 457, 470, 502 |
| models/PasswordReset.js | shop_id | Account, ShopMembership, Shop | 80 { email: 1, audience: 1, shop_id: 1 } · 81 { cleanupAt: 1 } TTL | 8, 9, 16, 34 |
| models/PaymentTransaction.js | shopId | Shop, Invoice, VendorPlan, Account, Account | 87 { provider: 1, transactionId: 1 } U P · 94 { invoiceId: 1, status: 1 } · 95 { shopId: 1, status: 1, createdAt: -1 } · 96 { shopId: 1, createdAt: -1 } · 97 { status: 1, updatedAt: 1 } | 8, 14, 62, 90 |
| models/PlanQuotaReservation.js | shopId | Shop | 11 { shopId: 1, resource: 1, slot: 1 } U · 12 { expiresAt: 1 } TTL | 4, 7, 11 |
| models/PlanUsage.js | shopId | Shop | 29 { shopId: 1, metric: 1, periodStart: 1 } U · 33 { periodEnd: 1, updatedAt: 1 } | 8, 16, 31 |
| models/PlatformAnnouncement.js | indirect or global | VendorPlan, Shop | 89 { isPublished: 1, archivedAt: 1, createdAt: -1 } · 90 { severity: 1, audience: 1, createdAt: -1 } · 91 { targetAudience: 1, targetPlan: 1, targetPlanId: 1, targetShopId: 1, expiresAt: 1 } · 92 { targetPlans: 1, targetStatuses: 1, isPublished: 1, expiresAt: 1 } | 25, 48, 54, 68, 85 |
| models/PlatformAuditLog.js | shop_id | Shop | 69 { createdAt: -1 } · 70 { actor_id: 1, createdAt: -1 } · 71 { action: 1, createdAt: -1 } · 72 { entityType: 1, entityId: 1 } · 73 { shop_id: 1, createdAt: -1 } · 74 { severity: 1, createdAt: -1 } | 8, 21, 26, 30, 36, 58, 63 |
| models/PlatformAuditOutbox.js | indirect or global | — | 53 { status: 1, nextAttemptAt: 1, createdAt: 1 } | 7, 8, 14, 25, 35 |
| models/PlatformNotification.js | shop_id | User, Shop | 72 { recipientType: 1, isDeleted: 1, readAt: 1, createdAt: -1 } | 8, 14, 20, 42, 48, 54, 59, 68 |
| models/Product.js | shop_id | Shop, Collection | 208 { shop_id: 1, category: 1 } · 209 { shop_id: 1, status: 1, isActive: 1 } · 210 { shop_id: 1, isDeleted: 1, status: 1, isActive: 1, createdAt: -1 } · 211 { shop_id: 1, isDeleted: 1, category: 1, createdAt: -1 } · 212 { shop_id: 1, isDeleted: 1, 'pricing.sellingPrice': 1 } · 213 { shop_id: 1, isDeleted: 1, isActive: 1, status: 1, category: 1, createdAt: -1 } · 214 { shop_id: 1, isDeleted: 1, isActive: 1, status: 1, averageRating: -1, numReviews: -1 } · 215 { shop_id: 1, isDeleted: 1, isActive: 1, status: 1, title: 1 } · 216 { shop_id: 1, isDeleted: 1, 'variants.sku': 1 } · 217 { shop_id: 1, isDeleted: 1, 'variants.optionKey': 1 } · 218 { shop_id: 1, publicationStatus: 1, publishAt: 1 } · 219 { shop_id: 1, slug: 1 } U P · 223 { title: "text", description: "text" } | 55, 89, 101, 103, 106, 107, 108, 118, 124, 129, 131, 172, 220 |
| models/ProductDailyMetric.js | shop_id | Shop, Product | 34 { shop_id: 1, product_id: 1, date: 1 } U · 35 { shop_id: 1, date: -1 } | 9, 15, 20, 34 |
| models/ProductDraftPhoto.js | shop_id | — | 13 { shop_id: 1, actor: 1, draftId: 1, state: 1 } · 14 { expiresAt: 1 } | — |
| models/ProductSubmission.js | shop_id | Shop, User, Product | 23 { shop_id: 1, actor: 1, key: 1 } U · 24 { 'assets.cleanupAfter': 1 } | 23 |
| models/Promotion.js | shop_id | Shop, Product, Collection | 159 { shop_id: 1, code: 1 } U · 160 { shop_id: 1, isActive: 1, expiresAt: 1 } · 161 { shop_id: 1, type: 1 } | 13, 159 |
| models/PurchaseOrder.js | shop_id | Product, Shop, Supplier | 59 { shop_id: 1, createdAt: -1 } | — |
| models/RegistrationWelcomeDelivery.js | shopId | Shop, Account | 35 { shopId: 1, accountId: 1, channel: 1 } U · 36 { shopId: 1, status: 1, createdAt: -1 } · 37 { providerMessageId: 1 } · 38 { channel: 1, status: 1, lastReconciledAt: 1 } | 35 |
| models/ReturnRequest.js | shop_id | Product, FinancialFact, User, Shop, Order, User, User, User, User, FinancialFact, User | 76 { shop_id: 1, isDeleted: 1, status: 1, createdAt: -1 } · 77 { shop_id: 1, order_id: 1, isDeleted: 1 } · 79 { shop_id: 1, 'refund.status': 1, 'refund.refundedAt': 1 } | 23, 47, 48, 49, 61, 73 |
| models/Review.js | shop_id | Shop, Product, User | 18 { shop_id: 1, product_id: 1, createdAt: -1 } · 19 { shop_id: 1, product_id: 1, user_id: 1 } U · 20 { shop_id: 1, product_id: 1, isDeleted: 1, isVisible: 1, createdAt: -1 } | 5, 13, 14, 19 |
| models/ScheduledSale.js | shop_id | Shop, Product, Collection, User, User | 140 { shop_id: 1, status: 1, startsAt: 1, endsAt: 1 } · 141 { shop_id: 1, productIds: 1 } · 142 { shop_id: 1, collectionIds: 1 } · 143 { status: 1, startsAt: 1, endsAt: 1, processingState: 1 } | 30, 48, 72, 77, 82, 88, 112 |
| models/Shop.js | indirect or global | StoreBuilderAsset, StoreBuilderAsset, StoreBuilderAsset, User, User | 796 { 'customDomain.domain': 1 } U P · 801 { 'verification.status': 1, 'verification.deadline': 1 } · 802 { approvalStatus: 1, isActive: 1 } · 803 { searchNameNormalized: 1, approvalStatus: 1, isActive: 1 } · 804 { searchAliasesNormalized: 1, approvalStatus: 1, isActive: 1 } | 240, 275, 282, 291, 714, 797 |
| models/ShopDailyMetric.js | shop_id | Shop | 28 { shop_id: 1, date: 1 } U · 29 { date: -1 } | 9, 14, 28 |
| models/ShopMembership.js | shop_id | Account, Shop, User | 44 { shop_id: 1, account_id: 1 } U · 45 { shop_id: 1, role: 1 } · 46 { legacyUser_id: 1 } U | 9, 15, 44, 46 |
| models/SlugRedirect.js | shop_id | Shop | 10 { shop_id: 1, resourceType: 1, oldSlug: 1 } U · 11 { shop_id: 1, resourceType: 1, resourceId: 1, createdAt: -1 } | 4, 6, 10 |
| models/StaffPermission.js | shop_id | Account, ShopMembership, Shop, User | — | 38, 44, 50, 56 |
| models/StoreBuilderAsset.js | shop_id | Shop, User, StoreBuilderDraft | 34 { shop_id: 1, url: 1 } · 35 { shop_id: 1, status: 1, createdAt: -1 } · 36 { publicId: 1 } U | 8, 26, 28, 31, 36 |
| models/StoreBuilderDraft.js | shop_id | Shop, StoreBuilderAsset, User | 20 { shop_id: 1, updatedAt: -1 } | 8, 9 |
| models/StoreBuilderRevision.js | shop_id | Shop, User | 28 { shop_id: 1, revision: -1 } U · 29 { shop_id: 1, createdAt: -1 } | 8, 22, 28 |
| models/Subscription.js | shopId | Shop, VendorPlan, VendorPlan, Invoice, VendorPlan, VendorPlan, Product, Invoice | 148 { shopId: 1, status: 1 } · 149 { 'reconciliation.status': 1, pendingPlanEffectiveAt: 1 } | 8, 9, 47, 53, 100 |
| models/SubscriptionAnalyticsEvent.js | shopId | Shop, Shop | 16 { shopId: 1, eventType: 1, occurredAt: -1 } · 17 { eventType: 1, occurredAt: -1 } | 4, 5, 6, 7, 8, 9, 10, 11, 13 |
| models/SubscriptionAuditLog.js | shopId | Shop, Shop, Subscription | 29 { shopId: 1, occurredAt: -1 } · 30 { shopId: 1, eventType: 1, occurredAt: -1 } | 4, 5, 6, 7, 8, 9, 22, 23, 26 |
| models/SubscriptionUsageWarning.js | shopId | Shop | 14 { shopId: 1, resource: 1, scopeKey: 1, threshold: 1 } U · 18 { shopId: 1, createdAt: -1 } | 4, 5, 16 |
| models/SuperAdminInvitation.js | indirect or global | User | — | 5, 7 |
| models/Supplier.js | shop_id | Shop | — | 8 |
| models/SupportAssignmentHistory.js | indirect or global | SupportTicket, User, User, User | 41 { ticketId: 1, createdAt: -1 } · 42 { toStaffId: 1, createdAt: -1 } | 10, 21 |
| models/SupportKnownIssue.js | indirect or global | User, User | 61 { publicToVendors: 1, status: 1, updatedAt: -1 } · 62 { affectedCategories: 1, status: 1 } | 31, 37, 42 |
| models/SupportMessage.js | indirect or global | SupportTicket, User | 56 { ticketId: 1, createdAt: 1 } | 19, 25, 36, 51 |
| models/SupportSequence.js | indirect or global | — | — | 8 |
| models/SupportStaffInvitation.js | indirect or global | User | 82 { email: 1, status: 1 } · 83 { expiresAt: 1 } TTL | 15, 32, 33, 63, 68, 78 |
| models/SupportStaffProfile.js | indirect or global | User, Account, User | 84 { supportRole: 1, isActive: 1, manualStatus: 1 } · 85 { skills: 1, isActive: 1, autoAssignmentEnabled: 1 } | 25, 26, 32, 38, 49, 60, 69, 74 |
| models/SupportTicket.js | shop_id | Shop, User, User, User, SupportKnownIssue, User, User, User | 104 { shop_id: 1, createdAt: -1 } · 105 { assignedTo: 1, status: 1, priority: 1, updatedAt: 1 } · 106 { status: 1, priority: 1, createdAt: 1 } · 107 { shop_id: 1, status: 1, category: 1, updatedAt: -1 } | 13, 15, 21, 27, 33, 42, 54, 60, 77, 101 |
| models/UpgradeIntent.js | shopId | Shop, User | 62 { expiresAt: 1 } TTL · 63 { shopId: 1, status: 1, createdAt: -1 } | 8, 18, 49, 54 |
| models/UpgradePromptState.js | shopId | Shop | 41 { shopId: 1, category: 1, milestoneKey: 1 } U | 8, 43 |
| models/User.js | shop_id | Shop, Account, ShopMembership, Order, Order | 138 { shop_id: 1, email: 1 } U P | 83, 88, 93, 141 |
| models/VendorPlan.js | indirect or global | — | 111 { slug: 1 } U P | 7, 98, 114 |
| models/VendorVerification.js | shop_id | Shop | 109 { status: 1, verificationDeadline: 1 } · 110 { shop_id: 1, status: 1 } · 111 { createdAt: -1 } | 27, 28, 33, 44, 73, 100 |
| models/WorkerLease.js | indirect or global | — | — | 7, 9, 19 |
| models/checkout.js | indirect or global | — | — | — |

