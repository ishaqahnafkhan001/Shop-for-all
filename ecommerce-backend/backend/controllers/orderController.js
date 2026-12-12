const logger = require('../services/logger');
const { executeCheckout, rejectCheckout, fault } = require('../services/checkout/checkoutExecution');
const { checkAuthenticatedBuyer, buildCheckoutIdentity } = require('../services/checkout/checkoutIdentity');
const { beforeCancellation, restoreCancelledOrderInventory, shippingTransition } = require('../services/orders/shipmentSafety');
const { ensureDeliveryFact } = require('../services/orders/financialFactService');
const { assertFulfillment, totalPaisa } = require('../services/orders/codPolicy');
const { snapshotCouponDiscounts } = require('../services/orders/reportingMetrics');
const { getOrderShippingRate } = require('../services/orders/shippingRateService');
const reportingCache = require('../services/cacheService');
const Order = require('../models/Order');
const Product = require('../models/Product');
const mongoose = require('mongoose');
const { createOrderSchema, updateOrderStatusSchema } = require('../validations/orderValidation');
const InventoryLog = require('../models/InventoryLog');
const Shop = require('../models/Shop'); // Make sure to import your Shop model
const { logAudit } = require('../services/auditLogService');
const { decrementVariantStockAtomically } = require('../services/inventoryStockService');
const ConsentLog = require('../models/ConsentLog');
const { recordCheckoutMarketingConsent } = require('../services/marketing/marketingPreferenceService');
const { dispatch } = require('../services/orders/shipmentIntent');
const {
    sanitizeOrderDetailForCustomer,
    sanitizeOrdersForCustomer
} = require('../services/orderPrivacyService');
const {
    getCustomerOrders,
    getCustomerOrderById,
    getShopOrdersPage
} = require('../services/orders/orderQueryService');
const {
    buildOrderLineItem,
    add, toTaka, applyPromotionToTotals,
    incrementPromotionUsage
} = require('../services/orders/orderPricingService');
const {
    buildStatusUpdate,
    shouldBlockStatusUpdateForStockRestoration
} = require('../services/orders/orderStatusService');
const {
    notifyCustomerOrderStatus,
    enqueueOrderReceipt
} = require('../services/orders/orderEmailService');
const {
    enqueueLowStockAlertsForLogs
} = require('../services/inventoryLowStockAlertService');
const { getScheduledSaleLinePrice } = require('../services/sales/scheduledSaleService');
const {
    getDashboardStatsData,
    getDashboardOverviewResponse,
    getRevenueAnalyticsData
} = require('../services/orders/orderAnalyticsService');
const { consumeCheckoutPhoneProof } = require('../services/checkout/checkoutOtpService');
const { getShopPlanAccess } = require('../services/billing/planAccessService');



exports.syncOrderToPathao = (req, res) => dispatch(req, res, 'pathao', req.body || {});

const customerSessionRequired = (req, res) => res.status(403).json({
    success: false, code: 'CUSTOMER_AUTH_REQUIRED', requestId: req.id,
    error: 'Please sign in as a customer to access your orders.'
});

exports.getMyOrders = async (req, res) => {
    try {
        res.set('Cache-Control', 'private, no-store');
        const buyer = await checkAuthenticatedBuyer({ shopId: req.tenantId, user: req.user });

        const orders = await getCustomerOrders({
            customerId: buyer._id,
            shopId: req.tenantId
        });

        res.status(200).json({
            success: true,
            count: orders.length,
            data: sanitizeOrdersForCustomer(orders)
        });
    } catch (error) {
        if (error.code === 'CHECKOUT_AUTH_EXPIRED') return customerSessionRequired(req, res);
        res.status(500).json({
            success: false,
            code: 'ORDER_HISTORY_UNAVAILABLE',
            requestId: req.id,
            error: 'Could not fetch orders at this time.'
        });
    }
};

// @desc    Get a single order by its ID (for the invoice view)
// @route   GET /api/v1/storefront/:subdomain/my-orders/:orderId
// @access  Private (Customer only)
exports.getOrderById = async (req, res) => {
    try {
        res.set('Cache-Control', 'private, no-store');
        const orderId = req.params.orderId;
        const buyer = await checkAuthenticatedBuyer({ shopId: req.tenantId, user: req.user });
        if (!mongoose.isObjectIdOrHexString(orderId)) {
            return res.status(400).json({ success: false, code: 'INVALID_ORDER_ID', requestId: req.id, error: 'Invalid order ID.' });
        }

        const order = await getCustomerOrderById({
            orderId,
            customerId: buyer._id,
            shopId: req.tenantId
        });

        if (!order) {
            return res.status(404).json({
                success: false,
                code: 'ORDER_NOT_FOUND',
                requestId: req.id,
                error: 'Order not found'
            });
        }

        res.status(200).json({
            success: true,
            data: sanitizeOrderDetailForCustomer(order)
        });
    } catch (error) {
        if (error.code === 'CHECKOUT_AUTH_EXPIRED') return customerSessionRequired(req, res);
        res.status(500).json({
            success: false,
            code: 'ORDER_DETAIL_UNAVAILABLE',
            requestId: req.id,
            error: 'Could not fetch order details.'
        });
    }
};

exports.createOrder = async (req, res) => {
    const { error, value } = createOrderSchema.validate(req.body);
    if (error || !value) return rejectCheckout(req, res, fault('INVALID_CHECKOUT'));
    const { items, shipping, payment, promotionCode, source, consent, checkoutSessionId, phoneVerificationToken } = value;
    const shopId = req.tenantId;
    const userId = req.user?._id;
    return executeCheckout({ req, res, shopId, guest: false, place: async (session, checkoutIdempotencyKey, checkDeadline) => {
        const customer = await checkAuthenticatedBuyer({ shopId, user: req.user, session });
        const deliveryRate = await getOrderShippingRate({ shopId, district: shipping.address.city, legacyZone: shipping.zone, token: shipping.quoteToken, session });

        const proof = await consumeCheckoutPhoneProof({
            shopId,
            phone: shipping.address.phone,
            checkoutSessionId,
            items,
            verificationToken: phoneVerificationToken,
            session
        });

        let subtotalPaisa = 0;
        const orderItems = [];
        const promotionItems = [];
        const inventoryLogs = [];

        // ✅ Process each item
        const admission = await require('../services/billing/orderAccess').authorizeSale(shopId, session, promotionCode);
        const { byId, lines, saleContext } = await require('../services/checkout/checkoutCatalog').checkoutCatalog({
            items, shopId: shopId, session, checkDeadline
        });
        for (const { item, index, id } of lines) {
            checkDeadline();
            const product = byId.get(id);

            if (!product) throw fault('INVALID_CHECKOUT');
            if (!product.isActive || product.status !== 'Published') {
                throw fault('INVALID_CHECKOUT');
            }

            const variant = product.variants.id(item.variantId);
            if (!variant) throw fault('INVALID_CHECKOUT');
            if (!variant.isActive || variant.status !== 'active') {
                throw fault('INVALID_CHECKOUT');
            }

            const stockUpdate = await decrementVariantStockAtomically({
                timeoutMS: checkDeadline(),
                product,
                shopId,
                variantId: variant._id,
                quantity: item.quantity,
                session
            });

            const beforeStock = stockUpdate.beforeStock;
            const afterStock = stockUpdate.afterStock;

            const scheduledSalePrice = admission.scheduledSales && await getScheduledSaleLinePrice({
                admission, saleContext,
                shopId,
                product,
                variant,
                session
            });

            const lineItem = buildOrderLineItem({
                product,
                variant,
                item,
                unitPriceOverride: scheduledSalePrice?.unitPrice,
                scheduledSale: scheduledSalePrice?.scheduledSale || null
            });
            subtotalPaisa = add(subtotalPaisa, lineItem.subtotalPaisa);
            promotionItems[index] = lineItem.promotionItem;
            orderItems[index] = lineItem.orderItem;

            // ✅ Stage inventory log (referenceId filled after order created)
            inventoryLogs[index] = {
                shop_id: shopId,
                productId: product._id,
                variantId: variant._id,
                change: -item.quantity,
                type: 'ORDER',
                referenceId: null,
                beforeStock,
                afterStock,
                user: userId,
                note: 'Order placed'
            };
        }

        const subtotal = toTaka(subtotalPaisa);
        const promotionTotals = await applyPromotionToTotals({
            shopId,
            code: promotionCode,
            subtotal,
            items: promotionItems,
            customerId: userId,
            shippingCost: deliveryRate.originalCharge,
            session
        });
        const { discountAmount, shippingCost, promotionSnapshot } = promotionTotals;

        const totalAmount = toTaka(totalPaisa({ subtotal, discount: discountAmount, shipping: shippingCost }));

        // ✅ Create order
        const [order] = await Order.create([{
            shop_id: shopId,
            customer: userId,
            checkoutIdentity: buildCheckoutIdentity(customer),
            items: snapshotCouponDiscounts(orderItems, discountAmount, promotionTotals.eligibleProductIds),
            pricing: {
                subtotal,
                discount: discountAmount,
                shipping: shippingCost,
                total: totalAmount
            },
            promotion: promotionSnapshot,
            payment: {
                method: payment.method,
                status: 'Pending'
            },
            shipping: {
                zone: deliveryRate.zone,
                rateSnapshot: { ...deliveryRate, discount: deliveryRate.originalCharge - shippingCost, finalCharge: shippingCost },
                cost: shippingCost,
                address: shipping.address
            },
            status: 'Pending',
            source: source || 'direct',
            checkoutIdempotencyKey
        }], { session });
        await ConsentLog.create([{
            shop_id: shopId,
            customer_id: userId,
            order_id: order._id,
            type: 'checkout_policy',
            version: consent.version || 'checkout_policy_v1',
            acceptedAt: new Date(),
            ip: req.ip || req.headers['x-forwarded-for'] || '',
            userAgent: req.headers['user-agent'] || ''
        }], { session });
        if (consent.marketingEmailOptIn === true) {
            await recordCheckoutMarketingConsent({
                shopId, customerId: userId, orderId: order._id,
                ip: req.ip, userAgent: req.headers['user-agent'], session
            });
        }
        await enqueueOrderReceipt({ shopId, order, customer, session });

        await incrementPromotionUsage({ shopId, promotionSnapshot, session });

        // ✅ Link inventory logs to the new order
        const logsWithRef = inventoryLogs.map((log, index) => ({
            ...log,
            reason: 'order_accepted',
            idempotencyKey: `order:${order._id}:${index}`,
            referenceId: order._id
        }));
        await InventoryLog.insertMany(logsWithRef, { session });

        await admission.fence();
        return {
            order: order, proofUntil: proof.proofUntil,
            afterCommit: [
                () => reportingCache.delPattern('admin:dashboard-overview:' + shopId + ':*'),
                () => enqueueLowStockAlertsForLogs(logsWithRef, byId),
                () => logAudit({
                    req, shop_id: shopId, action: 'order.created_after_phone_verification',
                    entityType: 'Order', entityId: order._id,
                    entityLabel: 'Order #' + String(order._id).slice(-6).toUpperCase(), severity: 'info'
                })
            ]
        };
    } });
};



// PATCH /api/admin/orders/:id/cancel. The customer path additionally
// requires an action-specific proof and is limited to Pending orders.
exports.cancelOrder = async (req, res) => {
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';
    if (!reason || reason.length > 160 || !mongoose.isObjectIdOrHexString(req.params.id)) {
        return res.status(400).json({ success: false, code: 'INVALID_CANCELLATION', requestId: req.id });
    }
    const shopId = req.tenantId;
    try {
        const logs = await mongoose.connection.transaction(async session => {
            const order = await Order.findOne({ _id: req.params.id, shop_id: shopId, isDeleted: false })
                .select('+payment.verifiedCollection').session(session).lean();
            if (!order) throw Object.assign(new Error('Order not found'), { statusCode: 404 });
            await beforeCancellation(order, session);
            const cancelledAt = new Date();
            const result = await Order.updateOne({ _id: order._id, shop_id: shopId, isDeleted: false,
                status: order.status, shipmentVersion: order.shipmentVersion }, {
                $set: { status: 'Cancelled', shipmentState: 'cancelled',
                    cancellation: { cancelledBy: 'vendor', reason, cancelledAt } },
                $push: { timeline: { type: 'order.cancelled', actorType: 'vendor', reason,
                    message: 'Merchant cancelled before courier handoff.', createdAt: cancelledAt } }
            }, { session });
            if (result.modifiedCount !== 1) throw Object.assign(new Error('Conflict'), { statusCode: 409 });
            return restoreCancelledOrderInventory({ order, shopId, userId: req.user._id, session });
        }, { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' }, timeoutMS: 12000 });
        await Promise.allSettled([reportingCache.delPattern('admin:dashboard-overview:' + shopId + ':*'),
            enqueueLowStockAlertsForLogs(logs), logAudit({ req, shop_id: shopId, action: 'order.cancelled_by_vendor',
                entityType: 'Order', entityId: req.params.id, after: { status: 'Cancelled' } })]);
        return res.status(200).json({ success: true, message: 'Order cancelled and stock restored' });
    } catch (error) {
        const status = [404, 409].includes(error.statusCode) ? error.statusCode : 503;
        const code = status === 404 ? 'ORDER_NOT_FOUND' : status === 503 ? 'ORDER_CANCEL_UNAVAILABLE' :
            error.code === 'SHIPMENT_REVIEW_REQUIRED' ? error.code : 'ORDER_CANCEL_NOT_ALLOWED';
        return res.status(status).json({ success: false, code, requestId: req.id,
            error: 'Check the current order and shipment before continuing.' });
    }
};


/**
 * @desc    Get all orders for a shop (admin view)
 * @route   GET /api/admin/orders
 * @access  Private (Admin)
 */
exports.getShopOrders = async (req, res) => {
    try {
        const shopId = req.tenantId;
        const { orders, pagination } = await getShopOrdersPage({
            shopId,
            page: req.query.page,
            limit: req.query.limit,
            filters: {
                search: req.query.search,
                status: req.query.status,
                paymentStatus: req.query.paymentStatus,
                courierStatus: req.query.courierStatus,
                dateFrom: req.query.dateFrom,
                dateTo: req.query.dateTo,
                sort: req.query.sort
            }
        });

        res.status(200).json({
            success: true,
            data: orders,
            pagination
        });

    } catch (err) {
        logger.error('order_list_failed', { requestId: req.id, error: err });
        res.status(500).json({ success: false, error: "Failed to fetch orders" });
    }
};


/**
 * @desc    Update the status of a specific order
 * @route   PATCH /api/admin/orders/:id/status
 * @access  Private (Admin)
 */
exports.updateOrderStatus = async (req, res) => {
    const session = await mongoose.startSession();
    try {
        // FIX: actually run the Joi validation that was previously only commented about
        const { error, value } = updateOrderStatusSchema.validate(req.body);
        if (error) {
            return res.status(400).json({ success: false, error: error.details[0].message });
        }

        const shopId = req.tenantId;
        const { status, notifyCustomer, emailSubject, emailMessage } = value;

        // ✅ Prevent bypassing the stock restoration logic
        if (shouldBlockStatusUpdateForStockRestoration(status)) {
            return res.status(400).json({
                success: false,
                error: "To cancel or return an order, please use the dedicated cancel/return endpoints so stock is properly restored."
            });
        }

        let previousOrder, order;
        await session.withTransaction(async () => {
            previousOrder = await Order.findOne({ _id: req.params.id, shop_id: shopId, isDeleted: false })
                .select('+payment.verifiedCollection').session(session).lean();
            if (!previousOrder) throw Object.assign(new Error('Order not found or access denied'), { statusCode: 404 });
            if (['Cancelled', 'Returned'].includes(previousOrder.status) || (previousOrder.shipping?.deliveredAt && status !== 'Delivered')) {
                throw Object.assign(new Error('Completed or cancelled orders cannot return to fulfillment. Use the dedicated return workflow for delivered items.'), { statusCode: 400 });
            }
            assertFulfillment(previousOrder, status);
            const update = { ...buildStatusUpdate(status), ...await shippingTransition(previousOrder, status, session) };
            if (update['shipping.deliveredAt']) update['shipping.deliveredAt'] = { $ifNull: ['$shipping.deliveredAt', update['shipping.deliveredAt']] };
            order = await Order.findOneAndUpdate({ _id: req.params.id, shop_id: shopId, isDeleted: false },
                [{ $set: update }], { new: true, updatePipeline: true, session });
            if (status === 'Delivered') {
                await ensureDeliveryFact(order, session, previousOrder.shipping?.deliveredAt ? 'existing_delivery_record' : 'delivery_transition');
                await order.save({ session });
            }
        });
        await order.populate({ path: 'customer', match: { shop_id: shopId, role: 'Customer' }, select: 'fullName email' });

        await reportingCache.delPattern(`admin:dashboard-overview:${shopId}:*`);
        const statusChanged = previousOrder?.status !== order.status;
        let emailResult = { sent: false };

        if (statusChanged && notifyCustomer) {
            try {
                emailResult = await notifyCustomerOrderStatus({
                    shopId,
                    order,
                    status: order.status,
                    subject: emailSubject,
                    message: emailMessage
                });
            } catch (emailError) {
                emailResult = { sent: false, reason: 'provider_rejected' };
                console.warn('Order status email failed:', { code: emailError?.code || emailError?.name || 'MAIL_ERROR' });
            }
        }

        await logAudit({
            req,
            shop_id: shopId,
            action: 'order.status_updated',
            entityType: 'Order',
            entityId: order._id,
            entityLabel: `Order #${String(order._id).slice(-6).toUpperCase()}`,
            before: { status: previousOrder?.status },
            after: {
                status: order.status,
                customerNotified: Boolean(emailResult.sent)
            }
        });

        res.status(200).json({
            success: true,
            message: `Order status updated to "${status}"`,
            notification: emailResult,
            data: order
        });

    } catch (err) {
        logger.error('order_update_failed', { requestId: req.id, error: err });
        res.status(err.statusCode || 500).json({ success: false, error: err.statusCode ? err.message : "Failed to update order status" });
    } finally { await session.endSession(); }
};


/**
 * @desc    Get dashboard overview stats for a shop
 * @route   GET /api/admin/dashboard-stats
 * @access  Private (Admin)
 */
exports.getDashboardStats = async (req, res) => {
    try {
        const result = await getDashboardStatsData(req.tenantId);
        return res.status(200).json({
            success: true,
            data: result
        });

    } catch (err) {
        console.error("Dashboard stats error:", err);
        return res.status(500).json({
            success: false,
            error: "Failed to fetch dashboard statistics"
        });
    }
};

exports.getDashboardOverview = async (req, res) => {
    try {
        const planAccess = req.planAccess || await getShopPlanAccess(req.tenantId);
        const response = await getDashboardOverviewResponse(req.tenantId, {
            topProducts: Boolean(planAccess.features.dashboardTopProducts),
            lowStockAlerts: Boolean(planAccess.features.lowStockAlerts),
            revenueTrends: Boolean(planAccess.features.analytics),
            customerMetrics: Boolean(planAccess.features.customerSection)
        }, req.query);
        res.status(200).json(response);
    } catch (err) {
        console.error("Dashboard overview error:", err);
        res.status(err.statusCode || 500).json({ success: false, error: err.statusCode ? err.message : "Failed to fetch dashboard overview" });
    }
};


/**
 * @desc    Get detailed revenue analytics with optional month/year filter
 * @route   GET /api/admin/inventory/revenue/analytics?month=3&year=2025
 * @access  Private (Admin)
 */
exports.getRevenueAnalytics = async (req, res) => {
    try {
        const { month, year } = req.query;
        const analytics = await getRevenueAnalyticsData({
            tenantId: req.tenantId,
            month,
            year
        });

        return res.status(200).json({
            success: true,
            data: analytics
        });

    } catch (err) {
        console.error("Revenue analytics error:", err);
        return res.status(500).json({
            success: false,
            error: "Failed to fetch revenue analytics"
        });
    }
};
