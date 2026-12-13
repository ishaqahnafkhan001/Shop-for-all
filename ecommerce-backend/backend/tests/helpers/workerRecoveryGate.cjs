'use strict';

// Cold-start the real worker. Only the first process pauses, after actual
// database writes. This preload neither supplies a URI nor starts a worker.
const path = require('node:path');
const gate = process.env.SFA_WORKER_REHEARSAL;
if (!process.connected || !process.send || !['interrupt', 'replace'].includes(gate) ||
    process.env.NODE_ENV !== 'development' || process.env.SFA_ISOLATED_DEV !== '1' ||
    !require.cache[require.resolve('../../../../scripts/verification/local-only.cjs')]?.loaded ||
    process.argv[1] !== path.resolve(__dirname, '../../workers/index.js')) {
    throw Error('Only the owned worker recovery rehearsal may load this gate.');
}

process.on('disconnect', () => process.exit(1));
// Windows terminates a child immediately on kill(). Exercise the worker's
// own signal handler for cooperative shutdown on every platform.
process.on('message', message => {
    if (message === 'drain') process.emit('SIGTERM');
});

// Confirm the child itself bound its probe, and surface even single-lane
// failures without sending logs or credentials over the test channel.
const logger = require('../../services/logger');
for (const level of ['info', 'warn']) {
    const log = logger[level];
    logger[level] = (message, meta) => {
        log(message, meta);
        if (message === 'worker_started') process.send('started');
        if (message === 'worker_lane_failed') process.send('failed:' + meta.name);
    };
}

if (gate === 'interrupt') {
    const pause = name => new Promise(() => process.send(name));
    const Banner = require('../../models/Banner');
    const update = Banner.updateMany;
    Banner.updateMany = async function (query, fields, options) {
        const result = await update.call(this, query, fields, options);
        // The first 32-item page commits. Interrupt only after the final
        // banner write in the next transaction, before the cursor advances.
        if (options.session.inTransaction() && query._id.$in.length === 1 && result.modifiedCount === 1) {
            await pause('page');
        }
        return result;
    };
    const queue = require('../../services/jobQueueService');
    const begin = queue.beginHandoff;
    queue.beginHandoff = async job => {
        await begin(job);
        if (job.queue === 'support') await pause('handoff');
    };
}
