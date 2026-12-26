'use strict';

const mongoose = require('mongoose');
const { signProof, verifyProof } = require('../identity/proofMac');
const { consumeCheckoutPhoneProof } = require('./checkoutOtpService');
const { normalizeGuestContact, checkAuthenticatedBuyer } = require('./checkoutIdentity');
const { authorizeSale } = require('../billing/orderAccess');
const { validateCart, fault, rejectCheckout, digest } = require('./checkoutExecution');
const { getOrderShippingRate, districtKey } = require('../orders/shippingRateService');
const { normalizeBDPhone } = require('../../utils/phoneUtils');
const { transactionDeadline, acquireTransaction } = require('./checkoutWindow');
const { checkoutCatalog } = require('./checkoutCatalog');
const { sellableStock, consistentBalance } = require('../inventoryQuantity');
const { buildOrderLineItem, applyPromotionToTotals } = require('../orders/orderPricingService');
const { getScheduledSaleLinePrice } = require('../sales/scheduledSaleService');
const { snapshotCouponDiscounts } = require('../orders/reportingMetrics');
const { totalPaisa } = require('../orders/codPolicy');
const { parseTaka, add, toTaka } = require('../finance/money');
const { createOrderSchema, guestPaymentSchema } = require('../../validations/orderValidation');

const VERSION = 1;
const MAX_AGE = 5 * 60 * 1000;
const PURPOSE = 'checkout-agreement-v1';

function destination(body, phone) {
    const { shipping, shippingAddress, customer } = body;
    if ([shipping?.method, shipping?.deliveryMethod, body.deliveryMethod, body.shippingMethod]
        .some(value => value !== undefined && value !== 'delivery') || shipping?.pickup || body.pickup) {
        throw fault('SHIPPING_REVIEW_REQUIRED');
    }
    let address = shipping?.address || shippingAddress;
    if (typeof address === 'string') {
        const parts = address.split(',').map(part => part.trim()).filter(Boolean);
        address = { city: parts.pop(), addressLine: parts.join(', ') };
    }
    const required = (value, max) => {
        if (typeof value !== 'string' || !value.trim() || value.length > max) throw fault('INVALID_CHECKOUT');
        return value.trim();
    };
    return {
        fullName: required(address?.fullName || customer?.fullName, 160),
        addressLine: required(address?.addressLine || address?.address, 500),
        city: required(address?.city, 120), phone
    };
}

// One snapshot per attempt, including repeated variants. Rendering order and
// largest-remainder tie breaking always use the original line positions.
async function priceLines({ items, shopId, session, admission, checkDeadline = () => 4000 }) {
    validateCart(items);
    const catalog = await checkoutCatalog({ items, shopId, session, checkDeadline });
    const { byId, lines, saleContext } = catalog;
    const selections = admission.checkPrintPolicy || items.some(item => item.selection !== undefined)
        ? await require('./selections').resolveSelections({ shopId, session, items, admission }) : [];
    const checkSales = admission.scheduledSales && !admission.noScheduledSales?.(shopId, session);
    const promotionItems = [], orderItems = [], revisions = [];
    const demand = new Map();
    let subtotalPaisa = 0;
    for (const { item, index, id } of lines) {
        checkDeadline();
        const selection = selections[index];
        const unavailable = code => Object.assign(fault(code), selection ? { selectionIndex: index } : {});
        const product = byId.get(id);
        if (!product || !product.isActive || product.status !== 'Published') throw unavailable(selection ? 'PRODUCT_UNAVAILABLE' : 'INVALID_CHECKOUT');
        const variantId = item.variantId ?? item.selectedVariant?._id;
        if (!variantId) throw fault('INVALID_CHECKOUT');
        const matches = product.variants.filter(v => String(v._id) === String(variantId).toLowerCase());
        const variant = matches[0];
        if (matches.length !== 1 || variant.isActive !== true || variant.status !== 'active') throw unavailable(selection ? 'PRODUCT_UNAVAILABLE' : 'INVALID_CHECKOUT');
        if (!consistentBalance(variant)) throw unavailable('INVENTORY_REVIEW_REQUIRED');
        if (variant.inventory?.trackQuantity === false || variant.inventory?.allowOversell === true ||
            (variant.tax?.rate ?? 0) !== 0 || variant.tax?.taxCode) throw unavailable('PRODUCT_UNAVAILABLE');
        const key = id + '/' + variant._id;
        const required = (demand.get(key) || 0) + item.quantity;
        if (required > sellableStock(variant)) throw unavailable('OUT_OF_STOCK');
        demand.set(key, required);
        const winner = checkSales && await getScheduledSaleLinePrice({
            admission, saleContext, shopId, product, variant, session
        });
        const line = buildOrderLineItem({ product, variant, item, unitPriceOverride: winner?.unitPrice,
            scheduledSale: winner?.scheduledSale || null, customizationFee: selection?.fee });
        if (selection) line.orderItem.selection = selection;
        if (!Number.isFinite(line.orderItem.buyingPrice)) throw fault('INVALID_CHECKOUT');
        subtotalPaisa = add(subtotalPaisa, line.subtotalPaisa);
        orderItems[index] = line.orderItem;
        promotionItems[index] = line.promotionItem;
        // Inventory updates change stock independently of the customer's terms.
        revisions[index] = [parseTaka(variant.pricing?.price ?? variant.priceOverride ?? product.pricing.sellingPrice),
            product.pricing.discount ?? 0, variant.sku, variant.attributes?.map(({ name, value }) => [name, value]), winner?.scheduledSale || null];
        if (selection) revisions[index].push(digest([selection]));
    }
    return { ...catalog, revisions, promotionItems, orderItems, subtotal: toTaka(subtotalPaisa) };
}

function sign(terms, expiresAt) {
    const data = Buffer.from(JSON.stringify([VERSION, terms, Date.now(), expiresAt])).toString('base64url');
    return data + '.' + signProof(PURPOSE, data);
}

function verify(token, terms, replacement) {
    const changed = () => { throw Object.assign(fault('QUOTE_CHANGED'), { quote: replacement() }); };
    if (typeof token !== 'string' || token.length > 1024) changed();
    const parts = token.split('.');
    if (parts.length !== 2 || !verifyProof(PURPOSE, parts[0], parts[1])) changed();
    const [version, bound, issued, until] = JSON.parse(Buffer.from(parts[0], 'base64url').toString());
    if (version !== VERSION || issued > Date.now() || until <= issued || until > issued + MAX_AGE) changed();
    if (until <= Date.now()) throw Object.assign(fault('QUOTE_EXPIRED'), { quote: replacement() });
    if (bound !== terms) changed();
    return { version, terms, issued, until };
}

// A quote authenticates only these terms. The caller separately proves the
// actor, OTP, delivery policy and commercial access within this transaction.
async function agreement({ body, shopId, session, customer, address, deliveryRate, proofUntil, checkDeadline,
    preview = false }) {
    if (!session?.inTransaction()) throw fault('INVALID_CHECKOUT');
    if (body.promotionCode != null && (typeof body.promotionCode !== 'string' || body.promotionCode.length > 40)) {
        throw fault('INVALID_PROMOTION');
    }
    const code = body.promotionCode?.trim().toUpperCase() || '';
    const admission = await authorizeSale(shopId, session, code, deliveryRate);
    const cart = await priceLines({ shopId, session, admission, items: body.items, checkDeadline });
    const { subtotal, promotionItems, orderItems, revisions, saleContext } = cart;
    const promo = await applyPromotionToTotals({ shopId, session, code, admission, subtotal, items: promotionItems,
        customerId: customer?._id, accountId: customer?.account_id, guestPhone: address.phone,
        shippingCost: deliveryRate.originalCharge });
    const { discountAmount: discount, shippingCost: shipping, promotionSnapshot, lineDiscountsPaisa } = promo;
    const priced = lineDiscountsPaisa
        ? orderItems.map((line, i) => ({ ...line, couponDiscount: toTaka(lineDiscountsPaisa[i]) }))
        : snapshotCouponDiscounts(orderItems, discount, promo.eligibleProductIds);
    const total = totalPaisa({ subtotal, discount, shipping });
    const pricing = { subtotal, shipping, discount, tax: 0, total: toTaka(total) };
    const lines = priced.map(item => ({
        ...(item.selection ? { selection: require('../orderPrivacyService').publicSelection(item.selection) } : {}),
        productId: String(item.productId), variantId: String(item.variantId), quantity: item.quantity,
        title: item.title, attributes: item.attributes?.map(({ name, value }) => ({ name, value })),
        unitPaisa: parseTaka(item.price),
        discountPaisa: parseTaka(item.couponDiscount), saleId: item.scheduledSale?.saleId || null
    }));
    const summary = { currency: 'BDT', method: 'delivery', payment: 'COD', district: deliveryRate.district,
        policy: VERSION, lines, promotionCode: code, subtotalPaisa: parseTaka(subtotal), discountPaisa: parseTaka(discount),
        shippingPaisa: parseTaka(shipping), taxPaisa: 0, totalPaisa: total };
    const actor = customer ? ['account', customer._id, customer.account_id, customer.membership_id] :
        ['guest', body.customer.email.trim().toLowerCase(), body.customer.fullName.trim()];
    const terms = digest([VERSION, String(shopId), actor, body.checkoutSessionId, digest([body.phoneVerificationToken]),
        address.fullName, address.phone, address.addressLine, districtKey(address.city), deliveryRate,
        admission.pricingPolicy, revisions, promotionSnapshot, promo.expiresAt, summary]);
    const cutoffs = [Date.now() + MAX_AGE, +proofUntil];
    for (const {selection} of priced) {
        if (selection?.deliveryDate) {
            const { windowStart } = require('@scaleup/storefront-theme/journeys');
            cutoffs.push(windowStart({date:selection.deliveryDate, start:selection.deliveryStart}));
        }
    }
    for (const date of [deliveryRate.validUntil, promo.expiresAt, saleContext.nextStartAt, ...priced.map(l => l.scheduledSale?.endsAt)]) {
        if (date != null) cutoffs.push(+new Date(date));
    }
    const expiresAt = Math.min(...cutoffs);
    if (!Number.isSafeInteger(expiresAt) || expiresAt <= Date.now()) throw fault('QUOTE_EXPIRED');
    const quote = () => ({ ...summary, expiresAt, token: sign(terms, expiresAt) });
    if (preview) return quote();
    const accepted = verify(body.checkoutQuote, terms, quote);
    const assertCurrent = () => {
        admission.assertCurrent();
        if (Date.now() >= Math.min(expiresAt, accepted.until)) throw fault('QUOTE_EXPIRED');
    };
    return { ...cart, orderItems: priced, pricing, promotion: code ? promotionSnapshot : null,
        admission, assertCurrent, accepted };
}

const quoteHandler = guest => async (req, res) => {
    res.set('Cache-Control', 'no-store');
    let session, release;
    try {
        const shopId = req.tenantId;
        const input = (guest ? guestPaymentSchema : createOrderSchema).validate(req.body);
        if (!shopId || input.error) throw fault('INVALID_CHECKOUT');
        const body = guest ? req.body : input.value;
        validateCart(body.items);
        if (guest && (typeof body.customer?.fullName !== 'string' || !body.customer.fullName.trim() ||
            body.customer.fullName.length > 160)) throw fault('INVALID_CHECKOUT');
        const phone = guest ? normalizeGuestContact(body) : normalizeBDPhone(body.shipping.address.phone);
        const address = destination(body, phone);
        if (!phone || typeof body.phoneVerificationToken !== 'string' || body.phoneVerificationToken.length > 512 ||
            typeof body.checkoutSessionId !== 'string' || body.checkoutSessionId.length > 120) throw fault('INVALID_CHECKOUT');
        const deadline = transactionDeadline(res, 6000);
        release = await acquireTransaction(res, deadline);
        const checkDeadline = () => {
            const remaining = deadline - Date.now();
            if (res.destroyed || remaining <= 0) throw fault('CHECKOUT_RETRYABLE');
            return Math.min(remaining, 4000);
        };
        checkDeadline();
        session = await mongoose.startSession({ defaultTimeoutMS: Math.max(1, deadline - Date.now()) });
        checkDeadline();
        session.startTransaction({ readConcern: { level: 'snapshot' } });
        const customer = guest ? null : await checkAuthenticatedBuyer({ shopId, user: req.user, session });
        checkDeadline();
        const proof = await consumeCheckoutPhoneProof({ shopId, phone, items: body.items, readOnly: true,
            checkoutSessionId: body.checkoutSessionId, verificationToken: body.phoneVerificationToken, session });
        checkDeadline();
        const deliveryRate = await getOrderShippingRate({ shopId, district: address.city, token: body.shipping?.quoteToken, session });
        checkDeadline();
        const quote = await agreement({ body, shopId, address, customer, session, deliveryRate, checkDeadline,
            proofUntil: proof.proofUntil, preview: true });
        await session.abortTransaction();
        checkDeadline();
        return res.status(200).json({ success: true, quote });
    } catch (err) {
        if (!res.destroyed) return rejectCheckout(req, res, err);
    } finally {
        if (session?.inTransaction()) await session.abortTransaction().catch(() => {});
        try { if (session) await session.endSession(); }
        finally { release?.(); }
    }
};

module.exports = { quoteHandler, destination, agreement, priceLines };
