'use strict';

// The driver's transaction timeoutMS option no longer limits callback retries.
// Keep one budget across retries and abort late work before the driver commits.
// maxCommitTimeMS independently limits server processing of the commit itself.
function boundedTransaction(owner, callback, { timeoutMS, ...options }) {
    if (!Number.isSafeInteger(timeoutMS) || timeoutMS <= 0) throw new RangeError('Invalid transaction timeout.');
    const deadline = performance.now() + timeoutMS;
    const check = () => {
        if (performance.now() >= deadline) {
            throw Object.assign(new Error('Transaction deadline exceeded.'), { code: 'TRANSACTION_DEADLINE_EXCEEDED' });
        }
    };
    const run = async session => {
        check();
        const result = await callback(session);
        check();
        return result;
    };
    options.maxCommitTimeMS = Math.min(options.maxCommitTimeMS ?? timeoutMS, timeoutMS);
    return typeof owner.withTransaction === 'function'
        ? owner.withTransaction(run, options)
        : owner.transaction(run, options);
}

module.exports = boundedTransaction;
