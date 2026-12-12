'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { validateInput } = require('../scripts/runRestrictedMongo.cjs');

test('restricted-role runner refuses arbitrary endpoints, inherited ownership and production invocation before startup', () => {
    // No executable is invoked by this test.
    const env = { SFA_TEST_MONGOD: process.execPath };
    assert.equal(validateInput([], env), process.execPath);
    for (const injected of ['MONGO_URI', 'MONGO_URI_TEST', 'MONGODB_URL', 'SFA_MIGRATION_URI',
        'SFA_MIGRATION_DATABASE', 'SFA_TEST_OWNER']) {
        assert.throws(() => validateInput([], { ...env, [injected]: 'forbidden' }), /Unexpected input/);
    }
    assert.throws(() => validateInput(['--host'], env));
    assert.throws(() => validateInput([], { SFA_TEST_MONGOD: 'relative' }));
    assert.throws(() => validateInput([], { ...env, NODE_ENV: 'production' }));
});
