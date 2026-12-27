'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { verifiedPackage } = require('../../../scripts/verification/supply-chain.cjs');

test('only declared bundled dependencies inherit their registry artifact integrity', () => {
    const name = 'node_modules/parent';
    const entry = name + '/node_modules/@scope/child';
    const parent = {
        version: '1.0.0', resolved: 'https://registry.npmjs.org/parent/-/parent-1.0.0.tgz',
        integrity: 'sha512-' + 'a'.repeat(86) + '==',
        bundleDependencies: ['@scope/child'], dependencies: { '@scope/child': '^1.0.0' }
    };
    const check = (outer, inner) => verifiedPackage({
        [name]: { ...parent, ...outer }, [entry]: { version: '1.0.0', inBundle: true, ...inner }
    }, entry);
    assert.equal(check(), true);
    for (const outer of [{ integrity: '' }, { resolved: 'file:bad.tgz' }, { dependencies: {} },
        { bundleDependencies: [] }, { link: true }, { inBundle: true }]) assert.equal(check(outer), false);
    for (const inner of [{ version: '' }, { inBundle: false }, { resolved: 'file:bad.tgz' },
        { integrity: 'invalid' }, { link: true }]) assert.equal(check({}, inner), false);
    assert.equal(verifiedPackage({ 'node_modules/child': { version: '1', inBundle: true } }, 'node_modules/child'), false);
});
