'use strict';

const { Types } = require('mongoose');
const { checkRecords, windowRef, windowLabel, windowStart, overlaps } = require('@scaleup/storefront-theme/journeys');
const Order = require('../../models/Order');
const { fault } = require('./checkoutExecution');

function liveWindows(windows, now = Date.now()) {
    if (!Array.isArray(windows) || !windows.length) return [];
    const errors = [];
    checkRecords('boxly', { windows }, errors);
    return errors.length ? [] : windows.filter(w => windowStart(w) > now);
}

function availability(windows, bookings) {
    return windows.map(w => ({
        ref: windowRef(w), label: windowLabel(w),
        remaining: Math.max(0, w.boxes - bookings.reduce((n,row) =>
            n + (overlaps(w,row._id) ? row.boxes : 0), 0))
    }));
}

// One accepted container line reserves one place. Read even archived orders
// and count overlapping intervals after a merchant edits or replaces a slot.
// A pre-handoff cancellation releases the place without a second write.
async function openings(shopId, session, windows) {
    if (!windows.length) return [];
    if (!session?.inTransaction()) throw fault('CHECKOUT_RETRYABLE');
    const dates = [...new Set(windows.map(w => w.date))];
    const bookings = await Order.aggregate([
        { $match: { shop_id: new Types.ObjectId(shopId), status: { $ne:'Cancelled' },
            'items.selection.deliveryDate': { $exists:true, $in:dates } } },
        { $unwind:'$items' },
        { $match: { 'items.selection.kind':'boxly', 'items.selection.role':'box',
            'items.selection.deliveryDate': { $in:dates } } },
        { $group: { _id: { date:'$items.selection.deliveryDate', start:'$items.selection.deliveryStart',
            end:'$items.selection.deliveryEnd' }, boxes:{ $sum:1 } } }
    ]).session(session);
    return availability(windows, bookings);
}

// Both checkout controllers call admission.fence() on this shop before
// transaction commit. Concurrent orders therefore cannot both commit against
// the last opening: the losing snapshot retries this read. A quote, failed
// transaction or replay never creates an additional reservation.
async function resolveDelivery({ shopId, session, windows, requests }) {
    const slots = liveWindows(windows).filter(w => requests.some(r => r.ref === windowRef(w)));
    const counts = await openings(shopId, session, slots);
    for (const { ref, index, details } of requests) {
        const slot = slots.find(w => windowRef(w) === ref);
        const count = counts.find(row => row.ref === ref);
        if (!slot || !count?.remaining || windowStart(slot) <= Date.now()) {
            throw Object.assign(fault('BOX_WINDOW'), { selectionIndex:index });
        }
        count.remaining--;
        Object.assign(details, { deliveryRef:ref, deliveryWindow:count.label,
            deliveryDate:slot.date, deliveryStart:slot.start, deliveryEnd:slot.end });
    }
}

module.exports = { availability, liveWindows, openings, resolveDelivery };
