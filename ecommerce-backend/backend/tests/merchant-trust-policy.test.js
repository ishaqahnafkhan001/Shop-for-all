'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { buildPublicShopVerification, buildVendorVerificationStatus } =
    require('../services/verification/vendorVerificationStatusService');
const { buildRequirementChecklist, hasFacebookLink } = require('../services/badges/badgeEligibilityService');

// Pure policy inputs only. No shop, identity, application or badge is created or modified.
const shop = {
    isActive: true, approvalStatus: 'Approved',
    verification: { status: 'approved', phoneVerified: true }
};
const publicStatus = (record, eligible) => buildPublicShopVerification(record, { eligible });

test('public verification requires explicit eligibility, active approval, owner phone and approved identity', () => {
    assert.deepEqual(publicStatus(shop, true), { isVerified: true, label: 'Verified seller' });
    for (const entitlement of [false, undefined, null, 'false', 1]) {
        assert.deepEqual(publicStatus(shop, entitlement), { isVerified: false, label: '' });
    }
    for (const override of [
        { isActive: false }, { approvalStatus: 'Pending' }, { approvalStatus: 'Suspended' },
        { verification: { status: 'approved', phoneVerified: false } },
        { verification: { status: 'pending', phoneVerified: true } }
    ]) assert.equal(publicStatus({ ...shop, ...override }, true).isVerified, false);
});

test('owner status keeps identity review separate from phone verification', () => {
    assert.equal(buildVendorVerificationStatus({ shop }).badgeStatus, 'verified');
    assert.equal(buildVendorVerificationStatus({ shop, verification: { status: 'rejected' } }).badgeStatus, 'rejected');
    assert.equal(buildVendorVerificationStatus({ shop, verification: { status: 'pending' } }).badgeStatus, 'pending');
    const phoneNeeded = { ...shop, verification: { status: 'approved', phoneVerified: false } };
    assert.equal(buildVendorVerificationStatus({ shop: phoneNeeded }).badgeStatus, 'phone_needed');
});

test('Trusted Seller checklist checks exactly the threshold and rejects each missing requirement', () => {
    const snapshot = {
        trustSystemIncluded: true, subscriptionStatus: 'active', plan: 'Pro', verificationStatus: 'approved',
        shopAgeDays: 60, completedSales: 100, facebookLinkPresent: true,
        unresolvedAbuseReports: 0, averageRating: 4, reviewCount: 20
    };
    const missing = (changes, status = 'active', details = shop) =>
        buildRequirementChecklist(details, { status }, { ...snapshot, ...changes })
            .filter(item => !item.complete).map(item => item.key);
    assert.deepEqual(missing({}), []);
    assert.deepEqual(missing({}, 'trialing'), ['activeSubscription']);
    assert.deepEqual(missing({}, 'active', { ...shop, isActive: false }), ['activeShop']);
    assert.deepEqual(missing({}, 'active', { ...shop, approvalStatus: 'Pending' }), ['activeShop']);
    assert.deepEqual(missing({}, 'active', { ...shop, verification: { status: 'approved', phoneVerified: false } }),
        ['verificationApproved']);
    for (const [field, value, key] of [
        ['trustSystemIncluded', false, 'eligiblePlan'], ['verificationStatus', 'pending', 'verificationApproved'],
        ['shopAgeDays', 59, 'shopAge'], ['completedSales', 99, 'completedSales'],
        ['facebookLinkPresent', false, 'facebookLink'], ['unresolvedAbuseReports', 1, 'abuseReports'],
        ['averageRating', 3.9, 'averageRating'], ['reviewCount', 19, 'reviewCount']
    ]) assert.deepEqual(missing({ [field]: value }), [key]);
});

test('badge social-link check uses the parsed host and page path', () => {
    const linked = url => hasFacebookLink({ theme: { footer: { facebookUrl: url } } });
    for (const url of ['https://facebook.com/shop', 'https://www.facebook.com/shop', 'https://fb.com/shop']) {
        assert.equal(linked(url), true);
    }
    for (const url of ['https://example.invalid/facebook.com/shop', 'https://notfacebook.com/shop',
        'https://facebook.com/', '/fb.com/shop', 'javascript:fb.com/shop']) assert.equal(linked(url), false);
});
