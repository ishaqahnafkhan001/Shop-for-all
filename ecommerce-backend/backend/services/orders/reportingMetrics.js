// Shared reporting contract. Money is calculated in paisa, then presented in BDT.
const exact = require('../finance/money');
const VERSION = 'commerce-v2';
const ACTIVE_ORDER_STATUSES = ['Pending', 'Confirmed', 'Processing', 'Shipped'];
const minor = value => exact.parseTaka(value ?? 0);
const money = value => value < 0 ? -exact.toTaka(-value) : exact.toTaka(value);
const allocate = exact.allocate;
const orderAmounts = order => {
    const items = order.items || [];
    if (!items.length || items.length > 500 || items.some(item => !item.productId || !(item.quantity > 0))) {
        throw new exact.CollectionHold('Invalid historical lines');
    }
    const gross = items.map(item => {
        exact.paisa(item.quantity);
        const total = item.total != null ? exact.parseTaka(item.total) : exact.multiply(exact.parseTaka(item.price), item.quantity);
        if (item.price != null && exact.multiply(exact.parseTaka(item.price), item.quantity) !== total) throw new exact.CollectionHold();
        return total;
    });
    const discount = minor(order.pricing?.discount);
    const recorded = items.every(item => item.couponDiscount != null);
    const allocations = recorded ? items.map(item => minor(item.couponDiscount)) : allocate(discount, gross);
    if (exact.add(...allocations) !== discount || allocations.some((amount, i) => amount > gross[i])) throw new exact.CollectionHold();
    return items.map((item, index) => ({
        productId: String(item.productId?._id || item.productId), variantId: String(item.variantId || ''), title: item.title,
        quantity: item.quantity, gross: gross[index], discount: allocations[index],
        net: gross[index] - allocations[index], cost: exact.multiply(minor(item.buyingPrice), item.quantity),
        costKnown: item.buyingPrice != null, unitCost: item.buyingPrice == null ? null : minor(item.buyingPrice)
    }));
};

const snapshotCouponDiscounts = (items, discount, eligibleProductIds) => {
    const eligible = eligibleProductIds ? new Set(eligibleProductIds.map(String)) : null;
    const shares = exact.allocate(exact.parseTaka(discount), items.map(item =>
        !eligible || eligible.has(String(item.productId)) ? exact.parseTaka(item.total) : 0));
    return items.map((item, index) => ({ ...item, couponDiscount: exact.toTaka(shares[index]) }));
};

const dayKey = date => new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Dhaka', year: 'numeric', month: '2-digit', day: '2-digit'
}).format(new Date(date));

const reportInterval = (query = {}, now = new Date()) => {
    const days = ['7', '30', '90'].includes(String(query.range)) ? Number(query.range) : 30;
    const parse = (value, end = false) => {
        if (typeof value !== 'string') throw Object.assign(new Error('Invalid reporting date'), { statusCode: 400 });
        const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value);
        const date = new Date(dateOnly ? `${value}T00:00:00+06:00` : value);
        if (!Number.isFinite(+date) || (dateOnly && dayKey(date) !== value)) throw Object.assign(new Error('Invalid reporting date'), { statusCode: 400 });
        return dateOnly && end ? new Date(+date + 86400000) : date;
    };
    if (query.range === 'custom' && (!query.from || !query.to)) throw Object.assign(new Error('Choose both custom reporting dates.'), { statusCode: 400 });
    const today = dayKey(now);
    const monthStart = new Date(`${today.slice(0, 7)}-01T00:00:00+06:00`);
    if (query.range === 'this-month') query = { ...query, from: dayKey(monthStart), to: now.toISOString() };
    if (query.range === 'last-month') {
        const previousMonth = new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 2, 1) - 6 * 3600000);
        query = { ...query, from: dayKey(previousMonth), to: monthStart.toISOString() };
    }
    // Never compare a partial present period against future hours.
    const to = query.to ? new Date(Math.min(+parse(query.to, true), +now)) : now;
    const from = query.from ? parse(query.from) : new Date(+new Date(`${dayKey(to)}T00:00:00+06:00`) - (days - 1) * 86400000);
    if (+from >= +to || +to - +from > 366 * 86400000) throw Object.assign(new Error('Choose a reporting range of at most 366 days, with the start before the end.'), { statusCode: 400 });
    return { from, to, timezone: 'Asia/Dhaka' };
};

const previousInterval = ({ from, to }) => {
    const shift = Math.ceil((+to - +from) / 86400000) * 86400000;
    return { from: new Date(+from - shift), to: new Date(+to - shift) };
};

module.exports = { previousInterval, snapshotCouponDiscounts, VERSION, ACTIVE_ORDER_STATUSES, minor, money, allocate, orderAmounts, dayKey, reportInterval };
