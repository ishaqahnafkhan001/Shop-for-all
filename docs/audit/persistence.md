# Persistence and tenant matrix

Backend paths are relative to ecommerce-backend/backend/. These are candidate database calls including construction, populate, document saves and transactions. The scope column reports the first argument lexically, including nested expressions. Via means a variable is passed. ID, parent, indirect and global calls require caller review. A shop expression does not establish ownership. Session means the call text mentions a session. Later chain methods and ambient sessions can also bind one. Excludes tests. Dynamic dispatch, aliasing and implicit ORM work can elude enumeration. See reports 04 and 08 for interpretation.

| Path | Line | Enclosing function | Call | Scope signal | Session text |
|---|---|---|---|---|---|
| config/db.js | 8 | ensureTenantScopedUserEmailIndex | collection.indexes | no argument | — |
| config/db.js | 12 | ensureTenantScopedUserEmailIndex | collection.dropIndex | indirect / global | — |
| config/db.js | 16 | ensureTenantScopedUserEmailIndex | collection.createIndex | shop expression | — |
| controllers/aiMerchantContentController.js | 15 | top level | history.History.updateOne | shop expression | — |
| controllers/aiMerchantContentController.js | 18 | top level | history.History.deleteOne | shop expression | — |
| controllers/aiMerchantContentController.js | 22 | top level | campaigns.Draft.deleteOne | shop expression | — |
| controllers/aiPreferencesController.js | 14 | exports.save | Shop.updateOne | shop lookup | — |
| controllers/analyticsController.js | 13 | exports.getAdvancedAnalytics | User.countDocuments | shop expression | — |
| controllers/analyticsEventController.js | 81 | exports.trackAnalyticsEvent | Shop.findOne | shop lookup | — |
| controllers/analyticsEventController.js | 96 | exports.trackAnalyticsEvent | AnalyticsEvent.create | shop expression | yes |
| controllers/auditLogController.js | 22 | exports.getAuditLogs | AuditLog.find | via query | — |
| controllers/auditLogController.js | 27 | exports.getAuditLogs | AuditLog.countDocuments | via query | — |
| controllers/authController.js | 121 | getSessionShopPayload | Shop.findById | shop lookup | — |
| controllers/authController.js | 195 | findShopByTenantIdentifier | Shop.findOne | shop lookup | — |
| controllers/authController.js | 355 | exports.registerVendor | mongoose.startSession | transaction | yes |
| controllers/authController.js | 356 | exports.registerVendor | session.startTransaction | transaction | yes |
| controllers/authController.js | 362 | exports.registerVendor | session.abortTransaction | transaction | yes |
| controllers/authController.js | 383 | exports.registerVendor | session.abortTransaction | transaction | yes |
| controllers/authController.js | 391 | exports.registerVendor | session.abortTransaction | transaction | yes |
| controllers/authController.js | 422 | exports.registerVendor | session.abortTransaction | transaction | yes |
| controllers/authController.js | 428 | exports.registerVendor | Shop.findOne | shop lookup | — |
| controllers/authController.js | 431 | exports.registerVendor | session.abortTransaction | transaction | yes |
| controllers/authController.js | 439 | exports.registerVendor | Account.findOne | indirect / global | — |
| controllers/authController.js | 442 | exports.registerVendor | session.abortTransaction | transaction | yes |
| controllers/authController.js | 449 | exports.registerVendor | Account.findOne | indirect / global | — |
| controllers/authController.js | 455 | exports.registerVendor | session.abortTransaction | transaction | yes |
| controllers/authController.js | 463 | exports.registerVendor | Shop.create | shop lookup | yes |
| controllers/authController.js | 480 | exports.registerVendor | Account.create | indirect / global | yes |
| controllers/authController.js | 505 | exports.registerVendor | VendorVerification.create | shop expression | yes |
| controllers/authController.js | 528 | exports.registerVendor | session.commitTransaction | transaction | yes |
| controllers/authController.js | 561 | exports.registerVendor | session.abortTransaction | transaction | yes |
| controllers/authController.js | 581 | exports.registerCustomer | mongoose.startSession | transaction | yes |
| controllers/authController.js | 582 | exports.registerCustomer | session.startTransaction | transaction | yes |
| controllers/authController.js | 588 | exports.registerCustomer | session.abortTransaction | transaction | yes |
| controllers/authController.js | 610 | exports.registerCustomer | session.abortTransaction | transaction | yes |
| controllers/authController.js | 619 | exports.registerCustomer | session.abortTransaction | transaction | yes |
| controllers/authController.js | 625 | exports.registerCustomer | Account.findOne | indirect / global | — |
| controllers/authController.js | 628 | exports.registerCustomer | User.findOne | shop expression | — |
| controllers/authController.js | 637 | exports.registerCustomer | session.abortTransaction | transaction | yes |
| controllers/authController.js | 645 | exports.registerCustomer | session.abortTransaction | transaction | yes |
| controllers/authController.js | 655 | exports.registerCustomer | Account.create | indirect / global | yes |
| controllers/authController.js | 671 | exports.registerCustomer | session.commitTransaction | transaction | yes |
| controllers/authController.js | 693 | exports.registerCustomer | ShopMembership.findOne | shop expression | — |
| controllers/authController.js | 700 | exports.registerCustomer | session.abortTransaction | transaction | yes |
| controllers/authController.js | 716 | exports.registerCustomer | session.commitTransaction | transaction | yes |
| controllers/authController.js | 737 | exports.registerCustomer | session.abortTransaction | transaction | yes |
| controllers/authController.js | 767 | exports.login | Account.findOne | indirect / global | — |
| controllers/authController.js | 775 | exports.login | User.find | shop expression | — |
| controllers/authController.js | 819 | exports.login | User.findOne | account expression | — |
| controllers/authController.js | 825 | exports.login | User.findOne | indirect / global | — |
| controllers/authController.js | 859 | exports.login | chain.populate | shop expression | — |
| controllers/authController.js | 859 | exports.login | chain.populate | parent / document | — |
| controllers/authController.js | 859 | exports.login | ShopMembership.find | shop expression | — |
| controllers/authController.js | 1029 | exports.updatePassword | User.findById | actor expression | — |
| controllers/authController.js | 1035 | exports.updatePassword | Account.findById | account expression | — |
| controllers/authController.js | 1053 | exports.updatePassword | Account.updateOne | indirect / global | — |
| controllers/authController.js | 1054 | exports.updatePassword | User.updateMany | account expression | — |
| controllers/authController.js | 1056 | exports.updatePassword | User.updateOne | indirect / global | — |
| controllers/authController.js | 1103 | exports.getMe | User.findById | actor expression | — |
| controllers/authController.js | 1114 | exports.getMe | Shop.findById | shop expression | — |
| controllers/authController.js | 1174 | exports.stepUpAuthentication | Account.findById | account expression | — |
| controllers/authController.js | 1175 | exports.stepUpAuthentication | User.findById | actor expression | — |
| controllers/badgeController.js | 77 | enqueueBadgeAnalysis | application.save | parent / document | — |
| controllers/badgeController.js | 86 | exports.getVendorBadgeStatus | BadgeApplication.findOne | shop expression | — |
| controllers/badgeController.js | 87 | exports.getVendorBadgeStatus | BadgeApplication.find | shop expression | — |
| controllers/badgeController.js | 131 | exports.requestVendorBadge | BadgeApplication.findOne | shop expression | — |
| controllers/badgeController.js | 144 | exports.requestVendorBadge | BadgeApplication.create | shop expression | — |
| controllers/badgeController.js | 178 | exports.getVendorBadgeApplications | BadgeApplication.find | shop expression | — |
| controllers/badgeController.js | 196 | exports.getSuperAdminBadgeApplications | BadgeApplication.find(query).populate | shop expression | — |
| controllers/badgeController.js | 196 | exports.getSuperAdminBadgeApplications | BadgeApplication.find | via query | — |
| controllers/badgeController.js | 201 | exports.getSuperAdminBadgeApplications | BadgeApplication.countDocuments | via query | — |
| controllers/badgeController.js | 202 | exports.getSuperAdminBadgeApplications | BadgeApplication.aggregate | indirect / global | — |
| controllers/badgeController.js | 213 | exports.getSuperAdminBadgeApplications | User.find | shop expression | — |
| controllers/badgeController.js | 243 | exports.getSuperAdminBadgeApplicationById | chain.populate | parent / document | — |
| controllers/badgeController.js | 243 | exports.getSuperAdminBadgeApplicationById | chain.populate | parent / document | — |
| controllers/badgeController.js | 243 | exports.getSuperAdminBadgeApplicationById | chain.populate | parent / document | — |
| controllers/badgeController.js | 243 | exports.getSuperAdminBadgeApplicationById | BadgeApplication.findById(req.params.id).populate | shop expression | — |
| controllers/badgeController.js | 243 | exports.getSuperAdminBadgeApplicationById | BadgeApplication.findById | ID lookup | — |
| controllers/badgeController.js | 266 | exports.approveBadgeApplication | BadgeApplication.findById | ID lookup | — |
| controllers/badgeController.js | 289 | mutate | BadgeApplication.findOneAndUpdate | indirect / global | yes |
| controllers/badgeController.js | 315 | mutate | Shop.updateOne | shop expression | yes |
| controllers/badgeController.js | 381 | exports.rejectBadgeApplication | BadgeApplication.findById | ID lookup | — |
| controllers/badgeController.js | 394 | mutate | BadgeApplication.findOneAndUpdate | indirect / global | yes |
| controllers/badgeController.js | 458 | exports.revokeBadgeApplication | BadgeApplication.findById | ID lookup | — |
| controllers/badgeController.js | 471 | mutate | BadgeApplication.findOneAndUpdate | indirect / global | yes |
| controllers/badgeController.js | 494 | mutate | Shop.updateOne | shop expression | yes |
| controllers/badgeController.js | 543 | exports.rerunBadgeAnalysis | BadgeApplication.findById | ID lookup | — |
| controllers/badgeController.js | 557 | exports.rerunBadgeAnalysis | application.save | parent / document | — |
| controllers/bannerController.js | 94 | validateScheduledProductBanner | Product.findOne | shop expression | — |
| controllers/bannerController.js | 179 | exports.createBanner | Banner.create | shop expression | — |
| controllers/bannerController.js | 215 | exports.getAllBanners | Banner.find({ shop_id }).populate | parent / document | — |
| controllers/bannerController.js | 215 | exports.getAllBanners | Banner.find | shop expression | — |
| controllers/bannerController.js | 243 | exports.getActiveBanners | Banner.find(getActiveBannerQuery(shop_id)).populate | parent / document | — |
| controllers/bannerController.js | 243 | exports.getActiveBanners | Banner.find | shop expression | — |
| controllers/bannerController.js | 265 | exports.deleteBanner | Banner.findOneAndDelete | shop expression | — |
| controllers/bannerController.js | 289 | exports.toggleBannerStatus | Banner.findOne | shop expression | — |
| controllers/bannerController.js | 299 | exports.toggleBannerStatus | banner.save | parent / document | — |
| controllers/basicStoreSettingsController.js | 79 | exports.getBasicStoreSettings | Shop.findById | shop expression | — |
| controllers/basicStoreSettingsController.js | 91 | exports.updateBasicStoreSettings | Shop.findById | shop expression | — |
| controllers/basicStoreSettingsController.js | 166 | exports.updateBasicStoreSettings | shop.save | parent / document | — |
| controllers/basicStoreSettingsController.js | 199 | exports.uploadBasicStoreBrandAsset | Shop.findById | shop expression | — |
| controllers/basicStoreSettingsController.js | 210 | exports.uploadBasicStoreBrandAsset | shop.save | parent / document | — |
| controllers/billingController.js | 156 | getOwnerMap | User.find | shop expression | — |
| controllers/billingController.js | 232 | exports.getVendorBillingCurrent | Shop.findById | shop expression | — |
| controllers/billingController.js | 237 | exports.getVendorBillingCurrent | VendorPlan.findById | ID lookup | — |
| controllers/billingController.js | 240 | exports.getVendorBillingCurrent | VendorPlan.findById | ID lookup | — |
| controllers/billingController.js | 246 | exports.getVendorBillingCurrent | Invoice.findOne | shop expression | — |
| controllers/billingController.js | 405 | exports.getVendorDowngradeStatus | Subscription.findOne | shop expression | — |
| controllers/billingController.js | 518 | exports.forceSuperAdminDowngrade | Subscription.findById | ID lookup | — |
| controllers/billingController.js | 598 | exports.getVendorInvoices | Invoice.find | via query | — |
| controllers/billingController.js | 599 | exports.getVendorInvoices | Invoice.countDocuments | via query | — |
| controllers/billingController.js | 620 | exports.getVendorPayments | PaymentTransaction.find | via query | — |
| controllers/billingController.js | 625 | exports.getVendorPayments | PaymentTransaction.countDocuments | via query | — |
| controllers/billingController.js | 672 | exports.createVendorInvoice | Shop.findById | shop expression | — |
| controllers/billingController.js | 701 | exports.createVendorInvoice | VendorPlan.findOne | indirect / global | — |
| controllers/billingController.js | 711 | exports.createVendorInvoice | mongoose.startSession | transaction | yes |
| controllers/billingController.js | 714 | exports.createVendorInvoice | session.withTransaction | shop expression | yes |
| controllers/billingController.js | 715 | exports.createVendorInvoice | Subscription.updateOne | indirect / global | yes |
| controllers/billingController.js | 717 | exports.createVendorInvoice | Invoice.findOne | shop expression | — |
| controllers/billingController.js | 724 | exports.createVendorInvoice | Invoice.findOne | shop expression | — |
| controllers/billingController.js | 767 | exports.getSuperAdminBillingOverview | Subscription.aggregate | indirect / global | — |
| controllers/billingController.js | 768 | exports.getSuperAdminBillingOverview | Invoice.aggregate | indirect / global | — |
| controllers/billingController.js | 769 | exports.getSuperAdminBillingOverview | PaymentTransaction.aggregate | indirect / global | — |
| controllers/billingController.js | 770 | exports.getSuperAdminBillingOverview | Invoice.aggregate | indirect / global | — |
| controllers/billingController.js | 790 | exports.getSuperAdminBillingOverview | Invoice.aggregate | indirect / global | — |
| controllers/billingController.js | 800 | exports.getSuperAdminBillingOverview | PaymentTransaction.aggregate | indirect / global | — |
| controllers/billingController.js | 817 | exports.getSuperAdminBillingOverview | Subscription.countDocuments | indirect / global | — |
| controllers/billingController.js | 818 | exports.getSuperAdminBillingOverview | Subscription.countDocuments | indirect / global | — |
| controllers/billingController.js | 819 | exports.getSuperAdminBillingOverview | Subscription.countDocuments | indirect / global | — |
| controllers/billingController.js | 868 | exports.getSuperAdminSubscriptions | chain.populate | parent / document | — |
| controllers/billingController.js | 868 | exports.getSuperAdminSubscriptions | chain.populate | parent / document | — |
| controllers/billingController.js | 868 | exports.getSuperAdminSubscriptions | Subscription.find(query).populate | shop expression | — |
| controllers/billingController.js | 868 | exports.getSuperAdminSubscriptions | Subscription.find | via query | — |
| controllers/billingController.js | 875 | exports.getSuperAdminSubscriptions | Subscription.countDocuments | via query | — |
| controllers/billingController.js | 880 | exports.getSuperAdminSubscriptions | Product.aggregate | shop expression | — |
| controllers/billingController.js | 884 | exports.getSuperAdminSubscriptions | Order.aggregate | shop expression | — |
| controllers/billingController.js | 938 | exports.getSuperAdminInvoices | chain.populate | parent / document | — |
| controllers/billingController.js | 938 | exports.getSuperAdminInvoices | Invoice.find(query).populate | shop expression | — |
| controllers/billingController.js | 938 | exports.getSuperAdminInvoices | Invoice.find | via query | — |
| controllers/billingController.js | 939 | exports.getSuperAdminInvoices | Invoice.countDocuments | via query | — |
| controllers/billingController.js | 941 | exports.getSuperAdminInvoices | PaymentTransaction.find | indirect / global | — |
| controllers/billingController.js | 976 | exports.getSuperAdminPayments | chain.populate | parent / document | — |
| controllers/billingController.js | 976 | exports.getSuperAdminPayments | chain.populate | shop expression | — |
| controllers/billingController.js | 976 | exports.getSuperAdminPayments | PaymentTransaction.find | via query | — |
| controllers/billingController.js | 987 | exports.getSuperAdminPayments | PaymentTransaction.countDocuments | via query | — |
| controllers/billingController.js | 1006 | exports.getSuperAdminPaymentProof | PaymentTransaction.findById | ID lookup | — |
| controllers/billingController.js | 1177 | exports.updateSuperAdminInvoice | Invoice.findById | ID lookup | — |
| controllers/billingController.js | 1227 | mutate | Invoice.findOneAndUpdate | indirect / global | yes |
| controllers/categoryController.js | 71 | getCategoryCounts | Product.aggregate | shop expression | — |
| controllers/categoryController.js | 88 | exports.getCategories | Category.find | shop expression | — |
| controllers/categoryController.js | 109 | exports.getCategoryProductImages | Product.find | shop expression | — |
| controllers/categoryController.js | 164 | exports.saveCategoryCover | Product.findOne | shop expression | — |
| controllers/categoryController.js | 185 | exports.saveCategoryCover | Category.findOne | shop expression | — |
| controllers/categoryController.js | 198 | exports.saveCategoryCover | Category.findOneAndUpdate | shop expression | — |
| controllers/categoryController.js | 227 | exports.removeCategoryCover | Category.findOne | shop expression | — |
| controllers/categoryController.js | 235 | exports.removeCategoryCover | category.save | parent / document | — |
| controllers/categoryController.js | 258 | exports.saveCategorySeo | Category.findOneAndUpdate | shop expression | — |
| controllers/categoryController.js | 281 | exports.updateCategoryMetadata | mongoose.startSession | transaction | yes |
| controllers/categoryController.js | 282 | exports.updateCategoryMetadata | session.startTransaction | transaction | yes |
| controllers/categoryController.js | 287 | exports.updateCategoryMetadata | session.abortTransaction | transaction | yes |
| controllers/categoryController.js | 298 | exports.updateCategoryMetadata | session.abortTransaction | transaction | yes |
| controllers/categoryController.js | 308 | exports.updateCategoryMetadata | session.abortTransaction | transaction | yes |
| controllers/categoryController.js | 313 | exports.updateCategoryMetadata | Category.findOne | shop expression | — |
| controllers/categoryController.js | 317 | exports.updateCategoryMetadata | Category.create | shop expression | yes |
| controllers/categoryController.js | 334 | exports.updateCategoryMetadata | Product.updateMany | via sourceProductQuery | yes |
| controllers/categoryController.js | 344 | exports.updateCategoryMetadata | category.save | parent / document | yes |
| controllers/categoryController.js | 353 | exports.updateCategoryMetadata | session.commitTransaction | transaction | yes |
| controllers/categoryController.js | 357 | exports.updateCategoryMetadata | session.abortTransaction | transaction | yes |
| controllers/checkoutOtpController.js | 22 | exports.sendCheckoutOtp | Shop.findById | shop expression | — |
| controllers/collectionController.js | 58 | assertCollectionProductsOwned | Product.countDocuments | shop expression | — |
| controllers/collectionController.js | 156 | getCollectionProductCounts | Product.aggregate | shop expression | — |
| controllers/collectionController.js | 172 | exports.getCollections | chain.populate | shop expression | — |
| controllers/collectionController.js | 172 | exports.getCollections | Collection.find | shop expression | — |
| controllers/collectionController.js | 190 | exports.suggestCollectionAi | Shop.findById | shop expression | — |
| controllers/collectionController.js | 192 | exports.suggestCollectionAi | Product.find | shop expression | — |
| controllers/collectionController.js | 296 | exports.getPublicCollections | Collection.find | shop expression | — |
| controllers/collectionController.js | 326 | exports.getPublicCollectionBySlug | Collection.findOne | shop expression | — |
| controllers/collectionController.js | 341 | exports.getPublicCollectionBySlug | Collection.findOne | shop expression | — |
| controllers/collectionController.js | 359 | exports.getPublicCollectionBySlug | Product.aggregate | indirect / global | — |
| controllers/collectionController.js | 365 | exports.getPublicCollectionBySlug | Product.countDocuments | via productMatch | — |
| controllers/collectionController.js | 390 | exports.createCollection | mongoose.startSession | transaction | yes |
| controllers/collectionController.js | 392 | exports.createCollection | session.startTransaction | transaction | yes |
| controllers/collectionController.js | 412 | exports.createCollection | Collection.create | indirect / global | yes |
| controllers/collectionController.js | 415 | exports.createCollection | Product.updateMany | shop expression | yes |
| controllers/collectionController.js | 422 | exports.createCollection | session.commitTransaction | transaction | yes |
| controllers/collectionController.js | 428 | exports.createCollection | session.abortTransaction | transaction | yes |
| controllers/collectionController.js | 433 | exports.createCollection | session.abortTransaction | transaction | yes |
| controllers/collectionController.js | 441 | exports.updateCollection | mongoose.startSession | transaction | yes |
| controllers/collectionController.js | 443 | exports.updateCollection | session.startTransaction | transaction | yes |
| controllers/collectionController.js | 444 | exports.updateCollection | Collection.findOne | shop expression | — |
| controllers/collectionController.js | 474 | exports.updateCollection | collection.save | parent / document | yes |
| controllers/collectionController.js | 485 | exports.updateCollection | Product.updateMany | shop expression | yes |
| controllers/collectionController.js | 490 | exports.updateCollection | Product.updateMany | shop expression | yes |
| controllers/collectionController.js | 497 | exports.updateCollection | session.commitTransaction | transaction | yes |
| controllers/collectionController.js | 506 | exports.updateCollection | session.abortTransaction | transaction | yes |
| controllers/collectionController.js | 511 | exports.updateCollection | session.abortTransaction | transaction | yes |
| controllers/collectionController.js | 517 | exports.deleteCollection | mongoose.startSession | transaction | yes |
| controllers/collectionController.js | 519 | exports.deleteCollection | session.startTransaction | transaction | yes |
| controllers/collectionController.js | 520 | exports.deleteCollection | Collection.findOneAndDelete | shop expression | — |
| controllers/collectionController.js | 527 | exports.deleteCollection | Product.updateMany | shop expression | yes |
| controllers/collectionController.js | 532 | exports.deleteCollection | session.commitTransaction | transaction | yes |
| controllers/collectionController.js | 538 | exports.deleteCollection | session.abortTransaction | transaction | yes |
| controllers/collectionController.js | 542 | exports.deleteCollection | session.abortTransaction | transaction | yes |
| controllers/courierController.js | 65 | getShop | Shop.findById | shop expression | — |
| controllers/courierController.js | 105 | exports.configureRedxCourier | shop.save | parent / document | — |
| controllers/courierController.js | 121 | exports.disconnectRedxCourier | shop.save | parent / document | — |
| controllers/courierController.js | 181 | exports.createRedxPickupStoreAndConfigure | shop.save | parent / document | — |
| controllers/courierController.js | 219 | exports.setDefaultCourier | shop.save | parent / document | — |
| controllers/courierController.js | 238 | exports.createCourierShipment | Order.findOne | shop expression | — |
| controllers/courierController.js | 325 | exports.createCourierShipment | order.save | parent / document | — |
| controllers/courierController.js | 363 | exports.createCourierShipment | order.save | parent / document | — |
| controllers/courierController.js | 381 | getOrderShipment | Order.findOne | shop expression | — |
| controllers/customDomainController.js | 20 | assertCustomDomainAvailable | Shop.findOne | shop expression | — |
| controllers/customDomainController.js | 45 | ensureDomainVerificationFields | shop.save | parent / document | — |
| controllers/customDomainController.js | 148 | runDomainDnsCheck | Shop.findByIdAndUpdate | shop lookup | — |
| controllers/customDomainController.js | 181 | exports.checkVendorCustomDomainDns | Shop.findById | shop expression | — |
| controllers/customDomainController.js | 210 | exports.checkSuperAdminCustomDomainDns | Shop.findById | shop expression | — |
| controllers/deliveryRatesController.js | 6 | exports.getRates | Shop.findById | shop expression | — |
| controllers/deliveryRatesController.js | 15 | exports.saveRates | Shop.findOneAndUpdate | shop expression | — |
| controllers/deliveryRatesController.js | 23 | exports.quote | Shop.findById | shop expression | — |
| controllers/emailController.js | 40 | exports.sendEmailToCustomer | User.findOne | via query | — |
| controllers/emailController.js | 48 | exports.sendEmailToCustomer | Shop.findById | shop expression | — |
| controllers/emailController.js | 94 | exports.listCustomerEmailCampaigns | CustomerEmailCampaign.find | shop expression | — |
| controllers/emailController.js | 98 | exports.listCustomerEmailCampaigns | User.countDocuments | shop expression | — |
| controllers/emailController.js | 109 | exports.getCustomerEmailCampaignRecipients | CustomerEmailCampaign.findOne | shop expression | — |
| controllers/emailController.js | 114 | exports.getCustomerEmailCampaignRecipients | CustomerEmailRecipient.find | shop expression | — |
| controllers/emailController.js | 117 | exports.getCustomerEmailCampaignRecipients | CustomerEmailRecipient.countDocuments | shop expression | — |
| controllers/emailController.js | 137 | exports.setCustomerMarketingSuppression | User.findOne | shop expression | — |
| controllers/emailController.js | 151 | exports.setCustomerMarketingSuppression | User.updateOne | shop expression | — |
| controllers/growthController.js | 40 | getTopBuyerLocations | Order.aggregate | shop expression | — |
| controllers/growthController.js | 56 | getRelevantSearchTermsForProduct | AnalyticsEvent.aggregate | shop expression | yes |
| controllers/growthController.js | 162 | getProductMetrics | AnalyticsEvent.aggregate | shop expression | — |
| controllers/growthController.js | 172 | getProductMetrics | Product.find | shop expression | — |
| controllers/growthController.js | 206 | exports.getGrowthOverview | AnalyticsEvent.aggregate | shop expression | — |
| controllers/growthController.js | 274 | exports.getGrowthProductDetail | Product.findOne | shop expression | — |
| controllers/growthController.js | 290 | exports.getGrowthProductDetail | AnalyticsEvent.aggregate | shop expression | — |
| controllers/growthController.js | 360 | exports.getGrowthSearch | AnalyticsEvent.aggregate | shop expression | — |
| controllers/growthController.js | 449 | exports.generateAdCopy | Product.findOne | shop expression | — |
| controllers/growthController.js | 464 | exports.generateAdCopy | Shop.findById | shop expression | — |
| controllers/inventory.js | 26 | exports.updateStock | mongoose.startSession | transaction | yes |
| controllers/inventory.js | 29 | exports.updateStock | session.withTransaction | shop expression | yes |
| controllers/inventory.js | 31 | exports.updateStock | InventoryMutation.findOne | shop expression | — |
| controllers/inventory.js | 39 | exports.updateStock | Product.findOne | shop expression | — |
| controllers/inventory.js | 46 | exports.updateStock | Product.updateOne | shop expression | yes |
| controllers/inventory.js | 47 | exports.updateStock | InventoryLog.create | shop expression | yes |
| controllers/inventory.js | 52 | exports.updateStock | InventoryMutation.create | shop expression | yes |
| controllers/inventory.js | 76 | exports.getInventoryLogs | chain.populate | parent / document | — |
| controllers/inventory.js | 76 | exports.getInventoryLogs | InventoryLog.find({ shop_id: shopId }).populate | parent / document | — |
| controllers/inventory.js | 76 | exports.getInventoryLogs | InventoryLog.find | shop expression | — |
| controllers/inventory.js | 100 | exports.getStockMovement | InventoryLog.aggregate | shop expression | — |
| controllers/inventory.js | 146 | exports.getTopProducts | InventoryLog.aggregate | shop expression | — |
| controllers/inventory.js | 236 | exports.getLowStock | Product.find | shop expression | — |
| controllers/inventory.js | 260 | exports.getStockAdjustments | InventoryLog.aggregate | shop expression | — |
| controllers/inventory.js | 305 | exports.getRevenueOverview | Order.aggregate | shop expression | — |
| controllers/notificationController.js | 24 | exports.getNotifications | Notification.find | via query | — |
| controllers/notificationController.js | 29 | exports.getNotifications | Notification.countDocuments | via query | — |
| controllers/notificationController.js | 45 | exports.getUnreadCount | Notification.countDocuments | indirect / global | — |
| controllers/notificationController.js | 59 | exports.markNotificationRead | Notification.findOneAndUpdate | indirect / global | — |
| controllers/notificationController.js | 81 | exports.markAllNotificationsRead | Notification.updateMany | indirect / global | — |
| controllers/notificationController.js | 101 | exports.deleteNotification | Notification.findOneAndUpdate | indirect / global | — |
| controllers/onboardingController.js | 33 | exports.getVendorOnboarding | Shop.findById | shop expression | — |
| controllers/onboardingController.js | 36 | exports.getVendorOnboarding | Product.countDocuments | shop expression | — |
| controllers/onboardingController.js | 37 | exports.getVendorOnboarding | Product.countDocuments | shop expression | — |
| controllers/onboardingController.js | 38 | exports.getVendorOnboarding | Promotion.countDocuments | shop expression | — |
| controllers/orderController.js | 61 | exports.syncOrderToPathao | Shop.findById | shop expression | — |
| controllers/orderController.js | 73 | exports.syncOrderToPathao | Order.findOne | shop expression | — |
| controllers/orderController.js | 142 | exports.syncOrderToPathao | order.save | parent / document | — |
| controllers/orderController.js | 170 | exports.syncOrderToPathao | order.save | parent / document | — |
| controllers/orderController.js | 245 | exports.createOrder | mongoose.startSession | transaction | yes |
| controllers/orderController.js | 246 | exports.createOrder | session.startTransaction | transaction | yes |
| controllers/orderController.js | 251 | exports.createOrder | session.abortTransaction | transaction | yes |
| controllers/orderController.js | 262 | exports.createOrder | User.findById | actor expression | — |
| controllers/orderController.js | 267 | exports.createOrder | Order.findOne | shop expression | — |
| controllers/orderController.js | 275 | exports.createOrder | session.abortTransaction | transaction | yes |
| controllers/orderController.js | 304 | exports.createOrder | Product.findOne | shop expression | — |
| controllers/orderController.js | 379 | exports.createOrder | Order.create | shop expression | yes |
| controllers/orderController.js | 404 | exports.createOrder | ConsentLog.create | shop expression | yes |
| controllers/orderController.js | 429 | exports.createOrder | InventoryLog.insertMany | via logsWithRef | yes |
| controllers/orderController.js | 431 | exports.createOrder | session.commitTransaction | transaction | yes |
| controllers/orderController.js | 460 | exports.createOrder | session.abortTransaction | transaction | yes |
| controllers/orderController.js | 478 | exports.cancelOrder | mongoose.startSession | transaction | yes |
| controllers/orderController.js | 479 | exports.cancelOrder | session.startTransaction | transaction | yes |
| controllers/orderController.js | 485 | exports.cancelOrder | Order.findOne | shop expression | — |
| controllers/orderController.js | 501 | exports.cancelOrder | Product.findOne | shop expression | — |
| controllers/orderController.js | 513 | exports.cancelOrder | product.save | parent / document | yes |
| controllers/orderController.js | 531 | exports.cancelOrder | InventoryLog.insertMany | via logs | yes |
| controllers/orderController.js | 539 | exports.cancelOrder | order.save | parent / document | yes |
| controllers/orderController.js | 541 | exports.cancelOrder | session.commitTransaction | transaction | yes |
| controllers/orderController.js | 552 | exports.cancelOrder | session.abortTransaction | transaction | yes |
| controllers/orderController.js | 602 | exports.updateOrderStatus | mongoose.startSession | transaction | yes |
| controllers/orderController.js | 622 | exports.updateOrderStatus | session.withTransaction | shop expression | yes |
| controllers/orderController.js | 623 | exports.updateOrderStatus | Order.findOne | shop expression | — |
| controllers/orderController.js | 631 | exports.updateOrderStatus | Order.findOneAndUpdate | shop expression | yes |
| controllers/orderController.js | 635 | exports.updateOrderStatus | order.save | parent / document | yes |
| controllers/orderController.js | 638 | exports.updateOrderStatus | order.populate | parent / document | — |
| controllers/platformAnnouncementController.js | 32 | getVendorAnnouncementContext | Shop.findById | shop expression | — |
| controllers/platformAnnouncementController.js | 33 | getVendorAnnouncementContext | Subscription.findOne({ shopId }).populate | parent / document | — |
| controllers/platformAnnouncementController.js | 33 | getVendorAnnouncementContext | Subscription.findOne | shop expression | — |
| controllers/platformAnnouncementController.js | 134 | exports.getVendorAnnouncements | PlatformAnnouncement.find | actor expression | — |
| controllers/platformNotificationController.js | 21 | exports.getSuperAdminNotifications | PlatformNotification.find | via query | — |
| controllers/platformNotificationController.js | 26 | exports.getSuperAdminNotifications | PlatformNotification.countDocuments | via query | — |
| controllers/platformNotificationController.js | 27 | exports.getSuperAdminNotifications | PlatformNotification.countDocuments | indirect / global | — |
| controllers/platformNotificationController.js | 48 | exports.markSuperAdminNotificationRead | PlatformNotification.findOneAndUpdate | indirect / global | — |
| controllers/platformNotificationController.js | 69 | exports.markAllSuperAdminNotificationsRead | PlatformNotification.updateMany | indirect / global | — |
| controllers/privacyController.js | 22 | exports.createCustomerDataRequest | DataRequest.create | shop expression | — |
| controllers/privacyController.js | 68 | exports.getAdminDataRequests | chain.populate | parent / document | — |
| controllers/privacyController.js | 68 | exports.getAdminDataRequests | DataRequest.find(query).populate | parent / document | — |
| controllers/privacyController.js | 68 | exports.getAdminDataRequests | DataRequest.find | via query | — |
| controllers/privacyController.js | 75 | exports.getAdminDataRequests | DataRequest.countDocuments | via query | — |
| controllers/privacyController.js | 112 | exports.updateAdminDataRequest | DataRequest.findOneAndUpdate | shop expression | — |
| controllers/productController.js | 122 | vendorStaffHasPermission | StaffPermission.findOne | shop expression | — |
| controllers/productController.js | 129 | vendorStaffHasPermission | User.findById | actor expression | — |
| controllers/productController.js | 160 | assertProductCollectionsOwned | Collection.countDocuments | shop expression | — |
| controllers/productController.js | 406 | exports.getCatalogProducts | Product.aggregate | indirect / global | — |
| controllers/productController.js | 407 | exports.getCatalogProducts | Product.aggregate | indirect / global | — |
| controllers/productController.js | 461 | exports.getShopProducts | Product.aggregate | indirect / global | — |
| controllers/productController.js | 474 | exports.getShopProducts | Product.countDocuments | via query | — |
| controllers/productController.js | 476 | exports.getShopProducts | Category.find | shop expression | — |
| controllers/productController.js | 477 | exports.getShopProducts | Product.aggregate | indirect / global | — |
| controllers/productController.js | 547 | exports.getSingleProduct | Product.findOne | shop expression | — |
| controllers/productController.js | 572 | exports.createProduct | mongoose.startSession | transaction | yes |
| controllers/productController.js | 573 | exports.createProduct | session.startTransaction | transaction | yes |
| controllers/productController.js | 589 | exports.createProduct | session.abortTransaction | transaction | yes |
| controllers/productController.js | 606 | exports.createProduct | session.abortTransaction | transaction | yes |
| controllers/productController.js | 628 | exports.createProduct | session.abortTransaction | transaction | yes |
| controllers/productController.js | 635 | exports.createProduct | session.abortTransaction | transaction | yes |
| controllers/productController.js | 639 | exports.createProduct | session.abortTransaction | transaction | yes |
| controllers/productController.js | 675 | exports.createProduct | Product.create | shop expression | yes |
| controllers/productController.js | 696 | exports.createProduct | InventoryLog.insertMany | via inventoryLogs | yes |
| controllers/productController.js | 700 | exports.createProduct | Collection.updateMany | shop expression | yes |
| controllers/productController.js | 712 | exports.createProduct | session.commitTransaction | transaction | yes |
| controllers/productController.js | 746 | exports.createProduct | session.abortTransaction | transaction | yes |
| controllers/productController.js | 767 | exports.updateProduct | mongoose.startSession | transaction | yes |
| controllers/productController.js | 768 | exports.updateProduct | session.startTransaction | transaction | yes |
| controllers/productController.js | 779 | exports.updateProduct | session.abortTransaction | transaction | yes |
| controllers/productController.js | 803 | exports.updateProduct | Product.findOne | shop expression | — |
| controllers/productController.js | 832 | exports.updateProduct | session.abortTransaction | transaction | yes |
| controllers/productController.js | 852 | exports.updateProduct | session.abortTransaction | transaction | yes |
| controllers/productController.js | 866 | exports.updateProduct | session.abortTransaction | transaction | yes |
| controllers/productController.js | 882 | exports.updateProduct | session.abortTransaction | transaction | yes |
| controllers/productController.js | 886 | exports.updateProduct | session.abortTransaction | transaction | yes |
| controllers/productController.js | 903 | getCommittedUsage | Product.countDocuments | shop expression | — |
| controllers/productController.js | 911 | exports.updateProduct | session.abortTransaction | transaction | yes |
| controllers/productController.js | 1003 | exports.updateProduct | Collection.updateMany | shop expression | yes |
| controllers/productController.js | 1004 | exports.updateProduct | Collection.updateMany | shop expression | yes |
| controllers/productController.js | 1008 | exports.updateProduct | product.save | parent / document | yes |
| controllers/productController.js | 1027 | exports.updateProduct | InventoryLog.insertMany | via logsToInsert | yes |
| controllers/productController.js | 1031 | exports.updateProduct | session.commitTransaction | transaction | yes |
| controllers/productController.js | 1061 | exports.updateProduct | session.abortTransaction | transaction | yes |
| controllers/productController.js | 1078 | exports.deleteProduct | Product.findOneAndUpdate | shop expression | — |
| controllers/productController.js | 1140 | exports.exportProductsCsv | Product.find | via query | — |
| controllers/productController.js | 1220 | exports.bulkUpdateProducts | mongoose.startSession | transaction | yes |
| controllers/productController.js | 1221 | exports.bulkUpdateProducts | session.startTransaction | transaction | yes |
| controllers/productController.js | 1223 | exports.bulkUpdateProducts | Product.find | shop expression | — |
| controllers/productController.js | 1247 | exports.bulkUpdateProducts | product.save | parent / document | yes |
| controllers/productController.js | 1250 | exports.bulkUpdateProducts | Product.updateOne | shop expression | yes |
| controllers/productController.js | 1257 | exports.bulkUpdateProducts | session.abortTransaction | transaction | yes |
| controllers/productController.js | 1260 | exports.bulkUpdateProducts | CatalogOperation.create | shop expression | yes |
| controllers/productController.js | 1261 | exports.bulkUpdateProducts | session.commitTransaction | transaction | yes |
| controllers/productController.js | 1287 | exports.bulkUpdateProducts | session.abortTransaction | transaction | yes |
| controllers/productController.js | 1297 | exports.getCatalogActivity | CatalogOperation.find | shop expression | — |
| controllers/productController.js | 1303 | exports.undoCatalogOperation | mongoose.startSession | transaction | yes |
| controllers/productController.js | 1305 | exports.undoCatalogOperation | session.withTransaction | shop expression | yes |
| controllers/productController.js | 1306 | exports.undoCatalogOperation | CatalogOperation.findOne | shop expression | — |
| controllers/productController.js | 1309 | exports.undoCatalogOperation | Product.findOne | shop expression | — |
| controllers/productController.js | 1312 | exports.undoCatalogOperation | product.save | parent / document | yes |
| controllers/productController.js | 1313 | exports.undoCatalogOperation | Product.updateOne | shop expression | yes |
| controllers/productController.js | 1316 | exports.undoCatalogOperation | operation.save | parent / document | yes |
| controllers/productController.js | 1337 | exports.bulkImportProducts | CatalogImport.findOne | via identity | — |
| controllers/productController.js | 1347 | exports.bulkImportProducts | Product.countDocuments | shop expression | — |
| controllers/productController.js | 1354 | exports.bulkImportProducts | mongoose.startSession | transaction | yes |
| controllers/productController.js | 1356 | exports.bulkImportProducts | session.withTransaction | shop expression | yes |
| controllers/productController.js | 1368 | exports.bulkImportProducts | Product.findOne | shop expression | — |
| controllers/productController.js | 1375 | exports.bulkImportProducts | new Product | shop expression | yes |
| controllers/productController.js | 1392 | exports.bulkImportProducts | product.save | parent / document | yes |
| controllers/productController.js | 1393 | exports.bulkImportProducts | Product.updateOne | shop expression | yes |
| controllers/productController.js | 1395 | exports.bulkImportProducts | CatalogImport.create | indirect / global | yes |
| controllers/productController.js | 1405 | exports.bulkImportProducts | CatalogImport.findOne | via identity | — |
| controllers/promotionController.js | 7 | exports.getPromotions | Promotion.find | shop expression | — |
| controllers/promotionController.js | 20 | exports.createPromotion | Promotion.create | shop expression | — |
| controllers/promotionController.js | 40 | exports.updatePromotion | Promotion.findOneAndUpdate | shop expression | — |
| controllers/promotionController.js | 57 | exports.deletePromotion | Promotion.findOneAndDelete | shop expression | — |
| controllers/promotionController.js | 107 | exports.validatePromotion | Shop.findOne | shop lookup | — |
| controllers/publicController.js | 80 | getPublicShopBySubdomain | Shop.findOne | shop lookup | — |
| controllers/publicController.js | 108 | getPublicOrderByLookup | Order.findOne | shop expression | — |
| controllers/publicController.js | 198 | restoreCancelledOrderInventory | Product.findOne | shop expression | — |
| controllers/publicController.js | 218 | restoreCancelledOrderInventory | product.save | parent / document | yes |
| controllers/publicController.js | 235 | restoreCancelledOrderInventory | InventoryLog.insertMany | via logs | yes |
| controllers/publicController.js | 277 | exports.createPublicOrder | mongoose.startSession | transaction | yes |
| controllers/publicController.js | 278 | exports.createPublicOrder | session.startTransaction | transaction | yes |
| controllers/publicController.js | 381 | exports.createPublicOrder | User.findOne | shop expression | — |
| controllers/publicController.js | 388 | exports.createPublicOrder | Order.findOne | shop expression | — |
| controllers/publicController.js | 396 | exports.createPublicOrder | session.abortTransaction | transaction | yes |
| controllers/publicController.js | 428 | exports.createPublicOrder | User.create | shop expression | yes |
| controllers/publicController.js | 465 | exports.createPublicOrder | Product.findOne | shop expression | — |
| controllers/publicController.js | 624 | exports.createPublicOrder | Order.create | shop expression | yes |
| controllers/publicController.js | 651 | exports.createPublicOrder | ConsentLog.create | shop expression | yes |
| controllers/publicController.js | 673 | exports.createPublicOrder | Promotion.updateOne | shop expression | — |
| controllers/publicController.js | 692 | exports.createPublicOrder | InventoryLog.insertMany | via logsWithRef | yes |
| controllers/publicController.js | 695 | exports.createPublicOrder | session.commitTransaction | transaction | yes |
| controllers/publicController.js | 725 | exports.createPublicOrder | session.abortTransaction | transaction | yes |
| controllers/publicController.js | 748 | exports.getPublicShopDetails | Shop.findById | shop lookup | — |
| controllers/publicController.js | 785 | exports.getPublicShopDetails | Product.aggregate | indirect / global | — |
| controllers/publicController.js | 807 | exports.getPublicShopDetails | Product.countDocuments | via query | — |
| controllers/publicController.js | 808 | exports.getPublicShopDetails | Product.distinct | shop expression | — |
| controllers/publicController.js | 846 | exports.getPublicProduct | Product.findOne | shop expression | — |
| controllers/publicController.js | 1002 | exports.trackPublicOrder | Order.findOne(orderQuery).populate | parent / document | — |
| controllers/publicController.js | 1002 | exports.trackPublicOrder | Order.findOne | via orderQuery | — |
| controllers/publicController.js | 1023 | exports.trackPublicOrder | ReturnRequest.findOne | shop expression | — |
| controllers/publicController.js | 1028 | exports.trackPublicOrder | ReturnRequest.findOne | shop expression | — |
| controllers/publicController.js | 1088 | exports.cancelTrackedOrder | mongoose.startSession | transaction | yes |
| controllers/publicController.js | 1089 | exports.cancelTrackedOrder | session.startTransaction | transaction | yes |
| controllers/publicController.js | 1098 | exports.cancelTrackedOrder | session.abortTransaction | transaction | yes |
| controllers/publicController.js | 1103 | exports.cancelTrackedOrder | session.abortTransaction | transaction | yes |
| controllers/publicController.js | 1107 | exports.cancelTrackedOrder | Order.findOne | shop expression | — |
| controllers/publicController.js | 1110 | exports.cancelTrackedOrder | session.abortTransaction | transaction | yes |
| controllers/publicController.js | 1121 | exports.cancelTrackedOrder | session.abortTransaction | transaction | yes |
| controllers/publicController.js | 1126 | exports.cancelTrackedOrder | session.abortTransaction | transaction | yes |
| controllers/publicController.js | 1135 | exports.cancelTrackedOrder | Order.findOneAndUpdate | shop expression | yes |
| controllers/publicController.js | 1166 | exports.cancelTrackedOrder | session.abortTransaction | transaction | yes |
| controllers/publicController.js | 1181 | exports.cancelTrackedOrder | session.commitTransaction | transaction | yes |
| controllers/publicController.js | 1225 | exports.cancelTrackedOrder | session.abortTransaction | transaction | yes |
| controllers/publicController.js | 1251 | exports.createTrackedReturnRequest | Order.findOne | shop expression | — |
| controllers/publicController.js | 1267 | exports.createTrackedReturnRequest | ReturnRequest.findOne | shop expression | — |
| controllers/publicController.js | 1287 | exports.createTrackedReturnRequest | ReturnRequest.create | shop expression | — |
| controllers/purchaseOrderController.js | 85 | exports.createPO | PurchaseOrder.create | shop expression | — |
| controllers/purchaseOrderController.js | 101 | exports.receivePO | mongoose.startSession | transaction | yes |
| controllers/purchaseOrderController.js | 102 | exports.receivePO | session.startTransaction | transaction | yes |
| controllers/purchaseOrderController.js | 111 | exports.receivePO | PurchaseOrder.findOne | shop expression | — |
| controllers/purchaseOrderController.js | 126 | exports.receivePO | Product.findOne | shop expression | — |
| controllers/purchaseOrderController.js | 143 | exports.receivePO | product.save | parent / document | yes |
| controllers/purchaseOrderController.js | 161 | exports.receivePO | InventoryLog.create | indirect / global | yes |
| controllers/purchaseOrderController.js | 168 | exports.receivePO | po.save | parent / document | yes |
| controllers/purchaseOrderController.js | 170 | exports.receivePO | session.commitTransaction | transaction | yes |
| controllers/purchaseOrderController.js | 177 | exports.receivePO | session.abortTransaction | transaction | yes |
| controllers/purchaseOrderController.js | 187 | exports.getPOs | chain.populate | parent / document | — |
| controllers/purchaseOrderController.js | 187 | exports.getPOs | PurchaseOrder.find | shop expression | — |
| controllers/registrationWelcomeController.js | 5 | exports.getWelcomeDeliveryStatus | RegistrationWelcomeDelivery.find | shop expression | — |
| controllers/returnController.js | 114 | exports.getReturns | chain.populate | parent / document | — |
| controllers/returnController.js | 114 | exports.getReturns | ReturnRequest.find(query).populate | parent / document | — |
| controllers/returnController.js | 114 | exports.getReturns | ReturnRequest.find | via query | — |
| controllers/returnController.js | 121 | exports.getReturns | ReturnRequest.countDocuments | via query | — |
| controllers/returnController.js | 137 | exports.getReturnById | chain.populate | parent / document | — |
| controllers/returnController.js | 137 | exports.getReturnById | chain.populate | parent / document | — |
| controllers/returnController.js | 137 | exports.getReturnById | ReturnRequest.findOne | shop expression | — |
| controllers/returnController.js | 168 | exports.createReturn | Order.findOne | shop expression | — |
| controllers/returnController.js | 181 | exports.createReturn | ReturnRequest.create | shop expression | — |
| controllers/returnController.js | 230 | exports.updateReturnStatus | mongoose.startSession | transaction | yes |
| controllers/returnController.js | 235 | exports.updateReturnStatus | session.withTransaction | shop expression | yes |
| controllers/returnController.js | 236 | exports.updateReturnStatus | ReturnRequest.findOne | shop expression | — |
| controllers/returnController.js | 278 | exports.updateReturnStatus | request.save | parent / document | yes |
| controllers/returnController.js | 311 | exports.updateReturnStatus | session.abortTransaction | transaction | yes |
| controllers/returnController.js | 320 | exports.updateReturnRefund | mongoose.startSession | transaction | yes |
| controllers/returnController.js | 325 | exports.updateReturnRefund | session.withTransaction | shop expression | yes |
| controllers/returnController.js | 326 | exports.updateReturnRefund | ReturnRequest.findOne | shop expression | — |
| controllers/returnController.js | 375 | exports.updateReturnRefund | request.save | parent / document | yes |
| controllers/returnController.js | 409 | exports.updateReturnRefund | session.abortTransaction | transaction | yes |
| controllers/returnController.js | 425 | exports.updateReturn | ReturnRequest.findOneAndUpdate | shop expression | — |
| controllers/returnController.js | 462 | exports.deleteReturns | ReturnRequest.updateMany | shop expression | — |
| controllers/reviewController.js | 16 | resolvePublicProductId | Product.findOne | indirect / global | — |
| controllers/reviewController.js | 22 | resolvePublicProductId | Product.findOne | indirect / global | — |
| controllers/reviewController.js | 45 | exports.addProductReview | User.findById | actor expression | — |
| controllers/storeBrandingController.js | 42 | serializeConflict | Shop.findById | shop expression | — |
| controllers/storeBrandingController.js | 91 | exports.getStoreBranding | Shop.findById | shop expression | — |
| controllers/storeBrandingController.js | 109 | exports.getStoreBrandingDestinations | Product.find | shop expression | — |
| controllers/storeBrandingController.js | 115 | exports.getStoreBrandingDestinations | Product.distinct | shop expression | — |
| controllers/storeBrandingController.js | 121 | exports.getStoreBrandingDestinations | Collection.find | shop expression | — |
| controllers/storeBrandingController.js | 157 | exports.updateStoreBranding | Shop.findById | shop expression | — |
| controllers/storeBrandingController.js | 162 | exports.updateStoreBranding | Shop.findOneAndUpdate | shop lookup | — |
| controllers/storeBrandingController.js | 236 | exports.uploadStoreBrandingAsset | Shop.findById | shop expression | — |
| controllers/storeBrandingController.js | 250 | exports.uploadStoreBrandingAsset | Shop.findOneAndUpdate | shop lookup | — |
| controllers/storeBrandingController.js | 269 | exports.uploadStoreBrandingAsset | StoreBuilderAsset.deleteOne | indirect / global | — |
| controllers/storeBrandingController.js | 295 | exports.uploadStoreBrandingAsset | StoreBuilderAsset.deleteOne | indirect / global | — |
| controllers/storeBrandingController.js | 327 | exports.removeStoreBrandingAsset | Shop.findById | shop expression | — |
| controllers/storeBrandingController.js | 331 | exports.removeStoreBrandingAsset | Shop.findOneAndUpdate | shop lookup | — |
| controllers/storeBrandingController.js | 397 | exports.resetStoreBranding | Shop.findById | shop expression | — |
| controllers/storeBrandingController.js | 404 | exports.resetStoreBranding | Shop.findOneAndUpdate | shop lookup | — |
| controllers/storeBuilderController.js | 67 | invalidateStoreBuilderSeoCache | Shop.findById | shop expression | — |
| controllers/storeBuilderController.js | 107 | assertCustomDomainAvailable | Shop.findOne | shop expression | — |
| controllers/storeBuilderController.js | 162 | exports.updateStoreBuilderSettings | Shop.findById | shop expression | — |
| controllers/storeBuilderController.js | 273 | exports.suggestStoreSeo | Shop.findById | shop expression | — |
| controllers/storeBuilderController.js | 298 | exports.suggestStoreSeo | Product.find | shop expression | — |
| controllers/storeBuilderController.js | 303 | exports.suggestStoreSeo | Collection.find | shop expression | — |
| controllers/storeBuilderController.js | 469 | exports.getStoreBuilderReviews | Review.aggregate | shop expression | — |
| controllers/storeBuilderController.js | 597 | exports.getStoreBuilderDraft | StoreBuilderDraft.findOne | shop expression | — |
| controllers/storeBuilderController.js | 598 | exports.getStoreBuilderDraft | Shop.findById | shop expression | — |
| controllers/storeBuilderController.js | 642 | exports.deleteStoreBuilderDraft | StoreBuilderDraft.deleteOne | shop expression | — |
| controllers/storeBuilderController.js | 644 | exports.deleteStoreBuilderDraft | StoreBuilderDraft.findOne | shop expression | — |
| controllers/storeBuilderController.js | 656 | exports.getStoreBuilderRevisions | StoreBuilderRevision.find | shop expression | — |
| controllers/storeBuilderController.js | 659 | exports.getStoreBuilderRevisions | StoreBuilderRevision.countDocuments | shop expression | — |
| controllers/storeBuilderController.js | 673 | exports.getStoreBuilderRevision | StoreBuilderRevision.findOne | shop expression | — |
| controllers/storeBuilderController.js | 719 | exports.getPublicStorefrontSettings | Shop.findById | shop expression | — |
| controllers/storeController.js | 123 | exports.getStorefrontThemeRevision | Shop.findById | shop expression | — |
| controllers/storeController.js | 133 | exports.getStoreInfo | Shop.findById | shop expression | — |
| controllers/storeController.js | 180 | exports.getStorefrontBootstrap | Shop.findById | shop expression | — |
| controllers/storeController.js | 240 | exports.getStorefrontBootstrap | Banner.find(getActiveBannerQuery(shopId)).populate | parent / document | — |
| controllers/storeController.js | 240 | exports.getStorefrontBootstrap | Banner.find | shop expression | — |
| controllers/storeController.js | 245 | exports.getStorefrontBootstrap | Product.aggregate | indirect / global | — |
| controllers/storeController.js | 252 | exports.getStorefrontBootstrap | Product.countDocuments | via query | — |
| controllers/storeController.js | 253 | exports.getStorefrontBootstrap | Product.distinct | shop expression | — |
| controllers/storeController.js | 259 | exports.getStorefrontBootstrap | Category.find | shop expression | — |
| controllers/storeController.js | 260 | exports.getStorefrontBootstrap | Product.aggregate | shop expression | — |
| controllers/storeController.js | 272 | exports.getStorefrontBootstrap | Collection.find | shop expression | — |
| controllers/storeController.js | 307 | exports.getStorefrontBootstrap | Product.aggregate | shop expression | — |
| controllers/storeController.js | 328 | exports.getStorefrontBootstrap | Review.find | shop expression | — |
| controllers/storeController.js | 336 | exports.getStorefrontBootstrap | Product.find | shop expression | — |
| controllers/storeController.js | 401 | exports.getStoreProducts | Product.find | shop expression | — |
| controllers/storeController.js | 427 | exports.getSingleProduct | Product.findOne | indirect / global | — |
| controllers/storeController.js | 433 | exports.getSingleProduct | Product.findOne | indirect / global | — |
| controllers/storeController.js | 446 | exports.getSingleProduct | Product.findOne | indirect / global | — |
| controllers/storeController.js | 479 | exports.getStorefrontSitemapData | Product.countDocuments | via productQuery | — |
| controllers/storeController.js | 495 | exports.getStorefrontSitemapData | Product.find | via productQuery | — |
| controllers/storeController.js | 513 | exports.getStorefrontSitemapData | Product.aggregate | indirect / global | — |
| controllers/storeController.js | 518 | exports.getStorefrontSitemapData | Category.find | shop expression | — |
| controllers/storeController.js | 519 | exports.getStorefrontSitemapData | Collection.aggregate | shop expression | — |
| controllers/storeController.js | 590 | exports.getStorefrontSlugRedirect | Product.findOne | shop expression | — |
| controllers/storeController.js | 599 | exports.getStorefrontSlugRedirect | Collection.findOne | shop expression | — |
| controllers/storeController.js | 606 | exports.getStorefrontSlugRedirect | Category.findOne | shop expression | — |
| controllers/storeController.js | 639 | exports.getBatchProducts | Product.find | shop expression | — |
| controllers/storeController.js | 677 | exports.getCartRecommendations | Product.find | shop expression | — |
| controllers/storeController.js | 704 | exports.getCartRecommendations | Product.aggregate | indirect / global | — |
| controllers/storeController.js | 714 | exports.getCartRecommendations | Product.aggregate | indirect / global | — |
| controllers/storeController.js | 830 | exports.setupVendorPathaoStore | Shop.findById | shop expression | — |
| controllers/storeController.js | 862 | exports.setupVendorPathaoStore | shop.save | parent / document | — |
| controllers/storeController.js | 887 | exports.setupVendorPathaoStore | shop.save | parent / document | — |
| controllers/storeController.js | 908 | exports.checkPendingPathaoStore | Shop.findById | shop expression | — |
| controllers/storeController.js | 924 | exports.checkPendingPathaoStore | shop.save | parent / document | — |
| controllers/storeController.js | 950 | exports.linkExistingPathaoAccount | Shop.findById | shop expression | — |
| controllers/storeController.js | 967 | exports.linkExistingPathaoAccount | shop.save | parent / document | — |
| controllers/superAdminController.js | 154 | getOwnerMap | User.find | shop expression | — |
| controllers/superAdminController.js | 283 | buildShopSearchIds | User.find | indirect / global | — |
| controllers/superAdminController.js | 294 | assertCustomDomainAvailable | Shop.findOne | shop expression | — |
| controllers/superAdminController.js | 327 | getVerificationSummaryCounts | VendorVerification.countDocuments | indirect / global | — |
| controllers/superAdminController.js | 328 | getVerificationSummaryCounts | VendorVerification.countDocuments | indirect / global | — |
| controllers/superAdminController.js | 329 | getVerificationSummaryCounts | VendorVerification.countDocuments | indirect / global | — |
| controllers/superAdminController.js | 330 | getVerificationSummaryCounts | Shop.countDocuments | shop lookup | — |
| controllers/superAdminController.js | 331 | getVerificationSummaryCounts | VendorVerification.countDocuments | indirect / global | — |
| controllers/superAdminController.js | 332 | getVerificationSummaryCounts | VendorVerification.countDocuments | indirect / global | — |
| controllers/superAdminController.js | 349 | getPriorityAlerts | VendorVerification.countDocuments | indirect / global | — |
| controllers/superAdminController.js | 350 | getPriorityAlerts | VendorVerification.countDocuments | indirect / global | — |
| controllers/superAdminController.js | 351 | getPriorityAlerts | VendorVerification.countDocuments | indirect / global | — |
| controllers/superAdminController.js | 352 | getPriorityAlerts | AbuseReport.countDocuments | indirect / global | — |
| controllers/superAdminController.js | 353 | getPriorityAlerts | Shop.countDocuments | shop lookup | — |
| controllers/superAdminController.js | 354 | getPriorityAlerts | Order.countDocuments | indirect / global | — |
| controllers/superAdminController.js | 355 | getPriorityAlerts | Shop.countDocuments | shop lookup | — |
| controllers/superAdminController.js | 392 | exports.getPlatformOverview | Shop.countDocuments | shop lookup | — |
| controllers/superAdminController.js | 393 | exports.getPlatformOverview | Shop.countDocuments | shop lookup | — |
| controllers/superAdminController.js | 394 | exports.getPlatformOverview | Shop.countDocuments | shop lookup | — |
| controllers/superAdminController.js | 395 | exports.getPlatformOverview | User.countDocuments | indirect / global | — |
| controllers/superAdminController.js | 396 | exports.getPlatformOverview | Order.estimatedDocumentCount | no argument | — |
| controllers/superAdminController.js | 397 | exports.getPlatformOverview | Order.aggregate | indirect / global | — |
| controllers/superAdminController.js | 411 | exports.getPlatformOverview | Order.countDocuments | indirect / global | — |
| controllers/superAdminController.js | 413 | exports.getPlatformOverview | Subscription.aggregate | indirect / global | — |
| controllers/superAdminController.js | 414 | exports.getPlatformOverview | Subscription.aggregate | indirect / global | — |
| controllers/superAdminController.js | 415 | exports.getPlatformOverview | PaymentTransaction.aggregate | indirect / global | — |
| controllers/superAdminController.js | 425 | exports.getPlatformOverview | Job.aggregate | indirect / global | — |
| controllers/superAdminController.js | 426 | exports.getPlatformOverview | chain.populate | shop expression | — |
| controllers/superAdminController.js | 426 | exports.getPlatformOverview | PlatformAuditLog.find | no argument | — |
| controllers/superAdminController.js | 491 | exports.getShops | Shop.find | shop lookup | — |
| controllers/superAdminController.js | 497 | exports.getShops | Shop.countDocuments | shop lookup | — |
| controllers/superAdminController.js | 502 | exports.getShops | Subscription.find({ shopId: { $in: shopIds } }).populate | parent / document | — |
| controllers/superAdminController.js | 502 | exports.getShops | Subscription.find | shop expression | — |
| controllers/superAdminController.js | 505 | exports.getShops | PaymentTransaction.aggregate | shop expression | — |
| controllers/superAdminController.js | 536 | exports.getShopDetail | Shop.findById | shop expression | — |
| controllers/superAdminController.js | 539 | exports.getShopDetail | User.findOne | shop expression | — |
| controllers/superAdminController.js | 540 | exports.getShopDetail | VendorVerification.findOne | shop expression | — |
| controllers/superAdminController.js | 544 | exports.getShopDetail | AbuseReport.find | shop expression | — |
| controllers/superAdminController.js | 545 | exports.getShopDetail | PlatformAuditLog.find | shop expression | — |
| controllers/superAdminController.js | 546 | exports.getShopDetail | Subscription.findOne({ shopId }).populate | parent / document | — |
| controllers/superAdminController.js | 546 | exports.getShopDetail | Subscription.findOne | shop expression | — |
| controllers/superAdminController.js | 549 | exports.getShopDetail | Invoice.findOne | shop expression | — |
| controllers/superAdminController.js | 550 | exports.getShopDetail | PaymentTransaction.findOne | shop expression | — |
| controllers/superAdminController.js | 609 | mutate | Shop.findOne | shop lookup | — |
| controllers/superAdminController.js | 617 | mutate | current.save | parent / document | yes |
| controllers/superAdminController.js | 642 | exports.updateShopStatus | Shop.findById | shop expression | — |
| controllers/superAdminController.js | 681 | exports.updateShopStatus | Subscription.updateOne | shop expression | — |
| controllers/superAdminController.js | 695 | exports.updateShopPlan | Shop.findById | shop expression | — |
| controllers/superAdminController.js | 711 | exports.updateShopPlan | VendorPlan.findOne | indirect / global | — |
| controllers/superAdminController.js | 715 | mutate | Shop.findOne | shop lookup | — |
| controllers/superAdminController.js | 719 | mutate | Subscription.findOne | indirect / global | — |
| controllers/superAdminController.js | 731 | mutate | currentShop.save | parent / document | yes |
| controllers/superAdminController.js | 736 | mutate | currentSubscription.save | parent / document | yes |
| controllers/superAdminController.js | 816 | exports.updateShopFeatureFlags | Shop.findById | shop expression | — |
| controllers/superAdminController.js | 871 | exports.updateShopFeatureFlags | Subscription.updateOne | shop expression | — |
| controllers/superAdminController.js | 927 | exports.getPlans | VendorPlan.find | no argument | — |
| controllers/superAdminController.js | 950 | exports.upsertPlan | VendorPlan.findOne | indirect / global | — |
| controllers/superAdminController.js | 1049 | mutate | VendorPlan.create | indirect / global | yes |
| controllers/superAdminController.js | 1056 | mutate | VendorPlan.findOneAndUpdate | indirect / global | yes |
| controllers/superAdminController.js | 1089 | exports.upsertPlan | Subscription.find | indirect / global | — |
| controllers/superAdminController.js | 1096 | exports.upsertPlan | Subscription.updateMany | indirect / global | — |
| controllers/superAdminController.js | 1154 | exports.getDomains | Shop.find | shop lookup | — |
| controllers/superAdminController.js | 1175 | exports.getDomains | Shop.countDocuments | shop lookup | — |
| controllers/superAdminController.js | 1180 | exports.getDomains | Shop.aggregate | shop lookup | — |
| controllers/superAdminController.js | 1209 | exports.updateDomain | Shop.findById | shop expression | — |
| controllers/superAdminController.js | 1306 | exports.getFailedPayments | User.find | indirect / global | — |
| controllers/superAdminController.js | 1316 | exports.getFailedPayments | chain.populate | parent / document | — |
| controllers/superAdminController.js | 1316 | exports.getFailedPayments | Order.find(query).populate | shop expression | — |
| controllers/superAdminController.js | 1316 | exports.getFailedPayments | Order.find | via query | — |
| controllers/superAdminController.js | 1323 | exports.getFailedPayments | Order.countDocuments | via query | — |
| controllers/superAdminController.js | 1373 | exports.getAnnouncements | PlatformAnnouncement.find | via query | — |
| controllers/superAdminController.js | 1377 | exports.getAnnouncements | PlatformAnnouncement.countDocuments | via query | — |
| controllers/superAdminController.js | 1488 | mutate | PlatformAnnouncement.create | indirect / global | yes |
| controllers/superAdminController.js | 1518 | mutate | PlatformAnnouncement.findOneAndUpdate | via filter | yes |
| controllers/superAdminController.js | 1555 | mutate | PlatformAnnouncement.findByIdAndUpdate | ID lookup | yes |
| controllers/superAdminController.js | 1586 | mutate | PlatformAnnouncement.findByIdAndUpdate | ID lookup | yes |
| controllers/superAdminController.js | 1617 | mutate | PlatformAnnouncement.findByIdAndUpdate | ID lookup | yes |
| controllers/superAdminController.js | 1654 | exports.getAbuseReports | Shop.find | shop lookup | — |
| controllers/superAdminController.js | 1666 | exports.getAbuseReports | AbuseReport.find(query).populate | shop expression | — |
| controllers/superAdminController.js | 1666 | exports.getAbuseReports | AbuseReport.find | via query | — |
| controllers/superAdminController.js | 1672 | exports.getAbuseReports | AbuseReport.countDocuments | via query | — |
| controllers/superAdminController.js | 1687 | exports.getAbuseReportById | AbuseReport.findById(req.params.id).populate | shop expression | — |
| controllers/superAdminController.js | 1687 | exports.getAbuseReportById | AbuseReport.findById | ID lookup | — |
| controllers/superAdminController.js | 1712 | mutate | chain.populate | shop expression | yes |
| controllers/superAdminController.js | 1712 | mutate | AbuseReport.findOneAndUpdate | via filter | yes |
| controllers/superAdminController.js | 1783 | exports.getPlatformAuditLogs | PlatformAuditLog.find(query).populate | shop expression | — |
| controllers/superAdminController.js | 1783 | exports.getPlatformAuditLogs | PlatformAuditLog.find | via query | — |
| controllers/superAdminController.js | 1789 | exports.getPlatformAuditLogs | PlatformAuditLog.countDocuments | via query | — |
| controllers/superAdminOperationsController.js | 90 | exports.getJobs | chain.populate | shop expression | — |
| controllers/superAdminOperationsController.js | 90 | exports.getJobs | Job.find | via filter | — |
| controllers/superAdminOperationsController.js | 97 | exports.getJobs | Job.countDocuments | via filter | — |
| controllers/superAdminOperationsController.js | 98 | exports.getJobs | Job.distinct | indirect / global | — |
| controllers/superAdminOperationsController.js | 127 | mutate | Job.findOneAndUpdate | via filter | yes |
| controllers/superAdminOperationsController.js | 180 | mutate | Job.findOneAndUpdate | via filter | yes |
| controllers/superAdminOperationsController.js | 231 | mutate | Job.findOneAndUpdate | indirect / global | yes |
| controllers/superAdminOperationsController.js | 290 | exports.getReconciliations | Shop.find | shop lookup | — |
| controllers/superAdminOperationsController.js | 302 | exports.getReconciliations | Subscription.find(filter).populate | shop expression | — |
| controllers/superAdminOperationsController.js | 302 | exports.getReconciliations | Subscription.find | via filter | — |
| controllers/superAdminOperationsController.js | 308 | exports.getReconciliations | Subscription.countDocuments | via filter | — |
| controllers/superAdminOperationsController.js | 333 | mutate | Subscription.findOneAndUpdate | via filter | yes |
| controllers/superAdminOperationsController.js | 358 | mutate | updated.save | parent / document | yes |
| controllers/superAdminOperationsController.js | 384 | exports.getLifecycleMonitor | Subscription.aggregate | indirect / global | — |
| controllers/superAdminOperationsController.js | 385 | exports.getLifecycleMonitor | Subscription.countDocuments | indirect / global | — |
| controllers/superAdminOperationsController.js | 386 | exports.getLifecycleMonitor | Subscription.countDocuments | indirect / global | — |
| controllers/superAdminOperationsController.js | 390 | exports.getLifecycleMonitor | Subscription.countDocuments | indirect / global | — |
| controllers/superAdminOperationsController.js | 391 | exports.getLifecycleMonitor | WorkerLease.find | no argument | — |
| controllers/superAdminOperationsController.js | 421 | exports.getShippingOperations | Shop.find | shop lookup | — |
| controllers/superAdminOperationsController.js | 427 | exports.getShippingOperations | Shop.countDocuments | shop lookup | — |
| controllers/superAdminOperationsController.js | 480 | exports.getOperationalAlerts | Job.countDocuments | indirect / global | — |
| controllers/superAdminOperationsController.js | 481 | exports.getOperationalAlerts | Job.countDocuments | indirect / global | — |
| controllers/superAdminOperationsController.js | 482 | exports.getOperationalAlerts | Subscription.countDocuments | indirect / global | — |
| controllers/superAdminOperationsController.js | 483 | exports.getOperationalAlerts | PlatformAuditOutbox.countDocuments | indirect / global | — |
| controllers/superAdminOperationsController.js | 484 | exports.getOperationalAlerts | PaymentTransaction.countDocuments | indirect / global | — |
| controllers/superAdminOperationsController.js | 485 | exports.getOperationalAlerts | VendorVerification.countDocuments | indirect / global | — |
| controllers/superAdminOperationsController.js | 486 | exports.getOperationalAlerts | Subscription.countDocuments | indirect / global | — |
| controllers/superAdminOperationsController.js | 487 | exports.getOperationalAlerts | AbuseReport.countDocuments | indirect / global | — |
| controllers/superAdminOperationsController.js | 537 | exports.getPlatformSessions | User.find | via filter | — |
| controllers/superAdminOperationsController.js | 543 | exports.getPlatformSessions | User.countDocuments | via filter | — |
| controllers/superAdminOperationsController.js | 576 | mutate | User.findOneAndUpdate | indirect / global | yes |
| controllers/superAdminOperationsController.js | 628 | exports.getPlatformReports | Shop.countDocuments | shop lookup | — |
| controllers/superAdminOperationsController.js | 629 | exports.getPlatformReports | Order.countDocuments | indirect / global | — |
| controllers/superAdminOperationsController.js | 630 | exports.getPlatformReports | Order.aggregate | indirect / global | — |
| controllers/superAdminOperationsController.js | 634 | exports.getPlatformReports | PaymentTransaction.aggregate | indirect / global | — |
| controllers/superAdminOperationsController.js | 638 | exports.getPlatformReports | Invoice.aggregate | indirect / global | — |
| controllers/superAdminOperationsController.js | 642 | exports.getPlatformReports | Subscription.aggregate | indirect / global | — |
| controllers/superAdminOperationsController.js | 643 | exports.getPlatformReports | Subscription.aggregate | indirect / global | — |
| controllers/superAdminRegistration.js | 37 | exports.issue | Invitation.findOneAndUpdate | indirect / global | yes |
| controllers/superAdminRegistration.js | 38 | exports.issue | PlatformAuditLog.create | actor expression | yes |
| controllers/superAdminRegistration.js | 53 | exports.inspect | Invitation.findOne | indirect / global | — |
| controllers/superAdminRegistration.js | 66 | exports.register | Invitation.findOneAndDelete | indirect / global | yes |
| controllers/superAdminRegistration.js | 68 | exports.register | User.findOne | indirect / global | — |
| controllers/superAdminRegistration.js | 72 | exports.register | PlatformAuditLog.create | indirect / global | yes |
| controllers/supportController.js | 125 | getTicketWithAccess | chain.populate | shop expression | — |
| controllers/supportController.js | 125 | getTicketWithAccess | chain.populate | parent / document | — |
| controllers/supportController.js | 125 | getTicketWithAccess | SupportTicket.findOne | shop expression | — |
| controllers/supportController.js | 160 | exports.getVendorSupportOverview | SupportTicket.countDocuments | shop expression | — |
| controllers/supportController.js | 161 | exports.getVendorSupportOverview | SupportTicket.countDocuments | shop expression | — |
| controllers/supportController.js | 162 | exports.getVendorSupportOverview | SupportTicket.countDocuments | shop expression | — |
| controllers/supportController.js | 163 | exports.getVendorSupportOverview | SupportTicket.countDocuments | shop expression | — |
| controllers/supportController.js | 164 | exports.getVendorSupportOverview | SupportKnownIssue.find | indirect / global | — |
| controllers/supportController.js | 195 | exports.createVendorTicket | SupportTicket.create | shop expression | — |
| controllers/supportController.js | 215 | exports.createVendorTicket | SupportMessage.create | actor expression | — |
| controllers/supportController.js | 265 | exports.getVendorTickets | SupportTicket.countDocuments | via query | — |
| controllers/supportController.js | 266 | exports.getVendorTickets | SupportTicket.find(query).populate | parent / document | — |
| controllers/supportController.js | 266 | exports.getVendorTickets | SupportTicket.find | via query | — |
| controllers/supportController.js | 285 | exports.getVendorTicketByNumber | chain.populate | parent / document | — |
| controllers/supportController.js | 285 | exports.getVendorTicketByNumber | SupportMessage.find | indirect / global | — |
| controllers/supportController.js | 300 | exports.addVendorTicketMessage | SupportTicket.findOne | shop expression | — |
| controllers/supportController.js | 314 | exports.addVendorTicketMessage | SupportMessage.create | actor expression | — |
| controllers/supportController.js | 326 | exports.addVendorTicketMessage | ticket.save | parent / document | — |
| controllers/supportController.js | 336 | exports.confirmVendorResolution | SupportTicket.findOne | shop expression | — |
| controllers/supportController.js | 349 | exports.confirmVendorResolution | ticket.save | parent / document | — |
| controllers/supportController.js | 351 | exports.confirmVendorResolution | SupportMessage.create | actor expression | — |
| controllers/supportController.js | 363 | exports.reopenVendorTicket | SupportTicket.findOne | shop expression | — |
| controllers/supportController.js | 378 | exports.reopenVendorTicket | ticket.save | parent / document | — |
| controllers/supportController.js | 380 | exports.reopenVendorTicket | SupportMessage.create | actor expression | — |
| controllers/supportController.js | 415 | exports.getVendorKnownIssues | SupportKnownIssue.find | via query | — |
| controllers/supportController.js | 421 | exports.getPlatformSupportDashboard | SupportTicket.countDocuments | indirect / global | — |
| controllers/supportController.js | 422 | exports.getPlatformSupportDashboard | SupportTicket.countDocuments | indirect / global | — |
| controllers/supportController.js | 423 | exports.getPlatformSupportDashboard | SupportTicket.countDocuments | indirect / global | — |
| controllers/supportController.js | 424 | exports.getPlatformSupportDashboard | SupportTicket.countDocuments | indirect / global | — |
| controllers/supportController.js | 425 | exports.getPlatformSupportDashboard | SupportTicket.countDocuments | indirect / global | — |
| controllers/supportController.js | 426 | exports.getPlatformSupportDashboard | SupportTicket.countDocuments | indirect / global | — |
| controllers/supportController.js | 427 | exports.getPlatformSupportDashboard | SupportStaffProfile.find({ isActive: true }).populate | actor expression | — |
| controllers/supportController.js | 427 | exports.getPlatformSupportDashboard | SupportStaffProfile.find | indirect / global | — |
| controllers/supportController.js | 459 | exports.getPlatformTickets | SupportTicket.countDocuments | via query | — |
| controllers/supportController.js | 460 | exports.getPlatformTickets | chain.populate | parent / document | — |
| controllers/supportController.js | 460 | exports.getPlatformTickets | SupportTicket.find(query).populate | shop expression | — |
| controllers/supportController.js | 460 | exports.getPlatformTickets | SupportTicket.find | via query | — |
| controllers/supportController.js | 482 | exports.getPlatformTicketByNumber | chain.populate | parent / document | — |
| controllers/supportController.js | 482 | exports.getPlatformTicketByNumber | SupportMessage.find | indirect / global | — |
| controllers/supportController.js | 486 | exports.getPlatformTicketByNumber | chain.populate | parent / document | — |
| controllers/supportController.js | 486 | exports.getPlatformTicketByNumber | chain.populate | parent / document | — |
| controllers/supportController.js | 486 | exports.getPlatformTicketByNumber | chain.populate | parent / document | — |
| controllers/supportController.js | 486 | exports.getPlatformTicketByNumber | SupportAssignmentHistory.find | indirect / global | — |
| controllers/supportController.js | 505 | exports.addPlatformTicketMessage | SupportTicket.findOne | indirect / global | — |
| controllers/supportController.js | 521 | exports.addPlatformTicketMessage | SupportMessage.create | actor expression | — |
| controllers/supportController.js | 533 | exports.addPlatformTicketMessage | ticket.save | parent / document | — |
| controllers/supportController.js | 558 | exports.assignPlatformTicket | SupportTicket.findOne | indirect / global | — |
| controllers/supportController.js | 596 | exports.updatePlatformTicketStatus | SupportTicket.findOne | indirect / global | — |
| controllers/supportController.js | 616 | exports.updatePlatformTicketStatus | ticket.save | parent / document | — |
| controllers/supportController.js | 618 | exports.updatePlatformTicketStatus | SupportMessage.create | actor expression | — |
| controllers/supportController.js | 663 | exports.updatePlatformTicketPriority | SupportTicket.findOne | indirect / global | — |
| controllers/supportController.js | 673 | exports.updatePlatformTicketPriority | ticket.save | parent / document | — |
| controllers/supportController.js | 691 | exports.escalatePlatformTicket | SupportTicket.findOne | indirect / global | — |
| controllers/supportController.js | 708 | exports.escalatePlatformTicket | ticket.save | parent / document | — |
| controllers/supportController.js | 738 | exports.getSupportStaff | SupportStaffProfile.find({}).populate | actor expression | — |
| controllers/supportController.js | 738 | exports.getSupportStaff | SupportStaffProfile.find | indirect / global | — |
| controllers/supportController.js | 774 | exports.createSupportStaffInvitation | Account.findOne | indirect / global | — |
| controllers/supportController.js | 778 | exports.createSupportStaffInvitation | SupportStaffInvitation.create | indirect / global | — |
| controllers/supportController.js | 829 | exports.getSupportInvitation | SupportStaffInvitation.findOne | indirect / global | — |
| controllers/supportController.js | 848 | exports.acceptSupportInvitation | SupportStaffInvitation.findOne | indirect / global | — |
| controllers/supportController.js | 856 | exports.acceptSupportInvitation | Account.findOne | indirect / global | — |
| controllers/supportController.js | 860 | exports.acceptSupportInvitation | Account.create | indirect / global | — |
| controllers/supportController.js | 870 | exports.acceptSupportInvitation | User.create | account expression | — |
| controllers/supportController.js | 882 | exports.acceptSupportInvitation | SupportStaffProfile.create | account expression | — |
| controllers/supportController.js | 895 | exports.acceptSupportInvitation | invitation.save | parent / document | — |
| controllers/supportController.js | 909 | exports.updateSupportStaffProfile | SupportStaffProfile.findById | ID lookup | — |
| controllers/supportController.js | 922 | exports.updateSupportStaffProfile | User.updateOne | actor expression | — |
| controllers/supportController.js | 923 | exports.updateSupportStaffProfile | Account.updateOne | account expression | — |
| controllers/supportController.js | 925 | exports.updateSupportStaffProfile | profile.save | parent / document | — |
| controllers/supportController.js | 940 | exports.getKnownIssuesPlatform | SupportKnownIssue.find | indirect / global | — |
| controllers/supportController.js | 945 | exports.createKnownIssuePlatform | SupportKnownIssue.create | indirect / global | — |
| controllers/supportController.js | 969 | exports.updateKnownIssuePlatform | SupportKnownIssue.findById | ID lookup | — |
| controllers/supportController.js | 987 | exports.updateKnownIssuePlatform | issue.save | parent / document | — |
| controllers/userController.js | 33 | exports.toggleCustomerStatus | User.findOne | shop expression | — |
| controllers/userController.js | 46 | exports.toggleCustomerStatus | customer.save | parent / document | — |
| controllers/userController.js | 49 | exports.toggleCustomerStatus | ShopMembership.findByIdAndUpdate | ID lookup | — |
| controllers/userController.js | 106 | exports.getShopCustomers | User.find | via query | — |
| controllers/userController.js | 119 | exports.getShopCustomers | User.find | via query | — |
| controllers/userController.js | 125 | exports.getShopCustomers | User.countDocuments | via query | — |
| controllers/userController.js | 155 | exports.createShopUser | mongoose.startSession | transaction | yes |
| controllers/userController.js | 156 | exports.createShopUser | session.startTransaction | transaction | yes |
| controllers/userController.js | 160 | exports.createShopUser | User.findOne | shop expression | — |
| controllers/userController.js | 172 | exports.createShopUser | Account.findOne | indirect / global | — |
| controllers/userController.js | 182 | exports.createShopUser | Account.create | indirect / global | yes |
| controllers/userController.js | 215 | exports.createShopUser | session.commitTransaction | transaction | yes |
| controllers/userController.js | 233 | exports.createShopUser | session.abortTransaction | transaction | yes |
| controllers/userController.js | 244 | exports.getShopUsers | User.find | shop expression | — |
| controllers/userController.js | 278 | updateShopUser | mongoose.startSession | transaction | yes |
| controllers/userController.js | 279 | updateShopUser | session.startTransaction | transaction | yes |
| controllers/userController.js | 280 | updateShopUser | User.findOne | shop expression | — |
| controllers/userController.js | 354 | getCommittedUsage | User.countDocuments | shop expression | — |
| controllers/userController.js | 383 | updateShopUser | ShopMembership.findOneAndUpdate | shop expression | yes |
| controllers/userController.js | 395 | updateShopUser | user.save | parent / document | yes |
| controllers/userController.js | 398 | updateShopUser | StaffPermission.findOneAndUpdate | shop expression | yes |
| controllers/userController.js | 432 | updateShopUser | session.commitTransaction | transaction | yes |
| controllers/userController.js | 464 | updateShopUser | session.abortTransaction | transaction | yes |
| controllers/userController.js | 477 | exports.removeShopStaff | mongoose.startSession | transaction | yes |
| controllers/userController.js | 478 | exports.removeShopStaff | session.startTransaction | transaction | yes |
| controllers/userController.js | 479 | exports.removeShopStaff | User.findOne | shop expression | — |
| controllers/userController.js | 496 | exports.removeShopStaff | user.save | parent / document | yes |
| controllers/userController.js | 499 | exports.removeShopStaff | ShopMembership.findOneAndUpdate | shop expression | yes |
| controllers/userController.js | 514 | exports.removeShopStaff | session.commitTransaction | transaction | yes |
| controllers/userController.js | 546 | exports.removeShopStaff | session.abortTransaction | transaction | yes |
| controllers/vendorVerificationController.js | 78 | getVerificationSummary | VendorVerification.countDocuments | indirect / global | — |
| controllers/vendorVerificationController.js | 79 | getVerificationSummary | VendorVerification.countDocuments | indirect / global | — |
| controllers/vendorVerificationController.js | 80 | getVerificationSummary | VendorVerification.countDocuments | indirect / global | — |
| controllers/vendorVerificationController.js | 81 | getVerificationSummary | Shop.countDocuments | shop lookup | — |
| controllers/vendorVerificationController.js | 82 | getVerificationSummary | VendorVerification.countDocuments | indirect / global | — |
| controllers/vendorVerificationController.js | 83 | getVerificationSummary | VendorVerification.countDocuments | indirect / global | — |
| controllers/vendorVerificationController.js | 99 | getVerificationById | VendorVerification.findById | ID lookup | — |
| controllers/vendorVerificationController.js | 188 | exports.submitVendorVerification | verification.save | parent / document | — |
| controllers/vendorVerificationController.js | 188 | exports.submitVendorVerification | shop.save | parent / document | — |
| controllers/vendorVerificationController.js | 234 | exports.getVendorVerificationDocument | VendorVerification.findOne | shop expression | — |
| controllers/vendorVerificationController.js | 263 | getOwnerAccountAndUser | Account.findById | account expression | — |
| controllers/vendorVerificationController.js | 265 | getOwnerAccountAndUser | User.findById | actor expression | — |
| controllers/vendorVerificationController.js | 276 | exports.sendVendorPhoneOtp | Shop.findById | shop expression | — |
| controllers/vendorVerificationController.js | 288 | exports.sendVendorPhoneOtp | Account.findOne | indirect / global | — |
| controllers/vendorVerificationController.js | 340 | exports.sendVendorPhoneOtp | account.save | parent / document | — |
| controllers/vendorVerificationController.js | 346 | exports.sendVendorPhoneOtp | user.save | parent / document | — |
| controllers/vendorVerificationController.js | 356 | exports.sendVendorPhoneOtp | shop.save | parent / document | — |
| controllers/vendorVerificationController.js | 391 | exports.verifyVendorPhoneOtp | Shop.findById | shop expression | — |
| controllers/vendorVerificationController.js | 423 | exports.verifyVendorPhoneOtp | account.save | parent / document | — |
| controllers/vendorVerificationController.js | 429 | exports.verifyVendorPhoneOtp | user.save | parent / document | — |
| controllers/vendorVerificationController.js | 437 | exports.verifyVendorPhoneOtp | shop.save | parent / document | — |
| controllers/vendorVerificationController.js | 439 | exports.verifyVendorPhoneOtp | VendorVerification.findOne | shop expression | — |
| controllers/vendorVerificationController.js | 449 | exports.verifyVendorPhoneOtp | shop.save | parent / document | — |
| controllers/vendorVerificationController.js | 528 | exports.getVendorVerifications | Shop.find | shop lookup | — |
| controllers/vendorVerificationController.js | 529 | exports.getVendorVerifications | User.find | indirect / global | — |
| controllers/vendorVerificationController.js | 546 | exports.getVendorVerifications | Shop.find | shop lookup | — |
| controllers/vendorVerificationController.js | 551 | exports.getVendorVerifications | chain.populate | parent / document | — |
| controllers/vendorVerificationController.js | 551 | exports.getVendorVerifications | chain.populate | parent / document | — |
| controllers/vendorVerificationController.js | 551 | exports.getVendorVerifications | chain.populate | shop expression | — |
| controllers/vendorVerificationController.js | 551 | exports.getVendorVerifications | VendorVerification.find | via query | — |
| controllers/vendorVerificationController.js | 560 | exports.getVendorVerifications | VendorVerification.countDocuments | via query | — |
| controllers/vendorVerificationController.js | 578 | exports.getVendorVerificationById | chain.populate | parent / document | — |
| controllers/vendorVerificationController.js | 578 | exports.getVendorVerificationById | chain.populate | parent / document | — |
| controllers/vendorVerificationController.js | 578 | exports.getVendorVerificationById | chain.populate | shop expression | — |
| controllers/vendorVerificationController.js | 578 | exports.getVendorVerificationById | VendorVerification.findById | ID lookup | — |
| controllers/vendorVerificationController.js | 667 | mutate | VendorVerification.findOne | indirect / global | — |
| controllers/vendorVerificationController.js | 750 | mutate | VendorVerification.findOne | indirect / global | — |
| middlewares/auth.js | 25 | attachUserFromToken | Account.findById | account expression | — |
| middlewares/auth.js | 31 | attachUserFromToken | User.findById | ID lookup | — |
| middlewares/auth.js | 45 | attachUserFromToken | ShopMembership.findOne | account expression | — |
| middlewares/auth.js | 57 | attachUserFromToken | Shop.findById | shop expression | — |
| middlewares/auth.js | 96 | attachUserFromToken | User.findOne | shop expression | — |
| middlewares/auth.js | 107 | attachUserFromToken | Shop.findById | shop expression | — |
| middlewares/billingGate.js | 57 | getBillingContext | Shop.findById | shop expression | — |
| middlewares/billingGate.js | 108 | getCommittedUsage | Product.countDocuments | shop expression | — |
| middlewares/billingGate.js | 158 | getCommittedUsage | User.countDocuments | shop expression | — |
| middlewares/featureGate.js | 96 | requireShopFeatureWhenCustomDomainChanges | Shop.findById | shop expression | — |
| middlewares/permission.js | 22 | exports.requirePermission | StaffPermission.findOne | shop expression | — |
| middlewares/permission.js | 31 | exports.requirePermission | User.findById | actor expression | — |
| middlewares/tenant.js | 104 | readVerifiedTenant | Shop.findOne | shop lookup | — |
| models/Review.js | 28 | reviewSchema.statics.calculateAverageRating | this.aggregate | shop expression | — |
| models/Review.js | 40 | reviewSchema.statics.calculateAverageRating | mongoose.model('Product').findOneAndUpdate | shop expression | — |
| models/Shop.js | 820 | normalizeStoreSearchIdentityUpdate | this.model.findOne | indirect / global | — |
| routes/adminRoutes.js | 244 | reserveProductImageCapacity | Product.findOne | shop expression | — |
| scripts/audit-reporting-history.js | 17 | main | Order.countDocuments | shop expression | — |
| scripts/audit-reporting-history.js | 18 | main | Order.countDocuments | shop expression | — |
| scripts/audit-reporting-history.js | 19 | main | ReturnRequest.countDocuments | shop expression | — |
| scripts/audit-reporting-history.js | 20 | main | ReturnRequest.countDocuments | shop expression | — |
| scripts/audit-reporting-history.js | 21 | main | Order.countDocuments | shop expression | — |
| scripts/audit-reporting-history.js | 22 | main | Order.countDocuments | shop expression | — |
| scripts/audit-reporting-history.js | 23 | main | ReturnRequest.countDocuments | shop expression | — |
| scripts/audit-reporting-history.js | 24 | main | FinancialFact.countDocuments | shop expression | — |
| scripts/backfillDefaultPolicies.js | 27 | run | Shop.find | shop lookup | — |
| scripts/backfillDefaultPolicies.js | 54 | run | shop.save | parent / document | — |
| scripts/backfillProductSlugs.js | 23 | run | Product.find | indirect / global | — |
| scripts/backfillProductSlugs.js | 43 | run | product.save | parent / document | — |
| scripts/migrate-accounts-memberships.js | 14 | run | User.find | no argument | — |
| scripts/migrate-accounts-memberships.js | 17 | run | Account.findOne | indirect / global | — |
| scripts/migrate-accounts-memberships.js | 20 | run | Account.create | indirect / global | — |
| scripts/migrate-accounts-memberships.js | 33 | run | ShopMembership.findOne | shop expression | — |
| scripts/migrate-accounts-memberships.js | 39 | run | ShopMembership.create | shop expression | — |
| scripts/migrate-accounts-memberships.js | 51 | run | CustomerProfile.findOneAndUpdate | indirect / global | — |
| scripts/migrate-accounts-memberships.js | 67 | run | StaffPermission.findOneAndUpdate | indirect / global | — |
| scripts/migrate-accounts-memberships.js | 80 | run | user.save | parent / document | — |
| scripts/migrate-accounts-memberships.js | 84 | run | collection.indexes | no argument | — |
| scripts/migrate-accounts-memberships.js | 88 | run | collection.dropIndex | indirect / global | — |
| scripts/migrate-accounts-memberships.js | 91 | run | collection.createIndex | shop expression | — |
| scripts/migrate-ai-accounting.js | 8 | migrateAiAccounting | AiGenerationRequest.countDocuments | indirect / global | — |
| scripts/migrate-ai-accounting.js | 9 | migrateAiAccounting | PlanUsage.countDocuments | indirect / global | — |
| scripts/migrate-ai-accounting.js | 10 | migrateAiAccounting | PlanUsage.countDocuments | via legacy | — |
| scripts/migrate-ai-accounting.js | 19 | migrateAiAccounting | PlanUsage.updateMany | indirect / global | — |
| scripts/migrate-product-variants.js | 34 | migrate | Product.find | indirect / global | — |
| scripts/migrate-product-variants.js | 68 | migrate | product.save | parent / document | — |
| scripts/migrate-seo-ai-hardening.js | 15 | run | Review.countDocuments | indirect / global | — |
| scripts/migrate-seo-ai-hardening.js | 16 | run | Review.countDocuments | indirect / global | — |
| scripts/migrate-seo-ai-hardening.js | 34 | run | Review.updateMany | indirect / global | — |
| scripts/migrate-seo-ai-hardening.js | 38 | run | Review.updateMany | indirect / global | — |
| scripts/migrate-store-builder-themes.js | 13 | run | Shop.find | shop lookup | — |
| scripts/migrate-store-builder-themes.js | 28 | run | Shop.updateOne | shop lookup | — |
| scripts/runAnalyticsRollup.js | 26 | aggregateEvents | AnalyticsEvent.aggregate | shop expression | — |
| scripts/runAnalyticsRollup.js | 46 | aggregateOrders | Order.aggregate | shop expression | — |
| scripts/runAnalyticsRollup.js | 158 | rollupDay | ProductDailyMetric.updateOne | shop expression | — |
| scripts/runAnalyticsRollup.js | 168 | rollupDay | ShopDailyMetric.updateOne | shop expression | — |
| scripts/sync-subscription-plans.js | 59 | syncSubscriptionPlans | VendorPlan.find | indirect / global | — |
| scripts/sync-subscription-plans.js | 78 | syncSubscriptionPlans | VendorPlan.findByIdAndUpdate | ID lookup | — |
| scripts/sync-subscription-plans.js | 84 | syncSubscriptionPlans | VendorPlan.create | via update | — |
| scripts/sync-subscription-plans.js | 90 | syncSubscriptionPlans | VendorPlan.findOne | indirect / global | — |
| scripts/sync-subscription-plans.js | 92 | syncSubscriptionPlans | VendorPlan.findByIdAndUpdate | ID lookup | — |
| seeds.js | 362 | seed | Product.deleteMany | shop expression | — |
| seeds.js | 365 | seed | Product.insertMany | via products | — |
| services/ai/aiAccountingRecoveryService.js | 25 | finalizeAiOperation | AiGenerationRequest.findOneAndUpdate | indirect / global | — |
| services/ai/aiAccountingRecoveryService.js | 28 | finalizeAiOperation | AiGenerationRequest.findOne | via identity | — |
| services/ai/aiAccountingRecoveryService.js | 35 | finalizeAiOperation | AiGenerationRequest.findOneAndUpdate | indirect / global | — |
| services/ai/aiAccountingRecoveryService.js | 48 | reconcileAiOperation | AiGenerationRequest.updateOne | indirect / global | — |
| services/ai/aiAccountingRecoveryService.js | 55 | reconcileAiOperation | AiGenerationRequest.findOne | via identity | — |
| services/ai/aiAccountingRecoveryService.js | 61 | reconcileStaleAiOperations | AiGenerationRequest.find | shop expression | — |
| services/ai/aiCampaignDraftService.js | 17 | getDraft | Draft.findOne | shop expression | — |
| services/ai/aiCampaignDraftService.js | 34 | sourceFor | Ledger.findOne | shop expression | — |
| services/ai/aiCampaignDraftService.js | 71 | saveDraft | Draft.findOneAndUpdate | shop expression | — |
| services/ai/aiContentHistoryService.js | 10 | getEntry | History.findOne | shop expression | — |
| services/ai/aiContentHistoryService.js | 18 | saveHistory | History.findOne | shop expression | — |
| services/ai/aiContentHistoryService.js | 23 | saveHistory | Ledger.findOne | shop expression | — |
| services/ai/aiContentHistoryService.js | 32 | saveHistory | History.findOne | shop expression | — |
| services/ai/aiContentHistoryService.js | 46 | recordApply | History.updateOne | shop expression | — |
| services/ai/aiContentHistoryService.js | 55 | confirmProductSave | History.updateOne | shop expression | — |
| services/ai/aiContentStorage.js | 15 | requireContentIndexes | Model.collection.indexes | no argument | — |
| services/ai/aiContentStorage.js | 26 | createBoundedContent | Model.deleteMany | shop expression | — |
| services/ai/aiContentStorage.js | 28 | createBoundedContent | Model.find | shop expression | — |
| services/ai/aiContentStorage.js | 31 | createBoundedContent | Model.create | indirect / global | — |
| services/ai/aiEntityService.js | 6 | ownedProduct | Product.findOne | shop expression | — |
| services/ai/aiGenerationPolicyService.js | 42 | beginAiGeneration | AiGenerationRequest.create | shop expression | — |
| services/ai/aiGenerationPolicyService.js | 47 | beginAiGeneration | AiGenerationRequest.findOne | shop expression | — |
| services/ai/aiGenerationPolicyService.js | 58 | beginAiGeneration | AiGenerationRequest.updateOne | indirect / global | — |
| services/ai/aiGenerationPolicyService.js | 72 | completeAiGeneration | AiGenerationRequest.updateOne | indirect / global | — |
| services/ai/aiGenerationPolicyService.js | 79 | completeAiGeneration | AiGenerationRequest.findOne | indirect / global | — |
| services/ai/aiGenerationPolicyService.js | 97 | failAiGeneration | AiGenerationRequest.updateOne | indirect / global | — |
| services/ai/aiGenerationPolicyService.js | 104 | failAiGeneration | AiGenerationRequest.findOne | indirect / global | — |
| services/ai/aiHealthService.js | 10 | getAiHealth | Ledger.aggregate | indirect / global | — |
| services/ai/aiHealthService.js | 18 | getAiHealth | Ledger.countDocuments | indirect / global | — |
| services/ai/aiHealthService.js | 20 | getAiHealth | Ledger.findOne | indirect / global | — |
| services/ai/aiPreferencesService.js | 22 | getPreferences | Shop.findById | shop expression | — |
| services/ai/openaiProviderAdapter.js | 93 | recordAttempt | Ledger.updateOne | indirect / global | — |
| services/ai/openaiProviderAdapter.js | 96 | recordAttempt | Ledger.updateOne | indirect / global | — |
| services/ai/openaiProviderAdapter.js | 104 | bindContext | Ledger.updateOne | shop expression | — |
| services/auditLogService.js | 29 | logAudit | new AuditLog | shop expression | — |
| services/auditLogService.js | 43 | logAudit | record.save | parent / document | yes |
| services/badges/badgeAnalysisService.js | 80 | getNegativeReviewCount | Review.find | shop expression | — |
| services/badges/badgeAnalysisService.js | 93 | notifySuperAdmins | User.find | indirect / global | — |
| services/badges/badgeAnalysisService.js | 110 | processBadgeAnalysisJob | BadgeApplication.findById | ID lookup | — |
| services/badges/badgeAnalysisService.js | 115 | processBadgeAnalysisJob | application.save | parent / document | — |
| services/badges/badgeAnalysisService.js | 123 | processBadgeAnalysisJob | application.save | parent / document | — |
| services/badges/badgeAnalysisService.js | 139 | processBadgeAnalysisJob | AbuseReport.countDocuments | shop expression | — |
| services/badges/badgeAnalysisService.js | 150 | processBadgeAnalysisJob | application.save | parent / document | — |
| services/badges/badgeAnalysisService.js | 170 | processBadgeAnalysisJob | application.save | parent / document | — |
| services/badges/badgeAnalysisService.js | 199 | markBadgeAnalysisFailed | BadgeApplication.findById | ID lookup | — |
| services/badges/badgeAnalysisService.js | 204 | markBadgeAnalysisFailed | application.save | parent / document | — |
| services/badges/badgeAnalysisService.js | 217 | getBadgeJobStatus | Job.findById | ID lookup | — |
| services/badges/badgeEligibilityService.js | 53 | getReviewStats | Review.aggregate | shop expression | — |
| services/badges/badgeEligibilityService.js | 71 | getEligibilitySnapshot | Shop.findById | shop expression | — |
| services/badges/badgeEligibilityService.js | 83 | getEligibilitySnapshot | Order.countDocuments | shop expression | — |
| services/badges/badgeEligibilityService.js | 84 | getEligibilitySnapshot | AbuseReport.countDocuments | shop expression | — |
| services/badges/badgeEligibilityService.js | 86 | getEligibilitySnapshot | ReturnRequest.countDocuments | shop expression | — |
| services/billing/activityLogRetentionService.js | 12 | cleanupExpiredActivityLogs | AuditLog.find | indirect / global | — |
| services/billing/activityLogRetentionService.js | 40 | cleanupExpiredActivityLogs | AuditLog.deleteMany | indirect / global | — |
| services/billing/beginnerConversionService.js | 80 | getPromptState | UpgradePromptState.findOne | shop expression | — |
| services/billing/beginnerConversionService.js | 96 | recordPromptView | UpgradePromptState.findOneAndUpdate | shop expression | — |
| services/billing/beginnerConversionService.js | 131 | selectBeginnerPrompt | Shop.findById | shop expression | — |
| services/billing/beginnerConversionService.js | 134 | selectBeginnerPrompt | Order.countDocuments | shop expression | — |
| services/billing/beginnerConversionService.js | 313 | dismissPrompt | UpgradePromptState.findOneAndUpdate | shop expression | — |
| services/billing/beginnerConversionService.js | 349 | createUpgradeIntent | UpgradeIntent.create | shop expression | — |
| services/billing/beginnerConversionService.js | 380 | resolveUpgradeIntent | UpgradeIntent.findOne | shop expression | — |
| services/billing/billingLifecycleService.js | 28 | findTrialsEndingSoon | Subscription.find | indirect / global | — |
| services/billing/billingLifecycleService.js | 34 | findExpiredTrials | Subscription.find | indirect / global | — |
| services/billing/billingLifecycleService.js | 39 | findExpiredActiveSubscriptions | Subscription.find | indirect / global | — |
| services/billing/billingLifecycleService.js | 44 | findExpiredLegacyPendingPayments | Subscription.find | indirect / global | — |
| services/billing/billingLifecycleService.js | 52 | findPastDueSubscriptions | Subscription.find | indirect / global | — |
| services/billing/billingLifecycleService.js | 57 | findGraceExpiredSubscriptions | Subscription.find | indirect / global | — |
| services/billing/billingNotificationService.js | 26 | processBillingNotificationJob | User.find | shop expression | — |
| services/billing/billingNotificationService.js | 28 | processBillingNotificationJob | Notification.updateOne | actor expression | — |
| services/billing/billingNotificationService.js | 36 | processBillingNotificationJob | Shop.findById | shop expression | — |
| services/billing/billingNotificationService.js | 39 | processBillingNotificationJob | PlatformNotification.updateOne | indirect / global | — |
| services/billing/billingNotificationService.js | 47 | processBillingNotificationJob | User.findOne | shop expression | — |
| services/billing/billingPlanService.js | 87 | getPlanByNameOrDefault | VendorPlan.findOne | indirect / global | — |
| services/billing/billingPlanService.js | 105 | getPlanByIdOrNameOrDefault | VendorPlan.findById | ID lookup | — |
| services/billing/invoiceService.js | 28 | createInvoice | Subscription.findById | ID lookup | — |
| services/billing/invoiceService.js | 34 | createInvoice | Invoice.create | shop expression | yes |
| services/billing/invoiceService.js | 51 | createInvoice | subscription.save | parent / document | yes |
| services/billing/invoiceService.js | 57 | markInvoiceSubmitted | Invoice.findById | ID lookup | — |
| services/billing/invoiceService.js | 63 | markInvoiceSubmitted | invoice.save | parent / document | yes |
| services/billing/invoiceService.js | 68 | markInvoicePaid | Invoice.findById | ID lookup | — |
| services/billing/invoiceService.js | 80 | markInvoicePaid | invoice.save | parent / document | yes |
| services/billing/invoiceService.js | 85 | rejectInvoice | Invoice.findById | ID lookup | — |
| services/billing/invoiceService.js | 96 | rejectInvoice | invoice.save | parent / document | yes |
| services/billing/invoiceService.js | 101 | expireInvoice | Invoice.findById | ID lookup | — |
| services/billing/invoiceService.js | 104 | expireInvoice | invoice.save | parent / document | — |
| services/billing/paymentVerificationService.js | 37 | mutate | Invoice.findOne | shop expression | — |
| services/billing/paymentVerificationService.js | 41 | mutate | Subscription.findOneAndUpdate | shop expression | yes |
| services/billing/paymentVerificationService.js | 43 | mutate | PaymentTransaction.findOne | indirect / global | — |
| services/billing/paymentVerificationService.js | 51 | mutate | PaymentTransaction.create | shop expression | yes |
| services/billing/paymentVerificationService.js | 56 | mutate | invoice.save | parent / document | yes |
| services/billing/paymentVerificationService.js | 73 | verifyManualPayment | PaymentTransaction.findById | ID lookup | — |
| services/billing/paymentVerificationService.js | 76 | verifyManualPayment | Invoice.findById | ID lookup | — |
| services/billing/paymentVerificationService.js | 94 | mutate | PaymentTransaction.findOne | indirect / global | — |
| services/billing/paymentVerificationService.js | 106 | mutate | Invoice.findById | ID lookup | — |
| services/billing/paymentVerificationService.js | 115 | mutate | currentPayment.save | parent / document | yes |
| services/billing/paymentVerificationService.js | 136 | mutate | paidInvoice.save | parent / document | yes |
| services/billing/paymentVerificationService.js | 139 | mutate | UpgradeIntent.updateOne | shop expression | yes |
| services/billing/paymentVerificationService.js | 182 | rejectManualPayment | PaymentTransaction.findById | ID lookup | — |
| services/billing/paymentVerificationService.js | 186 | rejectManualPayment | Invoice.findById | ID lookup | — |
| services/billing/paymentVerificationService.js | 200 | mutate | PaymentTransaction.findOne | indirect / global | — |
| services/billing/paymentVerificationService.js | 212 | mutate | Invoice.findById | ID lookup | — |
| services/billing/paymentVerificationService.js | 219 | mutate | currentPayment.save | parent / document | yes |
| services/billing/paymentVerificationService.js | 225 | mutate | Subscription.findById | ID lookup | — |
| services/billing/planAccessService.js | 69 | getShopPlanAccess | Shop.findById | shop lookup | — |
| services/billing/planQuotaReservationService.js | 12 | reserveQuota | PlanQuotaReservation.deleteMany | indirect / global | — |
| services/billing/planQuotaReservationService.js | 15 | reserveQuota | PlanQuotaReservation.countDocuments | shop expression | — |
| services/billing/planQuotaReservationService.js | 37 | reserveQuota | PlanQuotaReservation.insertMany | via documents | — |
| services/billing/planQuotaReservationService.js | 40 | reserveQuota | PlanQuotaReservation.deleteMany | indirect / global | — |
| services/billing/planQuotaReservationService.js | 50 | releaseQuota | PlanQuotaReservation.deleteMany | indirect / global | — |
| services/billing/planUsageService.js | 14 | ensureUsageWindow | PlanUsage.updateOne | shop expression | — |
| services/billing/planUsageService.js | 23 | getWeeklyAiUsage | PlanUsage.findOne | shop expression | — |
| services/billing/planUsageService.js | 31 | readReceipt | PlanUsage.findOne | indirect / global | — |
| services/billing/planUsageService.js | 56 | reserveWeeklyAiUsage | PlanUsage.findOneAndUpdate | via filter | — |
| services/billing/planUsageService.js | 61 | reserveWeeklyAiUsage | PlanUsage.findOne | shop expression | — |
| services/billing/planUsageService.js | 76 | fenceExpiredReceipt | PlanUsage.updateOne | indirect / global | — |
| services/billing/planUsageService.js | 89 | settleWeeklyAiUsage | PlanUsage.updateOne | indirect / global | — |
| services/billing/planUsageService.js | 101 | pruneReceipt | PlanUsage.updateOne | indirect / global | — |
| services/billing/subscriptionAnalyticsService.js | 36 | recordSubscriptionAnalyticsEvent | SubscriptionAnalyticsEvent.create | shop expression | — |
| services/billing/subscriptionAnalyticsService.js | 58 | listSubscriptionAnalytics | SubscriptionAnalyticsEvent.find | via filter | — |
| services/billing/subscriptionAnalyticsService.js | 59 | listSubscriptionAnalytics | SubscriptionAnalyticsEvent.countDocuments | via filter | — |
| services/billing/subscriptionAuditService.js | 10 | recordSubscriptionAuditEvent | SubscriptionAuditLog.create | shop expression | — |
| services/billing/subscriptionAuditService.js | 56 | listSubscriptionAuditTimeline | SubscriptionAuditLog.find | via filter | — |
| services/billing/subscriptionAuditService.js | 57 | listSubscriptionAuditTimeline | SubscriptionAuditLog.countDocuments | via filter | — |
| services/billing/subscriptionDowngradeService.js | 33 | getDowngradePreview | Subscription.findOne | shop expression | — |
| services/billing/subscriptionDowngradeService.js | 49 | getDowngradePreview | Product.find | shop expression | — |
| services/billing/subscriptionDowngradeService.js | 197 | scheduleDowngrade | subscription.save | parent / document | — |
| services/billing/subscriptionDowngradeService.js | 222 | cancelScheduledDowngrade | Subscription.findOne | shop expression | — |
| services/billing/subscriptionDowngradeService.js | 237 | cancelScheduledDowngrade | subscription.save | parent / document | — |
| services/billing/subscriptionDowngradeService.js | 256 | executeScheduledDowngrade | Subscription.findOneAndUpdate | indirect / global | — |
| services/billing/subscriptionDowngradeService.js | 317 | executeScheduledDowngrade | subscription.save | parent / document | — |
| services/billing/subscriptionDowngradeService.js | 319 | executeScheduledDowngrade | Shop.updateOne | shop expression | — |
| services/billing/subscriptionDowngradeService.js | 365 | executeScheduledDowngrade | subscription.save | parent / document | — |
| services/billing/subscriptionDowngradeService.js | 386 | processDueDowngrades | Subscription.find | indirect / global | — |
| services/billing/subscriptionReconciliationService.js | 87 | reconcileProducts | Product.find | shop expression | — |
| services/billing/subscriptionReconciliationService.js | 153 | reconcileProducts | Product.bulkWrite | via operations | — |
| services/billing/subscriptionReconciliationService.js | 164 | pauseScheduledProducts | Product.find | shop expression | — |
| services/billing/subscriptionReconciliationService.js | 172 | pauseScheduledProducts | Product.bulkWrite | shop expression | — |
| services/billing/subscriptionReconciliationService.js | 194 | suspendStaffForPlan | User.find | shop expression | — |
| services/billing/subscriptionReconciliationService.js | 205 | suspendStaffForPlan | User.updateMany | shop expression | yes |
| services/billing/subscriptionReconciliationService.js | 216 | suspendStaffForPlan | ShopMembership.updateMany | shop expression | — |
| services/billing/subscriptionReconciliationService.js | 250 | resetUnsentLowStockLatches | Product.updateMany | shop expression | — |
| services/billing/subscriptionReconciliationService.js | 327 | reconcileShopPlan | ScheduledSale.updateMany | shop expression | — |
| services/billing/subscriptionReconciliationService.js | 331 | reconcileShopPlan | ScheduledSale.updateMany | shop expression | — |
| services/billing/subscriptionReconciliationService.js | 341 | reconcileShopPlan | Promotion.updateMany | shop expression | — |
| services/billing/subscriptionReconciliationService.js | 354 | reconcileShopPlan | Promotion.updateMany | shop expression | — |
| services/billing/subscriptionReconciliationService.js | 376 | reconcileShopPlan | Banner.updateMany | shop expression | — |
| services/billing/subscriptionReconciliationService.js | 389 | reconcileShopPlan | Banner.updateMany | shop expression | — |
| services/billing/subscriptionReconciliationService.js | 422 | reconcileShopPlan | CustomerEmailCampaign.updateMany | shop expression | — |
| services/billing/subscriptionReconciliationService.js | 439 | reconcileShopPlan | Shop.findByIdAndUpdate | shop expression | — |
| services/billing/subscriptionReconciliationService.js | 466 | scheduleSubscriptionReconciliation | Subscription.findById | ID lookup | — |
| services/billing/subscriptionReconciliationService.js | 467 | scheduleSubscriptionReconciliation | Subscription.findOne | shop expression | — |
| services/billing/subscriptionReconciliationService.js | 501 | scheduleSubscriptionReconciliation | subscription.save | parent / document | — |
| services/billing/subscriptionReconciliationService.js | 509 | executePendingSubscriptionReconciliation | Subscription.findOneAndUpdate | indirect / global | — |
| services/billing/subscriptionReconciliationService.js | 555 | executePendingSubscriptionReconciliation | subscription.save | parent / document | — |
| services/billing/subscriptionReconciliationService.js | 567 | executePendingSubscriptionReconciliation | subscription.save | parent / document | — |
| services/billing/subscriptionReconciliationService.js | 593 | processPendingSubscriptionReconciliations | Subscription.find | indirect / global | — |
| services/billing/subscriptionService.js | 46 | getShopDocument | Shop.findById | shop lookup | — |
| services/billing/subscriptionService.js | 51 | getCurrentSubscriptionForShop | Subscription.findOne | shop expression | — |
| services/billing/subscriptionService.js | 58 | findPlanId | VendorPlan.findOne | indirect / global | — |
| services/billing/subscriptionService.js | 69 | findPlanDocument | VendorPlan.findById | ID lookup | — |
| services/billing/subscriptionService.js | 83 | findPlanDocument | VendorPlan.findOne | indirect / global | — |
| services/billing/subscriptionService.js | 131 | createTrialForShop | Subscription.create | shop expression | yes |
| services/billing/subscriptionService.js | 146 | createTrialForShop | Shop.updateOne | shop lookup | — |
| services/billing/subscriptionService.js | 200 | markPendingApproval | Subscription.findById | ID lookup | — |
| services/billing/subscriptionService.js | 217 | markPendingApproval | current.save | parent / document | yes |
| services/billing/subscriptionService.js | 256 | ensureSubscriptionExists | Subscription.create | shop expression | yes |
| services/billing/subscriptionService.js | 270 | ensureSubscriptionExists | Subscription.create | shop expression | yes |
| services/billing/subscriptionService.js | 283 | ensureSubscriptionExists | Subscription.create | shop expression | yes |
| services/billing/subscriptionService.js | 310 | activateSubscription | Subscription.findById | ID lookup | — |
| services/billing/subscriptionService.js | 361 | activateSubscription | current.save | parent / document | yes |
| services/billing/subscriptionService.js | 363 | activateSubscription | Shop.findById | shop expression | — |
| services/billing/subscriptionService.js | 382 | activateSubscription | Shop.updateOne | shop lookup | yes |
| services/billing/subscriptionService.js | 448 | markPastDue | subscription.save | parent / document | — |
| services/billing/subscriptionService.js | 479 | returnToTrialOrPastDueAfterRejection | subscription.save | parent / document | yes |
| services/billing/subscriptionService.js | 510 | returnToTrialOrPastDueAfterRejection | subscription.save | parent / document | yes |
| services/billing/subscriptionService.js | 547 | enterGracePeriod | subscription.save | parent / document | — |
| services/billing/subscriptionService.js | 576 | suspendForBilling | subscription.save | parent / document | — |
| services/billing/subscriptionService.js | 578 | suspendForBilling | Shop.findById | shop expression | — |
| services/billing/subscriptionService.js | 580 | suspendForBilling | Shop.updateOne | shop lookup | — |
| services/billing/subscriptionService.js | 624 | cancelSubscription | subscription.save | parent / document | — |
| services/billing/subscriptionUsageService.js | 10 | getSubscriptionUsage | Product.countDocuments | shop expression | — |
| services/billing/subscriptionUsageService.js | 15 | getSubscriptionUsage | User.countDocuments | shop expression | — |
| services/billing/subscriptionWarningService.js | 45 | evaluateUsageWarnings | SubscriptionUsageWarning.deleteMany | shop expression | — |
| services/billing/subscriptionWarningService.js | 60 | evaluateUsageWarnings | SubscriptionUsageWarning.create | shop expression | — |
| services/billing/superAdminSubscriptionTransitionService.js | 88 | executeSubscriptionAction | Subscription.findById | ID lookup | — |
| services/billing/superAdminSubscriptionTransitionService.js | 146 | mutate | Subscription.findOneAndUpdate | via query | yes |
| services/billing/superAdminSubscriptionTransitionService.js | 163 | mutate | Shop.findById | shop expression | — |
| services/billing/superAdminSubscriptionTransitionService.js | 168 | mutate | shop.save | parent / document | yes |
| services/billing/superAdminSubscriptionTransitionService.js | 174 | mutate | shop.save | parent / document | yes |
| services/courierJobService.js | 9 | processRedxCreateParcelJob | Order.findOne | shop expression | — |
| services/courierJobService.js | 21 | processRedxCreateParcelJob | Shop.findById | shop expression | — |
| services/courierJobService.js | 33 | processRedxCreateParcelJob | order.save | parent / document | — |
| services/courierJobService.js | 57 | processRedxCreateParcelJob | order.save | parent / document | — |
| services/courierJobService.js | 67 | processRedxCreateParcelJob | order.save | parent / document | — |
| services/customerEmailCampaignService.js | 49 | createCampaignJob | Shop.findById | shop expression | — |
| services/customerEmailCampaignService.js | 57 | createCampaignJob | Product.findOne | shop expression | — |
| services/customerEmailCampaignService.js | 72 | createCampaignJob | User.find | shop expression | — |
| services/customerEmailCampaignService.js | 89 | createCampaignJob | CustomerEmailCampaign.create | shop expression | — |
| services/customerEmailCampaignService.js | 97 | createCampaignJob | CustomerEmailRecipient.insertMany | shop expression | — |
| services/customerEmailCampaignService.js | 106 | createCampaignJob | campaign.save | parent / document | — |
| services/customerEmailCampaignService.js | 115 | createCampaignJob | CustomerEmailCampaign.updateOne | shop expression | — |
| services/customerEmailCampaignService.js | 139 | refreshCampaignCounts | CustomerEmailRecipient.aggregate | shop expression | — |
| services/customerEmailCampaignService.js | 150 | refreshCampaignCounts | CustomerEmailCampaign.updateOne | shop expression | — |
| services/customerEmailCampaignService.js | 170 | claimRecipient | CustomerEmailRecipient.findOneAndUpdate | shop expression | — |
| services/customerEmailCampaignService.js | 186 | claimRecipient | CustomerEmailRecipient.updateOne | shop expression | — |
| services/customerEmailCampaignService.js | 208 | processCustomerEmailCampaignJob | CustomerEmailCampaign.findOne | shop expression | — |
| services/customerEmailCampaignService.js | 211 | processCustomerEmailCampaignJob | CustomerEmailCampaign.updateOne | shop expression | — |
| services/customerEmailCampaignService.js | 216 | processCustomerEmailCampaignJob | CustomerEmailCampaign.updateOne | shop expression | — |
| services/customerEmailCampaignService.js | 221 | processCustomerEmailCampaignJob | CustomerEmailCampaign.updateOne | shop expression | — |
| services/customerEmailCampaignService.js | 226 | processCustomerEmailCampaignJob | CustomerEmailRecipient.find | shop expression | — |
| services/customerEmailCampaignService.js | 230 | processCustomerEmailCampaignJob | CustomerEmailRecipient.updateMany | shop expression | — |
| services/customerEmailCampaignService.js | 240 | processCustomerEmailCampaignJob | CustomerEmailCampaign.updateOne | shop expression | — |
| services/customerEmailCampaignService.js | 250 | processCustomerEmailCampaignJob | CustomerEmailRecipient.updateOne | via scope | — |
| services/customerEmailCampaignService.js | 256 | processCustomerEmailCampaignJob | User.findOne | shop expression | — |
| services/customerEmailCampaignService.js | 260 | processCustomerEmailCampaignJob | CustomerEmailRecipient.updateOne | via scope | — |
| services/customerEmailCampaignService.js | 280 | processCustomerEmailCampaignJob | CustomerEmailRecipient.updateOne | indirect / global | — |
| services/customerEmailCampaignService.js | 286 | processCustomerEmailCampaignJob | CustomerEmailRecipient.updateOne | via scope | — |
| services/customerEmailCampaignService.js | 303 | processCustomerEmailCampaignJob | CustomerEmailRecipient.updateMany | shop expression | — |
| services/customerEmailCampaignService.js | 313 | recoverStaleCampaignQueueing | CustomerEmailCampaign.updateMany | indirect / global | — |
| services/customerEmailCampaignService.js | 317 | recoverStaleCampaignQueueing | CustomerEmailCampaign.find | indirect / global | — |
| services/customerEmailCampaignService.js | 322 | recoverStaleCampaignQueueing | Job.findOne | shop expression | — |
| services/customerEmailCampaignService.js | 324 | recoverStaleCampaignQueueing | CustomerEmailCampaign.updateOne | shop expression | — |
| services/customerEmailCampaignService.js | 330 | recoverStaleCampaignQueueing | CustomerEmailCampaign.updateOne | shop expression | — |
| services/identityService.js | 55 | createMembershipArtifacts | ShopMembership.findOne | shop expression | — |
| services/identityService.js | 64 | createMembershipArtifacts | User.create | shop expression | yes |
| services/identityService.js | 81 | createMembershipArtifacts | ShopMembership.create | shop expression | yes |
| services/identityService.js | 89 | createMembershipArtifacts | legacyUser.save | parent / document | yes |
| services/identityService.js | 92 | createMembershipArtifacts | CustomerProfile.create | shop expression | yes |
| services/identityService.js | 103 | createMembershipArtifacts | StaffPermission.create | shop expression | yes |
| services/identityService.js | 116 | createAccountForLegacyUser | Account.create | indirect / global | yes |
| services/identityService.js | 132 | createAccountForLegacyUser | legacyUser.save | parent / document | yes |
| services/identityService.js | 144 | createMembershipForLegacyUser | ShopMembership.findOne | shop expression | — |
| services/identityService.js | 152 | createMembershipForLegacyUser | legacyUser.save | parent / document | yes |
| services/identityService.js | 156 | createMembershipForLegacyUser | ShopMembership.create | shop expression | yes |
| services/identityService.js | 166 | createMembershipForLegacyUser | legacyUser.save | parent / document | yes |
| services/identityService.js | 169 | createMembershipForLegacyUser | CustomerProfile.findOne | indirect / global | — |
| services/identityService.js | 177 | createMembershipForLegacyUser | CustomerProfile.create | shop expression | yes |
| services/identityService.js | 189 | createMembershipForLegacyUser | StaffPermission.findOne | indirect / global | — |
| services/identityService.js | 197 | createMembershipForLegacyUser | StaffPermission.create | shop expression | yes |
| services/inventoryLowStockAlertService.js | 49 | resetLowStockAlertState | Product.updateOne | shop expression | — |
| services/inventoryLowStockAlertService.js | 65 | markLowStockAlertQueued | Product.updateOne | shop expression | — |
| services/inventoryLowStockAlertService.js | 86 | markLowStockAlertSent | Product.updateOne | shop expression | — |
| services/inventoryLowStockAlertService.js | 102 | markLowStockAlertFailed | Product.updateOne | shop expression | — |
| services/inventoryLowStockAlertService.js | 132 | enqueueLowStockAlertFromStockChange | Product.findOne | shop expression | — |
| services/inventoryLowStockAlertService.js | 252 | processLowStockAlertJob | Shop.findById | shop expression | — |
| services/inventoryLowStockAlertService.js | 253 | processLowStockAlertJob | Product.findOne | shop expression | — |
| services/inventoryStockService.js | 76 | decrementVariantStockAtomically | ProductModel.updateOne | shop expression | yes |
| services/jobQueueService.js | 27 | enqueueJob | Subscription.findOne | shop expression | — |
| services/jobQueueService.js | 43 | enqueueJob | Job.create | indirect / global | yes |
| services/jobQueueService.js | 47 | enqueueJob | Job.create | via data | — |
| services/jobQueueService.js | 50 | enqueueJob | Job.findOne | indirect / global | — |
| services/jobQueueService.js | 75 | claimNextJob | Job.findOneAndUpdate | via query | — |
| services/jobQueueService.js | 93 | completeJob | Job.updateOne | indirect / global | — |
| services/jobQueueService.js | 107 | cancelJob | Job.updateOne | indirect / global | — |
| services/jobQueueService.js | 126 | cancelJobs | Job.updateMany | indirect / global | — |
| services/jobQueueService.js | 150 | failJob | Job.updateOne | indirect / global | — |
| services/jobQueueService.js | 175 | requeueJobs | Job.updateMany | via query | — |
| services/mail/campaignReconciliationService.js | 11 | reconcileResendCampaignRecipients | CustomerEmailRecipient.find | indirect / global | — |
| services/mail/campaignReconciliationService.js | 21 | reconcileResendCampaignRecipients | CustomerEmailRecipient.updateOne | shop expression | — |
| services/mail/campaignReconciliationService.js | 55 | reconcileResendWelcomeDeliveries | RegistrationWelcomeDelivery.find | indirect / global | — |
| services/mail/campaignReconciliationService.js | 61 | reconcileResendWelcomeDeliveries | RegistrationWelcomeDelivery.updateOne | shop expression | — |
| services/mail/resendWebhookService.js | 41 | processWelcomeEvent | RegistrationWelcomeDelivery.findOne | via scope | — |
| services/mail/resendWebhookService.js | 46 | processWelcomeEvent | EmailWebhookEvent.create | shop expression | — |
| services/mail/resendWebhookService.js | 52 | processWelcomeEvent | EmailWebhookEvent.findOne | indirect / global | — |
| services/mail/resendWebhookService.js | 62 | processWelcomeEvent | RegistrationWelcomeDelivery.updateOne | indirect / global | — |
| services/mail/resendWebhookService.js | 70 | processWelcomeEvent | EmailWebhookEvent.updateOne | indirect / global | — |
| services/mail/resendWebhookService.js | 89 | processResendEvent | CustomerEmailRecipient.findOne | via scope | — |
| services/mail/resendWebhookService.js | 97 | processResendEvent | EmailWebhookEvent.create | shop expression | — |
| services/mail/resendWebhookService.js | 103 | processResendEvent | EmailWebhookEvent.findOne | indirect / global | — |
| services/mail/resendWebhookService.js | 114 | processResendEvent | CustomerEmailRecipient.updateOne | indirect / global | — |
| services/mail/resendWebhookService.js | 123 | processResendEvent | User.updateOne | shop expression | — |
| services/mail/resendWebhookService.js | 128 | processResendEvent | CustomerEmailCampaign.findOne | shop expression | — |
| services/mail/resendWebhookService.js | 130 | processResendEvent | EmailWebhookEvent.updateOne | indirect / global | — |
| services/marketing/marketingConsentJobService.js | 9 | processMarketingConsentJob | User.findOne | shop expression | — |
| services/marketing/marketingConsentJobService.js | 16 | processMarketingConsentJob | Shop.findOne | shop expression | — |
| services/marketing/marketingPreferenceService.js | 79 | recordCheckoutMarketingConsent | User.findOne | shop expression | — |
| services/marketing/marketingPreferenceService.js | 84 | recordCheckoutMarketingConsent | User.updateOne | shop expression | yes |
| services/marketing/marketingPreferenceService.js | 103 | confirmMarketingConsent | mongoose.startSession | transaction | yes |
| services/marketing/marketingPreferenceService.js | 106 | confirmMarketingConsent | session.withTransaction | shop expression | yes |
| services/marketing/marketingPreferenceService.js | 107 | confirmMarketingConsent | User.findOne | shop expression | — |
| services/marketing/marketingPreferenceService.js | 115 | confirmMarketingConsent | User.updateOne | shop expression | yes |
| services/marketing/marketingPreferenceService.js | 128 | confirmMarketingConsent | ConsentLog.create | shop expression | yes |
| services/marketing/marketingPreferenceService.js | 142 | unsubscribeCustomer | User.updateOne | shop expression | — |
| services/notificationService.js | 7 | getShopNotificationRecipients | User.find | shop expression | — |
| services/notificationService.js | 57 | createNotification | Notification.insertMany | via docs | — |
| services/orders/financialFactService.js | 9 | append | FinancialFact.findOne | shop expression | — |
| services/orders/financialFactService.js | 11 | append | FinancialFact.create | shop expression | yes |
| services/orders/financialFactService.js | 17 | ensureDeliveryFact | FinancialFact.findOne | shop expression | — |
| services/orders/orderAnalyticsService.js | 95 | getDashboardStatsData | Order.countDocuments | shop expression | — |
| services/orders/orderAnalyticsService.js | 96 | getDashboardStatsData | Product.countDocuments | shop expression | — |
| services/orders/orderAnalyticsService.js | 97 | getDashboardStatsData | User.countDocuments | shop expression | — |
| services/orders/orderAnalyticsService.js | 104 | getLowStockRows | Product.aggregate | shop expression | — |
| services/orders/orderAnalyticsService.js | 152 | getDashboardOverviewResponse | Order.countDocuments | indirect / global | — |
| services/orders/orderAnalyticsService.js | 156 | getDashboardOverviewResponse | Product.countDocuments | shop expression | — |
| services/orders/orderAnalyticsService.js | 158 | getDashboardOverviewResponse | User.countDocuments | shop expression | — |
| services/orders/orderAnalyticsService.js | 161 | getDashboardOverviewResponse | InventoryLog.aggregate | shop expression | — |
| services/orders/orderAnalyticsService.js | 173 | getDashboardOverviewResponse | chain.populate | parent / document | — |
| services/orders/orderAnalyticsService.js | 173 | getDashboardOverviewResponse | InventoryLog.find | shop expression | — |
| services/orders/orderAnalyticsService.js | 178 | getDashboardOverviewResponse | InventoryLog.aggregate | shop expression | — |
| services/orders/orderEmailService.js | 82 | notifyCustomerOrderStatus | Shop.findById | shop expression | — |
| services/orders/orderEmailService.js | 117 | processOrderReceiptJob | Order.findOne | shop expression | — |
| services/orders/orderEmailService.js | 120 | processOrderReceiptJob | User.findOne | shop expression | — |
| services/orders/orderPricingService.js | 90 | incrementPromotionUsage | Promotion.updateOne | shop expression | — |
| services/orders/orderQueryService.js | 13 | getCustomerOrders | Order.find | shop expression | — |
| services/orders/orderQueryService.js | 20 | getCustomerOrderById | Order.findOne | shop expression | — |
| services/orders/orderQueryService.js | 41 | findMatchingCustomerIds | User.find | shop expression | — |
| services/orders/orderQueryService.js | 107 | getShopOrdersPage | chain.populate | parent / document | — |
| services/orders/orderQueryService.js | 107 | getShopOrdersPage | Order.find | via query | — |
| services/orders/orderQueryService.js | 141 | getShopOrdersPage | Order.countDocuments | via query | — |
| services/orders/salesReportService.js | 21 | getSalesReport | Order.countDocuments | shop expression | — |
| services/orders/salesReportService.js | 23 | getSalesReport | ReturnRequest.countDocuments | shop expression | — |
| services/orders/salesReportService.js | 51 | getSalesReport | Order.find | shop expression | — |
| services/orders/salesReportService.js | 54 | getSalesReport | FinancialFact.find | shop expression | — |
| services/orders/salesReportService.js | 81 | getSalesReport | ReturnRequest.find | shop expression | — |
| services/orders/salesReportService.js | 84 | getSalesReport | Order.findOne | shop expression | — |
| services/orders/salesReportService.js | 85 | getSalesReport | FinancialFact.findOne | shop expression | — |
| services/orders/salesReportService.js | 88 | getSalesReport | FinancialFact.find | shop expression | — |
| services/orders/salesReportService.js | 94 | getSalesReport | FinancialFact.find | shop expression | — |
| services/orders/salesReportService.js | 109 | getSalesReport | Order.distinct | shop expression | — |
| services/orders/salesReportService.js | 112 | getSalesReport | FinancialFact.distinct | shop expression | — |
| services/orders/shippingRateService.js | 53 | getOrderShippingRate | Shop.findById | shop expression | — |
| services/otpService.js | 92 | createOtp | OTP.findOneAndUpdate | via eligible | yes |
| services/otpService.js | 123 | createOtp | OTP.findOne | indirect / global | — |
| services/otpService.js | 147 | markOtpDeliveryFailed | OTP.updateOne | indirect / global | — |
| services/otpService.js | 176 | verifyOtp | OTP.findOne | indirect / global | — |
| services/otpService.js | 193 | verifyOtp | OTP.updateOne | indirect / global | yes |
| services/otpService.js | 225 | verifyOtp | OTP.findOneAndUpdate | indirect / global | yes |
| services/otpService.js | 248 | consumeVerifiedOtpProof | OTP.findOne | indirect / global | — |
| services/otpService.js | 268 | consumeVerifiedOtpProof | OTP.updateOne | indirect / global | yes |
| services/passwordResetService.js | 100 | findShopByTenantIdentifier | Shop.findOne | shop lookup | — |
| services/passwordResetService.js | 115 | findOrCreateAccountFromLegacy | User.find | via query | — |
| services/passwordResetService.js | 137 | createMembershipFromLegacyIfSafe | User.find | shop expression | — |
| services/passwordResetService.js | 158 | createMembershipFromLegacyIfSafe | ShopMembership.findOne | shop expression | — |
| services/passwordResetService.js | 194 | resolveResetTargetWithReason | Account.findOne | indirect / global | — |
| services/passwordResetService.js | 240 | resolveResetTargetWithReason | chain.populate | shop expression | — |
| services/passwordResetService.js | 240 | resolveResetTargetWithReason | ShopMembership.findOne(membershipQuery).populate | parent / document | — |
| services/passwordResetService.js | 240 | resolveResetTargetWithReason | ShopMembership.findOne | via membershipQuery | — |
| services/passwordResetService.js | 253 | resolveResetTargetWithReason | chain.populate | shop expression | — |
| services/passwordResetService.js | 253 | resolveResetTargetWithReason | ShopMembership.findOne(membershipQuery).populate | parent / document | — |
| services/passwordResetService.js | 253 | resolveResetTargetWithReason | ShopMembership.findOne | via membershipQuery | — |
| services/passwordResetService.js | 310 | getResetRecord | PasswordReset.findOne | indirect / global | — |
| services/passwordResetService.js | 312 | getResetRecord | PasswordReset.create | shop expression | — |
| services/passwordResetService.js | 372 | requestPasswordReset | record.save | parent / document | — |
| services/passwordResetService.js | 404 | requestPasswordReset | record.save | parent / document | — |
| services/passwordResetService.js | 456 | verifyResetOtp | PasswordReset.findOne | indirect / global | — |
| services/passwordResetService.js | 466 | verifyResetOtp | record.save | parent / document | — |
| services/passwordResetService.js | 481 | verifyResetOtp | record.save | parent / document | — |
| services/passwordResetService.js | 495 | verifyResetOtp | record.save | parent / document | — |
| services/passwordResetService.js | 541 | resetPassword | PasswordReset.findOne | indirect / global | — |
| services/passwordResetService.js | 564 | resetPassword | Account.updateOne | indirect / global | — |
| services/passwordResetService.js | 565 | resetPassword | User.updateMany | account expression | — |
| services/passwordResetService.js | 571 | resetPassword | record.save | parent / document | — |
| services/pathaoSyncJobService.js | 39 | processPathaoSyncJob | Order.findOne | shop expression | — |
| services/pathaoSyncJobService.js | 48 | processPathaoSyncJob | Shop.findById | shop expression | — |
| services/pathaoSyncJobService.js | 63 | processPathaoSyncJob | order.save | parent / document | — |
| services/pathaoSyncJobService.js | 95 | processPathaoSyncJob | order.save | parent / document | — |
| services/pathaoSyncJobService.js | 107 | processPathaoSyncJob | order.save | parent / document | — |
| services/platformAuditLogService.js | 29 | logPlatformAudit | PlatformAuditLog.create | shop expression | — |
| services/platformAuditOutboxService.js | 75 | createAuditIntent | PlatformAuditOutbox.create | indirect / global | yes |
| services/platformAuditOutboxService.js | 87 | materializeAuditIntent | PlatformAuditOutbox.findById | ID lookup | — |
| services/platformAuditOutboxService.js | 90 | materializeAuditIntent | PlatformAuditLog.findOneAndUpdate | indirect / global | — |
| services/platformAuditOutboxService.js | 105 | materializeAuditIntent | PlatformAuditOutbox.updateOne | indirect / global | — |
| services/platformAuditOutboxService.js | 120 | runCriticalGovernanceAction | mongoose.startSession | transaction | yes |
| services/platformAuditOutboxService.js | 124 | runCriticalGovernanceAction | session.withTransaction | transaction | yes |
| services/platformAuditOutboxService.js | 144 | claimNextAuditIntent | PlatformAuditOutbox.findOneAndUpdate | indirect / global | — |
| services/platformAuditOutboxService.js | 171 | processNextAuditIntent | PlatformAuditOutbox.updateOne | indirect / global | — |
| services/platformNotificationService.js | 18 | createPlatformNotification | PlatformNotification.create | shop expression | — |
| services/products/productDraftPhotos.js | 26 | replayDraftPhoto | Photo.findOne | indirect / global | — |
| services/products/productDraftPhotos.js | 42 | stageDraftPhoto | photo.save | parent / document | — |
| services/products/productDraftPhotos.js | 47 | stageDraftPhoto | photo.save | parent / document | — |
| services/products/productDraftPhotos.js | 66 | takeDraftPhotos | Photo.deleteMany | via query | yes |
| services/products/productDraftPhotos.js | 79 | cleanupDraftPhotos | Photo.findOneAndUpdate | indirect / global | — |
| services/products/productDraftPhotos.js | 83 | cleanupDraftPhotos | Photo.deleteOne | indirect / global | — |
| services/products/productQueryService.js | 21 | getUniqueSlug | Product.findOne | shop expression | — |
| services/products/productQueryService.js | 53 | getCachedCategories | Product.distinct | indirect / global | — |
| services/products/productSubmissionService.js | 9 | ensureSubmissionIndex | ProductSubmission.collection.createIndex | shop expression | — |
| services/products/productSubmissionService.js | 35 | exports.getProductSubmission | ProductSubmission.findOne | via query | — |
| services/products/productSubmissionService.js | 40 | exports.getProductSubmission | ProductSubmission.findOne | via query | — |
| services/products/productSubmissionService.js | 46 | retireExpiredSubmission | ProductSubmission.findOneAndUpdate | indirect / global | — |
| services/products/productSubmissionService.js | 52 | rejectSubmission | ProductSubmission.updateOne | indirect / global | — |
| services/products/productSubmissionService.js | 74 | exports.claimProductSubmission | ProductSubmission.findOne | via query | — |
| services/products/productSubmissionService.js | 78 | exports.claimProductSubmission | ProductSubmission.create | indirect / global | — |
| services/products/productSubmissionService.js | 81 | exports.claimProductSubmission | ProductSubmission.findOne | via query | — |
| services/products/productSubmissionService.js | 86 | exports.claimProductSubmission | Product.findOne | shop expression | — |
| services/products/productSubmissionService.js | 91 | exports.claimProductSubmission | ProductSubmission.findOneAndUpdate | indirect / global | — |
| services/products/productSubmissionService.js | 119 | exports.completeProductSubmission | ProductSubmission.updateOne | indirect / global | yes |
| services/products/productSubmissionService.js | 129 | exports.prepareSubmissionUpload | ProductSubmission.updateOne | indirect / global | — |
| services/products/productSubmissionService.js | 137 | exports.confirmSubmissionUpload | ProductSubmission.updateOne | via match | — |
| services/products/productSubmissionService.js | 145 | exports.cleanupProductSubmissionAssets | ProductSubmission.find | indirect / global | — |
| services/products/productSubmissionService.js | 157 | exports.cleanupProductSubmissionAssets | ProductSubmission.updateOne | indirect / global | — |
| services/products/scheduledProductService.js | 57 | enqueueScheduledProductPublication | require('../../models/Job').findOne | indirect / global | — |
| services/products/scheduledProductService.js | 83 | canPublishForShop | Shop.findById | shop expression | — |
| services/products/scheduledProductService.js | 97 | publishScheduledProduct | Product.updateOne | shop expression | — |
| services/products/scheduledProductService.js | 123 | publishScheduledProduct | Product.findOneAndUpdate | shop expression | — |
| services/products/scheduledProductService.js | 179 | processOverdueScheduledProducts | Product.find | indirect / global | — |
| services/products/storefrontPreviewDataService.js | 10 | getStorefrontPreviewCards | Product.aggregate | shop expression | — |
| services/promotionService.js | 101 | countPreviousCustomerUses | User.findOne | shop expression | — |
| services/promotionService.js | 116 | countPreviousCustomerUses | Order.countDocuments | shop expression | — |
| services/promotionService.js | 164 | exports.evaluatePromotion | Promotion.findOne | shop expression | — |
| services/registrationNotificationService.js | 181 | enqueueRegistrationNotifications | Shop.findById | shop expression | — |
| services/registrationNotificationService.js | 182 | enqueueRegistrationNotifications | Account.findById | account expression | — |
| services/registrationNotificationService.js | 203 | enqueueRegistrationNotifications | RegistrationWelcomeDelivery.create | shop expression | yes |
| services/registrationNotificationService.js | 233 | loadRegistrationContext | Shop.findById | shop expression | — |
| services/registrationNotificationService.js | 234 | loadRegistrationContext | Account.findById | account expression | — |
| services/registrationNotificationService.js | 235 | loadRegistrationContext | ShopMembership.findOne | shop expression | — |
| services/registrationNotificationService.js | 275 | processVendorWelcomeDelivery | RegistrationWelcomeDelivery.findOne | via scope | — |
| services/registrationNotificationService.js | 278 | processVendorWelcomeDelivery | Shop.findById | shop expression | — |
| services/registrationNotificationService.js | 279 | processVendorWelcomeDelivery | ShopMembership.findOne | shop expression | — |
| services/registrationNotificationService.js | 282 | processVendorWelcomeDelivery | RegistrationWelcomeDelivery.updateOne | via scope | — |
| services/registrationNotificationService.js | 287 | processVendorWelcomeDelivery | RegistrationWelcomeDelivery.updateOne | via scope | — |
| services/registrationNotificationService.js | 292 | processVendorWelcomeDelivery | RegistrationWelcomeDelivery.updateOne | via scope | — |
| services/registrationNotificationService.js | 298 | processVendorWelcomeDelivery | RegistrationWelcomeDelivery.updateOne | indirect / global | — |
| services/registrationNotificationService.js | 304 | processVendorWelcomeDelivery | RegistrationWelcomeDelivery.updateOne | indirect / global | — |
| services/registrationNotificationService.js | 309 | processVendorWelcomeDelivery | RegistrationWelcomeDelivery.findOneAndUpdate | indirect / global | — |
| services/registrationNotificationService.js | 345 | processVendorWelcomeDelivery | RegistrationWelcomeDelivery.updateOne | via updateScope | — |
| services/registrationNotificationService.js | 359 | processVendorWelcomeDelivery | RegistrationWelcomeDelivery.updateOne | via updateScope | — |
| services/registrationOtpService.js | 79 | consumeRegistrationOtp | OTP.findOne | indirect / global | — |
| services/registrationOtpService.js | 97 | consumeRegistrationOtp | record.save | parent / document | yes |
| services/registrationOtpService.js | 103 | consumeRegistrationOtp | record.save | parent / document | yes |
| services/returns/returnSettlementService.js | 10 | loadOrder | Order.findOne | shop expression | — |
| services/returns/returnSettlementService.js | 35 | receiveReturnInventory | ReturnRequest.find | shop expression | — |
| services/returns/returnSettlementService.js | 47 | receiveReturnInventory | Product.findOne | shop expression | — |
| services/returns/returnSettlementService.js | 53 | receiveReturnInventory | product.save | parent / document | yes |
| services/returns/returnSettlementService.js | 58 | receiveReturnInventory | InventoryLog.insertMany | via logs | yes |
| services/returns/returnSettlementService.js | 64 | receiveReturnInventory | order.save | parent / document | yes |
| services/returns/returnSettlementService.js | 71 | settleReturnRefund | ReturnRequest.find | shop expression | — |
| services/returns/returnSettlementService.js | 95 | settleReturnRefund | order.save | parent / document | yes |
| services/reviews/reviewService.js | 6 | createEligibleReview | Review.create | indirect / global | — |
| services/reviews/reviewService.js | 16 | listEligibleReviews | Review.find | shop expression | — |
| services/reviews/reviewService.js | 28 | setReviewVisibility | Review.findOneAndUpdate | shop expression | — |
| services/reviews/reviewService.js | 38 | softDeleteReview | Review.findOneAndUpdate | shop expression | — |
| services/sales/scheduledSaleService.js | 126 | assertProductsBelongToShop | Product.countDocuments | shop expression | — |
| services/sales/scheduledSaleService.js | 138 | assertCollectionsBelongToShop | Collection.countDocuments | shop expression | — |
| services/sales/scheduledSaleService.js | 155 | listScheduledSales | ScheduledSale.find | via query | — |
| services/sales/scheduledSaleService.js | 156 | listScheduledSales | ScheduledSale.countDocuments | via query | — |
| services/sales/scheduledSaleService.js | 164 | listScheduledSales | Collection.find | shop expression | — |
| services/sales/scheduledSaleService.js | 201 | listSaleCollections | Collection.find | via query | — |
| services/sales/scheduledSaleService.js | 212 | createScheduledSale | ScheduledSale.create | shop expression | — |
| services/sales/scheduledSaleService.js | 223 | updateScheduledSale | ScheduledSale.findOne | shop expression | — |
| services/sales/scheduledSaleService.js | 236 | updateScheduledSale | sale.save | parent / document | — |
| services/sales/scheduledSaleService.js | 242 | cancelScheduledSale | ScheduledSale.findOneAndUpdate | shop expression | — |
| services/sales/scheduledSaleService.js | 265 | getActiveScheduledSales | ScheduledSale.find | via query | — |
| services/sales/scheduledSaleService.js | 274 | getCollectionMembershipForProducts | Collection.find | shop expression | — |
| services/sales/scheduledSaleService.js | 441 | getActiveSalePopups | ScheduledSale.find | shop expression | — |
| services/sales/scheduledSaleService.js | 529 | processScheduledSaleStates | ScheduledSale.findOneAndUpdate | indirect / global | — |
| services/sales/scheduledSaleService.js | 567 | processScheduledSaleStates | ScheduledSale.updateOne | indirect / global | — |
| services/sales/scheduledSaleService.js | 580 | processScheduledSaleStates | ScheduledSale.updateOne | indirect / global | — |
| services/search/storeSearchService.js | 90 | searchPublicStores | Shop.find | shop lookup | — |
| services/seo/slugRedirectService.js | 21 | assertHistoricalSlugAvailable | SlugRedirect.findOne | shop expression | — |
| services/seo/slugRedirectService.js | 40 | recordSlugRedirect | SlugRedirect.findOneAndUpdate | shop expression | yes |
| services/seo/slugRedirectService.js | 45 | recordSlugRedirect | SlugRedirect.find | shop expression | — |
| services/seo/slugRedirectService.js | 52 | recordSlugRedirect | SlugRedirect.deleteMany | indirect / global | — |
| services/seo/slugRedirectService.js | 58 | resolveSlugRedirect | SlugRedirect.findOne | shop expression | — |
| services/shopEventNotificationService.js | 152 | processShopEventJob | Order.findOne | shop expression | — |
| services/shopEventNotificationService.js | 161 | processShopEventJob | User.findOne | shop expression | — |
| services/shopEventNotificationService.js | 170 | processShopEventJob | User.findOne | shop expression | — |
| services/shops/featureAccessService.js | 135 | getShopFeatureStatuses | Shop.findById | shop lookup | — |
| services/shops/featureAccessService.js | 165 | getShopFeatureFlags | Shop.findById | shop lookup | — |
| services/shops/storeBrandingService.js | 153 | getOwnedBrandingAssets | StoreBuilderAsset.find | shop expression | — |
| services/shops/storeBrandingService.js | 174 | resolveCtaUrl | Product.findOne | shop expression | — |
| services/shops/storeBrandingService.js | 183 | resolveCtaUrl | Collection.findOne | shop expression | — |
| services/shops/storeBrandingService.js | 192 | resolveCtaUrl | Product.findOne | shop expression | — |
| services/shops/storeBrandingService.js | 390 | createActiveBrandingAsset | StoreBuilderAsset.create | shop expression | — |
| services/shops/storeBrandingService.js | 419 | retireAssetIfUnreferenced | StoreBuilderAsset.findById | ID lookup | — |
| services/shops/storeBrandingService.js | 438 | retireAssetIfUnreferenced | StoreBuilderAsset.updateOne | indirect / global | — |
| services/staff/staffCapacityService.js | 36 | getStaffCapacity | Shop.findById | shop expression | — |
| services/staff/staffCapacityService.js | 49 | getStaffCapacity | User.countDocuments | shop expression | — |
| services/storeBuilder/storeBuilderAssetService.js | 36 | registerTemporaryAsset | StoreBuilderAsset.create | indirect / global | — |
| services/storeBuilder/storeBuilderAssetService.js | 56 | assertThemeAssetOwnership | StoreBuilderAsset.findOne | shop expression | — |
| services/storeBuilder/storeBuilderAssetService.js | 77 | assertThemeAssetOwnership | StoreBuilderAsset.find | indirect / global | — |
| services/storeBuilder/storeBuilderAssetService.js | 91 | restoreAssetStates | StoreBuilderAsset.bulkWrite | shop expression | — |
| services/storeBuilder/storeBuilderAssetService.js | 114 | promotePublishedAssets | StoreBuilderAsset.find | shop expression | — |
| services/storeBuilder/storeBuilderAssetService.js | 122 | promotePublishedAssets | StoreBuilderAsset.updateMany | shop expression | — |
| services/storeBuilder/storeBuilderAssetService.js | 128 | promotePublishedAssets | StoreBuilderAsset.updateMany | shop expression | — |
| services/storeBuilder/storeBuilderAssetService.js | 150 | attachAssetsToDraft | StoreBuilderAsset.find | shop expression | — |
| services/storeBuilder/storeBuilderAssetService.js | 153 | attachAssetsToDraft | StoreBuilderAsset.updateMany | indirect / global | — |
| services/storeBuilder/storeBuilderAssetService.js | 154 | attachAssetsToDraft | StoreBuilderDraft.updateOne | shop expression | — |
| services/storeBuilder/storeBuilderAssetService.js | 164 | destroyAsset | StoreBuilderAsset.updateOne | indirect / global | — |
| services/storeBuilder/storeBuilderAssetService.js | 170 | deleteTemporaryAsset | StoreBuilderAsset.findOne | shop expression | — |
| services/storeBuilder/storeBuilderAssetService.js | 183 | deleteTemporaryAsset | StoreBuilderDraft.updateOne | shop expression | — |
| services/storeBuilder/storeBuilderAssetService.js | 193 | cleanupExpiredStoreBuilderAssets | StoreBuilderAsset.find | indirect / global | — |
| services/storeBuilder/storeBuilderAssetService.js | 210 | cleanupExpiredStoreBuilderAssets | StoreBuilderAsset.updateOne | indirect / global | — |
| services/storeBuilder/storeBuilderAssetService.js | 240 | cleanupExpiredStoreBuilderAssets | StoreBuilderAsset.updateOne | indirect / global | — |
| services/storeBuilder/storeBuilderAssetService.js | 249 | cleanupExpiredStoreBuilderAssets | StoreBuilderAsset.updateOne | indirect / global | — |
| services/storeBuilder/storeBuilderSeoService.js | 83 | getSocialAsset | StoreBuilderAsset.findOne | shop expression | — |
| services/storeBuilder/storeBuilderSeoService.js | 140 | saveStoreBuilderSeoDraft | Shop.findById | shop expression | — |
| services/storeBuilder/storeBuilderSeoService.js | 141 | saveStoreBuilderSeoDraft | StoreBuilderDraft.findOne | shop expression | — |
| services/storeBuilder/storeBuilderSeoService.js | 162 | saveStoreBuilderSeoDraft | StoreBuilderDraft.findOneAndUpdate | shop expression | — |
| services/storeBuilder/storeBuilderSeoService.js | 202 | deleteStoreBuilderSeoDraft | Shop.findById | shop expression | — |
| services/storeBuilder/storeBuilderSeoService.js | 203 | deleteStoreBuilderSeoDraft | StoreBuilderDraft.findOne | shop expression | — |
| services/storeBuilder/storeBuilderSeoService.js | 212 | deleteStoreBuilderSeoDraft | StoreBuilderDraft.deleteOne | shop expression | — |
| services/storeBuilder/storeBuilderSeoService.js | 221 | deleteStoreBuilderSeoDraft | StoreBuilderDraft.updateOne | shop expression | — |
| services/storeBuilder/storeBuilderSeoService.js | 232 | publishStoreBuilderSeo | Shop.findById | shop expression | — |
| services/storeBuilder/storeBuilderService.js | 67 | normalizeShopAliases | Shop.findOne | shop lookup | — |
| services/storeBuilder/storeBuilderService.js | 138 | getSeoStatistics | Product.aggregate | indirect / global | — |
| services/storeBuilder/storeBuilderService.js | 151 | getSeoStatistics | Collection.aggregate | shop expression | — |
| services/storeBuilder/storeBuilderService.js | 174 | getStoreBuilderBootstrap | Shop.findById | shop expression | — |
| services/storeBuilder/storeBuilderService.js | 183 | getStoreBuilderBootstrap | StoreBuilderDraft.findOne | shop expression | — |
| services/storeBuilder/storeBuilderService.js | 188 | getStoreBuilderBootstrap | Product.find | via productBaseQuery | — |
| services/storeBuilder/storeBuilderService.js | 192 | getStoreBuilderBootstrap | Product.find | indirect / global | — |
| services/storeBuilder/storeBuilderService.js | 195 | getStoreBuilderBootstrap | Product.distinct | indirect / global | — |
| services/storeBuilder/storeBuilderService.js | 196 | getStoreBuilderBootstrap | Category.find | shop expression | — |
| services/storeBuilder/storeBuilderService.js | 197 | getStoreBuilderBootstrap | Product.aggregate | indirect / global | — |
| services/storeBuilder/storeBuilderService.js | 201 | getStoreBuilderBootstrap | Collection.find | shop expression | — |
| services/storeBuilder/storeBuilderService.js | 202 | getStoreBuilderBootstrap | Review.find | shop expression | — |
| services/storeBuilder/storeBuilderService.js | 204 | getStoreBuilderBootstrap | Review.find | shop expression | — |
| services/storeBuilder/storeBuilderService.js | 207 | getStoreBuilderBootstrap | StoreBuilderRevision.find | shop expression | — |
| services/storeBuilder/storeBuilderService.js | 223 | getStoreBuilderBootstrap | Product.find | shop expression | — |
| services/storeBuilder/storeBuilderService.js | 262 | saveStoreBuilderDraft | Shop.findById | shop expression | — |
| services/storeBuilder/storeBuilderService.js | 279 | saveStoreBuilderDraft | StoreBuilderDraft.findOneAndUpdate | via draftFilter | — |
| services/storeBuilder/storeBuilderService.js | 300 | saveStoreBuilderDraft | Shop.findById | shop expression | — |
| services/storeBuilder/storeBuilderService.js | 302 | saveStoreBuilderDraft | StoreBuilderDraft.deleteOne | shop expression | — |
| services/storeBuilder/storeBuilderService.js | 315 | createRevisionRecord | StoreBuilderRevision.create | shop expression | yes |
| services/storeBuilder/storeBuilderService.js | 351 | publishStoreBuilder | Shop.findById | shop expression | — |
| services/storeBuilder/storeBuilderService.js | 398 | execute | Shop.findOneAndUpdate | shop expression | — |
| services/storeBuilder/storeBuilderService.js | 406 | execute | Shop.findById | shop expression | — |
| services/storeBuilder/storeBuilderService.js | 443 | execute | Shop.findOneAndUpdate | shop expression | — |
| services/storeBuilder/storeBuilderService.js | 460 | execute | StoreBuilderRevision.deleteOne | shop expression | — |
| services/storeBuilder/storeBuilderService.js | 476 | execute | Shop.findOneAndUpdate | shop expression | — |
| services/storeBuilder/storeBuilderService.js | 493 | execute | StoreBuilderRevision.deleteOne | shop expression | — |
| services/storeBuilder/storeBuilderService.js | 500 | execute | StoreBuilderDraft.updateOne | shop expression | — |
| services/storeBuilder/storeBuilderService.js | 511 | execute | StoreBuilderDraft.deleteOne | shop expression | — |
| services/storeBuilder/storeBuilderService.js | 533 | publishStoreBuilder | mongoose.startSession | transaction | yes |
| services/storeBuilder/storeBuilderService.js | 535 | publishStoreBuilder | session.withTransaction | transaction | yes |
| services/storeBuilder/storeBuilderService.js | 546 | publishStoreBuilder | StoreBuilderRevision.find | shop expression | — |
| services/storeBuilder/storeBuilderService.js | 552 | publishStoreBuilder | StoreBuilderRevision.deleteMany | indirect / global | — |
| services/storeBuilder/storeBuilderService.js | 574 | restoreStoreBuilderRevision | StoreBuilderRevision.findOne | shop expression | — |
| services/storeBuilder/storeBuilderService.js | 581 | restoreStoreBuilderRevision | Shop.findById | shop expression | — |
| services/superAdmin/registrationIdentity.js | 20 | createSuperAdminIdentity | Account.create | indirect / global | yes |
| services/superAdmin/registrationIdentity.js | 21 | createSuperAdminIdentity | User.create | account expression | yes |
| services/support/supportAssignmentService.js | 17 | countActiveTicketsForStaff | SupportTicket.countDocuments | indirect / global | — |
| services/support/supportAssignmentService.js | 38 | getCandidateProfiles | chain.populate | actor expression | — |
| services/support/supportAssignmentService.js | 38 | getCandidateProfiles | SupportStaffProfile.find | indirect / global | — |
| services/support/supportAssignmentService.js | 97 | assignTicketToStaff | chain.populate | actor expression | — |
| services/support/supportAssignmentService.js | 97 | assignTicketToStaff | SupportStaffProfile.findOne | actor expression | — |
| services/support/supportAssignmentService.js | 121 | assignTicketToStaff | ticket.save | parent / document | — |
| services/support/supportAssignmentService.js | 124 | assignTicketToStaff | profile.save | parent / document | — |
| services/support/supportAssignmentService.js | 126 | assignTicketToStaff | SupportAssignmentHistory.create | indirect / global | — |
| services/support/supportAssignmentService.js | 150 | autoAssignTicket | ticket.save | parent / document | — |
| services/support/supportAssignmentService.js | 167 | assignNextFromQueue | SupportTicket.find | indirect / global | — |
| services/support/supportNotificationService.js | 81 | processSupportJob | SupportTicket.findOne | shop expression | — |
| services/support/supportNotificationService.js | 109 | processSupportJob | User.findById | actor expression | — |
| services/support/supportUtils.js | 88 | generateTicketNumber | SupportSequence.findOneAndUpdate | indirect / global | — |
| services/themeSectionService.js | 118 | ensureThemeSectionArchitecture | Banner.find | shop expression | — |
| services/themeSectionService.js | 149 | ensureThemeSectionArchitecture | mongoose.model('Shop').updateOne | shop expression | — |
| services/vendorNotificationEmailService.js | 8 | getVendorAdminEmails | User.find | shop expression | — |
| services/vendorVerificationPrivacyService.js | 98 | ensurePrivateDocument | verification.save | parent / document | — |
| services/vendorVerificationService.js | 62 | getShopDocument | Shop.findById | shop expression | — |
| services/vendorVerificationService.js | 69 | getExistingVerification | VendorVerification.findOne | shop expression | — |
| services/vendorVerificationService.js | 72 | getExistingVerification | VendorVerification.create | shop expression | — |
| services/vendorVerificationService.js | 80 | getExistingVerification | VendorVerification.findOne | shop expression | — |
| services/vendorVerificationService.js | 86 | getExistingVerification | verification.save | parent / document | — |
| services/vendorVerificationService.js | 136 | syncShopVerification | shop.save | parent / document | — |
| services/vendorVerificationService.js | 183 | ensureShopVerificationStatus | verification.save | parent / document | — |
| services/vendorVerificationService.js | 186 | ensureShopVerificationStatus | shop.save | parent / document | — |
| services/vendorVerificationService.js | 239 | approveVerification | Shop.findById | shop expression | — |
| services/vendorVerificationService.js | 274 | approveVerification | verification.save | parent / document | yes |
| services/vendorVerificationService.js | 275 | approveVerification | shop.save | parent / document | yes |
| services/vendorVerificationService.js | 314 | rejectVerification | Shop.findById | shop expression | — |
| services/vendorVerificationService.js | 346 | rejectVerification | verification.save | parent / document | yes |
| services/vendorVerificationService.js | 347 | rejectVerification | shop.save | parent / document | yes |
| services/verification/publicTrustedBadgeService.js | 12 | getPublicTrustedBadge | Subscription.findOne | shop expression | — |
| services/verification/vendorVerificationStatusService.js | 78 | syncShopVendorVerifiedFlag | VendorVerification.findOne | shop expression | — |
| services/verification/vendorVerificationStatusService.js | 89 | syncShopVendorVerifiedFlag | shop.save | parent / document | yes |
| services/workers/distributedLeaseService.js | 12 | acquireLease | WorkerLease.updateOne | indirect / global | — |
| services/workers/distributedLeaseService.js | 28 | acquireLease | WorkerLease.findOneAndUpdate | indirect / global | — |
| services/workers/distributedLeaseService.js | 58 | releaseLease | WorkerLease.updateOne | indirect / global | — |
| services/workers/jobEntitlementService.js | 14 | suppressJob | Job.updateOne | indirect / global | — |
| services/workers/jobEntitlementService.js | 41 | assertJobEntitlementStillValid | Job.findById | ID lookup | — |

