'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { createLaunchSafetyContext } = require('../helpers/launchSafetyHarness');
const { PURPOSES, createOtp, verifyOtp, consumeVerifiedOtpProof } = require('../../services/otpService');
const OTP = require('../../models/OTP');

test('OTP and verification grants use independent retained key IDs, enforce scope and support retirement', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const previous = process.env.SFA_PROOF_KEYS;
    t.after(() => { process.env.SFA_PROOF_KEYS = previous; });
    const first = randomBytes(32).toString('hex');
    const next = randomBytes(32).toString('hex');
    const last = randomBytes(32).toString('hex');
    const options = {
        channel: 'sms', identifier: '8801722000123', purpose: PURPOSES.customerOrderPhone,
        metadata: { shopId: String(ctx.data.shops.shopA._id), checkoutSessionId: 'local-otp-rotation' }
    };
    process.env.SFA_PROOF_KEYS = JSON.stringify({ active: 'first', keys: { first } });
    const created = await createOtp(options);
    assert.equal(created.success, true);
    process.env.SFA_PROOF_KEYS = JSON.stringify({ active: 'next', keys: { first, next } });
    const grant = await verifyOtp({ ...options, otp: created.otp, issueProof: true });
    assert.equal(grant.success, true);
    const row = await OTP.findOne({ identifier: options.identifier }).lean();
    assert.equal(row.otpHash.startsWith('v2~first~'), true);
    assert.equal(row.verificationTokenHash.startsWith('v2~next~'), true);
    const consume = params => consumeVerifiedOtpProof({ ...options, verificationToken: grant.verificationToken, ...params });
    assert.equal((await consume({ metadata: { ...options.metadata, shopId: String(ctx.data.shops.shopB._id) } })).success, false);
    process.env.SFA_PROOF_KEYS = JSON.stringify({ active: 'last', keys: { last } });
    assert.equal((await consume()).success, false);
    assert.equal((await verifyOtp({ ...options, otp: created.otp })).success, false);
    process.env.SFA_PROOF_KEYS = JSON.stringify({ active: 'last', keys: { last, next } });
    const attempts = await Promise.all([consume(), consume()]);
    assert.equal(attempts.filter(result => result.success).length, 1);
    assert.equal((await consume()).success, false);
});
