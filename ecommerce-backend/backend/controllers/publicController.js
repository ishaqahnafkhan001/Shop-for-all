const { executeCheckout, rejectCheckout, fault } = require('../services/checkout/checkoutExecution');
const { normalizeGuestContact, createGuestCustomer, buildCheckoutIdentity } = require('../services/checkout/checkoutIdentity');
const reportingCache = require('../services/cacheService');
const { guestPaymentSchema } = require('../validations/orderValidation');
const { agreement, destination } = require('../services/checkout/agreement');
const { redeemPromotion } = require('../services/promotionService');
const Shop = require('../models/Shop'); // Or wherever your Shop model is
const Product = require('../models/Product');

const mongoose = require('mongoose');
const Order = require('../models/Order');
const InventoryLog = require('../models/InventoryLog');

const ReturnRequest = require('../models/ReturnRequest');
const refundValue = require('../services/returns/refundValue');
const { enqueueOrderReceipt } = require('../services/orders/orderEmailService');
const { decrementVariantStockAtomically } = require('../services/inventoryStockService');
const {
    enqueueLowStockAlertsForLogs
} = require('../services/inventoryLowStockAlertService');
const {
    applyScheduledSalesToProducts
} = require('../services/sales/scheduledSaleService');
const { consumeCheckoutPhoneProof } = require('../services/checkout/checkoutOtpService');
const ConsentLog = require('../models/ConsentLog');
const { recordCheckoutMarketingConsent } = require('../services/marketing/marketingPreferenceService');
const { createNotification } = require('../services/notificationService');
const { logAudit } = require('../services/auditLogService');
const {
    PUBLIC_PRODUCT_CARD_PROJECT,
    sanitizePublicProduct
} = require('../services/publicProductSerializer');
const {
    TRACKING_FIELDS, RETURN_FIELDS, sanitizeTrackedOrder
} = require('../services/orderPrivacyService');
const {
    normalizeCustomDomain,
    buildVerifiedCustomDomainQuery
} = require('../utils/domainUtils');
const { normalizeBDPhone } = require('../utils/phoneUtils');
const { buildPublicShopVerification } = require('../services/verification/vendorVerificationStatusService');
const {
    parseMaybeJson,
    createWithProof,
    buildProofFromFiles
} = require('../services/returns/returnProofService');
const {
    ORDER_ACCESS_ACTIONS,
    sendPublicOrderAccessOtp,
    verifyPublicOrderAccessOtp,
    requireOrderAccess
} = require('../services/orders/orderAccessService');
const { getOrderShippingRate } = require('../services/orders/shippingRateService');
const { hasFeature } = require('../services/shops/featureAccessService');
const { getShopPlanAccess } = require('../services/billing/planAccessService');
const { applyEffectiveStoreTheme } = require('../services/storeBuilder/effectiveThemeService');

const PUBLIC_SHOP_FIELDS = 'shopName subdomain branding theme themeRevision storewideDiscount customDomain.domain customDomain.status customDomain.ownershipVerified customDomain.routingVerified customDomain.manuallyVerifiedRouting customDomain.planInactive verification.status verification.phoneVerified verification.isVendorVerified isActive approvalStatus';

const RETURN_WINDOW_HOURS = 24;
const RETURN_WINDOW_MS = RETURN_WINDOW_HOURS * 60 * 60 * 1000;
const ACTIVE_RETURN_STATUSES = ['Requested', 'Approved', 'Received'];
const isObjectId = (value) => /^[0-9a-fA-F]{24}$/.test(String(value || ''));
const escapeRegex = (value) => String(value || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const cleanText = (value, max = 500) => String(value || '').replace(/<[^>]*>/g, '').trim().slice(0, max);

const getPublicShopBySubdomain = async (subdomain, session = null) => {
    const identifier = normalizeCustomDomain(subdomain);
    if (!identifier) return null;

    const shopQuery = identifier.includes('.')
        ? {
            ...buildVerifiedCustomDomainQuery(identifier),
            isActive: true
        }
        : {
            subdomain: identifier,
            isActive: true
        };

    const query = Shop.findOne(shopQuery).select('_id subdomain');

    if (session) query.session(session);

    const shop = await query.lean();
    if (shop && identifier.includes('.') && !(await hasFeature(shop._id, 'customDomain'))) {
        return null;
    }
    return shop;
};

const buildPublicOrderQuery = (orderLookup, shopId) => ({
    shop_id: shopId,
    isDeleted: false,
    ...(isObjectId(orderLookup)
        ? { _id: orderLookup }
        : {
            $expr: {
                $regexMatch: {
                    input: { $toString: '$_id' },
                    regex: `${escapeRegex(orderLookup)}$`,
                    options: 'i'
                }
            }
        })
});

const getPublicOrderByLookup = (orderLookup, shopId) => (
    Order.findOne(buildPublicOrderQuery(orderLookup, shopId))
);

const orderError = (req, res, status, code, error) => res.status(status).json({
    success: false, code, error, requestId: req.id
});

const getAccessTokenErrorResponse = (req, res) => orderError(req, res, 401,
    'ORDER_ACCESS_REQUIRED', 'Please verify your phone number to access this order.');
const orderNotFound = (req, res) => orderError(req, res, 404,
    'ORDER_NOT_FOUND', 'Order not found. Please check your ID and phone number.');
const invalidOrderId = (req, res) => orderError(req, res, 400,
    'INVALID_ORDER_ID', 'Invalid order ID format.');

const getOrderAccessActions = () => [
    ORDER_ACCESS_ACTIONS.track,
    ORDER_ACCESS_ACTIONS.cancel,
    ORDER_ACCESS_ACTIONS.return
];

const getReturnWindowEndsAt = (order) => {
    const deliveredAt = order?.shipping?.deliveredAt || order?.updatedAt || order?.createdAt;
    if (!deliveredAt) return null;
    return new Date(new Date(deliveredAt).getTime() + RETURN_WINDOW_MS);
};

const buildReturnEligibility = ({ order, returnRequest }) => {
    if (!order) {
        return { canRequestReturn: false, reason: 'Order not found.' };
    }

    if (order.status !== 'Delivered') {
        return {
            canRequestReturn: false,
            reason: 'Return is available after delivery.'
        };
    }

    if (returnRequest && ACTIVE_RETURN_STATUSES.includes(returnRequest.status)) {
        return {
            canRequestReturn: false,
            reason: 'A return request is already submitted.'
        };
    }

    const returnWindowEndsAt = getReturnWindowEndsAt(order);
    if (returnWindowEndsAt && returnWindowEndsAt.getTime() < Date.now()) {
        return {
            canRequestReturn: false,
            reason: 'Return window has expired. Returns must be requested within 24 hours of delivery.',
            returnWindowEndsAt
        };
    }

    return {
        canRequestReturn: true,
        reason: null,
        returnWindowEndsAt
    };
};

const { beforeCancellation, restoreCancelledOrderInventory } = require('../services/orders/shipmentSafety');

exports.createPublicOrder = async (req, res) => {
    const { error } = guestPaymentSchema.validate(req.body);
    const { subdomain, customer, shippingAddress, shipping, items, promotionCode,
        source, consent, checkoutSessionId, phoneVerificationToken } = req.body || {};
    if (error || typeof subdomain !== 'string' || !subdomain.trim() ||
        typeof customer?.fullName !== 'string' || !customer.fullName.trim() ||
        typeof customer.email !== 'string' || !customer.email.trim() ||
        consent?.checkoutPolicyAccepted !== true || (promotionCode != null && typeof promotionCode !== 'string')) {
        return rejectCheckout(req, res, fault('INVALID_CHECKOUT'));
    }
    let resolvedShop, normalizedCustomerPhone;
    try {
        normalizedCustomerPhone = normalizeGuestContact({ customer, shipping, shippingAddress });
        resolvedShop = await getPublicShopBySubdomain(subdomain);
    } catch (err) { return rejectCheckout(req, res, err); }
    return executeCheckout({ req, res, guest: true, shopId: resolvedShop?._id, place: async (session, checkoutIdempotencyKey, checkDeadline) => {
        const shop = await getPublicShopBySubdomain(subdomain, session);
        if (!shop || String(resolvedShop._id) !== String(shop._id)) throw fault('INVALID_CHECKOUT');
        const shopId = shop._id;
        const normalizedAddress = destination(req.body, normalizedCustomerPhone);
        const deliveryRate = await getOrderShippingRate({ shopId, district: normalizedAddress.city,
            token: shipping?.quoteToken, session });
        const proof = await consumeCheckoutPhoneProof({
            shopId: shop._id,
            phone: normalizedCustomerPhone,
            checkoutSessionId,
            items,
            verificationToken: phoneVerificationToken,
            session
        });

        const orderCustomer = await createGuestCustomer({
            shopId: shop._id, customer, phone: normalizedCustomerPhone, session,
            marketingOptIn: consent.marketingEmailOptIn === true
        });

        const cart = await agreement({ body: req.body, shopId, session, customer: null, address: normalizedAddress,
            deliveryRate, proofUntil: proof.proofUntil, checkDeadline });
        const { byId, orderItems, pricing, promotion: promotionSnapshot, admission, assertCurrent } = cart;
        const logsToInsert = [];
        for (const { item, index, id } of cart.lines) {
            const product = byId.get(id);
            const variantId = orderItems[index].variantId;
            const stockUpdate = await decrementVariantStockAtomically({
                timeoutMS: checkDeadline(), product, shopId, variantId, quantity: item.quantity, session
            });
            logsToInsert[index] = {
                shop_id: shopId, productId: product._id, variantId, change: -item.quantity, type: 'ORDER',
                beforeStock: stockUpdate.beforeStock, afterStock: stockUpdate.afterStock, user: orderCustomer._id,
                note: 'Order placed'
            };
        }
        const [newOrder] = await Order.create([{
            shop_id: shopId,
            customer: orderCustomer._id,
            checkoutIdentity: buildCheckoutIdentity(orderCustomer),
            acceptedAgreement: cart.accepted,
            items: orderItems, pricing,
            promotion: promotionSnapshot,
            shipping: {
                zone: deliveryRate.zone,
                rateSnapshot: { ...deliveryRate, discount: deliveryRate.originalCharge - pricing.shipping, finalCharge: pricing.shipping },
                cost: pricing.shipping,
                address: normalizedAddress
            },
            payment: {
                method: 'COD',
                status: 'Pending'
            },
            status: 'Pending',
            source: source || 'storefront',
            checkoutIdempotencyKey
        }], { session });

        await ConsentLog.create([{
            shop_id: shop._id,
            customer_id: orderCustomer._id,
            order_id: newOrder._id,
            type: 'checkout_policy',
            version: consent.version || 'checkout_policy_v1',
            acceptedAt: new Date(),
            ip: req.ip || req.headers['x-forwarded-for'] || '',
            userAgent: req.headers['user-agent'] || ''
        }], { session });
        if (consent.marketingEmailOptIn === true) {
            await recordCheckoutMarketingConsent({
                shopId: shop._id, customerId: orderCustomer._id, orderId: newOrder._id,
                ip: req.ip, userAgent: req.headers['user-agent'], session
            });
        }
        await enqueueOrderReceipt({ shopId: shop._id, order: newOrder, customer: orderCustomer, session });

        await redeemPromotion({ shopId, promotionSnapshot, session });
        const logsWithRef = logsToInsert.map((log, index) => ({
            ...log,
            reason: 'order_accepted',
            idempotencyKey: `order:${newOrder._id}:${index}`,
            referenceId: newOrder._id
        }));
        if (logsWithRef.length > 0) {
            await InventoryLog.insertMany(logsWithRef, { session });
        }

        await admission.fence();
        return {
            order: newOrder, proofUntil: proof.proofUntil, assertCurrent,
            afterCommit: [
                () => reportingCache.delPattern('admin:dashboard-overview:' + shop._id + ':*'),
                () => enqueueLowStockAlertsForLogs(logsWithRef, byId),
                () => logAudit({
                    req, shop_id: shop._id, action: 'order.created_after_phone_verification',
                    entityType: 'Order', entityId: newOrder._id,
                    entityLabel: 'Order #' + String(newOrder._id).slice(-6).toUpperCase(), severity: 'info'
                })
            ]
        };
    } });
};
exports.getPublicShopDetails = async (req, res) => {
    try {
        const { subdomain } = req.params;
        const page = parseInt(req.query.page) || 1;
        const limit = parseInt(req.query.limit) || 16;
        const skip = (page - 1) * limit;

        const resolvedShop = await getPublicShopBySubdomain(subdomain);
        if (!resolvedShop) return res.status(404).json({ error: "Shop not found" });
        const shop = await Shop.findById(resolvedShop._id)
            .select(PUBLIC_SHOP_FIELDS)
            .lean();
        if (!shop) return res.status(404).json({ error: "Shop not found" });
        const planAccess = await getShopPlanAccess(shop._id);
        await applyEffectiveStoreTheme(shop, planAccess);
        shop.shopVerification = buildPublicShopVerification(shop, {
            eligible: planAccess.features.publicVerifiedBadge
        });
        delete shop.verification;
        delete shop.isActive;
        delete shop.approvalStatus;

        const { category, minPrice, maxPrice, sort } = req.query; // ✨ ADDED 'sort'
        let query = {
            shop_id: shop._id,
            isDeleted: false,
            isActive: true,
            status: 'Published'
        };

        if (category && category !== 'All') query.category = category;

        if (minPrice || maxPrice) {
            query['pricing.sellingPrice'] = {}; // FIX: use dot notation for nested fields
            if (minPrice) query['pricing.sellingPrice'].$gte = Number(minPrice);
            if (maxPrice) query['pricing.sellingPrice'].$lte = Number(maxPrice);
        }

        let sortQuery = { createdAt: -1, _id: 1 };

        if (sort === 'priceAsc') sortQuery = { 'pricing.sellingPrice': 1, _id: 1 };
        else if (sort === 'priceDesc') sortQuery = { 'pricing.sellingPrice': -1, _id: 1 };
        else if (sort === 'nameAsc') sortQuery = { title: 1, _id: 1 };
        else if (sort === 'nameDesc') sortQuery = { title: -1, _id: 1 };

        const [products, totalProducts, categories] = await Promise.all([
            Product.aggregate([
                { $match: query },
                { $sort: sortQuery },
                { $skip: skip },
                { $limit: limit },
                {
                    $project: {
                        title: 1,
                        slug: 1,
                        category: 1,
                        collections: 1,
                        coverMediaId: 1,
                        images: PUBLIC_PRODUCT_CARD_PROJECT.images,
                        entitlementMedia: 1,
                        pricing: PUBLIC_PRODUCT_CARD_PROJECT.pricing,
                        averageRating: 1,
                        numReviews: 1,
                        totalStock: PUBLIC_PRODUCT_CARD_PROJECT.totalStock,
                        variantCount: PUBLIC_PRODUCT_CARD_PROJECT.variantCount,
                        _cardVariants: PUBLIC_PRODUCT_CARD_PROJECT._cardVariants,
                        uniformVariantStock: PUBLIC_PRODUCT_CARD_PROJECT.uniformVariantStock
                    }
                }
            ]),
            Product.countDocuments(query),
            Product.distinct('category', {
                shop_id: shop._id,
                isDeleted: false,
                isActive: true,
                status: 'Published'
            })
        ]);
        const pricedProducts = await applyScheduledSalesToProducts({
            shopId: shop._id,
            products
        });
        const hasMore = totalProducts > (page * limit);

        res.status(200).json({
            shop,
            products: pricedProducts.map(sanitizePublicProduct),
            hasMore,
            categories
        });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: "Server error" });
    }
};


exports.getPublicProduct = async (req, res) => {
    try {
        const shop = await getPublicShopBySubdomain(req.query.subdomain);

        if (!shop) {
            return res.status(400).json({ error: "Valid shop subdomain is required." });
        }

        if (!isObjectId(req.params.id)) {
            return res.status(400).json({ error: "Invalid product ID format." });
        }

        const product = await Product.findOne({
            _id: req.params.id,
            shop_id: shop._id,
            isDeleted: false,
            isActive: true,
            status: 'Published'
        }).lean();

        if (!product) {
            return res.status(404).json({ error: "Product not found" });
        }
        res.status(200).json(sanitizePublicProduct(product));
    } catch (err) {
        console.error("Error fetching single product:", err);
        res.status(500).json({ error: "Server error" });
    }
};

// exports.getMyOrders = async (req, res) => {
//     try {
//         const customerId = req.user.id || req.user.userId;
//
//         // ✨ ADD THESE LOGS
//         console.log("🔍 Search requested by Customer ID:", customerId);
//
//         const orders = await Order.find({ customer: customerId })
//             .sort({ createdAt: -1 });
//
//         console.log(`📦 Found ${orders.length} orders for this ID.`);
//         res.status(200).json(orders);
//     } catch (err) {
//         console.error("Fetch Orders Error:", err);
//         res.status(500).json({ error: "Failed to fetch order history." });
//     }
// };

exports.sendTrackedOrderAccessOtp = async (req, res) => {
    try {
        const orderLookup = String(req.params.orderId || '').trim().replace(/^#/, '');
        const phone = String(req.body?.phone || '').trim();
        const shopId = req.tenantId;

        if (!orderLookup || !/^[0-9a-fA-F]{6,24}$/.test(orderLookup)) {
            return invalidOrderId(req, res);
        }

        if (!phone) {
            return orderError(req, res, 400, 'PHONE_REQUIRED', 'Delivery phone number is required.');
        }

        const order = await getPublicOrderByLookup(orderLookup, shopId)
            .select('_id shop_id shipping.address.phone')
            .lean();

        if (!order) {
            return orderNotFound(req, res);
        }

        const result = await sendPublicOrderAccessOtp({
            order,
            shop: { _id: shopId, shopName: req.tenantName },
            phone,
            ip: req.ip || req.headers['x-forwarded-for'] || '',
            userAgent: req.headers['user-agent'] || ''
        });

        if (result.success === false) {
            return res.status(429).json({
                success: false,
                requestId: req.id,
                code: 'OTP_RESEND_COOLDOWN',
                error: 'Please wait before requesting another verification code.',
                retryAfterSeconds: result.retryAfterSeconds
            });
        }

        return res.status(200).json({
            success: true,
            message: `Verification code sent to ${result.maskedPhone}.`,
            maskedPhone: result.maskedPhone,
            resendAvailableAt: result.resendAvailableAt,
            expiresAt: result.expiresAt
        });
    } catch (err) {
        if (err.statusCode === 404) return orderNotFound(req, res);
        return orderError(req, res, err.statusCode === 502 ? 502 : 500,
            'ORDER_ACCESS_SEND_FAILED', 'Could not send order access code.');
    }
};

exports.verifyTrackedOrderAccessOtp = async (req, res) => {
    try {
        const orderLookup = String(req.params.orderId || '').trim().replace(/^#/, '');
        const phone = String(req.body?.phone || '').trim();
        const otp = String(req.body?.otp || '').trim();
        const shopId = req.tenantId;

        if (!orderLookup || !/^[0-9a-fA-F]{6,24}$/.test(orderLookup)) {
            return invalidOrderId(req, res);
        }

        if (!phone || !otp) {
            return orderError(req, res, 400, 'INVALID_OTP', 'Phone number and verification code are required.');
        }

        const order = await getPublicOrderByLookup(orderLookup, shopId)
            .select('_id shop_id shipping.address.phone')
            .lean();

        if (!order) {
            return orderNotFound(req, res);
        }

        const result = await verifyPublicOrderAccessOtp({
            order,
            shopId,
            phone,
            otp,
            allowedActions: getOrderAccessActions()
        });

        res.set('Cache-Control', 'private, no-store');
        return res.status(200).json({
            success: true,
            accessToken: result.accessToken,
            expiresAt: result.expiresAt,
            allowedActions: result.allowedActions
        });
    } catch (err) {
        if (err.statusCode === 404) return orderNotFound(req, res);
        if (err.code === 'INVALID_OTP') {
            return orderError(req, res, 400, 'INVALID_OTP', 'Invalid or expired verification code.');
        }
        return orderError(req, res, 500, 'ORDER_ACCESS_VERIFY_FAILED', 'Could not verify order access code.');
    }
};

exports.trackPublicOrder = async (req, res) => {
    try {
        const orderLookup = String(req.params.orderId || '').trim().replace(/^#/, '');
        let shopId = req.tenantId;

        if (!orderLookup || !/^[0-9a-fA-F]{6,24}$/.test(orderLookup)) {
            return invalidOrderId(req, res);
        }

        if (!shopId) {
            const shop = await getPublicShopBySubdomain(req.query.subdomain);
            if (!shop) {
                return orderError(req, res, 400, 'STORE_REQUIRED', 'Valid shop subdomain is required.');
            }
            shopId = shop._id;
        }

        if (!await require('../services/billing/orderAccess').decision(shopId, 'tracking')) return orderError(req, res, 403, 'ORDER_ACCESS_RESTRICTED', 'Order access unavailable.');
        const orderQuery = buildPublicOrderQuery(orderLookup, shopId);

        const order = await Order.findOne(orderQuery)
            .select(TRACKING_FIELDS)
            .lean();

        if (!order) {
            return orderNotFound(req, res);
        }

        try {
            requireOrderAccess(req, {
                shopId,
                orderId: order._id,
                action: ORDER_ACCESS_ACTIONS.track
            });
        } catch (err) {
            return getAccessTokenErrorResponse(req, res);
        }

        await Order.populate(order, {
            path: 'items.productId',
            match: { shop_id: shopId, isActive: true, isDeleted: false, status: 'Published' },
            select: '_id images entitlementMedia',
            options: { lean: true },
            transform: (product, id) => product || id
        });

        const [returnRequest, activeReturnRequest] = await Promise.all([
            ReturnRequest.findOne({
                shop_id: shopId,
                order_id: order._id,
                customer_id: order.customer,
                isDeleted: false
            }).select(RETURN_FIELDS).sort({ createdAt: -1 }).lean(),
            ReturnRequest.findOne({
                shop_id: shopId,
                order_id: order._id,
                customer_id: order.customer,
                status: { $in: ACTIVE_RETURN_STATUSES },
                isDeleted: false
            }).select('status').sort({ createdAt: -1 }).lean()
        ]);

        const returnEligibility = buildReturnEligibility({ order, returnRequest: activeReturnRequest });

        res.set('Cache-Control', 'private, no-store');
        return res.status(200).json(sanitizeTrackedOrder(order, returnRequest, returnEligibility));
    } catch (err) {
        return orderError(req, res, 500, 'ORDER_TRACKING_UNAVAILABLE', 'Could not load this order.');
    }
};

exports.cancelTrackedOrder = async (req, res) => {
    const session = await mongoose.startSession();
    session.startTransaction({ readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' }, maxCommitTimeMS: 4000 });

    try {
        const orderLookup = String(req.params.orderId || '').trim().replace(/^#/, '');
        const reason = cleanText(req.body.reason || 'Customer requested cancellation', 160);
        const note = cleanText(req.body.note || '', 500);
        const shopId = req.tenantId;

        if (!orderLookup || !/^[0-9a-fA-F]{6,24}$/.test(orderLookup)) {
            await session.abortTransaction();
            return invalidOrderId(req, res);
        }

        if (!reason) {
            await session.abortTransaction();
            return orderError(req, res, 400, 'CANCELLATION_REASON_REQUIRED', 'Cancellation reason is required.');
        }

        const order = await Order.findOne(buildPublicOrderQuery(orderLookup, shopId)).select('+payment.verifiedCollection').session(session).lean();

        if (!order) {
            await session.abortTransaction();
            return orderNotFound(req, res);
        }

        try {
            requireOrderAccess(req, {
                shopId,
                orderId: order._id,
                action: ORDER_ACCESS_ACTIONS.cancel
            });
        } catch (err) {
            await session.abortTransaction();
            return getAccessTokenErrorResponse(req, res);
        }

        if (order.status !== 'Pending') {
            await session.abortTransaction();
            return res.status(400).json({
                success: false,
                code: 'ORDER_CANCEL_NOT_ALLOWED',
                requestId: req.id,
                error: 'This order can only be cancelled while it is pending.'
            });
        }

        await beforeCancellation(order, session);
        const cancelledAt = new Date();
        const updatedOrder = await Order.findOneAndUpdate(
            {
                _id: order._id,
                shop_id: shopId,
                isDeleted: false,
                status: 'Pending',
                shipmentVersion: order.shipmentVersion
            },
            {
                $set: {
                    status: 'Cancelled',
                    shipmentState: 'cancelled',
                    cancellation: {
                        cancelledBy: 'customer',
                        reason,
                        note,
                        cancelledAt
                    }
                },
                $push: {
                    timeline: {
                        type: 'order.cancelled',
                        actorType: 'customer',
                        message: 'Customer cancelled the order.',
                        reason,
                        createdAt: cancelledAt
                    }
                }
            },
            { new: true, session }
        );

        if (!updatedOrder) {
            await session.abortTransaction();
            return res.status(400).json({
                success: false,
                code: 'ORDER_CANCEL_NOT_ALLOWED',
                requestId: req.id,
                error: 'This order can only be cancelled while it is pending.'
            });
        }

        const restoredLogs = await restoreCancelledOrderInventory({
            order,
            shopId,
            userId: order.customer,
            session
        });

        await session.commitTransaction();
        await Promise.allSettled([
            reportingCache.delPattern('admin:dashboard-overview:' + shopId + ':*'),
            enqueueLowStockAlertsForLogs(restoredLogs),
            createNotification({
                shop_id: shopId,
                type: 'order',
                title: 'Order cancelled by customer',
                message: `Order #${String(order._id).slice(-6).toUpperCase()} was cancelled while pending.`,
                entityType: 'Order',
                entityId: order._id,
                severity: 'warning',
                metadata: { reason }
            }),
            logAudit({
                req,
                shop_id: shopId,
                action: 'order.cancelled_by_customer',
                entityType: 'Order',
                entityId: order._id,
                entityLabel: `Order #${String(order._id).slice(-6).toUpperCase()}`,
                severity: 'warning',
                before: { status: 'Pending' },
                after: { status: 'Cancelled', cancellation: updatedOrder.cancellation },
                metadata: { reason }
            })
        ]);

        return res.status(200).json({
            success: true,
            message: 'Order cancelled successfully.',
            data: {
                orderId: order._id,
                status: 'Cancelled',
                cancelledBy: 'customer',
                cancelledAt
            }
        });
    } catch (err) {
        if (session.inTransaction()) await session.abortTransaction();
        if (err.statusCode === 409 || err.code === 112) {
            return orderError(req, res, 409, err.code === 'SHIPMENT_REVIEW_REQUIRED' ? err.code : 'ORDER_CANCEL_NOT_ALLOWED',
                'Check the current order and shipment before continuing.');
        }
        return orderError(req, res, 503, 'ORDER_CANCEL_UNAVAILABLE', 'Could not confirm cancellation. Please check your order.');
    } finally {
        session.endSession();
    }
};

exports.createTrackedReturnRequest = async (req, res) => {
    try {
        const orderLookup = String(req.params.orderId || '').trim().replace(/^#/, '');
        const reason = cleanText(req.body.reason, 160);
        const customerNote = cleanText(req.body.description || req.body.customerNote || '', 1000);
        const shopId = req.tenantId;

        if (!orderLookup || !/^[0-9a-fA-F]{6,24}$/.test(orderLookup)) {
            return invalidOrderId(req, res);
        }

        if (!reason) {
            return orderError(req, res, 400, 'RETURN_REASON_REQUIRED', 'Return reason is required.');
        }

        const order = await Order.findOne(buildPublicOrderQuery(orderLookup, shopId)).lean();

        if (!order) {
            return orderNotFound(req, res);
        }

        try {
            requireOrderAccess(req, {
                shopId,
                orderId: order._id,
                action: ORDER_ACCESS_ACTIONS.return
            });
        } catch (err) {
            return getAccessTokenErrorResponse(req, res);
        }

        const activeReturnRequest = await ReturnRequest.findOne({
            shop_id: shopId,
            order_id: order._id,
            customer_id: order.customer,
            status: { $in: ACTIVE_RETURN_STATUSES },
            isDeleted: false
        }).select('status').sort({ createdAt: -1 }).lean();

        const eligibility = buildReturnEligibility({ order, returnRequest: activeReturnRequest });
        if (!eligibility.canRequestReturn) {
            return res.status(400).json({
                success: false,
                code: 'RETURN_NOT_ALLOWED',
                requestId: req.id,
                error: eligibility.reason || 'Return request is not available for this order.'
            });
        }

        let returnItems, proof;
        try {
            returnItems = refundValue.buildReturnItems(order, parseMaybeJson(req.body.items, req.body.items));
            proof = buildProofFromFiles(req.files || {});
        } catch {
            return orderError(req, res, 400, 'INVALID_RETURN', 'Check return items, quantities and proof images.');
        }
        const refundAmount = refundValue.total(returnItems);

        req.orderAccess = { orderId: order._id, shopId, ownerId: order.customer };
        const request = await createWithProof(req, {
            shop_id: shopId,
            order_id: order._id,
            customer_id: order.customer,
            items: returnItems,
            reason,
            customerNote,
            proof,
            requestedBy: null,
            updatedBy: null,
            refund: {
                status: 'Pending',
                amount: refundAmount
            }
        });

        await Promise.all([
            createNotification({
                shop_id: shopId,
                type: 'return',
                title: 'New return request',
                message: `A customer submitted a return request for order #${String(order._id).slice(-6).toUpperCase()}.`,
                entityType: 'ReturnRequest',
                entityId: request._id,
                severity: 'warning',
                metadata: { orderId: order._id, reason }
            }),
            logAudit({
                req,
                shop_id: shopId,
                action: 'return.requested_by_customer',
                entityType: 'ReturnRequest',
                entityId: request._id,
                entityLabel: `Return for order #${String(order._id).slice(-6).toUpperCase()}`,
                after: { status: request.status, refund: request.refund },
                metadata: { reason }
            })
        ]);

        return res.status(201).json({
            success: true,
            message: 'Return request submitted successfully.',
            data: {
                returnRequestId: request._id,
                status: request.status
            }
        });
    } catch (err) {
        return orderError(req, res, 500, 'RETURN_UNAVAILABLE', 'Could not confirm return request. Please check your order.');
    }
};
