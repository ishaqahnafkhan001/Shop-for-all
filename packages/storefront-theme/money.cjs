'use strict';

// External decimal BDT values cross this boundary once. Integer paisa are
// non-negative Number values at rest, with BigInt intermediates where needed.
class CollectionHold extends Error {
    constructor(message = 'A valid exact BDT amount is required.') {
        super(message);
        this.code = 'COLLECTION_HOLD';
        this.statusCode = 400;
    }
}

const reject = () => { throw new CollectionHold(); };
function currency(code) {
    if (code !== 'BDT') reject();
    return code;
}
function paisa(value) {
    if (!Number.isSafeInteger(value) || value < 0 || Object.is(value, -0)) reject();
    return value;
}
function checked(value) {
    if (value < 0n || value > BigInt(Number.MAX_SAFE_INTEGER)) reject();
    return Number(value);
}
function parseTaka(value, code = 'BDT') {
    currency(code);
    if ((typeof value !== 'string' && typeof value !== 'number') || Object.is(value, -0)) reject();
    const input = String(value);
    if (!/^(0|[1-9]\d{0,13})(?:\.\d{1,2})?$/.test(input)) reject();
    const [whole, fraction = ''] = input.split('.');
    const result = checked(BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0')));
    if (typeof value === 'number' && result / 100 !== value) reject();
    return result;
}
function toTaka(amount, code = 'BDT') {
    currency(code);
    const value = paisa(amount) / 100;
    // Taka compatibility projections must round-trip exactly.
    if (parseTaka(value) !== amount) reject();
    return value;
}
const add = (...amounts) => checked(amounts.reduce((sum, value) => sum + BigInt(paisa(value)), 0n));
const multiply = (amount, count) => checked(BigInt(paisa(amount)) * BigInt(paisa(count)));
function percentOf(amount, rate, limit) {
    if ((typeof rate !== 'number' && typeof rate !== 'string') || Object.is(rate, -0)) reject();
    const input = String(rate);
    if (!/^(0|[1-9]\d{0,2})(?:\.\d{1,8})?$/.test(input)) reject();
    const [whole, fraction = ''] = input.split('.');
    const numerator = BigInt(whole + fraction);
    const denominator = 100n * 10n ** BigInt(fraction.length);
    const product = BigInt(paisa(amount)) * numerator;
    if (numerator > denominator * limit || product % denominator !== 0n) reject();
    return checked(product / denominator);
}

const percentage = (amount, rate) => percentOf(amount, rate, 1n);
function adjustPrice(price, percent) {
    if (typeof percent !== 'number' || percent < -90 || percent > 500) reject();
    const base = parseTaka(price);
    const delta = percentOf(base, Math.abs(percent), 5n);
    return toTaka(percent < 0 ? base - delta : add(base, delta));
}

// Tie-break identical remainders by the original position in the accepted cart.
function allocate(amount, weights) {
    if (!Array.isArray(weights)) reject();
    const sum = BigInt(add(...weights));
    const target = BigInt(paisa(amount));
    if (target > sum) reject();
    if (target === 0n) return weights.map(() => 0);
    const rows = weights.map((weight, index) => {
        const product = target * BigInt(weight);
        return { index, share: checked(product / sum), remainder: product % sum };
    });
    const left = amount - add(...rows.map(row => row.share));
    const ranked = [...rows].sort((a, b) => a.remainder === b.remainder
        ? a.index - b.index : a.remainder > b.remainder ? -1 : 1);
    for (let i = 0; i < left; i++) ranked[i].share++;
    return rows.map(row => row.share);
}

function discountedPrice(price, rate) {
    const base = parseTaka(price);
    return toTaka(base - percentage(base, rate));
}

// Advisory catalog display never converts invalid prices to a free item.
function displayPrice(price, rate = 0, fixed = false) {
    try {
        return fixed ? toTaka(Math.max(0, parseTaka(price) - parseTaka(rate))) : discountedPrice(price, rate);
    } catch { return null; }
}

module.exports = { displayPrice, adjustPrice, discountedPrice, CollectionHold, currency, paisa, parseTaka, toTaka, add, multiply, percentage, allocate };
