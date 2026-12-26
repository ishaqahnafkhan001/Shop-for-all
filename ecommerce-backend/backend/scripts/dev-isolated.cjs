'use strict';

// No caller-supplied endpoint. Run only from a clean tree with a trusted local
// mongod. The same authenticated bootstrap as the role rehearsal supplies the
// process identity, run marker, loopback-only replica and cleanup boundary.
const { spawn } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { withOwnedReplica, clientFor, grants } = require('./runRestrictedMongo.cjs');
const { replica, verifyReplica } = require('../tests/helpers/ownedMongo.cjs');
const { latest } = require('../migrations/manifest');
const { migrate, verifyRuntime } = require('../migrations/schema');
const { verifyPrivileges } = require('../migrations/privileges');
const { PLAN_DEFINITIONS, TRIAL_DAYS } = require('../config/subscriptionPlans');
const root = path.resolve(__dirname, '../../..');
const api = path.resolve(__dirname, '..');
const admin = path.join(root, 'ecommerce-admin');
const store = path.join(root, 'ecommerce-storefront');
const secret = () => randomBytes(32).toString('hex');
const ring = () => JSON.stringify({ active: 'dev', keys: { dev: secret() } });
const smoke = process.argv[2] === '--smoke';
if (smoke) process.argv.splice(2, 1);
const origin = port => 'http://127.0.0.1:' + port;
const apiUrl = origin(14000) + '/api';
const proxy = secret();

async function start(adminClient, owner, database) {
    await verifyReplica(adminClient, owner);
    const db = adminClient.db(database);
    const create = async (username, privileges) => {
        const auth = { username, password: secret() };
        await db.command({ createRole: username, privileges, roles: [] });
        await db.command({ createUser: username, pwd: auth.password, roles: [username], mechanisms: ['SCRAM-SHA-256'] });
        return auth;
    };
    const migrator = clientFor(owner, database, await create('schema', grants(database, 'migrate')));
    try {
        await migrator.connect();
        const schema = migrator.db(database);
        await verifyPrivileges(schema, 'migration');
        const preview = await migrate(schema);
        if (preview.blocked.length || preview.retained.length || preview.missing.length !== latest.indexCount) {
            throw Error('Expected a new disposable database');
        }
        await migrate(schema, { apply: true });
    } finally { await migrator.close(); }
    const runtime = await create('developer', [...grants(database, 'inspect'),
        ...Object.keys(latest.manifest).map(collection => ({
            resource: { db: database, collection },
            actions: ['financeentries', 'financialfacts'].includes(collection) ? ['insert'] :
                collection === 'plancheckoutfences' ? ['insert','update'] : ['insert','update','remove']
        }))]);
    const fixture = clientFor(owner, database, runtime);
    try {
        await fixture.connect();
        const target = fixture.db(database);
        await verifyPrivileges(target);
        await verifyRuntime(target);
        const now = new Date();
        const plans = Object.values(PLAN_DEFINITIONS).map(plan => ({ ...plan, isActive: true, configRevision: 1, __v: 0, createdAt: now, updatedAt: now }));
        await target.collection('vendorplans').insertMany(plans);
        const plan = plans.find(p => p.slug === 'beginner');
        const { insertedId: shopId } = await target.collection('shops').insertOne({
            shopName: 'Demo shop', subdomain: 'demo', approvalStatus: 'Approved', isActive: true,
            verification: { status: 'approved', approvedAt: now }, plan: { name: plan.name, status: 'Trialing' },
            createdAt: now, updatedAt: now, __v: 0
        });
        await target.collection('subscriptions').insertOne({
            shopId, planId: plan._id, activePlanName: plan.name, activePlanSlug: plan.slug, status: 'trialing',
            trialStartedAt: now, trialEndsAt: new Date(+now + TRIAL_DAYS * 86400000), entitlementVersion: 1, __v: 0,
            createdAt: now, updatedAt: now
        });
    } finally { await fixture.close(); }
    const env = Object.fromEntries(['SystemRoot','WINDIR','PATH','COMSPEC','PATHEXT','TMP','TEMP','TMPDIR','HOME','USERPROFILE','LOCALAPPDATA']
        .filter(k => process.env[k]).map(k => [k, process.env[k]]));
    Object.assign(env, { NODE_ENV: 'development', NEXT_TELEMETRY_DISABLED: '1', DOTENV_CONFIG_QUIET: 'true',
        NODE_OPTIONS: '--require "' + path.join(root, 'scripts/verification/local-only.cjs').replaceAll('\\','/') + '"'
    });
    let stopped = false;
    const stop = () => { stopped = true; };
    process.on('SIGINT', stop);
    process.on('SIGTERM', stop);
    const children = [];
    const launch = (cwd, args, config) => {
        const child = spawn(process.execPath, args, { cwd, env: { ...env, ...config }, stdio: 'inherit', windowsHide: true });
        children.push(child);
        child.on('error', stop);
        child.on('exit', stop);
    };
    const probe = async (url, check = () => true) => {
        const end = Date.now() + 120000;
        while (!stopped && Date.now() < end) {
            try {
                const response = await fetch(url, { signal: AbortSignal.timeout(30000), redirect: 'error' });
                if (response.ok && check(await response.text())) return;
            } catch { /* Still compiling. */ }
            await delay(500);
        }
        throw Error('Startup failed at ' + url);
    };
    try {
        const service = {
            SFA_ISOLATED_DEV: '1', PORT: '14000', ADMIN_APP_URL: origin(15173), PUBLIC_API_URL: apiUrl,
            CORS_ORIGINS: [origin(13000), origin(15173)].join(','), STOREFRONT_PROXY_SECRET: proxy,
            MONGO_URI: 'mongodb://developer:' + runtime.password + '@127.0.0.1:' + owner.port + '/' + database +
                '?directConnection=true&replicaSet=' + replica(owner),
            SMS_MOCK_MODE: 'true', AI_ACCOUNTING_VERSION: '0', JWT_SECRET: secret(), CSRF_SECRET: secret(),
            SFA_SESSION_KEYS: ring(), SFA_COURIER_KEYS: ring(), SFA_ASSET_KEYS: ring(), SFA_CHECKOUT_KEYS: ring(),
            SFA_PROOF_KEYS: ring(), MARKETING_UNSUBSCRIBE_SECRET: secret(), COD_EVIDENCE_KEYS: ring(),
            COD_EVIDENCE_DEDUP_KEY: secret()
        };
        launch(api, ['app.js'], service);
        await probe(apiUrl + '/live');
        await probe(apiUrl + '/ready');
        const beforeWorker = await fetch(apiUrl + '/worker-ready');
        if (beforeWorker.status !== 503) throw Error('Expected absent worker');
        launch(api, ['workers/index.js'], { ...service, WORKER_HEALTH_PORT:'14001' });
        await probe(origin(14001) + '/live');
        await probe(origin(14001) + '/ready');
        await probe(apiUrl + '/worker-ready');
        console.log('Worker readiness changed from unavailable to ready on', origin(14001));
        await probe(apiUrl + '/health');
        await probe(apiUrl + '/public/plans', text => text.toLowerCase().includes('beginner'));
        launch(admin, ['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','15173','--strictPort'], { VITE_API_URL: apiUrl });
        launch(store, ['-e', "const app=require('next')({dev:true,webpack:true,hostname:'127.0.0.1',port:13000});app.prepare().then(()=>require('node:http').createServer(app.getRequestHandler()).listen(13000,'127.0.0.1'))"], {
            NEXT_FONT_GOOGLE_MOCKED_RESPONSES: path.join(root, 'scripts/verification/google-fonts.cjs'),
            API_URL: apiUrl, NEXT_PUBLIC_API_URL: apiUrl, STOREFRONT_PROXY_SECRET: proxy
        });
        await probe(origin(15173), text => text.includes('id="root"'));
        await probe(origin(13000), text => /<html/i.test(text));
        if (stopped) throw Error('Startup failed at final service check');
        console.log('Isolated development ready', latest.version, apiUrl, origin(15173), origin(13000));
        if (!smoke) while (!stopped) await delay(500);
    } finally {
        process.off('SIGINT', stop);
        process.off('SIGTERM', stop);
        for (const child of children) if (child.exitCode === null && !child.signalCode) child.kill();
    }
}

async function main() {
    for (const dir of [root, api, admin, store]) {
        if (fs.readdirSync(dir).some(f => /^\.env(?:\.|$)/i.test(f) && !f.endsWith('.example'))) {
            throw Error('Use an environment-file-free checkout');
        }
    }
    for (const port of [14000, 14001, 15173, 13000]) {
        const listener = require('node:net').createServer();
        await new Promise((resolve, reject) => {
            listener.once('error', reject);
            listener.listen(port, '127.0.0.1', () => listener.close(resolve));
        });
    }
    await withOwnedReplica(start);
}
main().catch(error => {
    console.error('Isolated development stopped.', /^(Use an environment-file-free|Startup failed at)/.test(error.message)
        ? error.message : 'Check Node 22, SFA_TEST_MONGOD, empty URI variables, local ports and migration definitions.');
    process.exitCode = 1;
});
