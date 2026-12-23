import test from 'node:test';
import assert from 'node:assert/strict';
import { liveStoreUrl } from '../src/utils/liveStoreUrl.js';
import { verificationReminder } from '../src/utils/verificationReminder.js';

test('merchant links require a real storefront root and known shop in production', () => {
    assert.equal(liveStoreUrl('shop-a', { DEV: true }), 'http://shop-a.localhost:3000');
    assert.equal(liveStoreUrl('shop-a', { VITE_API_DOMAIN: 'https://shops.example/' }), 'https://shop-a.shops.example');
    for (const root of ['', 'localhost', 'localhost:3000', 'api.example/api', 'https://user@shop.example', '127.0.0.1']) {
        assert.equal(liveStoreUrl('shop-a', { VITE_API_DOMAIN: root }), '');
    }
    assert.equal(liveStoreUrl(null, { VITE_API_DOMAIN: 'shops.example' }), '');
});

test('phone status changes only the outstanding verification reminder', () => {
    const owner = { phoneVerified: true, status: 'not_submitted' };
    assert.equal(verificationReminder(owner), 'nidOnly');
    assert.equal(verificationReminder({ ...owner, phoneVerified: false }), 'default');
    for (const status of ['pending', 'rejected']) assert.equal(verificationReminder({ ...owner, status }), status);
    assert.equal(verificationReminder({ ...owner, status: 'approved' }), 'approvedPhoneVerified');
    assert.equal(verificationReminder({ ...owner, isVendorVerified: true }), 'verified');
    assert.equal(verificationReminder({ ...owner, isSuspended: true }), 'suspended');
});
