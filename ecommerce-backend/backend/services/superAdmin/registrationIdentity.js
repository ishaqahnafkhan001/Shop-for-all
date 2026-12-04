const Joi = require('joi');
const Account = require('../../models/Account');
const User = require('../../models/User');

const identityFields = {
    email: Joi.string().trim().lowercase().email().max(254).required(),
    fullName: Joi.string().trim().min(3).max(50).required(),
    password: Joi.string().min(12).max(72, 'utf8').required()
};

async function ensureNewEmail(email, session) {
    if (await Account.exists({ email }).session(session) || await User.exists({ email }).session(session)) {
        throw Object.assign(new Error('This email already has an account. Use an unused email address.'), { status: 409 });
    }
}

async function createSuperAdminIdentity({ email, fullName, passwordHash }, session) {
    await ensureNewEmail(email, session);
    const identity = { email, fullName };
    const [account] = await Account.create([{ ...identity, passwordHash, platformRole: 'SuperAdmin' }], { session });
    await User.create([{ ...identity, account_id: account._id, role: 'SuperAdmin', password: passwordHash }], { session });
    return account;
}

module.exports = { identityFields, ensureNewEmail, createSuperAdminIdentity };
