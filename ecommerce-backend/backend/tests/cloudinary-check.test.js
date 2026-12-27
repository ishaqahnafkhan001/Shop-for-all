'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { Writable } = require('node:stream');
const sharp = require('sharp');
const { checkCloudinary } = require('../scripts/check-cloudinary.cjs');

const env = {
    NODE_ENV: 'test', CLOUDINARY_CLOUD_NAME: 'sandbox-fixture', SFA_CLOUDINARY_SANDBOX_CLOUD_NAME: 'sandbox-fixture',
    CLOUDINARY_API_KEY: 'synthetic-key', CLOUDINARY_API_SECRET: 'synthetic-secret'
};
const mode = ['--sandbox-upload'];

test('Cloudinary requires an explicit operation and refuses unsafe upload targets before loading the SDK', async () => {
    let loaded = false;
    for (const [args, patch] of [
        [[], {}], [['--ping', ...mode], {}], [['--upload'], {}], [mode, { NODE_ENV: 'production' }],
        [mode, { NODE_ENV: undefined }], [mode, { SFA_CLOUDINARY_SANDBOX_CLOUD_NAME: undefined }],
        [mode, { CLOUDINARY_CLOUD_NAME: 'other' }], [mode, { CLOUDINARY_API_SECRET: '' }],
        [mode, { CLOUDINARY_URL: 'alternate' }], [mode, { CLOUDINARY_ACCOUNT_URL: 'alternate' }],
        [mode, { CLOUDINARY_API_PROXY: 'proxy' }]
    ]) {
        const passed = await checkCloudinary(args, { ...env, ...patch }, () => { loaded = true; }, null, () => {});
        assert.equal(passed, false);
    }
    assert.equal(loaded, false);
});

// Load the actual product upload path with synthetic configuration. Only the
// provider transports are replaced, including the public delivery request.
function fixture(t) {
    const original = process.env;
    let provider;
    try {
        process.env = { ...env };
        provider = require('../config/cloudinary');
    } finally { process.env = original; }
    const { cloudinary } = provider;
    const messages = [], uploads = [], deletions = [], downloads = [];
    const fault = {};
    const ping = t.mock.method(cloudinary.api, 'ping', async () => ({ status: 'ok' }));
    t.mock.method(cloudinary.uploader, 'upload_stream', (options, callback) => new Writable({
        write(_bytes, _encoding, done) { done(); },
        final(done) {
            const id = options.folder + '/' + options.public_id;
            const signature = cloudinary.utils.api_sign_request({ public_id: id, version: 123 }, env.CLOUDINARY_API_SECRET, null, 1);
            uploads.push({ id, options, recorded: messages.some(message => message.includes(id)) });
            if (fault.timeout) callback(new Error('Upload timeout ' + env.CLOUDINARY_API_SECRET));
            else callback(null, {
                resource_type: 'image', public_id: id, type: 'upload', version: 123, signature,
                secure_url: 'https://res.cloudinary.com/sandbox-fixture/image/upload/v123/' + id + '.webp',
                width: 32, height: 24, format: 'webp', ...fault.reply
            });
            done();
        }
    }));
    t.mock.method(cloudinary.uploader, 'destroy', async (id, options) => {
        deletions.push({ id, options });
        if (fault.deleteError) throw new Error(env.CLOUDINARY_API_SECRET);
        return { result: fault.deleteResult || 'ok' };
    });
    const download = async (url, options) => {
        downloads.push({ url, options });
        if (fault.downloadError) throw new Error(env.CLOUDINARY_API_SECRET);
        const bytes = await sharp({ create: { width: fault.width || 32, height: 24, channels: 3, background: 'blue' } })
            .webp().toBuffer();
        return new Response(bytes, { headers: { 'Content-Type': 'image/webp' } });
    };
    const run = async (args = mode, settings = env) => {
        const passed = await checkCloudinary(args, settings, () => provider, download, msg => messages.push(msg));
        assert.doesNotMatch(messages.join(' '), /synthetic-key|synthetic-secret|https:\/\//);
        return passed;
    };
    return { fault, ping, run, messages, uploads, deletions, downloads };
}

test('explicit Cloudinary ping is read-only and can check a production account', async t => {
    const f = fixture(t);
    assert.equal(await f.run(['--ping'], { ...env, NODE_ENV: 'production', SFA_CLOUDINARY_SANDBOX_CLOUD_NAME: undefined }), true);
    assert.equal(f.ping.mock.callCount(), 1);
    assert.deepEqual([f.uploads, f.downloads, f.deletions], [[], [], []]);
});

test('sandbox photo check uses fresh scoped IDs, public WebP delivery and confirmed cleanup', async t => {
    const f = fixture(t);
    assert.equal(await f.run(), true);
    assert.equal(await f.run(), true);
    assert.equal(new Set(f.uploads.map(entry => entry.id)).size, 2);
    assert.equal(f.deletions.length, 2);
    for (const [index, { id, options, recorded }] of f.uploads.entries()) {
        assert.match(id, /^sfa-checks\/product-photos\/[a-f0-9-]{36}$/);
        assert.equal(recorded, true);
        assert.equal(options.overwrite, false);
        assert.equal(options.format, 'webp');
        assert.equal(f.downloads[index].url, 'https://res.cloudinary.com/sandbox-fixture/image/upload/v123/' + id + '.webp');
        assert.equal(f.downloads[index].options.redirect, 'error');
        assert.equal(f.deletions[index].id, id);
        assert.equal(f.deletions[index].options.resource_type, 'image');
    }
});

test('invalid delivery still cleans only the confirmed photo and never follows a foreign URL', async t => {
    const f = fixture(t);
    for (const reply of [{ secure_url: 'https://example.invalid/other.webp' }, { format: 'png' }, { height: 23 }]) {
        f.fault.reply = reply;
        assert.equal(await f.run(), false);
    }
    assert.equal(f.downloads.length, 0);
    f.fault.reply = {};
    f.fault.width = 31;
    assert.equal(await f.run(), false);
    f.fault.downloadError = true;
    assert.equal(await f.run(), false);
    assert.deepEqual(f.deletions.map(item => item.id), f.uploads.map(item => item.id));
});

test('ambiguous Cloudinary uploads and foreign or preexisting responses require reconciliation without deletion', async t => {
    const f = fixture(t);
    for (const reply of [{ existing: true }, { overwritten: true }, { public_id: 'other/photo' }, { signature: 'wrong' }, null]) {
        f.fault.reply = reply;
        f.fault.timeout = !reply;
        assert.equal(await f.run(), false);
        assert.ok(f.messages.at(-1).includes('Reconcile public ID ' + f.uploads.at(-1).id));
    }
    assert.deepEqual([f.downloads, f.deletions], [[], []]);
});

test('unconfirmed deletion never passes and retains the ID for manual reconciliation', async t => {
    const f = fixture(t);
    f.fault.deleteResult = 'not found';
    for (const deleteError of [false, true]) {
        f.fault.deleteError = deleteError;
        assert.equal(await f.run(), false);
        assert.ok(f.messages.at(-1).includes('Reconcile public ID ' + f.uploads.at(-1).id));
    }
    assert.equal(f.deletions.length, 2);
});
