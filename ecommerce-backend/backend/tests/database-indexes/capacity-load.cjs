'use strict';

// Only the guarded parent starts this separate, unprivileged HTTP client.
// The parent provides a private loopback origin over IPC, never via argv or
// an environment setting. Nothing in this process opens a database connection.
const assert = require('node:assert/strict');
const { setTimeout: delay } = require('node:timers/promises');
const { createClient } = require('../helpers/launchSafetyHarness');
require('../helpers/ownedMongo.cjs').safeEnvironment(process.env);
assert.ok(require.cache[require.resolve('../helpers/isolatedAcceptance.cjs')]?.loaded);
assert.ok(process.send && process.connected && process.argv.length === 2);

let origin, batch;
async function quote(payload, latency) {
    const client = createClient(origin);
    assert.match(payload.subdomain, /^cap\d+$/);
    const csrf = await client.get('/api/auth/csrf-token');
    assert.equal(csrf.status, 200);
    const csrfToken = csrf.body.csrfToken;
    assert.ok(csrfToken);
    const start = performance.now();
    if (latency) await delay(latency);
    const response = await client.unsafePost('/api/storefront/' + payload.subdomain + '/checkout/quote', payload, { csrfToken });
    assert.equal(response.status, 200, 'Quote status ' + response.status + ' ' + response.body.code);
    const terms = response.body.quote;
    assert.equal(terms.payment, 'COD');
    assert.ok(terms.token);
    payload.checkoutQuote = terms.token;
    return { start, quoteMs: performance.now() - start, total: terms.totalPaisa,
        submit: other => client.unsafePost('/api/public/orders',
            other ? { ...payload, subdomain: other } : payload, { csrfToken }) };
}

async function submit(item, latency, discard, other) {
    const sent = performance.now();
    if (latency) await delay(latency);
    const result = await item.submit(other);
    const elapsed = performance.now() - sent;
    const row = { quoteMs: item.quoteMs, total: item.total, calls: [elapsed], status: result.status,
        code: result.body.code, id: result.body.orderId, endToEnd: performance.now() - item.start };
    // Discard the first response at the client boundary after the real request.
    // Only a byte-equivalent retry of that same request may recover the receipt.
    if (discard) {
        assert.equal(result.status, 201);
        const recovery = performance.now();
        const repeat = await item.submit();
        assert.equal(repeat.status, 200);
        assert.equal(repeat.body.orderId, row.id);
        assert.equal(repeat.body.idempotent, true);
        row.recoveredMs = performance.now() - recovery;
        row.calls.push(row.recoveredMs);
        row.endToEnd = performance.now() - item.start;
    }
    return row;
}

async function execute({ command, url, payloads, latency, discard, other }) {
    if (command === 'start') {
        assert.ok(!origin && /^http:\/\/127\.0\.0\.1:\d+$/.test(url));
        origin = url;
        return true;
    }
    assert.ok(origin && [0, 25].includes(latency));
    if (command === 'quote') {
        assert.ok(!batch && payloads.length >= 1 && payloads.length <= 100);
        batch = await Promise.all(payloads.map(body => quote(body, latency)));
        return true;
    }
    assert.equal(command, 'submit');
    if (other) assert.match(other, /^cap\d+$/);
    const results = await Promise.all(batch.map((item, i) => submit(item, latency, discard && i === 0,
        i === 0 ? other : undefined)));
    // One bounded same-key attempt after a contending wave drains. A 202 or
    // any other ambiguous result is never interpreted as permission to buy.
    for (const [i, row] of results.entries()) {
        if (row.status !== 409 || row.code !== 'CHECKOUT_IN_PROGRESS') continue;
        assert.ok(!other, 'A denial probe cannot authorize a regular purchase.');
        const retry = await submit(batch[i], latency, false);
        results[i] = { ...retry, calls: [...row.calls, ...retry.calls], exhausted: true };
    }
    batch = undefined;
    return results;
}

process.on('message', message => {
    execute(message).then(result => process.send({ result }), error => {
        // No request body, cookies, OTP, generated keys or response object.
        process.send({ failure: error.code === 'ERR_ASSERTION' && error.message.startsWith('Quote status')
            ? error.message : 'Load process failed during ' + message.command + ' (' + error.name + ')' });
    });
});
process.once('disconnect', () => process.exit(0));
