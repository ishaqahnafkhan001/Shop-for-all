'use strict';

const boundedTransaction = require('../boundedTransaction');
const mongoose = require('mongoose');
const { isDeepStrictEqual } = require('node:util');
const User = require('../../models/User');
const Shop = require('../../models/Shop');
const { publishedChapterIds } = require('../products/publicChapter');
const { authorizeSale } = require('../billing/orderAccess');
const { checkAuthenticatedBuyer } = require('./checkoutIdentity');
const { fault, rejectCheckout } = require('./checkoutExecution');

// Persist references only, never customer artwork or the text of a sample.
// Discard records that have disappeared on reads, but reject invalid writes.
function libraryData(kind, input, settings, write) {
    const rows = kind === 'pitstop' ? settings?.vehicles : settings?.records;
    const allowed = new Map((rows || []).map(row => [row.id, row]));
    const reject = () => { throw fault('SELECTION_UNAVAILABLE'); };
    if (write && (!input || typeof input !== 'object' || Array.isArray(input) ||
        !Array.isArray(kind === 'pitstop' ? input.vehicleIds : input.bookIds))) reject();
    const select = list => {
        if (!Array.isArray(list) || list.length > 80) reject();
        const ids = new Set(list.filter(id => allowed.has(id)));
        if (write && ids.size !== list.length) reject();
        return [...ids];
    };
    if (kind === 'pitstop') {
        const vehicleIds = select(input?.vehicleIds ?? []);
        const activeVehicleId = allowed.has(input?.activeVehicleId) ? input.activeVehicleId : '';
        if (write && input?.activeVehicleId && !activeVehicleId) reject();
        return { vehicleIds, activeVehicleId };
    }
    const bookIds = select(input?.bookIds ?? []);
    const submitted = input?.bookmarks ?? {};
    if (typeof submitted !== 'object' || Array.isArray(submitted)) reject();
    const bookmarks = Object.entries(submitted).filter(([id, index]) => {
        const row = allowed.get(id);
        const count = row?.pages?.length || (row?.sample?.trim() ? row.sample.split(/\r?\n---\r?\n/).length : 0);
        const ok = Number.isSafeInteger(index) && index >= 0 && index < count;
        if (write && !ok) reject();
        return ok;
    });
    return { bookIds, bookmarks: Object.fromEntries(bookmarks) };
}

async function handler(req, res) {
    res.set('Cache-Control', 'private, no-store');
    const kind = req.params.kind;
    const shopId = req.tenantId;
    const write = req.method === 'POST';
    if (!['chapter', 'pitstop'].includes(kind)) return res.sendStatus(404);
    try {
        const data = await boundedTransaction(mongoose.connection, async session => {
            const buyer = await checkAuthenticatedBuyer({ shopId, user: req.user, session });
            const admission = await authorizeSale(shopId, session);
            if (!admission.permitsSelections(shopId, session)) throw fault('SELECTION_RESTRICTED');
            const shop = await Shop.findById(shopId).select('theme.studio theme.presentationVariant').session(session).lean();
            if (shop?.theme?.presentationVariant !== kind) throw fault('SELECTION_UNAVAILABLE');
            const filter = {
                _id: buyer._id, shop_id: shopId, account_id: buyer.account_id,
                membership_id: buyer.membership_id, role: 'Customer', status: 'Active'
            };
            const conditional = write && Object.hasOwn(req.body || {}, 'expectedLibrary');
            const stored = (!write || conditional) && await User.findOne(filter).select('shopperLibrary').session(session).lean();
            const input = write ? req.body : stored?.shopperLibrary?.[kind];
            const settings = shop.theme.studio?.[kind];
            if (kind === 'chapter' && Array.isArray(settings?.records)) {
                const published = new Set(await publishedChapterIds(shopId, settings.records, session));
                settings.records = settings.records.filter(row => published.has(row.productId));
            }
            // Compare the visible selection inside the same transaction as the replacement.
            // Concurrent updates retry this check against the new snapshot.
            if (conditional) {
                const expected = req.body.expectedLibrary;
                if (expected?.customerId !== String(buyer._id)) throw fault('CHECKOUT_AUTH_EXPIRED');
                const current = libraryData(kind, stored?.shopperLibrary?.[kind], settings, false);
                if (!isDeepStrictEqual(expected.data, current)) throw fault('SELECTION_UNAVAILABLE');
            }
            const result = libraryData(kind, input, settings, write);
            if (write) {
                const changed = await User.updateOne(filter, { $set: { ['shopperLibrary.' + kind]: result } }, { session });
                if (changed.matchedCount !== 1) throw fault('CHECKOUT_AUTH_EXPIRED');
            }
            return result;
        }, { readConcern: { level: 'snapshot' }, timeoutMS: 5000 });
        return res.status(200).json({ success: true, customerId: String(req.user._id), data });
    } catch (error) {
        return rejectCheckout(req, res, error);
    }
}

module.exports = { handler, libraryData };
