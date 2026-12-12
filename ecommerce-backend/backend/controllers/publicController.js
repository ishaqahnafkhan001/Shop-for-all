const { executeCheckout, rejectCheckout, fault } = require('../services/checkout/checkoutExecution');
const { normalizeGuestContact, createGuestCustomer, buildCheckoutIdentity } = require('../services/checkout/checkoutIdentity');
const reportingCache = require('../services/cacheService');
const { guestPaymentSchema } = require('../validations/orderValidation');
const { paisa, totalPaisa } = require('../services/orders/codPolicy');
const { snapshotCouponDiscounts, orderAmounts, money } = require('../services/orders/reportingMetrics');
const Shop = require('../models/Shop'); // Or wherever your Shop model is
const Product = require('../models/Product');

const mongoose = require('mongoose');
const Order = require('../models/Order');
const InventoryLog = require('../models/InventoryLog');

const Promotion = require('../models/Promotion');
const ReturnRequest = require('../models/ReturnRequest');
const { evaluatePromotion } = require('../services/promotionService');
const { enqueueOrderReceipt } = require('../services/orders/orderEmailService');
const { decrementVariantStockAtomically } = require('../services/inventoryStockService');
const {
    enqueueLowStockAlertsForLogs
} = require('../services/inventoryLowStockAlertService');
const {
    applyScheduledSalesToProducts,
    getScheduledSaleLinePrice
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

const restoreCancelledOrderInventory = async ({ order, shopId, userId = null, session }) => {
    const logs = [];

    for (const item of order.items || []) {
        const product = await Product.findOne({
            _id: item.productId,
            shop_id: shopId,
            isDeleted: false
        }).session(session);

        if (!product) {
            throw new Error(`Product not found while restoring stock: ${item.title}`);
        }

        const variant = product.variants.id(item.variantId);
        if (!variant) {
            throw new Error(`Variant not found while restoring stock: ${item.title}`);
        }

        const quantity = Number(item.quantity) || 0;
        const beforeStock = Number(variant.stock || 0);
        variant.stock = beforeStock + quantity;
        if (variant.inventory) variant.inventory.stock = variant.stock;

        await product.save({ session });

        logs.push({
            shop_id: shopId,
            productId: product._id,
            variantId: variant._id,
            change: quantity,
            type: 'CANCEL',
            referenceId: order._id,
            beforeStock,
            afterStock: variant.stock,
            user: userId,
            note: 'Customer cancelled pending order — stock restored'
        });
    }

    if (logs.length > 0) {
        await InventoryLog.insertMany(logs, { session });
    }

    return logs;
};

const buildReturnItemsFromOrder = (order, submittedItems = []) => {
    const requested = Array.isArray(submittedItems) && submittedItems.length > 0
        ? submittedItems
        : order.items.map(item => ({
            productId: item.productId,
            variantId: item.variantId,
            quantity: item.quantity
        }));

    return requested.map(requestedItem => {
        const orderItem = order.items.find(item => (
            String(item.productId?._id || item.productId) === String(requestedItem.productId) &&
            (!requestedItem.variantId || String(item.variantId) === String(requestedItem.variantId))
        ));

        if (!orderItem) {
            throw new Error('Return item does not belong to this order.');
        }

        const quantity = Number(requestedItem.quantity);
        if (!Number.isInteger(quantity) || quantity < 1 || quantity > Number(orderItem.quantity || 0)) {
            throw new Error(`Invalid return quantity for ${orderItem.title}.`);
        }

        return {
            productId: orderItem.productId?._id || orderItem.productId,
            variantId: orderItem.variantId,
            title: orderItem.title,
            sku: orderItem.sku || '',
            quantity,
            refundAmount: money(Math.floor(orderAmounts(order).find(item => item.productId === String(orderItem.productId?._id || orderItem.productId) && item.variantId === String(orderItem.variantId)).net * quantity / orderItem.quantity))
        };
    });
};

exports.createPublicOrder = async (req, res) => {
    const { error } = guestPaymentSchema.validate(req.body);
    const { subdomain, customer, shippingAddress, shippingZone, shipping, items, promotionCode,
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
        const requestedZone = shipping?.zone || shippingZone;

        let normalizedAddress = shipping?.address && { ...shipping.address };

        if (!normalizedAddress && shippingAddress && typeof shippingAddress === 'object') {
            normalizedAddress = {
                fullName: shippingAddress.fullName || customer.fullName,
                phone: shippingAddress.phone || normalizedCustomerPhone,
                addressLine: shippingAddress.addressLine || shippingAddress.address,
                city: shippingAddress.city
            };
        }

        if (!normalizedAddress && typeof shippingAddress === 'string') {
            const parts = shippingAddress
                .split(',')
                .map(part => part.trim())
                .filter(Boolean);

            const city = parts.length > 1 ? parts[parts.length - 1] : '';
            const addressLine = parts.length > 1
                ? parts.slice(0, -1).join(', ')
                : parts[0];

            normalizedAddress = {
                fullName: customer.fullName,
                phone: normalizedCustomerPhone,
                addressLine,
                city
            };
        }

        if (normalizedAddress?.phone) {
            normalizedAddress.phone = normalizeBDPhone(normalizedAddress.phone) || normalizedAddress.phone;
        }

        if (
            !normalizedAddress?.fullName ||
            !normalizedAddress?.phone ||
            !normalizedAddress?.addressLine ||
            !normalizedAddress?.city
        ) {
            throw fault('INVALID_CHECKOUT');
        }

        const deliveryRate = await getOrderShippingRate({ shopId: shop._id, district: normalizedAddress.city, legacyZone: requestedZone, token: shipping?.quoteToken, session });
        const normalizedShippingCost = deliveryRate.originalCharge;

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

        // SECURE ITEM PROCESSING
        // =========================
        const itemsWithSecurePrices = [];
        const promotionItems = [];
        const logsToInsert = [];

        let calculatedSubtotal = 0;

        const saleContext = { productIds: items.map(item => item.productId || item.product), checkDeadline };
        for (const item of items) {
            checkDeadline();
            const productId = item.productId || item.product;
            const quantity = Number(item.quantity);

            if (!productId) {
                throw fault('INVALID_CHECKOUT');
            }

            if (!Number.isFinite(quantity) || quantity <= 0) {
                throw fault('INVALID_CHECKOUT');
            }

            const product = await Product.findOne({
                _id: productId,
                shop_id: shop._id,
                isDeleted: false
            }, null, { timeoutMS: checkDeadline() }).session(session);

            if (!product) {
                throw fault('INVALID_CHECKOUT');
            }

            if (!product.isActive || product.status !== 'Published') {
                throw fault('INVALID_CHECKOUT');
            }

            const requestedVariant = item.variantId ?? item.selectedVariant?._id;
            const variant = requestedVariant
                ? product.variants.id(requestedVariant)
                : product.variants.find(v => v.isActive && v.stock >= quantity)
                || product.variants.find(v => v.stock >= quantity)
                || product.variants.find(v => v.isActive)
                || product.variants[0];

            if (!variant) {
                throw fault('INVALID_CHECKOUT');
            }

            if (!variant.isActive || variant.status !== 'active') {
                throw fault('INVALID_CHECKOUT');
            }

            const stockUpdate = await decrementVariantStockAtomically({
                timeoutMS: checkDeadline(),
                product,
                shopId: shop._id,
                variantId: variant._id,
                quantity,
                session
            });

            const beforeStock = stockUpdate.beforeStock;

            const variantPrice = variant.pricing?.price ?? variant.priceOverride;
            const basePrice = variantPrice !== null && variantPrice !== undefined &&
                variantPrice !== '' && Number.isFinite(Number(variantPrice))
                ? Number(variantPrice)
                : Number(product.pricing?.sellingPrice);

            const discount = Number(product.pricing?.discount) || 0;

            const productDiscountPrice = Math.round(
                basePrice - ((basePrice * discount) / 100)
            );
            const scheduledSalePrice = await getScheduledSaleLinePrice({
                saleContext,
                shopId: shop._id,
                product,
                variant,
                session
            });
            const unitPrice = scheduledSalePrice?.unitPrice ?? productDiscountPrice;

            const buyingPrice = Number(variant.pricing?.costPrice ?? product.pricing?.buyingPrice);
            const itemTotal = unitPrice * quantity;

            if (!Number.isFinite(unitPrice) || !Number.isFinite(itemTotal)) {
                throw fault('INVALID_CHECKOUT');
            }

            if (!Number.isFinite(buyingPrice)) {
                throw fault('INVALID_CHECKOUT');
            }

            itemsWithSecurePrices.push({
                productId: product._id,
                variantId: variant._id,
                title: product.title,
                sku: variant.sku,
                attributes: variant.attributes,
                quantity,
                price: unitPrice,
                buyingPrice,
                total: itemTotal,
                ...(scheduledSalePrice?.scheduledSale ? { scheduledSale: scheduledSalePrice.scheduledSale } : {})
            });

            promotionItems.push({
                productId: product._id,
                category: product.category,
                collections: product.collections || [],
                quantity,
                price: unitPrice,
                total: itemTotal
            });

            calculatedSubtotal += itemTotal;

            logsToInsert.push({
                shop_id: shop._id,
                productId: product._id,
                variantId: variant._id,
                change: -quantity,
                type: 'ORDER',
                beforeStock,
                afterStock: stockUpdate.afterStock,
                user: orderCustomer._id,
                note: 'Public Storefront Order'
            });
        }

        if (!Number.isFinite(calculatedSubtotal)) {
            throw fault('INVALID_CHECKOUT');
        }

        // =========================
        // PROMOTION / COUPON
        // =========================
        let eligibleProductIds;
        let discountAmount = 0;
        let finalShippingCost = normalizedShippingCost;
        let promotionSnapshot = null;

        const cleanPromotionCode = promotionCode?.trim()?.toUpperCase();

        if (cleanPromotionCode) {
            const promotionResult = await evaluatePromotion({
                shopId: shop._id,
                code: cleanPromotionCode,
                subtotal: calculatedSubtotal,
                items: promotionItems,
                customerId: orderCustomer._id,
                guestPhone: normalizedCustomerPhone,
                session
            });

            if (!promotionResult.valid) {
                throw fault('INVALID_PROMOTION');
            }

            discountAmount = promotionResult.discountAmount || 0;
            eligibleProductIds = promotionResult.eligibleProductIds;

            if (promotionResult.freeShipping) {
                finalShippingCost = 0;
            }

            promotionSnapshot = {
                code: promotionResult.promotion.code,
                type: promotionResult.promotion.type,
                discountAmount,
                freeShipping: Boolean(promotionResult.freeShipping)
            };
        }

        // =========================
        // FINAL TOTAL
        // =========================
        const totalAmount = totalPaisa({
            subtotal: calculatedSubtotal, discount: discountAmount, shipping: finalShippingCost
        }) / 100;

        // =========================
        // CREATE ORDER
        // =========================
        const [newOrder] = await Order.create([{
            shop_id: shop._id,
            customer: orderCustomer._id,
            checkoutIdentity: buildCheckoutIdentity(orderCustomer),
            items: snapshotCouponDiscounts(itemsWithSecurePrices, discountAmount, eligibleProductIds),
            pricing: {
                subtotal: calculatedSubtotal,
                discount: discountAmount,
                shipping: finalShippingCost,
                tax: 0,
                total: totalAmount
            },
            promotion: promotionSnapshot,
            shipping: {
                zone: deliveryRate.zone,
                rateSnapshot: { ...deliveryRate, discount: deliveryRate.originalCharge - finalShippingCost, finalCharge: finalShippingCost },
                cost: finalShippingCost,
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

        // =========================
        // PROMOTION USAGE COUNT
        // =========================
        if (promotionSnapshot?.code) {
            await Promotion.updateOne(
                {
                    shop_id: shop._id,
                    code: promotionSnapshot.code
                },
                {
                    $inc: { usageCount: 1 }
                }
            ).session(session);
        }

        // =========================
        // INVENTORY LOGS
        // =========================
        const logsWithRef = logsToInsert.map(log => ({
            ...log,
            referenceId: newOrder._id
        }));
        if (logsWithRef.length > 0) {
            await InventoryLog.insertMany(logsWithRef, { session });
        }

        return {
            order: newOrder, proofUntil: proof.proofUntil,
            afterCommit: [
                () => reportingCache.delPattern('admin:dashboard-overview:' + shop._id + ':*'),
                () => enqueueLowStockAlertsForLogs(logsWithRef),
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
                        images: { $slice: ['$images', 1] },
                        pricing: PUBLIC_PRODUCT_CARD_PROJECT.pricing,
                        averageRating: 1,
                        numReviews: 1,
                        totalStock: PUBLIC_PRODUCT_CARD_PROJECT.totalStock,
                        variantCount: PUBLIC_PRODUCT_CARD_PROJECT.variantCount,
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
            select: '_id images',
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
    session.startTransaction();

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

        const order = await Order.findOne(buildPublicOrderQuery(orderLookup, shopId)).session(session);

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

        const cancelledAt = new Date();
        const updatedOrder = await Order.findOneAndUpdate(
            {
                _id: order._id,
                shop_id: shopId,
                isDeleted: false,
                status: 'Pending'
            },
            {
                $set: {
                    status: 'Cancelled',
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
        await reportingCache.delPattern(`admin:dashboard-overview:${shopId}:*`);

        await Promise.all([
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

        const refundMessage = order.payment?.status === 'Paid'
            ? ' Your order was cancelled. Refund processing may take time.'
            : '';

        return res.status(200).json({
            success: true,
            message: `Order cancelled successfully.${refundMessage}`,
            data: {
                orderId: order._id,
                status: 'Cancelled',
                cancelledBy: 'customer',
                cancelledAt
            }
        });
    } catch (err) {
        if (session.inTransaction()) await session.abortTransaction();
        return orderError(req, res, 500, 'ORDER_CANCEL_UNAVAILABLE', 'Could not confirm cancellation. Please check your order.');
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
            returnItems = buildReturnItemsFromOrder(order, parseMaybeJson(req.body.items, req.body.items));
            proof = buildProofFromFiles(req.files || {});
        } catch {
            return orderError(req, res, 400, 'INVALID_RETURN', 'Check return items, quantities and proof images.');
        }
        const refundAmount = money(returnItems.reduce((sum, item) => sum + paisa(item.refundAmount), 0));

        const request = await ReturnRequest.create({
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
                status: refundAmount > 0 ? 'Pending' : 'NotRequired',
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
