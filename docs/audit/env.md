# Environment reference inventory

Names only. Direct references in non-test source. Dynamic reads and platform-injected settings require separate deployment checks. Template comparison applies to the backend.

| Variable | Backend example | Locations |
|---|---|---|
| ADMIN_APP_URL | yes | ecommerce-backend/backend/scripts/check-notification-config.js:39, ecommerce-backend/backend/services/inventoryLowStockAlertService.js:304, ecommerce-backend/backend/services/registrationNotificationService.js:36, ecommerce-backend/backend/services/support/supportNotificationService.js:12, ecommerce-backend/backend/services/support/supportUtils.js:98 |
| ADMIN_EMAIL_PASS | yes | ecommerce-backend/backend/services/customerEmailCampaignService.js:81, ecommerce-backend/backend/services/mail/transporters/adminTransporter.js:11, ecommerce-backend/backend/services/mail/transporters/confirmationTransporter.js:11 |
| ADMIN_EMAIL_USER | yes | ecommerce-backend/backend/scripts/check-notification-config.js:12, ecommerce-backend/backend/services/billing/billingNotificationService.js:46, ecommerce-backend/backend/services/customerEmailCampaignService.js:81, ecommerce-backend/backend/services/inventoryLowStockAlertService.js:334, ecommerce-backend/backend/services/mail/mailService.js:8, ecommerce-backend/backend/services/mail/mailService.js:12, ecommerce-backend/backend/services/mail/mailService.js:16, ecommerce-backend/backend/services/mail/mailService.js:19, ecommerce-backend/backend/services/mail/transporters/adminTransporter.js:10, ecommerce-backend/backend/services/mail/transporters/confirmationTransporter.js:10, ecommerce-backend/backend/services/superAdminEmailService.js:6 |
| ADMIN_SMTP_HOST | — | ecommerce-backend/backend/services/mail/transporters/adminTransporter.js:6 |
| ADMIN_SMTP_PORT | — | ecommerce-backend/backend/services/mail/transporters/adminTransporter.js:3 |
| ADMIN_URL | — | ecommerce-backend/backend/services/inventoryLowStockAlertService.js:304, ecommerce-backend/backend/services/registrationNotificationService.js:36, ecommerce-backend/backend/services/support/supportNotificationService.js:12, ecommerce-backend/backend/services/support/supportUtils.js:98 |
| AI_MIGRATION_MONGO_URI | — | ecommerce-backend/backend/scripts/migrate-ai-accounting.js:31, ecommerce-backend/backend/scripts/migrate-ai-accounting.js:32, ecommerce-backend/backend/scripts/migrate-ai-content-indexes.js:10, ecommerce-backend/backend/scripts/migrate-ai-content-indexes.js:11 |
| API_URL | — | ecommerce-storefront/src/api/api.js:19, ecommerce-storefront/src/app/api/[...path]/route.js:22, ecommerce-storefront/src/app/page.jsx:121, ecommerce-storefront/src/lib/storefrontServer.js:4 |
| APP_DOMAIN | — | ecommerce-backend/backend/services/customerEmailCampaignService.js:36 |
| ATELIER_EDITORIAL_ROLLOUT | — | ecommerce-backend/backend/services/storeBuilder/themeAvailabilityService.js:21 |
| BILLING_BANK_INSTRUCTIONS | yes | ecommerce-backend/backend/controllers/billingController.js:290 |
| BILLING_BKASH_INSTRUCTIONS | yes | ecommerce-backend/backend/controllers/billingController.js:290 |
| BILLING_LIFECYCLE_BATCH_SIZE | — | ecommerce-backend/backend/services/billing/billingLifecycleService.js:18 |
| BILLING_LIFECYCLE_INTERVAL_MS | — | ecommerce-backend/backend/workers/index.js:63 |
| BILLING_LIFECYCLE_LOCK_TIMEOUT_MS | — | ecommerce-backend/backend/services/billing/billingLifecycleService.js:22 |
| BILLING_NAGAD_INSTRUCTIONS | yes | ecommerce-backend/backend/controllers/billingController.js:290 |
| BILLING_SUPPORT_CONTACT | yes | ecommerce-backend/backend/controllers/billingController.js:290 |
| CLIENT_URL | — | ecommerce-backend/backend/services/registrationNotificationService.js:36, ecommerce-backend/backend/services/support/supportNotificationService.js:12, ecommerce-backend/backend/services/support/supportUtils.js:98 |
| CLOUDINARY_API_KEY | yes | ecommerce-backend/backend/config/cloudinary.js:8 |
| CLOUDINARY_API_SECRET | yes | ecommerce-backend/backend/config/cloudinary.js:9 |
| CLOUDINARY_CLOUD_NAME | yes | ecommerce-backend/backend/config/cloudinary.js:7 |
| CORS_ORIGINS | — | ecommerce-backend/backend/app.js:52 |
| COURIER_SECRET | yes | ecommerce-backend/backend/utils/secretCrypto.js:6 |
| CSRF_SECRET | — | ecommerce-backend/backend/middlewares/csrf.js:8, ecommerce-backend/backend/utils/secretCrypto.js:6 |
| CUSTOM_DOMAIN_DNS_TARGET | — | ecommerce-backend/backend/services/domain/dnsVerificationService.js:9 |
| EMAIL_PASS | yes | ecommerce-backend/backend/services/mail/transporters/confirmationTransporter.js:11 |
| EMAIL_PROVIDER | yes | ecommerce-backend/backend/scripts/check-notification-config.js:6, ecommerce-backend/backend/services/mail/providers/resendProvider.js:6 |
| EMAIL_SMTP_HOST | yes | ecommerce-backend/backend/services/mail/transporters/confirmationTransporter.js:6 |
| EMAIL_SMTP_PORT | yes | ecommerce-backend/backend/services/mail/transporters/confirmationTransporter.js:3 |
| EMAIL_USER | yes | ecommerce-backend/backend/scripts/check-notification-config.js:12, ecommerce-backend/backend/services/billing/billingNotificationService.js:46, ecommerce-backend/backend/services/mail/mailService.js:8, ecommerce-backend/backend/services/mail/mailService.js:12, ecommerce-backend/backend/services/mail/mailService.js:16, ecommerce-backend/backend/services/mail/transporters/confirmationTransporter.js:10, ecommerce-backend/backend/services/superAdminEmailService.js:7 |
| GIT_COMMIT_SHA | — | ecommerce-backend/backend/app.js:48 |
| JOB_STALE_LOCK_MS | — | ecommerce-backend/backend/controllers/superAdminOperationsController.js:227 |
| JWT_SECRET | — | ecommerce-backend/backend/controllers/authController.js:81, ecommerce-backend/backend/middlewares/auth.js:21, ecommerce-backend/backend/middlewares/auth.js:140, ecommerce-backend/backend/middlewares/auth.js:166, ecommerce-backend/backend/middlewares/csrf.js:8, ecommerce-backend/backend/scripts/check-notification-config.js:48, ecommerce-backend/backend/services/marketing/marketingPreferenceService.js:8, ecommerce-backend/backend/services/orders/orderAccessService.js:16, ecommerce-backend/backend/services/orders/shippingRateService.js:36, ecommerce-backend/backend/services/orders/shippingRateService.js:37, ecommerce-backend/backend/services/otpService.js:25, ecommerce-backend/backend/services/passwordResetService.js:35, ecommerce-backend/backend/services/registrationOtpService.js:22, ecommerce-backend/backend/utils/secretCrypto.js:6 |
| MARKETING_UNSUBSCRIBE_SECRET | yes | ecommerce-backend/backend/scripts/check-notification-config.js:48, ecommerce-backend/backend/services/marketing/marketingPreferenceService.js:8 |
| MONGODB_URI | — | ecommerce-backend/backend/config/db.js:102, ecommerce-backend/backend/scripts/backfillDefaultPolicies.js:14, ecommerce-backend/backend/scripts/backfillProductSlugs.js:12, ecommerce-backend/backend/scripts/bootstrap-super-admin.js:43, ecommerce-backend/backend/scripts/migrate-product-variants.js:6, ecommerce-backend/backend/scripts/sync-subscription-plans.js:106, ecommerce-backend/backend/scripts/sync-subscription-plans.js:109 |
| MONGO_URI | — | ecommerce-backend/backend/config/db.js:102, ecommerce-backend/backend/scripts/backfillDefaultPolicies.js:14, ecommerce-backend/backend/scripts/backfillProductSlugs.js:12, ecommerce-backend/backend/scripts/bootstrap-super-admin.js:43, ecommerce-backend/backend/scripts/migrate-product-variants.js:6, ecommerce-backend/backend/scripts/prepare-notification-indexes.js:9, ecommerce-backend/backend/scripts/sync-subscription-plans.js:106, ecommerce-backend/backend/scripts/sync-subscription-plans.js:109, ecommerce-backend/backend/seeds.js:11 |
| MONGO_URI_TEST | — | ecommerce-backend/backend/scripts/wait-for-test-mongo.js:3 |
| NEXT_PUBLIC_ADMIN_PANEL_URL | — | ecommerce-storefront/src/app/VendorSignup.jsx:33, ecommerce-storefront/src/app/login/page.jsx:6, ecommerce-storefront/src/components/account/VendorView.jsx:5 |
| NEXT_PUBLIC_ADMIN_URL | — | ecommerce-storefront/src/app/VendorSignup.jsx:33, ecommerce-storefront/src/app/login/page.jsx:9 |
| NEXT_PUBLIC_API_URL | — | ecommerce-storefront/src/api/api.js:12, ecommerce-storefront/src/api/api.js:13, ecommerce-storefront/src/api/api.js:19, ecommerce-storefront/src/app/api/[...path]/route.js:22, ecommerce-storefront/src/app/page.jsx:121, ecommerce-storefront/src/lib/storefrontServer.js:4 |
| NEXT_PUBLIC_BASE_DOMAIN | — | ecommerce-storefront/src/app/VendorSignup.jsx:22 |
| NEXT_PUBLIC_PLATFORM_DOMAIN | — | ecommerce-storefront/src/lib/seo.js:297, ecommerce-storefront/src/lib/seo.js:438, ecommerce-storefront/src/lib/storefrontServer.js:59 |
| NEXT_PUBLIC_USE_DIRECT_API | — | ecommerce-storefront/src/api/api.js:12 |
| NODE_ENV | — | ecommerce-backend/backend/app.js:49, ecommerce-backend/backend/app.js:53, ecommerce-backend/backend/app.js:203, ecommerce-backend/backend/controllers/authController.js:87, ecommerce-backend/backend/controllers/superAdminOperationsController.js:679, ecommerce-backend/backend/middlewares/csrf.js:10, ecommerce-backend/backend/middlewares/csrf.js:18, ecommerce-backend/backend/middlewares/error.js:44, ecommerce-backend/backend/middlewares/otpRateLimiter.js:13, ecommerce-backend/backend/middlewares/tenant.js:37, ecommerce-backend/backend/middlewares/tenant.js:182, ecommerce-backend/backend/routes/adminRoutes.js:349, ecommerce-backend/backend/routes/adminSupportRoutes.js:21, ecommerce-backend/backend/routes/authRoutes.js:84, ecommerce-backend/backend/routes/collectionRoutes.js:22, ecommerce-backend/backend/routes/growthRoutes.js:22, ecommerce-backend/backend/routes/storefrontRoutes.js:78, ecommerce-backend/backend/routes/storefrontRoutes.js:86, ecommerce-backend/backend/routes/superAdminBadgeRoutes.js:20, ecommerce-backend/backend/routes/superAdminBillingRoutes.js:27, ecommerce-backend/backend/routes/supportRoutes.js:33, ecommerce-backend/backend/scripts/check-notification-config.js:3, ecommerce-backend/backend/services/cacheService.js:101, ecommerce-backend/backend/services/events/domainEventBus.js:50, ecommerce-backend/backend/services/logger.js:41, ecommerce-backend/backend/services/marketing/marketingPreferenceService.js:8, ecommerce-backend/backend/services/marketing/marketingPreferenceService.js:55, ecommerce-backend/backend/services/marketing/marketingPreferenceService.js:59, ecommerce-backend/backend/services/marketing/marketingPreferenceService.js:67, ecommerce-backend/backend/services/marketing/marketingPreferenceService.js:71, ecommerce-backend/backend/services/orders/orderAccessService.js:17, ecommerce-backend/backend/services/otpService.js:27, ecommerce-backend/backend/services/passwordResetService.js:37, ecommerce-backend/backend/services/registrationNotificationService.js:29, ecommerce-backend/backend/services/registrationNotificationService.js:30, ecommerce-backend/backend/services/registrationNotificationService.js:37, ecommerce-backend/backend/services/registrationNotificationService.js:47, ecommerce-backend/backend/services/registrationNotificationService.js:57, ecommerce-backend/backend/services/registrationNotificationService.js:62, ecommerce-backend/backend/services/registrationOtpService.js:24, ecommerce-backend/backend/services/sms/smsProviderService.js:23, ecommerce-backend/backend/services/storeBuilder/storeBuilderSeoService.js:55, ecommerce-backend/backend/utils/secretCrypto.js:7, ecommerce-storefront/src/app/VendorSignup.jsx:23, ecommerce-storefront/src/app/VendorSignup.jsx:30, ecommerce-storefront/src/app/api/[...path]/route.js:28, ecommerce-storefront/src/lib/indexability.js:25, ecommerce-storefront/src/lib/storefrontServer.js:7, ecommerce-storefront/src/lib/storefrontServer.js:68 |
| ORDER_ACCESS_TOKEN_SECRET | — | ecommerce-backend/backend/services/orders/orderAccessService.js:16 |
| ORDER_MAIL | — | ecommerce-backend/backend/services/mail/mailService.js:16, ecommerce-backend/backend/services/mail/transporters/orderTransporter.js:10 |
| ORDER_MAIL_PASS | — | ecommerce-backend/backend/services/mail/transporters/orderTransporter.js:11 |
| ORDER_SMTP_HOST | — | ecommerce-backend/backend/services/mail/transporters/orderTransporter.js:6 |
| ORDER_SMTP_PORT | — | ecommerce-backend/backend/services/mail/transporters/orderTransporter.js:3 |
| PASS | — | ecommerce-backend/backend/services/mail/transporters/resetTransporter.js:11 |
| PASSWORD_RESET_SECRET | — | ecommerce-backend/backend/services/passwordResetService.js:35 |
| PATHAO_BASE_URL | yes | ecommerce-backend/backend/services/pathaoService.js:8 |
| PATHAO_CLIENT_ID | yes | ecommerce-backend/backend/services/pathaoService.js:16 |
| PATHAO_CLIENT_SECRET | yes | ecommerce-backend/backend/services/pathaoService.js:17 |
| PATHAO_PASSWORD | yes | ecommerce-backend/backend/services/pathaoService.js:20 |
| PATHAO_USERNAME | yes | ecommerce-backend/backend/services/pathaoService.js:19 |
| PLATFORM_OWNER_EMAIL | — | ecommerce-backend/backend/services/billing/billingNotificationService.js:46, ecommerce-backend/backend/services/registrationNotificationService.js:41, ecommerce-backend/backend/services/superAdminEmailService.js:5 |
| PLATFORM_RECENT_AUTH_MAX_AGE_MS | — | ecommerce-backend/backend/controllers/authController.js:1200, ecommerce-backend/backend/controllers/superAdminOperationsController.js:685, ecommerce-backend/backend/middlewares/platformAuthorization.js:8 |
| PLATFORM_ROOT_DOMAIN | yes | ecommerce-backend/backend/scripts/check-notification-config.js:44, ecommerce-backend/backend/services/registrationNotificationService.js:45, ecommerce-backend/backend/utils/domainUtils.js:2 |
| PORT | — | ecommerce-backend/backend/app.js:190 |
| PUBLIC_API_URL | yes | ecommerce-backend/backend/scripts/check-notification-config.js:51, ecommerce-backend/backend/services/marketing/marketingPreferenceService.js:55, ecommerce-backend/backend/services/marketing/marketingPreferenceService.js:67 |
| RAILWAY_GIT_COMMIT_SHA | — | ecommerce-backend/backend/app.js:48 |
| REDIS_URL | yes | ecommerce-backend/backend/scripts/check-redis.js:5, ecommerce-backend/backend/services/cacheService.js:4, ecommerce-backend/backend/services/cacheService.js:7, ecommerce-backend/backend/services/cacheService.js:21, ecommerce-backend/backend/services/cacheService.js:42 |
| REDX_BASE_URL | yes | ecommerce-backend/backend/services/redx/redxService.js:9 |
| REDX_TIMEOUT_MS | yes | ecommerce-backend/backend/services/redx/redxService.js:33, ecommerce-backend/backend/services/redx/redxService.js:42 |
| REGISTRATION_OTP_SECRET | — | ecommerce-backend/backend/services/otpService.js:25, ecommerce-backend/backend/services/registrationOtpService.js:22 |
| REPORTING_AUDIT_URI | — | ecommerce-backend/backend/scripts/audit-reporting-history.js:10, ecommerce-backend/backend/scripts/audit-reporting-history.js:14 |
| REPORTING_TIMEZONE_OFFSET_MINUTES | — | ecommerce-backend/backend/controllers/billingController.js:92 |
| RESEND_API_KEY | yes | ecommerce-backend/backend/services/customerEmailCampaignService.js:80, ecommerce-backend/backend/services/mail/campaignReconciliationService.js:9, ecommerce-backend/backend/services/mail/campaignReconciliationService.js:54, ecommerce-backend/backend/services/mail/providers/resendProvider.js:9, ecommerce-backend/backend/services/mail/providers/resendProvider.js:26, ecommerce-backend/backend/services/mail/providers/resendProvider.js:36, ecommerce-backend/backend/services/mail/providers/resendProvider.js:39 |
| RESEND_FROM | yes | ecommerce-backend/backend/scripts/check-notification-config.js:12, ecommerce-backend/backend/services/mail/mailService.js:8, ecommerce-backend/backend/services/mail/mailService.js:12, ecommerce-backend/backend/services/mail/mailService.js:16, ecommerce-backend/backend/services/mail/mailService.js:19 |
| RESEND_WEBHOOK_SECRET | yes | ecommerce-backend/backend/scripts/check-notification-config.js:17, ecommerce-backend/backend/scripts/check-notification-config.js:19, ecommerce-backend/backend/scripts/check-notification-config.js:20, ecommerce-backend/backend/services/mail/resendWebhookService.js:9 |
| RESET | — | ecommerce-backend/backend/services/mail/mailService.js:12, ecommerce-backend/backend/services/mail/transporters/resetTransporter.js:10, ecommerce-backend/backend/services/passwordResetService.js:426 |
| RESET_EMAIL | — | ecommerce-backend/backend/services/mail/mailService.js:12, ecommerce-backend/backend/services/mail/transporters/resetTransporter.js:10, ecommerce-backend/backend/services/passwordResetService.js:426 |
| RESET_PASSWORD | — | ecommerce-backend/backend/services/mail/transporters/resetTransporter.js:11 |
| RESET_SMTP_HOST | — | ecommerce-backend/backend/services/mail/transporters/resetTransporter.js:6 |
| RESET_SMTP_PORT | — | ecommerce-backend/backend/services/mail/transporters/resetTransporter.js:3 |
| ROLLUP_DATE | — | ecommerce-backend/backend/scripts/runAnalyticsRollup.js:20 |
| SMS_API_BASE_URL | yes | ecommerce-backend/backend/scripts/check-notification-config.js:62, ecommerce-backend/backend/services/sms/smsProviderService.js:16 |
| SMS_API_KEY | yes | ecommerce-backend/backend/services/sms/smsProviderService.js:14 |
| SMS_INCLUDE_SID | yes | ecommerce-backend/backend/services/sms/smsProviderService.js:18 |
| SMS_MOCK_MODE | yes | ecommerce-backend/backend/scripts/check-notification-config.js:56, ecommerce-backend/backend/services/sms/smsProviderService.js:19 |
| SMS_OTP_EXPIRY_MINUTES | — | ecommerce-backend/backend/services/otpService.js:7 |
| SMS_OTP_MAX_ATTEMPTS | — | ecommerce-backend/backend/services/otpService.js:9 |
| SMS_OTP_RESEND_COOLDOWN_SECONDS | — | ecommerce-backend/backend/services/otpService.js:8 |
| SMS_OTP_SECRET | — | ecommerce-backend/backend/services/otpService.js:25 |
| SMS_PROVIDER_PHONE_FORMAT | yes | ecommerce-backend/backend/services/sms/smsProviderService.js:17 |
| SMS_SENDER_ID | yes | ecommerce-backend/backend/services/sms/smsProviderService.js:15 |
| SMTP_CONNECTION_TIMEOUT | — | ecommerce-backend/backend/services/mail/transporters/adminTransporter.js:13, ecommerce-backend/backend/services/mail/transporters/confirmationTransporter.js:13, ecommerce-backend/backend/services/mail/transporters/orderTransporter.js:13, ecommerce-backend/backend/services/mail/transporters/resetTransporter.js:13 |
| SMTP_GREETING_TIMEOUT | — | ecommerce-backend/backend/services/mail/transporters/adminTransporter.js:14, ecommerce-backend/backend/services/mail/transporters/confirmationTransporter.js:14, ecommerce-backend/backend/services/mail/transporters/orderTransporter.js:14, ecommerce-backend/backend/services/mail/transporters/resetTransporter.js:14 |
| SMTP_HOST | — | ecommerce-backend/backend/services/mail/transporters/adminTransporter.js:6, ecommerce-backend/backend/services/mail/transporters/confirmationTransporter.js:6, ecommerce-backend/backend/services/mail/transporters/orderTransporter.js:6, ecommerce-backend/backend/services/mail/transporters/resetTransporter.js:6 |
| SMTP_PORT | — | ecommerce-backend/backend/services/mail/transporters/adminTransporter.js:3, ecommerce-backend/backend/services/mail/transporters/confirmationTransporter.js:3, ecommerce-backend/backend/services/mail/transporters/orderTransporter.js:3, ecommerce-backend/backend/services/mail/transporters/resetTransporter.js:3 |
| SMTP_SOCKET_TIMEOUT | — | ecommerce-backend/backend/services/mail/transporters/adminTransporter.js:15, ecommerce-backend/backend/services/mail/transporters/confirmationTransporter.js:15, ecommerce-backend/backend/services/mail/transporters/orderTransporter.js:15, ecommerce-backend/backend/services/mail/transporters/resetTransporter.js:15 |
| STOREFRONT_DOMAIN | — | ecommerce-backend/backend/services/customerEmailCampaignService.js:36 |
| STOREFRONT_PLATFORM_DOMAIN | — | ecommerce-backend/backend/services/registrationNotificationService.js:46, ecommerce-backend/backend/utils/domainUtils.js:3 |
| STOREFRONT_PROXY_SECRET | — | ecommerce-backend/backend/middlewares/tenant.js:35, ecommerce-storefront/src/app/api/[...path]/route.js:56, ecommerce-storefront/src/lib/storefrontServer.js:28 |
| STOREFRONT_SERVER_FETCH_TIMEOUT_MS | — | ecommerce-storefront/src/lib/storefrontServer.js:42 |
| SUBSCRIPTION_USAGE_WARNING_THRESHOLDS | yes | ecommerce-backend/backend/config/subscriptionUsage.js:12 |
| SUPER_ADMIN_EMAIL | yes | ecommerce-backend/backend/services/billing/billingNotificationService.js:46, ecommerce-backend/backend/services/registrationNotificationService.js:41, ecommerce-backend/backend/services/superAdminEmailService.js:4 |
| SUPPORT_AUTO_ASSIGNMENT_ENABLED | yes | ecommerce-backend/backend/services/support/supportConstants.js:97 |
| SUPPORT_DEFAULT_MAX_ACTIVE_TICKETS | yes | ecommerce-backend/backend/services/support/supportConstants.js:94 |
| SUPPORT_EMAIL | yes | ecommerce-backend/backend/scripts/check-notification-config.js:35, ecommerce-backend/backend/services/passwordResetService.js:426, ecommerce-backend/backend/services/registrationNotificationService.js:113, ecommerce-backend/backend/services/registrationNotificationService.js:196 |
| SUPPORT_INVITATION_TTL_HOURS | yes | ecommerce-backend/backend/services/support/supportConstants.js:95 |
| SUPPORT_RESOLUTION_AUTO_CLOSE_HOURS | yes | ecommerce-backend/backend/services/support/supportConstants.js:96 |
| TEST_MONGO_WAIT_MS | — | ecommerce-backend/backend/scripts/wait-for-test-mongo.js:6 |
| VERCEL_ENV | — | ecommerce-storefront/src/app/page.jsx:51, ecommerce-storefront/src/app/page.jsx:52, ecommerce-storefront/src/lib/indexability.js:26, ecommerce-storefront/src/lib/seo.js:424 |
| VERCEL_GIT_COMMIT_SHA | — | ecommerce-backend/backend/app.js:48 |
| WORKER_POLL_INTERVAL_MS | yes | ecommerce-backend/backend/workers/index.js:60 |
| key | — | ecommerce-backend/backend/scripts/check-notification-config.js:8 |
| name | — | ecommerce-backend/backend/controllers/superAdminOperationsController.js:674, ecommerce-backend/backend/services/billing/beginnerConversionService.js:27, ecommerce-backend/backend/services/storeBuilder/themeAvailabilityService.js:16 |

