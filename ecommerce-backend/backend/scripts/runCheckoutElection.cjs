'use strict';

// Fixed test and three new processes only. As in the main runner, never
// initialize, step down or clean up a caller-specified replica or database.
const { spawn } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const { once } = require('node:events');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { setTimeout: delay } = require('node:timers/promises');
const { baseEnvironment, availablePort } = require('./runIsolatedMongo.cjs');
const { createClient, marker, replica, safeEnvironment, verifyProcess } = require('../tests/helpers/ownedMongo.cjs');

const running = child => child?.pid && child.exitCode === null && child.signalCode === null;
const secret = () => randomBytes(32).toString('hex');

async function run() {
    const binary = process.env.SFA_TEST_MONGOD;
    if (process.argv.length !== 2 || !path.isAbsolute(binary || '') || !(await fs.stat(binary)).isFile() ||
        Object.keys(process.env).some(name => /mongo.*uri|mongo.*url/i.test(name))) {
        throw new Error('Use only a trusted local SFA_TEST_MONGOD with no URI or other arguments.');
    }
    const nonce = secret(), members = [];
    let suite, interrupted = false;
    const stop = () => {
        interrupted = true;
        if (running(suite)) suite.kill();
        for (const { child } of members) if (running(child)) child.kill();
    };
    process.on('SIGTERM', stop);
    process.on('SIGINT', stop);
    try {
        for (let id = 0; id < 3; id++) {
            const port = await availablePort();
            const dbPath = await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()), 'sfa-mongo-'));
            const member = { owner: { dbPath, port, nonce }, created: await fs.lstat(dbPath) };
            members.push(member);
            const { owner } = member;
            const child = member.child = spawn(binary, [
                '--bind_ip', '127.0.0.1', '--port', String(port), '--dbpath', dbPath,
                '--setParameter', 'enableTestCommands=1', '--replSet', replica(owner), '--wiredTigerCacheSizeGB', '0.25', '--oplogSize', '64',
                ...(process.platform === 'win32' ? [] : ['--nounixsocket'])
            ], { cwd: dbPath, windowsHide: true, stdio: ['ignore', 'ignore', 'inherit'],
                env: baseEnvironment(process.env, dbPath) });
            await once(child, 'spawn');
            owner.pid = child.pid;
            child.once('exit', () => { if (running(suite)) stop(); });
            const client = member.client = createClient(owner, 'admin');
            await client.connect();
            await verifyProcess(client, owner);
            owner.processId = String((await client.db('admin').command({ hello: 1 })).topologyVersion.processId);
        }
        for (const { child, owner, client } of members) {
            if (!running(child) || interrupted) throw new Error('An election member stopped.');
            await verifyProcess(client, owner);
        }
        const owner = { ...members[0].owner, peers: members.slice(1).map(m => m.owner) };
        const env = { ...baseEnvironment(process.env, owner.dbPath),
            NODE_ENV: 'test', SFA_TEST_OWNER: JSON.stringify(owner), JWT_SECRET: secret(),
            SFA_SESSION_KEYS: JSON.stringify({ active: 'fixture', keys: { fixture: secret() } }),
            SFA_COURIER_KEYS: JSON.stringify({ active: 'fixture', keys: { fixture: secret() } }),
            SFA_ASSET_KEYS: JSON.stringify({ active: 'fixture', keys: { fixture: secret() } }),
            SFA_CHECKOUT_KEYS: JSON.stringify({ active: 'fixture', keys: { fixture: secret() } }),
            MARKETING_UNSUBSCRIBE_SECRET: secret(),
            SFA_PROOF_KEYS: JSON.stringify({ active: 'fixture', keys: { fixture: secret() } }),
            CSRF_SECRET: secret(), SMS_MOCK_MODE: 'true' };
        safeEnvironment(env);
        const primary = members[0].client;
        await primary.db('admin').command({ replSetInitiate: {
            _id: replica(owner), members: members.map((m, i) => ({
                _id: i, host: 'localhost:' + m.owner.port, priority: i === 0 ? 2 : 1
            })), settings: { electionTimeoutMillis: 5000 }
        } });
        for (let i = 0; ; i++) {
            if (i === 150 || interrupted || members.some(m => !running(m.child))) throw new Error('Election setup failed.');
            const status = await primary.db('admin').command({ replSetGetStatus: 1 });
            if (status.myState === 1 && status.members.filter(m => m.state === 2).length === 2 &&
                (await primary.db('admin').command({ hello: 1 })).isWritablePrimary) break;
            await delay(300);
        }
        await verifyProcess(primary, owner);
        console.log('All three owned members joined and a writable primary is ready.');
        await marker(primary).insertOne({ _id: nonce, pid: owner.pid }, { writeConcern: { w: 3, wtimeout: 10000 } });
        const root = path.resolve(__dirname, '..');
        suite = spawn(process.execPath, ['--require', './tests/helpers/isolatedAcceptance.cjs', '--test',
            'tests/database-indexes/checkout-election.cjs'], { cwd: root, env, stdio: 'inherit', windowsHide: true });
        const [code] = await once(suite, 'exit');
        process.exitCode = interrupted ? 1 : (code ?? 1);
    } finally {
        process.off('SIGINT', stop);
        process.off('SIGTERM', stop);
        await Promise.all(members.map(async ({ child, client }) => {
            await client?.close().catch(() => {});
            if (running(child)) {
                const exited = once(child, 'exit');
                child.kill();
                await exited;
            }
        }));
        for (const { owner, created } of members) {
            const current = await fs.lstat(owner.dbPath);
            if (!current.isDirectory() || current.dev !== created.dev || current.ino !== created.ino ||
                !/^sfa-mongo-[a-zA-Z0-9]{6}$/.test(path.basename(owner.dbPath))) throw new Error('Unexpected member directory.');
            await fs.rm(owner.dbPath, { recursive: true, maxRetries: 5 });
        }
    }
}

run().catch(error => { console.error('Isolated election stopped:', error.message); process.exitCode = 1; });
