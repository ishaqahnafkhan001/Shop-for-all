'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const boundedTransaction = require('../services/boundedTransaction');

test('transaction retries share one deadline and a late result cannot commit', async t => {
    let clock = 0, calls = 0;
    t.mock.method(performance, 'now', () => clock);
    const options = { timeoutMS: 5000, readConcern: { level: 'snapshot' } };
    const owner = {
        async transaction(run, received) {
            assert.deepEqual(received, { readConcern: options.readConcern, maxCommitTimeMS: 5000 });
            await assert.rejects(run('first'), /transient/);
            await assert.rejects(run('retry'), { code: 'TRANSACTION_DEADLINE_EXCEEDED' });
            await assert.rejects(run('expired'), { code: 'TRANSACTION_DEADLINE_EXCEEDED' });
        }
    };
    await boundedTransaction(owner, async session => {
        calls++;
        clock += 2500;
        if (session === 'first') throw new Error('transient');
        return 'late';
    }, options);
    assert.equal(calls, 2);
    assert.equal(options.timeoutMS, 5000);
});

test('an existing session keeps its stricter commit limit and returns a timely result', async () => {
    const session = {
        withTransaction(run, options) {
            assert.deepEqual(options, { maxCommitTimeMS: 4000, writeConcern: { w: 'majority' } });
            return run(this);
        }
    };
    const result = await boundedTransaction(session, async current => current, {
        timeoutMS: 10000, maxCommitTimeMS: 4000, writeConcern: { w: 'majority' }
    });
    assert.equal(result, session);
});
