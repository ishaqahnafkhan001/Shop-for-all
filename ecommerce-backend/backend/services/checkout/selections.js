'use strict';

const mongoose = require('mongoose');
const Shop = require('../../models/Shop');
const { authorizeSale } = require('../billing/orderAccess');
const { publicSelection } = require('../orderPrivacyService');
const { validateCart, rejectCheckout, fault } = require('./checkoutExecution');
const { acquireTransaction, transactionDeadline } = require('./checkoutWindow');

function fail(line, code = 'SELECTION_UNAVAILABLE') {
    throw Object.assign(fault(code), { selectionIndex: line.index });
}

const validKey = value => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,120}$/.test(value);
const snapshot = (line, name, roleName) => {
    const { kind, groupId, recordId, role } = line.selection;
    return { kind, groupId, recordId, role, name, roleName };
};

// Each role is represented once. Repeated units belong on that role's line.
// A look may start with any merchant-defined base product.
function jora({ group, record, output }) {
    if (!record.slots?.length) fail(group[0]);
    const used = new Set();
    for (const line of group) {
        const role = line.selection.role;
        const slot = record.slots.find(entry => entry.id === role);
        if (used.has(role) || !slot?.productIds?.includes(line.productId) ||
            (slot.variantIds?.length && !slot.variantIds.includes(line.variantId))) fail(line);
        used.add(role);
        output[line.index] = {
            ...snapshot(line, record.name || record.occasion || 'Look', slot.name || role),
            occasion: record.occasion || ''
        };
    }
    if (record.slots.some((slot, i) => (slot.required || !i) && !used.has(slot.id))) fail(group[0]);
}

function pitstop({ group, record, output, settings }) {
    const line = group[0];
    if (group.length !== 1 || line.selection.role !== 'part' ||
        (record && record.productId !== line.productId)) fail(line);
    const requested = line.selection.vehicleId;
    const vehicle = settings?.vehicles?.find(v => v.id === requested);
    if (requested && !vehicle) fail(line);
    if (vehicle && record?.excludes?.includes(vehicle.id)) fail(line, 'FIT_INCOMPATIBLE');
    const confirmed = vehicle && record?.fits?.includes(vehicle.id);
    const status = record?.universal === true ? 'universal' : confirmed ? 'confirmed' : 'unverified';
    const description = vehicle ? [vehicle.make, vehicle.model, vehicle.year, vehicle.trim].filter(Boolean).join(' ') : '';
    output[line.index] = {
        ...snapshot(line, description || 'Parts', record?.assembly || 'Part'),
        recordId: record?.id || '', vehicleId: vehicle?.id || '', vehicle: description,
        number: record?.number || '', notes: record?.notes || '', status
    };
}

const packingLabels = { box: 'Container', gift: 'Gift', wrap: 'Wrapping', card: 'Card' };

function boxly({ group, record, output, deliveries }) {
    const packages = new Set();
    const totals = new Map();
    let used = 0;
    if (!Number.isSafeInteger(record.capacity) || record.capacity < 1) fail(group[0]);
    for (const line of group) {
        const role = line.selection.role;
        if (!Object.hasOwn(packingLabels, role)) fail(line);
        const details = snapshot(line, record.name || 'Gift box', packingLabels[role]);
        if (line.selection.deliveryRef !== undefined) {
            if (role !== 'box' || typeof line.selection.deliveryRef !== 'string') fail(line, 'BOX_WINDOW');
            deliveries.push({ index:line.index, ref:line.selection.deliveryRef, details });
        }
        if (role === 'gift') {
            const rule = record.items?.find(row => row.productId === line.productId);
            if (!rule || !Number.isSafeInteger(rule.units) || rule.units < 1 ||
                !Number.isSafeInteger(rule.limit) || rule.limit < 1) fail(line);
            // A per-product limit applies across separate lines and variant choices.
            const count = (totals.get(line.productId) || 0) + line.quantity;
            used += rule.units * line.quantity;
            if (used > record.capacity) fail(line, 'BOX_CAPACITY');
            if (count > rule.limit) fail(line, 'BOX_LIMIT');
            totals.set(line.productId, count);
            details.units = rule.units;
        } else {
            if (packages.has(role) || line.quantity !== 1) fail(line);
            packages.add(role);
            if (role === 'box') {
                if (record.productId !== line.productId ||
                    (record.variantId && record.variantId !== line.variantId)) fail(line);
                const limit = record.messageLimit ?? 0;
                if (!Number.isSafeInteger(limit) || limit < 0) fail(line);
                for (const [key, max] of [['message', limit], ['recipient', 120], ['occasion', 120]]) {
                    const value = line.selection[key] ?? '';
                    if (typeof value !== 'string' || value.length > max ||
                        /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(value)) fail(line, 'BOX_LIMIT');
                    details[key] = value;
                }
                details.capacity = record.capacity;
            } else if (!record[role === 'wrap' ? 'wraps' : 'cards']?.includes(line.productId)) fail(line);
        }
        output[line.index] = details;
    }
    if (!packages.has('box') || !used || (record.wraps?.length && !packages.has('wrap'))) fail(group[0]);
}

function chapter({ group, record, output }) {
    const line = group[0];
    const edition = record.editions?.find(row => row.variantId === line.variantId);
    if (group.length !== 1 || line.selection.role !== 'book' ||
        record.productId !== line.productId || !edition) fail(line);
    const format = edition.format || '';
    const label = [format, edition.edition].filter(Boolean).join(' · ');
    output[line.index] = {
        ...snapshot(line, record.author || 'Book', label || 'Edition'),
        author: record.author || '', isbn: record.isbn || '', format, edition: edition.edition || '',
        publisher: record.publisher || '', language: record.language || ''
    };
}

async function forma({ group, record, output, shopId, session }) {
    const line = group[0];
    if (group.length !== 1 || line.selection.role !== 'design' || record.productId !== line.productId ||
        (record.variantIds?.length && !record.variantIds.includes(line.variantId))) fail(line);
    try {
        const { design, fee } = await require('../assets/forma').verifyDesign({
            shopId, session, productId: line.productId, variantId: line.variantId,
            selection: line.selection, template: record
        });
        // The signed asset manifest stays in the merchant's order, never on receipts.
        output[line.index] = { ...snapshot(line, record.name || 'Custom print', 'Design'), design, fee };
    } catch (error) {
        error.selectionIndex = line.index;
        throw error;
    }
}

const resolvers = new Map(Object.entries({ jora, pitstop, boxly, chapter, forma }));

// Input supplies references only. A live tenant snapshot determines the description,
// rules and fees. The order can outlive changes to any theme or catalog record.
async function buildSelections({ studio, items, shopId, session }) {
    const output = [];
    const deliveries = [];
    const groups = new Map();
    items.forEach((item, index) => {
        const selection = item.selection;
        if (selection === undefined) return;
        const line = {
            index, selection, quantity: item.quantity,
            productId: String(item.productId || item.product).toLowerCase(),
            variantId: String(item.variantId ?? item.selectedVariant?._id).toLowerCase()
        };
        if (!selection || !resolvers.has(selection.kind) || !validKey(selection.groupId) ||
            !validKey(selection.role) ||
            (!validKey(selection.recordId) && !(selection.kind === 'pitstop' && selection.recordId === ''))) fail(line);
        const { groupId, kind, recordId } = selection;
        if (!groups.has(groupId)) groups.set(groupId, []);
        const group = groups.get(groupId);
        if (group.length && (group[0].selection.kind !== kind || group[0].selection.recordId !== recordId)) fail(line);
        group.push(line);
    });
    for (const group of groups.values()) {
        const line = group[0];
        const { kind, recordId } = line.selection;
        const settings = studio?.[kind];
        const uncataloguedPart = kind === 'pitstop' && recordId === '';
        const record = settings?.records?.find(row => uncataloguedPart
            ? row.productId === line.productId : row.id === recordId);
        if (!settings || (!record && !uncataloguedPart)) fail(line);
        await resolvers.get(kind)({ group, record, output, settings, shopId, session, deliveries });
    }
    if (deliveries.length) await require('./boxDelivery').resolveDelivery({
        shopId, session, windows:studio.boxly.windows, requests:deliveries
    });
    return output;
}

async function resolveSelections({ shopId, session, items, admission }) {
    if (items.some(item => item.selection !== undefined) && !admission.permitsSelections(shopId, session)) {
        throw fault('SELECTION_RESTRICTED');
    }
    const shop = await Shop.findById(shopId).select('theme.studio theme.presentationVariant').session(session).lean();
    // Empty settings still permit ordinary, unverified parts on a new catalog.
    const studio = shop?.theme?.studio || {};
    if (shop?.theme?.presentationVariant === 'pitstop') studio.pitstop ||= {};
    if (admission.checkPrintPolicy) {
        for (const [index, item] of items.entries()) {
            if (item.selection?.kind === 'forma') continue;
            const id = String(item.productId || item.product).toLowerCase();
            const variantId = String(item.variantId ?? item.selectedVariant?._id).toLowerCase();
            const required = studio?.forma?.records?.some(record => record.customOnly === true &&
                record.productId === id && (!record.variantIds?.length || record.variantIds.includes(variantId)));
            if (required) fail({ index }, 'DESIGN_REQUIRED');
        }
    }
    return buildSelections({ studio, items, shopId, session });
}

// This read-only snapshot does not reserve inventory. Recheck the full cart at
// quote and again inside the existing fenced, idempotent order transaction.
async function readSelection(req, res, windowsOnly) {
    res.set('Cache-Control', 'private, no-store');
    let release, session;
    try {
        const shopId = req.tenantId;
        const items = req.body?.items;
        if (!shopId) throw fault('INVALID_CHECKOUT');
        if (!windowsOnly) {
            validateCart(items);
            if (!items.some(item => item.selection !== undefined)) throw fault('INVALID_CHECKOUT');
        }
        const deadline = transactionDeadline(res, 6000);
        release = await acquireTransaction(res, deadline);
        const checkDeadline = () => {
            if (res.destroyed || Date.now() >= deadline) throw fault('CHECKOUT_RETRYABLE');
            return Math.min(4000, deadline - Date.now());
        };
        checkDeadline();
        session = await mongoose.startSession();
        checkDeadline();
        session.startTransaction({ readConcern: { level: 'snapshot' } });
        const admission = await authorizeSale(shopId, session);
        if (windowsOnly) {
            if (!admission.permitsSelections(shopId, session)) throw fault('SELECTION_RESTRICTED');
            const shop = await Shop.findById(shopId).select('theme.presentationVariant theme.studio.boxly.windows')
                .session(session).lean();
            const { openings, liveWindows } = require('./boxDelivery');
            const slots = shop?.theme?.presentationVariant === 'boxly' ? liveWindows(shop.theme.studio?.boxly?.windows) : [];
            const data = await openings(shopId, session, slots);
            await session.abortTransaction();
            return res.status(200).json({ success:true, data });
        }
        const { orderItems } = await require('./agreement').priceLines({ items, shopId, session, admission, checkDeadline });
        await session.abortTransaction();
        const data = orderItems.map(({ productId, variantId, quantity, price, selection }) => ({
            productId, variantId, quantity, price,
            ...(selection ? { selection: publicSelection(selection) } : {})
        }));
        return res.status(200).json({ success: true, data });
    } catch (err) {
        if (!res.destroyed) return rejectCheckout(req, res, err);
    } finally {
        if (session?.inTransaction()) await session.abortTransaction().catch(() => {});
        try { await session?.endSession(); }
        finally { release?.(); }
    }
}

const handler = (req,res) => readSelection(req,res,false);
const windowHandler = (req,res) => readSelection(req,res,true);
module.exports = { handler, windowHandler, buildSelections, resolveSelections };
