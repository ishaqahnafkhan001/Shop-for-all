'use strict';

const { spawn } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const { once } = require('node:events');
const fs = require('node:fs/promises');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { createClient, marker, replica, verifyProcess, verifyReplica } = require('../tests/helpers/ownedMongo.cjs');

const root = path.resolve(__dirname, '..');
const helper = path.join(root, 'tests/helpers/isolatedAcceptance.cjs');
const baseEnvironment = (env, temp) => ({
    ...(process.platform === 'win32' ? { SystemRoot: env.SystemRoot, WINDIR: env.WINDIR } : {}),
    TEMP: temp, TMP: temp, TMPDIR: temp, HOME: temp, USERPROFILE: temp
});

async function availablePort() {
    const server = net.createServer();
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const { port } = server.address();
    await new Promise((resolve, reject) => server.close(err => err ? reject(err) : resolve()));
    return port;
}

async function bootstrap(child, owner) {
    const client = createClient(owner, 'admin');
    try {
        await client.connect();
        await verifyProcess(client, owner);
        if (child.exitCode !== null || child.signalCode !== null || child.killed) throw new Error('mongod stopped');
        const admin = client.db('admin');
        await admin.command({ replSetInitiate: {
            _id: replica(owner), members: [{ _id: 0, host: 'localhost:' + owner.port }]
        } });
        for (let attempt = 0; attempt < 100; attempt++) {
            const hello = await admin.command({ hello: 1 });
            if (hello.isWritablePrimary && hello.setName === replica(owner)) {
                owner.processId = hello.topologyVersion.processId.toHexString();
                await verifyProcess(client, owner);
                await marker(client).insertOne({ _id: owner.nonce, pid: owner.pid });
                await verifyReplica(client, owner);
                return;
            }
            await delay(200);
        }
        throw new Error('No writable primary on the disposable replica set.');
    } finally {
        await client.close();
    }
}

async function testFiles(names) {
    if (names.length === 1 && names[0] === '--capacity') {
        return [path.join(root, 'tests/database-indexes/checkout-capacity.cjs')];
    }
    if (names.length === 1 && names[0] === '--workload') {
        return [path.join(root, 'tests/database-indexes/checkout-workload.cjs')];
    }
    if (names.length === 1 && names[0] === '--indexes') {
        return [path.join(root, 'tests/database-indexes/check-indexes.cjs')];
    }
    const browser = names[0] === '--browser';
    if (browser) names = names.slice(1);
    const directory = browser ? path.resolve(root, '../../ecommerce-admin/tests') : path.join(root, 'tests/integration');
    const accepted = browser ? /^[\w-]+\.browser\.cjs$/ : /^[\w.-]+\.integration\.test\.js$/;
    const files = (await fs.readdir(directory, { withFileTypes: true }))
        .filter(entry => entry.isFile() && accepted.test(entry.name))
        .map(entry => entry.name).sort();
    if (!files.length || names.some(name => !files.includes(name))) {
        throw new Error('Expected existing test basenames for the selected suite only.');
    }
    return (names.length ? names : files).map(name => path.join(directory, name));
}

async function browserEnvironment(env, files) {
    for (const relative of ['.', '../..', '../../ecommerce-admin', '../../ecommerce-storefront']) {
        if ((await fs.readdir(path.resolve(root, relative))).some(name => /^\.env(?:\.|$)/i.test(name) && !name.endsWith('.example'))) {
            throw new Error('Browser verification requires a clean checkout without local environment files.');
        }
    }
    const { SFA_TEST_PLAYWRIGHT_MODULE: modulePath, SFA_TEST_CHROME: chrome } = env;
    if (!modulePath || !path.isAbsolute(modulePath) ||
        JSON.parse(await fs.readFile(path.join(modulePath, 'package.json'), 'utf8')).name !== 'playwright') {
        throw new Error('Set SFA_TEST_PLAYWRIGHT_MODULE to the absolute directory of a trusted Playwright installation.');
    }
    if (!chrome || !path.isAbsolute(chrome) || !(await fs.stat(chrome)).isFile()) {
        throw new Error('Set SFA_TEST_CHROME to the absolute path of a trusted Chrome or Chromium executable.');
    }
    if (files.some(file => /(?:checkout-coupon|checkout-recovery|storage-disabled-checkout|reporting-shipping)\.browser\.cjs$/.test(file))) {
        await fs.access(path.resolve(root, '../../ecommerce-storefront/.next/BUILD_ID')).catch(() => {
            throw new Error('Build the clean storefront with scripts/verification/check.cjs build-storefront first.');
        });
    }
    const engine = env.SFA_TEST_ENGINE || 'chromium';
    if (!['chromium','firefox','webkit'].includes(engine)) throw new Error('Unknown test browser.');
    const browserEnv = { SFA_TEST_PLAYWRIGHT_MODULE: modulePath, SFA_TEST_CHROME: chrome, SFA_TEST_ENGINE: engine };
    // Pass only the CI flag. The browser fixtures derive their private report
    // directory from the run identity, never from a caller-supplied path.
    if (env.CI === 'true' || env.CI === '1') browserEnv.CI = 'true';
    if (engine !== 'chromium') {
        const directory = env.PLAYWRIGHT_BROWSERS_PATH;
        if (!directory || !path.isAbsolute(directory) || !(await fs.stat(directory)).isDirectory()) {
            throw new Error('Use an absolute PLAYWRIGHT_BROWSERS_PATH for the isolated engine.');
        }
        browserEnv.PLAYWRIGHT_BROWSERS_PATH = directory;
    }
    return browserEnv;
}

async function run() {
    const binary = process.env.SFA_TEST_MONGOD;
    if (!binary || !path.isAbsolute(binary) || !(await fs.stat(binary)).isFile()) {
        throw new Error('Set SFA_TEST_MONGOD to the absolute path of a trusted MongoDB 7 mongod executable.');
    }
    if (process.env.MONGO_URI_TEST) throw new Error('Unset MONGO_URI_TEST. This runner creates its own database.');
    const files = await testFiles(process.argv.slice(2));
    const browser = process.argv[2] === '--browser' ? await browserEnvironment(process.env, files) : {};
    const port = await availablePort();
    const dbPath = await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()), 'sfa-mongo-'));
    const created = await fs.lstat(dbPath);
    const env = baseEnvironment(process.env, dbPath);
    let mongo, suite, interrupted = false;
    const running = child => child?.pid && child.exitCode === null && child.signalCode === null;
    const stop = () => {
        interrupted = true;
        if (running(suite)) suite.kill();
        if (running(mongo)) mongo.kill();
    };
    process.on('SIGTERM', stop);
    process.on('SIGINT', stop);
    try {
        const owner = { dbPath, port, nonce: randomBytes(32).toString('hex') };
        mongo = spawn(binary, [
            '--bind_ip', '127.0.0.1', '--port', String(port), '--dbpath', dbPath,
            '--replSet', replica(owner), '--wiredTigerCacheSizeGB', '0.25',
            ...(process.platform === 'win32' ? [] : ['--nounixsocket'])
        ], { env, cwd: dbPath, windowsHide: true, stdio: ['ignore', 'ignore', 'inherit'] });
        await once(mongo, 'spawn');
        owner.pid = mongo.pid;
        await bootstrap(mongo, owner);
        if (interrupted || !running(mongo)) throw new Error('Disposable MongoDB stopped before verification.');
        console.log('Verified private MongoDB 7 loopback replica, process identity and run marker.');
        const secret = () => randomBytes(32).toString('hex');
        suite = spawn(process.execPath, [
            '--require', helper, '--test', '--test-concurrency=1', ...files
        ], { cwd: root, stdio: 'inherit', windowsHide: true, env: {
            ...env, ...browser, NODE_ENV: 'test', SFA_TEST_OWNER: JSON.stringify(owner),
            JWT_SECRET: secret(),
            SFA_SESSION_KEYS: JSON.stringify({ active: 'fixture', keys: { fixture: secret() } }),
            SFA_COURIER_KEYS: JSON.stringify({ active: 'fixture', keys: { fixture: secret() } }),
            SFA_ASSET_KEYS: JSON.stringify({ active: 'fixture', keys: { fixture: secret() } }),
            SFA_CHECKOUT_KEYS: JSON.stringify({ active: 'fixture', keys: { fixture: secret() } }),
            MARKETING_UNSUBSCRIBE_SECRET: secret(),
            SFA_PROOF_KEYS: JSON.stringify({ active: 'fixture', keys: { fixture: secret() } }), CSRF_SECRET: secret(), SMS_MOCK_MODE: 'true'
        } });
        mongo.once('exit', () => { if (running(suite)) stop(); });
        const [code] = await once(suite, 'exit');
        process.exitCode = interrupted ? 1 : (code ?? 1);
    } finally {
        if (running(mongo)) {
            const exited = once(mongo, 'exit');
            mongo.kill();
            await exited;
        }
        process.off('SIGINT', stop);
        process.off('SIGTERM', stop);
        const current = await fs.lstat(dbPath);
        if (!current.isDirectory() || created.dev !== current.dev || created.ino !== current.ino) {
            throw new Error('Test directory changed. Automatic cleanup refused.');
        }
        await fs.rm(dbPath, { recursive: true, maxRetries: 5 });
    }
}

if (require.main === module) run().catch(error => {
    console.error('Isolated tests stopped:', error.message);
    process.exitCode = 1;
});
module.exports = { availablePort, baseEnvironment, testFiles };
