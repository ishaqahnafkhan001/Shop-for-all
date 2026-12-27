'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs/promises');
const { spawnSync } = require('node:child_process');
const { baseEnvironment, testFiles } = require('../scripts/runIsolatedMongo.cjs');
const { safeEnvironment, verifyReplica, clearCollections, replica } = require('./helpers/ownedMongo.cjs');

// Pure fixtures. No sockets, database, service binaries or real secrets.
const owner = {
    port: 49152, pid: 1234, nonce: 'a'.repeat(64), processId: 'b'.repeat(24),
    dbPath: path.resolve('sfa-mongo-AbX123')
};
const env = { NODE_ENV: 'test', SFA_TEST_OWNER: JSON.stringify(owner) };
const refusal = /Unverified disposable MongoDB/;

test('destructive fixture setup requires test mode and a complete runner identity, never an arbitrary URI', async () => {
    assert.deepEqual(safeEnvironment(env), owner);
    for (const invalid of [
        {}, { ...env, NODE_ENV: 'production' }, { ...env, NODE_ENV: 'staging' },
        { ...env, MONGO_URI_TEST: 'mongodb://127.0.0.1:27017/looks_like_test' },
        { ...env, MONGODB_URI: 'mongodb+srv://example.invalid/test' },
        { ...env, SFA_TEST_OWNER: 'invalid' },
        ...[{ nonce: '' }, { processId: '' }, { pid: -1 }, { port: 0 }, { dbPath: '/shared' }]
            .map(change => ({ ...env, SFA_TEST_OWNER: JSON.stringify({ ...owner, ...change }) }))
    ]) assert.throws(() => safeEnvironment(invalid), refusal);
    await assert.rejects(clearCollections(), refusal);
});

test('runner strips application and provider configuration, Node preloads and arbitrary file arguments', async () => {
    const inherited = ['MONGO_URI_TEST', 'MONGO_URI', 'OPENAI_API_KEY', 'JWT_SECRET', 'CSRF_SECRET', 'REDIS_URL',
        'NODE_OPTIONS', 'CLOUDINARY_URL', 'EMAIL_PASS', 'SMS_API_KEY', 'HTTPS_PROXY', 'PLAYWRIGHT_MODULE',
        'SFA_TEST_PLAYWRIGHT_MODULE', 'SFA_TEST_CHROME'];
    const filtered = baseEnvironment(Object.fromEntries(inherited.map(key => [key, 'fixture'])), owner.dbPath);
    for (const key of inherited) assert.equal(Object.hasOwn(filtered, key), false);
    assert.equal(filtered.HOME, owner.dbPath);
    await assert.rejects(testFiles(['../scripts/migrate.js']), /basenames/);
    await assert.rejects(testFiles(['--require']), /basenames/);
    await assert.rejects(testFiles(['--workload', 'checkout-recovery.integration.test.js']), /basenames/);
    await assert.rejects(testFiles(['checkout-workload.cjs']), /basenames/);
    assert.deepEqual(await testFiles(['--workload']), [path.join(__dirname, 'database-indexes/checkout-workload.cjs')]);
    assert.deepEqual(await testFiles(['--capacity']), [path.join(__dirname, 'database-indexes/checkout-capacity.cjs')]);
    await assert.rejects(testFiles(['--capacity', '--workload']), /basenames/);
    await assert.rejects(testFiles(['checkout-capacity.cjs']), /basenames/);
    await assert.rejects(testFiles(['billing.browser.cjs']), /basenames/);
    await assert.rejects(testFiles(['--browser', '../billing.browser.cjs']), /basenames/);
    await assert.rejects(testFiles(['--browser', '--require']), /basenames/);
    await assert.rejects(testFiles(['--browser', 'checkout-recovery.integration.test.js']), /basenames/);
});

test('CI browser captures stay in the owned fixture while manual runs retain the gallery layout', async () => {
    const { browserReportRoot } = require('../../../ecommerce-admin/tests/helpers/isolatedBrowser.cjs');
    const root = path.resolve(__dirname, '../../..');
    assert.equal(browserReportRoot(env), path.join(root, 'reports'));
    assert.equal(browserReportRoot({ ...env, CI: 'true' }), path.join(owner.dbPath, 'reports'));
    assert.throws(() => browserReportRoot({ CI: 'true' }), refusal);
    const wrapper = await fs.readFile(path.join(root, 'scripts/verification/build-offline.sh'), 'utf8');
    assert.match(wrapper, /environment\+=\("CI=true"\s+"SFA_TEST_PLAYWRIGHT_MODULE=/);
    for (const name of ['gallery-classic.browser.cjs', 'premium-storefront.browser.cjs',
        'journeyHarness.cjs', 'journey-performance.browser.cjs']) {
        const source = await fs.readFile(path.join(root, 'ecommerce-admin/tests', name), 'utf8');
        assert.match(source, /browserReportRoot\(\)/, name);
        assert.doesNotMatch(source, /\.\.\/reports\//, name);
    }
});

test('browser network policy permits only these exact owned loopback origins', () => {
    const { allowRequest } = require('../../../ecommerce-admin/tests/helpers/isolatedBrowser.cjs');
    const origins = new Set(['http://localhost:41000', 'http://launchshopa.localhost:42000']);
    for (const origin of origins) assert.equal(allowRequest(origin + '/checkout', origins), true);
    assert.equal(allowRequest('blob:http://localhost:41000/local-image', origins), true);
    for (const url of ['http://localhost:41001', 'https://localhost:41000', 'http://localhost:41000@remote.invalid',
        'blob:null/unknown', 'blob:http://localhost:41001/foreign', 'blob:https://other.invalid/image',
        'http://example.invalid', 'http://127.0.0.1:41000', 'http://localhost.remote.invalid:41000',
        'http://user@localhost:41000', 'file:///private', 'ws://localhost:41000']) {
        assert.equal(allowRequest(url, origins), false);
    }
});

test('all MongoDB and browser suites go through the ownership gate before fixture or browser startup', async () => {
    const integrations = await testFiles([]);
    const admin = path.resolve(__dirname, '../../../ecommerce-admin/tests');
    const browsers = (await fs.readdir(admin)).filter(file => file.endsWith('.browser.cjs'));
    assert.ok(integrations.length >= 34);
    for (const journey of ['billing', 'catalog-workspace', 'product-activity', 'product-draft-photos',
        'product-editor', 'product-publishing', 'reporting-shipping', 'super-admin-registration',
        'checkout-recovery', 'checkout-coupon', 'storage-disabled-checkout', 'cod-reconciliation', 'shipment-conflict', 'store-editor']) {
        assert.ok(browsers.includes(journey + '.browser.cjs'), 'Missing browser journey ' + journey);
    }
    assert.deepEqual(await testFiles(['--browser']), browsers.sort().map(name => path.join(admin, name)));
    const harness = await fs.readFile(path.join(admin, 'helpers/isolatedBrowser.cjs'), 'utf8');
    const gate = harness.indexOf('await verifyActiveFixture()');
    assert.ok(gate >= 0 && gate < harness.indexOf('await frontend(') && gate < harness.indexOf('driver.launch('));
    assert.match(harness, /serviceWorkers: 'block'/);
    assert.match(harness, /routeWebSocket/);
    assert.match(harness, /--host-resolver-rules=/);
    assert.match(harness, /--proxy-server=/);
    for (const filename of [...integrations, ...browsers.map(file => path.join(admin, file))]) {
        const source = await fs.readFile(filename, 'utf8');
        assert.match(source, /helpers\/(launchSafetyHarness|ownedMongo\.cjs)/, filename);
        assert.doesNotMatch(source, /mongoose\.connect\(|\.dropDatabase\(|\.deleteMany\(\s*\{\s*\}\s*\)/, filename);
        if (filename.endsWith('.browser.cjs')) {
            const gate = source.indexOf('await createLaunchSafetyContext(');
            assert.doesNotMatch(source, /spawn\(|fork\(|chromium\.launch\(|require\(process\.env|node:child_process/, filename);
            const startup = source.indexOf('await openBrowser(');
            assert.ok(gate >= 0 && gate < startup, filename);
        }
    }
});

function fakeClient(changes = {}) {
    const responses = {
        serverStatus: { pid: owner.pid, version: '7.0.14' },
        getCmdLineOpts: { parsed: {
            net: { port: owner.port, bindIp: '127.0.0.1' }, storage: { dbPath: owner.dbPath },
            replication: { replSet: replica(owner) }
        } },
        hello: {
            setName: replica(owner), isWritablePrimary: true, me: 'localhost:49152', hosts: ['localhost:49152'],
            topologyVersion: { processId: owner.processId }
        }
    };
    return {
        db: name => ({
            command: async command => {
                assert.equal(name, 'admin');
                const key = Object.keys(command)[0];
                return { ...responses[key], ...changes[key] };
            },
            collection: collection => ({
                findOne: async filter => {
                    assert.equal(name, 'sfa_run_control');
                    assert.equal(collection, 'owners');
                    assert.deepEqual(filter, { _id: owner.nonce, pid: owner.pid });
                    return changes.missingMarker ? null : filter;
                }
            })
        })
    };
}

test('cleanup proof rejects a different process, database path, listener, membership, primary or missing marker', async () => {
    await verifyReplica(fakeClient(), owner);
    for (const mismatch of [
        { serverStatus: { pid: 4321 } }, { serverStatus: { version: '6.0' } },
        { hello: { setName: 'rs0' } }, { hello: { isWritablePrimary: false } },
        { hello: { hosts: ['localhost:49152', 'elsewhere'] } }, { hello: { topologyVersion: {} } },
        { missingMarker: true }
    ]) await assert.rejects(verifyReplica(fakeClient(mismatch), owner), refusal);
    for (const mismatch of [{ dbPath: '/shared' }, { port: 27017 }, { nonce: 'f'.repeat(64) }]) {
        await assert.rejects(verifyReplica(fakeClient(), { ...owner, ...mismatch }), refusal);
    }
});

test('preload disables dotenv, stray sockets, vendor transports, worker entry and unmanaged Mongoose connections', () => {
    // Stub transports underneath the guards too. A broken guard must fail the
    // assertion without ever contacting even a loopback service.
    const result = spawnSync(process.execPath, ['-e', `
        const assert = require('node:assert/strict');
        const net = require('node:net');
        net.Socket.prototype.connect = globalThis.fetch = () => { throw new Error('unexpected I/O'); };
        require('./tests/helpers/isolatedAcceptance.cjs');
        assert.deepEqual(require('dotenv').config(), { parsed: {} });
        assert.throws(() => new net.Socket().connect({ host: 'example.invalid', port: 80 }), /External network/);
        assert.throws(() => fetch('https://example.invalid'), /External HTTP/);
        assert.throws(() => require('mongoose').connect(), /Fixture transport/);
        assert.throws(() => require('axios').create().defaults.adapter(), /Fixture transport/);
        assert.throws(() => require('openai/resources/responses/responses').Responses.prototype.create(), /Fixture transport/);
        assert.throws(() => require('cloudinary').v2.uploader.upload_stream(), /Fixture transport/);
        assert.throws(() => require('./workers/index'), /Worker startup blocked/);
    `], {
        cwd: path.resolve(__dirname, '..'), windowsHide: true,
        env: { ...baseEnvironment(process.env, owner.dbPath), ...env }, encoding: 'utf8', timeout: 15000
    });
    assert.equal(result.status, 0, result.stderr);
});
