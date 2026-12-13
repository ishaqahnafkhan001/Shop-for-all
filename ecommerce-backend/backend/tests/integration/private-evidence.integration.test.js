'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const sharp = require('sharp');
const { createLaunchSafetyContext, DEFAULT_PASSWORD } = require('../helpers/launchSafetyHarness');
const { fixtureQuote } = require('../helpers/refundFixture.cjs');
const { createOrderAccessToken } = require('../../services/orders/orderAccessService');
const SupportTicket = require('../../models/SupportTicket');
const SupportMessage = require('../../models/SupportMessage');
const ReturnRequest = require('../../models/ReturnRequest');
const Payment = require('../../models/PaymentTransaction');
const Verification = require('../../models/VendorVerification');
const assets = require('../../services/assets/privateAssets');

const fileForm = async (fields, ...names) => {
    const form = new FormData();
    for (const [key, value] of Object.entries(fields)) form.append(key, String(value));
    const bytes = await sharp({ create: { width: 8, height: 8, channels: 3, background: '#884412' } }).png().toBuffer();
    for (const name of names) form.append(name, new Blob([bytes], { type: 'image/png' }), 'synthetic.png');
    return form;
};

async function readGrant(client, other, url) {
    assert.ok(/^\/api\/auth\/private-assets\/[a-zA-Z0-9_.-]+$/.test(url));
    assert.ok((await other.get(url)).status >= 400);
    const response = await client.get(url);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('cache-control') || '', /no-store/);
    assert.match(response.headers.get('content-type') || '', /^image\/png/);
    assert.ok(!response.headers.has('location'));
}

const elevate = async admin => {
    const step = await admin.unsafePost('/api/auth/step-up', { password: DEFAULT_PASSWORD });
    assert.equal(step.status, 200);
};

test('support attachments require a visible ticket, keep legacy provider data private and roll back failed commits', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const vendor = ctx.vendorAClient();
    const other = ctx.vendorBClient();
    const path = '/api/admin/support/tickets';
    const form = () => fileForm({ subject: 'Synthetic issue', description: 'A synthetic issue for the fixture inbox.' }, 'attachments');
    const previous = await SupportTicket.countDocuments();
    const fault = t.mock.method(assets, 'commit', async () => { throw new Error('Fixture failure'); });
    const failed = await vendor.unsafePost(path, await form());
    assert.ok(failed.status >= 400);
    assert.equal(fault.mock.callCount(), 1);
    fault.mock.restore();
    assert.equal(await SupportTicket.countDocuments(), previous);
    const created = await vendor.unsafePost(path, await form());
    assert.equal(created.status, 201);
    const ticket = created.body.data;
    const message = await SupportMessage.findOne({ ticketId: ticket._id });
    assert.ok(message.attachments[0].assetId && !message.attachments[0].url && !message.attachments[0].publicId);
    await SupportMessage.updateOne({ _id: message._id }, {
        $push: { attachments: { url: 'https://legacy.invalid/unverified', publicId: 'legacy-public-id' } }
    });
    const detail = path + '/' + ticket.ticketNumber;
    assert.equal((await other.get(detail)).status, 404);
    const stage = t.mock.method(assets, 'stage');
    assert.equal((await other.unsafePost(detail + '/messages', await form())).status, 404);
    assert.equal(stage.mock.callCount(), 0);
    const view = await vendor.get(detail);
    assert.equal(view.status, 200);
    assert.ok(!/assetId|legacy.invalid|publicId/.test(view.text));
    const attachments = view.body.data.messages.find(row => row.messageType === 'vendor_message').attachments;
    assert.equal(attachments.length, 1);
    await readGrant(vendor, other, attachments[0].url);
});

test('return proof storage follows order authorization, delivered status, item validation and single active claim', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const { orderA } = ctx.data.orders;
    const { shopA } = ctx.data.shops;
    await fixtureQuote(orderA._id, {});
    const line = orderA.items[0];
    const client = ctx.client();
    const owner = ctx.vendorAClient();
    const options = { headers: {
        'x-order-access-token': createOrderAccessToken({ shopId: shopA._id, orderId: orderA._id })
    } };
    const route = '/api/storefront/' + shopA.subdomain + '/orders/' + orderA._id + '/returns';
    const form = (quantity = 1) => fileForm({ reason: 'Fixture return', items: JSON.stringify([
        { productId: line.productId, variantId: line.variantId, quantity }
    ]) }, 'proofImages');
    const stage = t.mock.method(assets, 'stage');
    assert.ok((await client.unsafePost(route, await form())).status >= 400);
    assert.equal((await client.unsafePost(route, await form(), options)).status, 400);
    const delivered = await owner.unsafePatch('/api/admin/orders/' + orderA._id + '/status', { status: 'Delivered' });
    assert.equal(delivered.status, 200);
    assert.equal((await client.unsafePost(route, await form(2), options)).status, 400);
    assert.equal(stage.mock.callCount(), 0);
    const submit = await client.unsafePost(route, await form(), options);
    assert.equal(submit.status, 201);
    assert.ok(!/assetId|proof/.test(submit.text));
    assert.equal((await client.unsafePost(route, await form(), options)).status, 400);
    assert.equal(stage.mock.callCount(), 1);
    const id = submit.body.data.returnRequestId;
    const request = await ReturnRequest.findById(id);
    assert.ok(request.proof.images[0].assetId && !request.proof.images[0].url);
    const detail = '/api/admin/returns/' + id;
    assert.equal((await ctx.vendorBClient().get(detail)).status, 404);
    const view = await owner.get(detail);
    assert.equal(view.status, 200);
    assert.ok(!/assetId|publicId/.test(view.text));
    await readGrant(owner, client, view.body.data.proof.images[0].url);
});

test('identity documents reject legacy delivery and authorize only owners or elevated reviewers', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const { shopA } = ctx.data.shops;
    const owner = ctx.vendorAClient();
    const admin = ctx.superAdminClient();
    const path = '/api/admin/vendor-verification';
    const verification = await Verification.findOne({ shop_id: shopA._id });
    await Verification.updateOne({ _id: verification._id }, { $set: { status: 'rejected' } });
    const front = path + '/document/front';
    assert.equal((await owner.get(front)).status, 404);
    assert.equal((await ctx.staffAClient().get(front)).status, 403);
    const fields = { nidName: 'Synthetic Vendor', nidNumber: '1234567890' };
    const legacy = { ...fields, nidFrontUrl: 'https://legacy.invalid/front', nidBackUrl: 'https://legacy.invalid/back' };
    assert.equal((await owner.unsafePost(path + '/submit', legacy)).status, 400);
    const submit = await owner.unsafePost(path + '/submit', await fileForm(fields, 'nidFront', 'nidBack'));
    assert.equal(submit.status, 200);
    assert.ok(!/assetId|publicId|legacy.invalid/.test(submit.text));
    const vendorGrant = await owner.get(front);
    assert.equal(vendorGrant.status, 200);
    await readGrant(owner, ctx.vendorBClient(), vendorGrant.body.url);
    const inspect = '/api/super-admin/vendor-verifications/' + verification._id + '/document/back?reason=fixture';
    assert.equal((await admin.get(inspect)).status, 403);
    await elevate(admin);
    const reviewed = await admin.get(inspect);
    assert.equal(reviewed.status, 200);
    await readGrant(admin, owner, reviewed.body.url);
});

test('manual payment proof accepts an uploaded file only and requires recent platform review authority', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const owner = ctx.vendorAClient();
    const admin = ctx.superAdminClient();
    const path = '/api/admin/billing/invoices';
    const invoice = (await owner.unsafePost(path, { planName: 'Pro', billingCycle: 'monthly' })).body.data;
    const fields = { provider: 'manual_bkash', amount: invoice.amount, transactionId: 'fixture-' + invoice.id };
    const route = path + '/' + invoice.id + '/submit-payment';
    assert.equal((await owner.unsafePost(route, { ...fields, screenshotUrl: 'https://legacy.invalid/manual' })).status, 400);
    const stage = t.mock.method(assets, 'stage');
    assert.ok((await ctx.vendorBClient().unsafePost(route, await fileForm(fields, 'screenshot'))).status >= 400);
    assert.equal(stage.mock.callCount(), 0);
    const submitted = await owner.unsafePost(route, await fileForm(fields, 'screenshot'));
    assert.equal(submitted.status, 201, submitted.body.error);
    assert.ok(submitted.body.data.proofAvailable);
    assert.ok(!/screenshotUrl|screenshotAssetId/.test(submitted.text));
    const payment = await Payment.findById(submitted.body.data.id).select('+screenshotAssetId +screenshotUrl');
    assert.ok(payment.screenshotAssetId && !payment.screenshotUrl);
    const inspect = '/api/super-admin/billing/payments/' + payment._id + '/proof';
    assert.equal((await admin.get(inspect)).status, 403);
    await elevate(admin);
    const reviewed = await admin.get(inspect);
    assert.equal(reviewed.status, 200);
    await readGrant(admin, owner, reviewed.body.data.url);
});

test('payment proof issuance and redemption recheck invoice terms, payer and the uploaded receipt', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const owner = ctx.vendorAClient();
    const admin = ctx.superAdminClient();
    const Invoice = require('../../models/Invoice');
    const Asset = require('../../models/PrivateAsset');
    const path = '/api/admin/billing/invoices';
    const quote = (await owner.unsafePost(path, { planName: 'Pro', billingCycle: 'monthly' })).body.data;
    const route = path + '/' + quote.id + '/submit-payment';
    const fields = { provider: 'manual_bkash', amount: quote.amount, transactionId: 'fixture-' + quote.id, senderNumber: '01700000000' };
    const submitted = await owner.unsafePost(route, await fileForm(fields, 'screenshot'));
    assert.equal(submitted.status, 201, submitted.body.error);
    const payment = await Payment.findById(submitted.body.data.id).select('+screenshotAssetId +receiptDigest').lean();
    const invoice = await Invoice.findById(payment.invoiceId).lean();
    const asset = await Asset.findById(payment.screenshotAssetId).select('+sealed');
    const base = '/api/super-admin/billing/payments/' + payment._id;
    const review = () => admin.get(base + '/proof');
    await elevate(admin);
    const issued = await review();
    assert.equal(issued.status, 200);
    const grant = issued.body.data.url;
    await readGrant(admin, owner, grant);

    // Bypass immutable fields in the disposable fixture only, one inconsistency at a time.
    const foreign = ctx.data.shops.shopB._id;
    const mismatches = [];
    const cases = [
        [Invoice, invoice, 'shopId', foreign],
        [Invoice, invoice, 'currentPaymentId', foreign],
        [Invoice, invoice, 'planRevision', invoice.planRevision + 1],
        [Payment, payment, 'invoiceId', foreign],
        [Payment, payment, 'planName', 'Unrelated plan'],
        [Payment, payment, 'amount', payment.amount + 1],
        [Payment, payment, 'amountPaisa', payment.amountPaisa + 1],
        [Payment, payment, 'termsDigest', null],
        [Payment, payment, 'transactionId', 'different-reference'],
        [Payment, payment, 'senderNumber', '01700000001'],
        [Payment, payment, 'provider', 'manual_bank'],
        [Payment, payment, 'submittedBy', foreign],
        [Payment, payment, 'receiptDigest', '0'.repeat(64)],
        [Asset, asset, 'sealed', Buffer.alloc(asset.sealed.length)]
    ];
    for (const [model, original, field, replacement] of cases) {
        const replace = value => model.collection.updateOne({ _id: original._id }, { $set: { [field]: value } });
        assert.equal((await replace(replacement)).modifiedCount, 1);
        try {
            const fresh = await review();
            const redeemed = await admin.get(grant);
            if (fresh.status !== 400 || fresh.body.data?.url || redeemed.status !== 404 ||
                redeemed.body?.error !== 'Evidence unavailable') {
                mismatches.push([model.modelName, field, fresh.status, redeemed.status]);
            }
        } finally {
            await replace(original[field]);
        }
    }
    assert.deepEqual(mismatches, []);
    await readGrant(admin, owner, grant);

    // Previous attempts remain attributable after a legitimate rejection and resubmission.
    const rejected = await admin.unsafePatch(base + '/reject', { reason: 'Fixture resubmission requested' });
    assert.equal(rejected.status, 200, rejected.body.error);
    const retry = await owner.unsafePost(route, await fileForm({ ...fields, transactionId: 'retry-' + quote.id }, 'screenshot'));
    assert.equal(retry.status, 201, retry.body.error);
    assert.notEqual(retry.body.data.id, submitted.body.data.id);
    await readGrant(admin, owner, (await review()).body.data.url);
});
