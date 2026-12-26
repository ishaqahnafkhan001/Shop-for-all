'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { loadRoutes, root } = require('./helpers/atelier-routes.cjs');

let recovery, harness;
test.before(async () => {
    recovery = await import(pathToFileURL(path.join(root, 'ecommerce-storefront/src/app/[subdomain]/checkout/checkoutRecovery.mjs')));
    harness = await loadRoutes();
});

function storage(t, value) {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage');
    Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value });
    t.after(() => descriptor
        ? Object.defineProperty(globalThis, 'sessionStorage', descriptor)
        : delete globalThis.sessionStorage);
}
const denied = () => { throw new Error('Storage denied'); };
const items = [{ _id: 'product-a', variantId: 'variant-a', quantity: 2, title: 'Fixture', sellingPrice: 25 }];
const references = { idempotencyKey: 'checkout-first-attempt', checkoutSessionId: 'test-session' };
const receipt = { orderId: 'order-123' };

test('Only an explicit receipt confirms checkout. Ambiguous and untrusted responses preserve the cart', () => {
    const result = (status, data, checking = false) => recovery.checkoutOutcome({ status, data }, checking);
    assert.deepEqual(result(201, receipt), { state: 'confirmed', ...receipt, replay: false });
    assert.deepEqual(result(200, { ...receipt, idempotent: true }), { state: 'confirmed', ...receipt, replay: true });
    assert.deepEqual(result(200, receipt, true), { state: 'confirmed', ...receipt, replay: true });
    for (const [status, data] of [
        [202, { ...receipt, code: 'CHECKOUT_PENDING' }], [204], [500, receipt], [200, { success: false, ...receipt }],
        [201, { order: { _id: 'untrusted' } }], [201, { _id: 'unknown' }], [201, { orderId: {} }],
        [201, { orderId: '   ' }], [409, { error: 'E11000 untrusted database detail' }], [undefined, receipt],
    ]) assert.deepEqual(result(status, data), { state: 'pending' });
    for (const [status, code, state] of [
        [409, 'CHECKOUT_IN_PROGRESS', 'retryable'], [503, 'CHECKOUT_RETRYABLE', 'retryable'],
        [409, 'CHECKOUT_KEY_CONFLICT', 'conflict'], [403, 'CHECKOUT_AUTH_EXPIRED', 'expired'],
        [401, undefined, 'signIn'], [409, 'INSUFFICIENT_STOCK', 'stock'], [400, undefined, 'pending'],
    ]) assert.deepEqual(result(status, { code }), { state });
    const held = { code: 'PLAN_REVIEW_REQUIRED', error: 'Untrusted internal details' };
    assert.equal(result(409, held).state, 'review');
    assert.doesNotMatch(result(409, held).message, /Untrusted/);
    assert.deepEqual(result(409, held, true), { state: 'pending' });
    assert.equal(result(400, { code: 'SHIPPING_REVIEW_REQUIRED' }).refreshQuote, true);
    assert.equal(result(400, { code: 'INVALID_CHECKOUT' }).state, 'review');
    assert.equal(result(400, { code: 'CHECKOUT_CONTACT_INVALID' }).state, 'review');
    for (const status of [400, 404, 409, 422]) {
        assert.deepEqual(result(status, { code: 'INSUFFICIENT_STOCK' }, true), { state: 'pending' });
    }
});

test('A retry uses the identical original order, never changed form data, another buyer or another cart', async () => {
    const payload = { ...references, phoneVerificationToken: 'mock-proof', items, shipping: { quoteToken: 'first' } };
    const cartKey = recovery.checkoutCartKey(items);
    const attempt = recovery.createAttempt({ url: '/storefront/demo/orders', payload, cartKey, customerId: 'first' });
    const requests = [];
    const api = {
        async post(url, body) {
            requests.push({ url, body });
            if (requests.length === 1) throw { response: { status: 503, data: { code: 'CHECKOUT_RETRYABLE' } } };
            return { status: 200, data: { ...receipt, idempotent: true } };
        },
    };
    const firstResult = await recovery.requestCheckout(api, 'demo', attempt, false);
    assert.equal(requests.length, 1, 'No automatic resubmission');
    payload.shipping.quoteToken = 'edited';
    const pending = { ...attempt, ...firstResult };
    assert.equal(recovery.canRetry(pending, 'first', cartKey), true);
    assert.equal(recovery.canRetry(pending, 'second', cartKey), false);
    assert.equal(recovery.canRetry(pending, 'first', recovery.checkoutCartKey([{ ...items[0], quantity: 3 }])), false);
    assert.equal(recovery.canRetry({ ...pending, state: 'conflict' }, 'first', cartKey), false);
    const replay = await recovery.requestCheckout(api, 'demo', pending, false);
    assert.deepEqual(replay, { state: 'confirmed', orderId: 'order-123', replay: true });
    assert.deepEqual(requests[0], requests[1]);
    assert.equal(requests[1].body.shipping.quoteToken, 'first');
    assert.equal(requests[1].body.idempotencyKey, references.idempotencyKey);
});

test('Lost response keeps a tenant-specific, non-authorizing marker. Reload never persists the order or OTP', async t => {
    const memory = new Map();
    storage(t, { setItem: (k, v) => memory.set(k, v), getItem: k => memory.get(k), removeItem: k => memory.delete(k) });
    const cartKey = recovery.checkoutCartKey(items);
    const payload = { ...references, customer: { phone: 'mock-phone' }, phoneVerificationToken: 'secret', items };
    const attempt = recovery.createAttempt({ url: '/public/orders', payload, cartKey, customerId: null });
    assert.equal(recovery.rememberAttempt('demo', attempt), true);
    let calls = 0;
    const api = { post() { calls++; throw Error('Connection lost'); } };
    assert.deepEqual(await recovery.requestCheckout(api, 'demo', attempt, false), { state: 'pending' });
    assert.equal(calls, 1);
    assert.equal(memory.size, 1);
    assert.deepEqual(JSON.parse([...memory.values()][0]), { ...references, cartKey });
    assert.equal(recovery.restoreAttempt('other'), null);
    const restored = recovery.restoreAttempt('demo');
    assert.deepEqual(restored, { ...references, cartKey });
    assert.equal(recovery.canRetry({ ...restored, state: 'retryable' }, null, cartKey), false);
    recovery.forgetAttempt('demo');
    assert.equal(memory.size, 0);
});

test('Denied storage and sync or async browser errors leave the receipt path intact', async t => {
    storage(t, { getItem: denied, setItem: denied, removeItem: denied });
    assert.equal(recovery.restoreAttempt('demo'), null);
    assert.equal(recovery.rememberAttempt('demo', references), false);
    recovery.forgetAttempt('demo');
    recovery.bestEffort(denied);
    recovery.bestEffort(async () => { throw Error('Analytics failed'); });
    await new Promise(resolve => setImmediate(resolve));
});

const lookupURL = '/storefront/demo/checkout/recovery';
const purchase = { ...receipt, createdAt: '2026-10-04T00:00:00.000Z', total: 1250 };
const discovered = { ...purchase, success: true, idempotent: true };

test('Discovery needs no Web Storage and forwards only the exact reference and fresh proof', async t => {
    storage(t, { getItem: denied, setItem: denied, removeItem: denied });
    const attempt = { ...references, original: { url: '/public/orders', body: 'must not be used' }, cartKey: 'private' };
    const calls = [];
    const challenge = { phone: '01711111111', requestId: 'example-request', otp: '567890' };
    const api = { async post(url, body) {
        calls.push({ url, body });
        const data = url.endsWith('/send-otp') ? { success: true, requestId: challenge.requestId } : discovered;
        return { status: 200, data: { ...data, privateExtra: 'not for display' } };
    } };
    const run = options => recovery.recoverOrder(api, 'demo', options);
    assert.deepEqual(await run(), { state: 'confirmed', ...purchase });
    assert.deepEqual(await run({ attempt }), { state: 'confirmed', ...purchase });
    assert.deepEqual(await run({ attempt, action: 'send', ...challenge }), { state: 'codeSent', requestId: challenge.requestId });
    assert.deepEqual(await run({ attempt, action: 'verify', ...challenge }), { state: 'confirmed', ...purchase });
    assert.deepEqual(await run({ attempt: { idempotencyKey: 'partial' } }), { state: 'unavailable' });
    assert.deepEqual(calls, [
        { url: lookupURL, body: {} },
        { url: lookupURL, body: references },
        { url: lookupURL + '/send-otp', body: { phone: challenge.phone } },
        { url: lookupURL + '/verify-otp', body: { ...references, ...challenge } },
    ]);
});

test('Only a complete discovery receipt or proven non-commit is terminal', async () => {
    const run = (status, data, action) => recovery.recoverOrder({
        post() {
            if (status >= 400 || !status) throw { response: status ? { status, data } : undefined };
            return { status, data };
        },
    }, 'demo', { action });
    for (const patch of [{ total: -1 }, { total: null }, { createdAt: 'bad' }, { idempotent: false },
        { success: false }, { orderId: {} }, { orderId: '  ' }]) {
        assert.deepEqual(await run(200, { ...discovered, ...patch }), { state: 'unavailable' });
    }
    for (const [status, code, state, action] of [
        [202, 'CHECKOUT_PENDING', 'pending'], [409, 'CHECKOUT_NOT_PLACED', 'notPlaced'],
        [409, 'CHECKOUT_KEY_CONFLICT', 'unavailable'], [500, 'CHECKOUT_NOT_PLACED', 'unavailable'],
        [undefined, undefined, 'unavailable'], [401, undefined, 'denied'], [403, 'CHECKOUT_AUTH_EXPIRED', 'denied'],
        [400, 'INVALID_OTP', 'invalid', 'verify'], [429, 'OTP_RATE_LIMITED', 'limited', 'send'],
        [200, undefined, 'unavailable', 'send'], [409, 'CHECKOUT_NOT_PLACED', 'unavailable', 'send'],
    ]) assert.deepEqual(await run(status, { ...discovered, code }, action), { state });
});

// Execute the real checkout page's mount effects, then render its state
// transitions with a fixed cart and actor. The browser journey covers the DOM.
function mountCheckout(t, cart) {
    const { React, ui } = harness;
    const slots = [], effects = [];
    let cursor = 0, mounted = false;
    t.mock.method(React, 'use', value => value);
    t.mock.method(React, 'useContext', ctx => ctx._currentValue === undefined ? cart : { theme: {}, user: null });
    t.mock.method(React, 'useMemo', fn => fn());
    t.mock.method(React, 'useState', initial => {
        const index = cursor++;
        if (!(index in slots)) slots[index] = typeof initial === 'function' ? initial() : initial;
        return [slots[index], next => { slots[index] = typeof next === 'function' ? next(slots[index]) : next; }];
    });
    t.mock.method(React, 'useRef', initial => (slots[cursor++] ??= { current: initial }));
    t.mock.method(React, 'useEffect', effect => { if (!mounted) effects.push(effect); });
    t.mock.method(ui.API, 'get', async () => ({ data: { data: [] } }));
    return () => {
        cursor = 0;
        const page = ui.CheckoutPage({ params: { subdomain: 'demo' } });
        mounted = true;
        for (const effect of effects.splice(0)) {
            const cleanup = effect();
            if (cleanup) t.after(cleanup);
        }
        return page;
    };
}

for (const changed of [false, true]) test(`Restored checkout checks status only and protects ${changed ? 'an edited' : 'the original'} cart`, async t => {
    const saved = JSON.stringify({ ...references, cartKey: recovery.checkoutCartKey(items) });
    storage(t, { getItem: key => key === 'shopforall_checkout_demo' ? saved : denied(), removeItem: denied });
    const requests = [];
    let clears = 0;
    const render = mountCheckout(t, {
        cartItems: changed ? [{ ...items[0], quantity: 3 }] : items,
        clearCart() { clears++; denied(); },
    });
    t.mock.method(harness.ui.toast, 'success', denied);
    t.mock.method(harness.ui.API, 'post', async (url, body) => {
        requests.push({ url, body });
        return requests.length === 1 ? { status: 202, data: { code: 'CHECKOUT_PENDING' } } : { status: 200, data: receipt };
    });
    render();
    await Promise.resolve();
    const restored = render();
    assert.equal(restored.props.state, 'pending');
    assert.equal(restored.props.onRetry, null);
    assert.equal(requests.length, 0);
    await Promise.all([restored.props.onCheck(), restored.props.onCheck()]);
    assert.equal(requests.length, 1, 'Concurrent checks share one active operation');
    assert.equal(render().props.state, 'pending');
    assert.equal(clears, 0);
    await render().props.onCheck();
    assert.equal(requests.length, 2);
    for (const request of requests) assert.deepEqual(request, { url: '/storefront/demo/checkout/status', body: references });
    assert.equal(render().props.orderId, receipt.orderId);
    assert.equal(clears, changed ? 0 : 1);
});

for (const placed of [true, false]) test(`Restored checkout protects the cart through ${placed ? 'verified recovery' : 'proven non-commit'}`, async t => {
    const saved = JSON.stringify({ ...references, cartKey: recovery.checkoutCartKey(items) });
    const removed = [];
    storage(t, { getItem: key => key === 'shopforall_checkout_demo' ? saved : null, removeItem: key => removed.push(key) });
    let clears = 0;
    const render = mountCheckout(t, { cartItems: items, clearCart() { clears++; } });
    const requests = [];
    t.mock.method(harness.ui.API, 'post', async (url, body) => {
        requests.push({ url, body });
        if (requests.length === 1) return { status: 403, data: { code: 'CHECKOUT_AUTH_EXPIRED' } };
        return placed ? { status: 200, data: discovered } : { status: 409, data: { code: 'CHECKOUT_NOT_PLACED' } };
    });
    render();
    await Promise.resolve();
    assert.equal(render().props.onReset, null);
    await render().props.onCheck();
    const expired = render();
    assert.equal(expired.props.state, 'expired');
    assert.equal(expired.props.onReset, null);
    assert.equal(expired.props.onRetry, null);
    assert.deepEqual(removed, []);
    if (placed) {
        await Promise.all([expired.props.onRecover(), expired.props.onRecover()]);
        const panel = render().props;
        assert.deepEqual(panel.attempt, references);
        assert.deepEqual(panel.initial, { state: 'confirmed', ...purchase });
        assert.deepEqual(removed, []);
        panel.onResolved();
    } else {
        await expired.props.onCheck();
        const terminal = render().props;
        assert.equal(terminal.state, 'notPlaced');
        assert.deepEqual(removed, []);
        terminal.onReset();
    }
    const status = '/storefront/demo/checkout/status';
    assert.deepEqual(requests, [{ url: status, body: references }, { url: placed ? lookupURL : status, body: references }]);
    assert.deepEqual(removed, ['shopforall_checkout_demo']);
    assert.equal(clears, 0);
});
