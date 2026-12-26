'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { safeEnvironment } = require('./helpers/ownedMongo.cjs');

test('election ownership requires three distinct processes, ports, paths and topology identities under one nonce', () => {
    const member = i => ({
        pid: 200 + i, port: 48000 + i, nonce: 'a'.repeat(64), processId: String(i).repeat(24),
        dbPath: path.resolve('sfa-mongo-00000' + i)
    });
    const parse = peers => safeEnvironment({ NODE_ENV: 'test',
        SFA_TEST_OWNER: JSON.stringify({ ...member(1), peers }) });
    const valid = parse([member(2), member(3)]);
    assert.ok(Object.isFrozen(valid.peers[0]));
    for (const peers of [null, [], [member(2)], [member(2), member(3), member(4)],
        ...Object.keys(member(1)).map(key => [
            { ...member(2), [key]: key === 'nonce' ? 'c'.repeat(64) : member(1)[key] }, member(3)
        ]),
        [{ ...member(2), dbPath: 'relative' }, member(3)], [{ ...member(2), peers: [] }, member(3)]]) {
        assert.throws(() => parse(peers), /Unverified disposable MongoDB/);
    }
});
