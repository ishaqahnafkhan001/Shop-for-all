const test = require('node:test');
const assert = require('node:assert/strict');
const {randomBytes} = require('node:crypto');
process.env.SFA_PROOF_KEYS = JSON.stringify({active:'test', keys:{test:randomBytes(32).toString('hex')}});
process.env.SFA_SESSION_KEYS = JSON.stringify({active:'test', keys:{test:randomBytes(32).toString('hex')}});
const otp = require('../services/otpService');
const customer = require('../services/registrationOtpService');
const mail = require('../services/mail/mailService');
const sms = require('../services/sms/smsProviderService');
const {shopRegistrationSchema} = require('../validations/shopValidation');
const {registerCustomerSchema} = require('../validations/userValidation');

test('registration checks the final email policy before generating either kind of verification code', async t => {
    let issued = 0;
    const code = () => { issued++; return '000000'; };
    t.mock.method(otp, 'createOtp', async () => ({success: true, otp: code()}));
    t.mock.method(customer, 'createOrReplaceRegistrationOtp', async () => code());
    t.mock.method(mail, 'sendMail', async () => ({}));
    t.mock.method(sms, 'sendSms', async () => ({}));
    t.mock.method(require('../services/billing/billingPlanService'), 'requirePurchasablePlan', async () => ({slug: 'beginner'}));
    const {sendOTP} = require('../controllers/authController');
    for (const [purpose, channel, schema] of [
        ['vendor_registration', 'email', shopRegistrationSchema],
        ['vendor_registration', 'sms', shopRegistrationSchema],
        ['', 'email', registerCustomerSchema]
    ]) {
        for (const email of ['owner@example.test', 'bad@', 'owner@example.com']) {
            const valid = !schema.extract('email').validate(email).error;
            const before = issued;
            const res = {statusCode: 200, status(n) { this.statusCode = n; return this; }, json() {}};
            await sendOTP({body:{email, purpose, channel, phone:'01700016355'}}, res);
            assert.equal(res.statusCode, valid ? 200 : 400);
            assert.equal(issued - before, Number(valid));
        }
    }
});

