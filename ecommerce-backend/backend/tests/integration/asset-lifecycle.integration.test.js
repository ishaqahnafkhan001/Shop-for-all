'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const sharp = require('sharp');
const { createLaunchSafetyContext } = require('../helpers/launchSafetyHarness');
const Asset = require('../../models/PrivateAsset');
const assets = require('../../services/assets/privateAssets');
const { resolve } = require('../../services/identity/session');
const { bind } = require('../../services/identity/access');

test('private grants bind session, owner and purpose through rotation, expiry, tampering and revocation', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const client = ctx.vendorAClient();
    const req = { user: await resolve(client.jar.token), tenantId: ctx.data.shops.shopA._id };
    bind(req);
    const original = process.env.SFA_ASSET_KEYS;
    t.after(() => { process.env.SFA_ASSET_KEYS = original; });
    const bytes = await sharp({create:{width:8,height:8,channels:3,background:'#915555'}}).png().toBuffer();
    const form = new FormData();
    form.append('subject', 'Private fixture');
    form.append('description', 'Synthetic local example only.');
    form.append('attachments', new Blob([bytes], { type:'image/png' }), 'example.png');
    const ticket = await client.unsafePost('/api/admin/support/tickets', form);
    assert.equal(ticket.status, 201);
    const row = await Asset.findOne({ state:'committed' }).select('+sealed');
    const input = { req, shopId:req.tenantId, purpose:'support', resourceId:row.resourceId, assetId:row._id };
    assert.equal(row.sealed.includes(bytes), false);
    const { url } = await assets.issue(input);
    assert.equal((await client.get(url)).status, 200);
    assert.equal((await ctx.vendorAClient().get(url)).status, 404);
    for (const patch of [{ purpose:'return' }, { resourceId:row._id }, { assetId:'provider/path' },
        { shopId:ctx.data.shops.shopB._id }]) await assert.rejects(assets.issue({ ...input, ...patch }));
    const expired = t.mock.method(Date,'now', () => new Date().getTime() + 65000);
    try { assert.equal((await client.get(url)).status, 404); } finally { expired.mock.restore(); }
    const next = randomBytes(32).toString('hex');
    process.env.SFA_ASSET_KEYS = JSON.stringify({ active:'new', keys:{ new:next, ...JSON.parse(original).keys } });
    assert.equal((await client.get(url)).status, 200);
    const nextUrl = (await assets.issue(input)).url;
    assert.equal((await client.get(nextUrl)).status, 200);
    process.env.SFA_ASSET_KEYS = JSON.stringify({ active:'new', keys:{ new:next } });
    assert.equal((await client.get(nextUrl)).status, 404);
    delete process.env.SFA_ASSET_KEYS;
    assert.equal((await client.get(url)).status, 404);
    process.env.SFA_ASSET_KEYS = original;
    const bad = Buffer.from(row.sealed);
    bad[bad.length - 1] ^= 1;
    await Asset.updateOne({ _id:row._id }, { $set:{ sealed:bad } });
    assert.equal((await client.get(url)).status, 404);
    await Asset.updateOne({ _id:row._id }, { $set:{ sealed:row.sealed } });
    const results = await Promise.all([assets.revoke(input), assets.revoke(input), assets.abandon([row._id])]);
    assert.equal(results[0].modifiedCount + results[1].modifiedCount, 1);
    assert.equal((await client.get(url)).status, 404);
    assert.ok((await Asset.findById(row._id).select('+sealed')).sealed);
    await assert.rejects(assets.issue(input));
    const file = { mimetype:'image/png', buffer:bytes };
    for (const invalid of [{...file,buffer:Buffer.from('unsupported')}, {...file,mimetype:'image/jpeg'},
        {...file,buffer:Buffer.alloc(6*1024*1024)}, {...file,mimetype:'application/octet-stream'}]) {
        await assert.rejects(assets.stage({ ...input, file:invalid }));
    }
    assert.equal(await Asset.countDocuments(), 1);
    const orphan = await assets.stage({ ...input, file });
    await Asset.collection.updateOne({ _id:new Asset.base.Types.ObjectId(orphan) }, { $set:{stagedUntil:new Date(0)} });
    await Promise.all([assets.sweep(),assets.sweep()]);
    const removed = await Asset.findById(orphan).select('+sealed');
    assert.equal(removed.state,'abandoned');
    assert.equal(removed.sealed,undefined);
});
