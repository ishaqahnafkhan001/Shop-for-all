'use strict';

// Bound expensive transaction work per API process. Never queue an open
// session, start work for a disconnected waiter or extend a caller's budget.
// Status, reconciliation and recovery stay outside the purchase queue.
function createWindow(limit, backlog) {
    let active = 0;
    const waiting = new Set();
    const busy = () => Object.assign(new Error('Checkout unavailable.'), { code: 'CHECKOUT_RETRYABLE' });

    function grant() {
        active++;
        let released = false;
        return () => {
            if (released) return;
            released = true;
            active--;
            while (active < limit && waiting.size) {
                const next = waiting.values().next().value;
                next(true);
            }
        };
    }

    function acquire(res, deadline) {
        if (res.destroyed || Date.now() >= deadline) return Promise.reject(busy());
        if (active < limit) return Promise.resolve(grant());
        if (waiting.size >= backlog) return Promise.reject(busy());
        return new Promise((resolve, reject) => {
            const cancel = () => finish(false);
            const finish = allowed => {
                if (!waiting.delete(finish)) return;
                clearTimeout(timer);
                res.off('close', cancel);
                if (allowed && !res.destroyed && Date.now() < deadline) resolve(grant());
                else reject(busy());
            };
            const timer = setTimeout(cancel, Math.max(1, deadline - Date.now()));
            waiting.add(finish);
            res.once('close', cancel);
        });
    }
    return { acquire };
}

// One shared FIFO for both kinds of snapshot work. Leave pool capacity
// for early tenant checks, independent receipt decisions and recovery.
const checkoutWindow = createWindow(24, 96);
// Route verification and initial buyer/receipt reads precede a transaction.
// Bound their pressure independently. Never hold a read slot while waiting
// for a transaction slot, or queue status and independent recovery here.
const READ_LIMIT = 24;
const reads = createWindow(READ_LIMIT, 96);
const spent = new WeakMap();
const waitUsed = res => spent.get(res) || 0;
const transactionDeadline = (res, budget) => Date.now() + budget - waitUsed(res);
const acquireTransaction = (res, deadline) =>
    checkoutWindow.acquire(res, Math.min(deadline, transactionDeadline(res, 4000)));

async function withCheckoutRead(res, work) {
    const started = Date.now();
    const used = waitUsed(res);
    const release = await reads.acquire(res, started + 4000 - used);
    try {
        const elapsed = used + Math.max(0, Date.now() - started);
        if (elapsed >= 4000 || res.destroyed) {
            throw Object.assign(new Error('Checkout unavailable.'), { code: 'CHECKOUT_RETRYABLE' });
        }
        spent.set(res, elapsed);
        return await work();
    } finally {
        release();
    }
}

module.exports = { READ_LIMIT, createWindow, checkoutWindow, withCheckoutRead, transactionDeadline, acquireTransaction };
