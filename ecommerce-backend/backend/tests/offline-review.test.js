'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { countCandidates, inScope } = require('../../../scripts/verification/offline-review.cjs');

test('offline credential heuristic excludes environment files and generated output and returns only counts', () => {
    for (const file of ['.env', '.env.example', 'service/.env.production', 'nested/.env.local.js',
        'service/.npmrc', 'node_modules/pkg/index.js', 'service/output/file.js', '.next/bundle.js']) {
        assert.equal(inScope(file), false);
    }
    assert.equal(inScope('services/example.js'), true);
    assert.equal(countCandidates("const key = process.env.PAYMENT_SECRET"), 0);
    assert.equal(countCandidates("const apiKey = '" + randomBytes(48).toString('hex') + "'"), 1);
    assert.equal(countCandidates(['-----BEGIN', 'PRIVATE', 'KEY-----'].join(' ')), 1);
    assert.equal(countCandidates('mongodb' + '://test:' + randomBytes(8).toString('hex') + '@fixture.invalid'), 1);
});
