const { createHash, randomBytes, randomUUID } = require('node:crypto');
const Joi = require('joi');
const User = require('../../models/User');
const Account = require('../../models/Account');
const ShopMembership = require('../../models/ShopMembership');
const { normalizeBDPhone } = require('../../utils/phoneUtils');

const emailSchema = Joi.string().trim().lowercase().email({ tlds: { allow: false } }).required();
const mailbox = value => {
    const result = emailSchema.validate(value);
    if (result.error || result.value.endsWith('@checkout.invalid')) return '';
    return result.value;
};
const digest = (...parts) => createHash('sha256').update(parts.join('\0')).digest('hex');
const guestContactDigest = (shopId, phone) => digest('guest-contact-v1', shopId, phone);
const expired = () => Object.assign(new Error('Please sign in again to complete checkout.'), {
    statusCode: 403, code: 'CHECKOUT_AUTH_EXPIRED'
});

const normalizeGuestContact = ({ customer, shipping, shippingAddress }) => {
    const phone = typeof customer?.phone === 'string' && normalizeBDPhone(customer.phone);
    const mismatched = [shipping?.address, shippingAddress].some(address =>
        address != null && Object.hasOwn(address, 'phone') &&
        (typeof address.phone !== 'string' || normalizeBDPhone(address.phone) !== phone));
    if (!phone || mismatched) {
        throw Object.assign(new Error('Use the same verified mobile number for checkout and delivery.'), {
            statusCode: 400, code: 'CHECKOUT_CONTACT_MISMATCH'
        });
    }
    if (!mailbox(customer.email)) {
        throw Object.assign(new Error('Enter a valid checkout email address.'), {
            statusCode: 400, code: 'CHECKOUT_CONTACT_INVALID'
        });
    }
    return phone;
};

// Called only after the tenant, cart and contact proof pass in the same transaction.
// A guest address is never an account identifier, password reset target or receipt destination.
const createGuestCustomer = async ({ shopId, customer, phone, session, marketingOptIn }) => {
    const [owner] = await User.create([{
        shop_id: shopId,
        role: 'Customer',
        checkoutGuest: true,
        fullName: customer.fullName,
        phone, phoneVerified: true, phoneVerifiedAt: new Date(),
        email: randomUUID() + '@checkout.invalid',
        password: '!' + randomBytes(32).toString('hex'),
        guestMarketingEmail: marketingOptIn === true ? mailbox(customer.email) : undefined
    }], { session });
    return owner;
};

const loadBuyer = async ({ shopId, customerId, accountId, membershipId, actor, session = null }) => {
    if (!shopId || !customerId || !accountId || !membershipId) return null;
    const customer = await User.findOne({
        _id: customerId, shop_id: shopId, role: 'Customer', status: 'Active',
        account_id: accountId, membership_id: membershipId, checkoutGuest: { $ne: true }
    }).select('fullName email phone shop_id account_id membership_id sessionVersion').session(session);
    if (!customer) return null;
    const membership = await ShopMembership.findOne({
        _id: membershipId, shop_id: shopId, legacyUser_id: customerId,
        account_id: accountId, role: 'Customer', status: 'Active'
    }).select('_id authRevision').session(session).lean();
    if (!membership) return null;
    const account = await Account.findOne({ _id: accountId, status: 'Active' })
        .select('email emailVerified authRevision platformRole').session(session).lean();
    if (!account || account.platformRole !== 'None' || customer.email !== account.email) return null;
    if (actor && (actor.authRevision !== (account.authRevision ?? 0) ||
        actor.sessionVersion !== (customer.sessionVersion ?? 0) ||
        actor.membershipRevision !== (membership.authRevision ?? 0))) return null;
    const address = mailbox(account.email);
    if (account.emailVerified === true && address && address === mailbox(customer.email)) {
        customer.$locals.mailboxDigest = digest('verified-mailbox-v1', shopId, accountId, address);
    }
    return customer;
};

const checkAuthenticatedBuyer = async ({ shopId, user, session }) => {
    if (user?.role !== 'Customer' || String(user.shop_id || user.shopId) !== String(shopId)) throw expired();
    const customer = await loadBuyer({
        shopId, customerId: user._id, accountId: user.accountId, membershipId: user.membershipId, actor: user, session
    });
    if (!customer) throw expired();
    return customer;
};

const buildCheckoutIdentity = customer => customer.checkoutGuest === true
    ? { mode: 'guest', guestContactDigest: guestContactDigest(customer.shop_id, customer.phone) }
    : {
        mode: 'account', accountId: customer.account_id, membershipId: customer.membership_id,
        mailboxDigest: customer.$locals.mailboxDigest
    };

// Recheck the current linkage and mailbox against the proof snapshot. A later
// verification, account relink or address change cannot authorize an old order.
const verifiedOrderRecipient = async order => {
    const proof = order.checkoutIdentity;
    if (proof?.mode !== 'account' || !proof.mailboxDigest) return null;
    const customer = await loadBuyer({
        shopId: order.shop_id, customerId: order.customer,
        accountId: proof.accountId, membershipId: proof.membershipId
    });
    if (!customer || customer.$locals.mailboxDigest !== proof.mailboxDigest) return null;
    return { _id: customer._id, fullName: customer.fullName, email: customer.email };
};

module.exports = {
    normalizeGuestContact, createGuestCustomer, checkAuthenticatedBuyer, buildCheckoutIdentity,
    verifiedOrderRecipient, guestContactDigest
};
