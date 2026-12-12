const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const { randomBytes } = require('node:crypto');
const proofKey = () => randomBytes(32).toString('hex');
process.env.SFA_PROOF_KEYS = JSON.stringify({ active: 'test', keys: { test: proofKey() } });

const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const resetService = require('../services/passwordResetService');

test('password reset OTP generation is numeric, six digit, and not stored directly', () => {
    const otp = resetService.generateResetOtp();
    const hash = resetService.hashResetValue('customer:shop:test@example.com', otp);

    assert.match(otp, /^\d{6}$/);
    assert.notEqual(hash, otp);
    assert.equal(resetService.verifyResetValue('customer:shop:test@example.com', otp, hash), true);
    assert.equal(resetService.verifyResetValue('customer:shop:test@example.com', otp === '000000' ? '000001' : '000000', hash), false);
});

test('password policy requires enterprise-grade complexity', () => {
    assert.equal(resetService.isStrongPassword('short'), false);
    assert.equal(resetService.isStrongPassword('lowercase1!'), false);
    assert.equal(resetService.isStrongPassword('UPPERCASE1!'), false);
    assert.equal(resetService.isStrongPassword('NoNumber!'), false);
    assert.equal(resetService.isStrongPassword('NoSpecial1'), false);
    assert.equal(resetService.isStrongPassword('StrongPass1!'), true);
});

test('password reset limits match security requirements', () => {
    assert.equal(resetService.RESET_LIMITS.expiresMs, 10 * 60 * 1000);
    assert.equal(resetService.RESET_LIMITS.resendMs, 60 * 1000);
    assert.equal(resetService.RESET_LIMITS.maxRequestsPerWindow, 5);
    assert.equal(resetService.RESET_LIMITS.maxVerificationAttempts, 5);
});

test('password reset endpoints are mounted on auth routes', () => {
    const routes = read('routes/authRoutes.js');

    assert.match(routes, /'\/forgot-password'[\s\S]*forgotPassword/);
    assert.match(routes, /'\/verify-reset-otp'[\s\S]*verifyResetOtp/);
    assert.match(routes, /'\/reset-password'[\s\S]*resetPassword/);
    assert.match(routes, /'\/update-password'[\s\S]*protect[\s\S]*updatePassword/);
});

test('forgot password response is generic and enumeration-safe', () => {
    const controller = read('controllers/authController.js');

    assert.match(controller, /GENERIC_FORGOT_RESPONSE/);
    assert.doesNotMatch(controller, /account exists[^]*404/i);
    assert.match(controller, /res\.status\(200\)\.json\(\{[\s\S]*message:\s*GENERIC_FORGOT_RESPONSE/);
});

test('rotation accepts a retained key only for the original scope and fails closed after retirement', () => {
    const previous = process.env.SFA_PROOF_KEYS;
    const current = proofKey();
    const next = proofKey();
    try {
        const scope = 'customer:a:test@example.com';
        process.env.SFA_PROOF_KEYS = JSON.stringify({ active: 'a', keys: { a: current } });
        const proof = resetService.hashResetValue(scope, '123456');
        process.env.SFA_PROOF_KEYS = JSON.stringify({ active: 'b', keys: { a: current, b: next } });
        assert.ok(resetService.verifyResetValue(scope, '123456', proof));
        assert.equal(resetService.verifyResetValue('customer:b:test@example.com', '123456', proof), false);
        assert.notEqual(resetService.hashResetValue(scope, '123456'), proof);
        process.env.SFA_PROOF_KEYS = JSON.stringify({ active: 'b', keys: { b: next } });
        assert.equal(resetService.verifyResetValue(scope, '123456', proof), false);
        delete process.env.SFA_PROOF_KEYS;
        assert.throws(() => resetService.hashResetValue(scope, '123456'), { code: 'KEYS_UNAVAILABLE' });
    } finally {
        process.env.SFA_PROOF_KEYS = previous;
    }
});

test('password reset emails use dedicated reset sender configuration', () => {
    const mailService = read('services/mail/mailService.js');
    const resetTransporter = read('services/mail/transporters/resetTransporter.js');
    const template = read('services/mail/templates/passwordResetTemplate.js');

    assert.match(mailService, /type === 'reset'/);
    assert.match(resetTransporter, /process\.env\.RESET_EMAIL/);
    assert.match(resetTransporter, /process\.env\.RESET/);
    assert.match(resetTransporter, /process\.env\.RESET_PASSWORD/);
    assert.match(resetTransporter, /process\.env\.PASS/);
    assert.match(template, /Reset your password/);
    assert.match(template, /verification code/);
    assert.match(template, /expires in/);
    assert.match(template, /If you did not request this reset/);
});
