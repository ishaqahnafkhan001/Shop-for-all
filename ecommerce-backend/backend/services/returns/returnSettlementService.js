const Order = require('../../models/Order');
const { restoreVariantStock } = require('../inventoryStockService');
const ReturnRequest = require('../../models/ReturnRequest');
const InventoryLog = require('../../models/InventoryLog');
const { key, setReceiptAmounts, variantQuantities } = require('./refundValue');
const { ensureDeliveryFact, recordRestockFact } = require('../orders/financialFactService');
const invalid = message => Object.assign(new Error(message), { statusCode: 400 });
const loadOrder = async (request, shopId, session) => {
    const order = await Order.findOne({ _id: request.order_id, shop_id: shopId, customer: request.customer_id,
        isDeleted: false, status: 'Delivered', financeCorrectionHold: { $ne: true } })
        .select('+payment.verifiedCollection').session(session);
    if (!order) throw invalid('Original order record is unavailable. Review its financial history before proceeding.');
    if (!order.shipping?.deliveredAt && !order.deliveryFactId) throw invalid('Confirm the original delivery date before processing this return.');
    return order;
};
const validateQuantities = (originals, items) => {
    const delivered = variantQuantities(originals);
    const quantities = variantQuantities(items);
    for (const [id, quantity] of quantities) {
        if (!delivered.has(id) || quantity > delivered.get(id)) {
            throw invalid('Returned quantity exceeds the remaining quantity on this order.');
        }
    }
    return [...delivered].every(([id, quantity]) => quantities.get(id) === quantity);
};
const receiveReturnInventory = async ({ request, receiptItems, shopId, userId, session }) => {
    if (request.receivedAt || request.inventoryRestoredAt) throw invalid('Receipt is already recorded and cannot be restocked twice.');
    if (!['Approved', 'Received'].includes(request.status)) throw invalid('Approve this return before recording receipt.');
    if (!Array.isArray(receiptItems) || receiptItems.length !== request.items.length) throw invalid('Specify the sellable quantity for every return item.');
    const decisions = new Map(receiptItems.map(item => [key(item), item]));
    if (decisions.size !== request.items.length || new Set(request.items.map(key)).size !== request.items.length) {
        throw invalid('Receipt items must be unique.');
    }
    const order = await loadOrder(request, shopId, session);
    const delivery = await ensureDeliveryFact(order, session);
    const previous = await ReturnRequest.find({ shop_id: shopId, order_id: order._id, _id: { $ne: request._id },
        $or: [{ receivedAt: { $ne: null } }, { inventoryRestoredAt: { $ne: null } }] }).session(session).lean();
    const fullyReturned = validateQuantities(delivery.snapshot.items, [...previous.flatMap(row => row.items), ...request.items]);
    setReceiptAmounts(order, request, previous);
    const logs = [];
    for (const item of request.items) {
        const decision = decisions.get(key(item));
        const quantity = decision?.restockQuantity;
        if (!Number.isInteger(quantity) || quantity < 0 || quantity > item.quantity) throw invalid('Sellable quantity must be a whole number between zero and the received quantity.');
        const note = String(decision.dispositionNote || '').trim().slice(0, 300);
        if (quantity < item.quantity && note.length < 3) throw invalid('Explain why the remaining units cannot be restocked.');
        item.restockQuantity = quantity; item.dispositionNote = note;
        if (!quantity) continue;
        const { productId, variantId } = item;
        const balance = await restoreVariantStock({ productId, variantId, quantity, shopId, session }).catch(error => {
            if (error.code !== 'INVENTORY_REVIEW_REQUIRED') throw error;
            throw invalid('The inventory balance needs review. Record zero sellable units and a disposition reason if the item cannot be restocked.');
        });
        logs.push({ shop_id: shopId, productId, variantId, change: quantity, ...balance,
            type: 'RETURN', referenceId: order._id, user: userId, reason: 'sellable_return',
            idempotencyKey: `return:${request._id}:${productId}:${variantId}`,
            note: `Return ${request._id}: sellable units received` });
    }
    if (logs.length) await InventoryLog.insertMany(logs, { session });
    request.receivedAt = new Date(); request.receiptRecordedBy = userId; request.status = 'Received';
    if (logs.length) { request.inventoryRestoredAt = request.receivedAt; request.inventoryRestoredBy = userId; }
    await recordRestockFact({ order, request, session });
    if (fullyReturned) order.status = 'Returned';
    order.refundRevision = Number(order.refundRevision || 0) + 1;
    await order.save({ session });
    return { restored: logs.length > 0, logs };
};
module.exports = { receiveReturnInventory };
