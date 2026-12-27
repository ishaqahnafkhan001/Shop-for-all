'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { spawnSync } = require('node:child_process');
const cli = require.resolve('../../../scripts/verification/staging-preflight.cjs');
const { deployment, inspect, synthetic } = require(cli);
const { validateAdminBuild, validateStorefrontBuild } = require('../../../packages/http/hostedBuild.mjs');

test('hosted frontends reject development settings, synthetic outputs and inconsistent links before bundling', () => {
    const admin = { VITE_API_URL: 'https://api.example.org/api', VITE_API_DOMAIN: 'example.org' };
    const next = {
        API_URL: admin.VITE_API_URL, NEXT_PUBLIC_PLATFORM_DOMAIN: 'example.org', NEXT_PUBLIC_BASE_DOMAIN: 'example.org',
        NEXT_PUBLIC_ADMIN_URL: 'https://admin.example.org', NEXT_PUBLIC_ADMIN_PANEL_URL: 'https://admin.example.org/login'
    };
    validateAdminBuild(admin);
    validateStorefrontBuild(next);
    assert.throws(() => validateAdminBuild(synthetic().admin));
    assert.throws(() => validateStorefrontBuild(synthetic().nextBuild));
    for (const value of [undefined, 'http://localhost:4000/api', 'https://api.localhost/api', 'https://127.0.0.1/api',
        'https://api.example.org:444/api', 'https://api.example.org/api?private-marker', 'https://private-marker@api.example.org/api']) {
        const safe = error => error.message.includes('API_URL') && !error.message.includes('private-marker');
        assert.throws(() => validateAdminBuild({ ...admin, VITE_API_URL: value }), safe);
        assert.throws(() => validateStorefrontBuild({ ...next, API_URL: value }), safe);
    }
    assert.throws(() => validateAdminBuild({ ...admin, VITE_API_DOMAIN: 'example.org:4000' }));
    assert.throws(() => validateAdminBuild({ ...admin, VITE_CUSTOM_DOMAIN_DNS_TARGET: 'localhost' }));
    for (const invalid of [{ NEXT_PUBLIC_BASE_DOMAIN: 'other.example.org' }, { NEXT_PUBLIC_ADMIN_URL: 'http://localhost' },
        { NEXT_PUBLIC_ADMIN_PANEL_URL: next.NEXT_PUBLIC_ADMIN_URL }, { NEXT_PUBLIC_API_URL: next.API_URL }]) {
        assert.throws(() => validateStorefrontBuild({ ...next, ...invalid }));
    }
});

test('EA-31 staging descriptors preserve separate probes, restart, startup and frontend build contracts', () => {
    assert.deepEqual(inspect(synthetic()), { staging: 'BLOCKED', production: 'BLOCKED', passed: true, failures: [] });
    for (const [section, mutate] of [
        ['image', d => { d.root.deploy = { startCommand: 'node other.js' }; }],
        ['image', d => { d.worker.build.dockerfilePath = 'Dockerfile'; }],
        ['image', d => { d.dockerfile += '\nCMD ["node", "workers/index.js"]'; }],
        ['image', d => { d.dockerfile = d.dockerfile.replaceAll('WORKDIR /app/ecommerce-backend/backend', 'WORKDIR /app'); }],
        ['image', d => { d.dockerfile = d.dockerfile.replace('COPY --from=dependencies', '# image without dependency copy'); }],
        ['image', d => { d.dockerfile = d.dockerfile.replace('COPY --chown=node:node packages/', '# theme missing '); }],
        ['apiService', d => { d.api.deploy.healthcheckPath = '/api/live'; }],
        ['apiService', d => { d.api.deploy.startCommand = 'node workers/index.js'; }],
        ['apiService', d => { d.serverScripts.prestart = 'node other.js'; }],
        ['apiService', d => { d.api.deploy.preDeployCommand = 'npm run other'; }],
        ['workerService', d => { d.worker.deploy.healthcheckPath = '/api/health'; }],
        ['workerService', d => { d.worker.deploy.startCommand = 'npm start'; }],
        ['workerService', d => { d.worker.deploy.restartPolicyMaxRetries = 0; }],
        ['workerService', d => { d.worker.deploy.preDeployCommand = 'npm run other'; }],
        ['adminBuild', d => { d.admin.rewrites = []; }],
        ['adminBuild', d => { d.adminScripts.postbuild = 'node other.js'; }],
        ['storefrontBuild', d => { d.storefrontScripts.prebuild = 'node other.js'; }],
        ['storefrontBuild', d => { d.storefrontScripts.poststart = 'node other.js'; }],
        ['storefrontBuild', d => { d.storefrontScripts.build = 'next build --webpack'; }]
    ]) {
        const layout = deployment();
        mutate(layout);
        const result = inspect(synthetic(), layout);
        assert.equal(result.passed, false);
        assert.deepEqual(result.failures, [section]);
    }
});

test('EA-33 mixed build, API, worker and tenant origins fail the public configuration preflight', () => {
    const layout = deployment();
    const profile = synthetic();
    for (const [service, fields] of Object.entries(profile)) {
        for (const field of Object.keys(fields)) {
            const config = synthetic();
            delete config[service][field];
            assert.equal(inspect(config, layout).passed, false, service + '.' + field);
        }
    }
    for (const [service, key, value] of [
        ['target', 'proxyIp', '0.0.0.0'],
        ['api', 'TRUSTED_PROXY_IPS', '192.0.2.9,192.0.2.10'],
        ['api', 'API_HOSTS', 'api.qa.invalid,admin.qa.invalid'],
        ['api', 'CORS_ORIGINS', 'https://other.invalid'],
        ['api', 'ADMIN_APP_URL', 'https://admin.qa.invalid/login'],
        ['worker', 'STOREFRONT_DOMAIN', 'localhost:3000'],
        ['worker', 'APP_DOMAIN', 'other.invalid'],
        ['worker', 'PUBLIC_API_URL', 'http://api.qa.invalid/api'],
        ['worker', 'NODE_ENV', 'development'],
        ['admin', 'VITE_API_URL', 'http://127.0.0.1:1/api'],
        ['admin', 'VITE_CUSTOM_DOMAIN_DNS_TARGET', 'edge.other.invalid'],
        ['nextBuild', 'NEXT_PUBLIC_ADMIN_PANEL_URL', profile.api.ADMIN_APP_URL],
        ['nextBuild', 'NEXT_PUBLIC_PLATFORM_DOMAIN', 'other.invalid'],
        ['nextRuntime', 'API_URL', 'https://api.qa.invalid/api?wrong=1'],
        ['nextRuntime', 'NEXT_PUBLIC_API_URL', 'https://api.other.invalid/api']
    ]) {
        const config = synthetic();
        config[service][key] = value;
        assert.equal(inspect(config, layout).passed, false, service + '.' + key);
    }
});

test('EA-33 CLI rejects malformed or unexpected input without echoing content or granting entry', () => {
    const run = input => spawnSync(process.execPath, [cli, '--stdin'], {
        input, env: {}, windowsHide: true, encoding: 'utf8', timeout: 15000
    });
    const good = run(JSON.stringify(synthetic()));
    assert.equal(good.status, 0);
    assert.equal(JSON.parse(good.stdout).staging, 'BLOCKED');
    const bad = synthetic();
    bad.api.unexpected = 'private-marker';
    const ambiguous = JSON.stringify(synthetic()).replace('"API_URL":', '"API_\\u0055RL":"private-marker","API_URL":');
    assert.deepEqual(JSON.parse(ambiguous), synthetic());
    for (const input of [JSON.stringify(bad), '{private-marker', 'private-marker'.repeat(800), ambiguous]) {
        const output = run(input);
        assert.equal(output.status, 1);
        assert.doesNotMatch(output.stdout + output.stderr, /private-marker|qa\.invalid|unexpected/);
    }
});

test('EA-33 synthetic staging ignores ambient configuration and rejects a missing linked admin asset', t => {
    const { fixtureEnvironment, checkAdminEntry } = require('../../../scripts/verification/staging-qualification.cjs');
    const fs = require('node:fs');
    const path = require('node:path');
    const inherited = { NODE_ENV: 'development', API_URL: 'https://unrelated.invalid/api',
        NEXT_PUBLIC_ADMIN_URL: 'https://unrelated.invalid', REDIS_URL: 'private-marker', NODE_OPTIONS: 'private-marker' };
    const env = fixtureEnvironment(inherited);
    assert.equal(env.API_URL, synthetic().nextRuntime.API_URL);
    assert.equal(env.NEXT_PUBLIC_ADMIN_URL, synthetic().nextRuntime.NEXT_PUBLIC_ADMIN_URL);
    assert.equal(env.NODE_ENV, 'production');
    assert.equal(env.NODE_OPTIONS, undefined);
    assert.equal(env.REDIS_URL, undefined);
    const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'sfa-staging-admin-'));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    const asset = path.join(dir, 'dist/assets');
    fs.mkdirSync(asset, { recursive: true });
    fs.writeFileSync(path.join(dir, 'dist/index.html'),
        '<script type="module" src="/assets/index.js"></script><link rel="stylesheet" href="/assets/dashboard.css">');
    fs.writeFileSync(path.join(asset, 'index.js'), 'export {}');
    assert.throws(() => checkAdminEntry(dir));
    fs.writeFileSync(path.join(asset, 'dashboard.css'), '');
    assert.throws(() => checkAdminEntry(dir));
    fs.writeFileSync(path.join(asset, 'dashboard.css'), 'body {}');
    assert.equal(checkAdminEntry(dir), 2);
});

test('EA-31 production worker probe follows loss and recovery on a disposable loopback port', async () => {
    const { workerChecks } = require('../../../scripts/verification/staging-qualification.cjs');
    assert.deepEqual(await workerChecks(deployment()), [503, 200, 503]);
});

test('EA-33 admin deep links require lazy chunks and stylesheet fonts beyond the HTML entry', async t => {
    const { adminChecks, checkAdminEntry } = require('../../../scripts/verification/staging-qualification.cjs');
    const fs = require('node:fs');
    const path = require('node:path');
    const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'sfa-admin-delivery-'));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    const assets = path.join(dir, 'dist/assets');
    fs.mkdirSync(assets, { recursive: true });
    fs.writeFileSync(path.join(dir, 'dist/index.html'),
        '<script type="module" src="/assets/index.js"></script><link rel="stylesheet" href="/assets/index.css">');
    fs.writeFileSync(path.join(assets, 'index.js'), 'import("./orders.js")');
    fs.writeFileSync(path.join(assets, 'index.css'), '@font-face{src:url(/assets/body.woff2)}');
    // The standalone compiled check uses Vite. This fixture exercises the
    // HTTP and traversal code even when only backend dependencies are installed.
    const imports = (file, text) => {
        assert.ok(text.includes('import'));
        return file === '/assets/index.js'
            ? { links: ['/assets/orders.js'], lazy: ['./orders.js'] }
            : { links: ['/assets/index.js'], lazy: [] };
    };
    const verify = () => adminChecks(dir, deployment(), synthetic(), imports);
    assert.equal(checkAdminEntry(dir), 2);
    await assert.rejects(verify, { code: 'ENOENT' });
    fs.writeFileSync(path.join(assets, 'orders.js'), 'import "./index.js"');
    await assert.rejects(verify, { code: 'ENOENT' });
    fs.writeFileSync(path.join(assets, 'body.woff2'), Buffer.from([0, 1, 192, 255]));
    assert.deepEqual(await verify(), { deepLinks: 3, modules: 2, styles: 1, fonts: 1, lazyTargets: 1 });
});

test('EA-33 synthetic admin delivery refuses fallback drift before serving any files', async () => {
    const { adminChecks } = require('../../../scripts/verification/staging-qualification.cjs');
    const layout = deployment();
    layout.admin.rewrites[0].destination = '/other.html';
    await assert.rejects(() => adminChecks(__dirname, layout, synthetic(), () => assert.fail('no module expected')),
        { code: 'ERR_ASSERTION' });
});

test('EA-33 storefront signing, API proxy trust and worker links agree under the same isolated profile', async t => {
    const { api, worker, nextRuntime } = synthetic();
    const saved = process.env;
    t.after(() => { process.env = saved; });
    process.env = { ...api, ...nextRuntime };
    const { proxyTarget, signedHost } = await import('../../../ecommerce-storefront/src/lib/storefrontProxy.mjs');
    const { getCurrentSubdomain } = await import('../../../ecommerce-storefront/src/lib/storefrontTenant.mjs');
    const { httpPolicy, bindStorefront } = require('../middlewares/httpSecurity');
    const { getPlatformSubdomainFromHostname } = require('../utils/domainUtils');
    const secret = randomBytes(32).toString('hex');
    const policy = httpPolicy({ ...api, STOREFRONT_PROXY_SECRET: secret });
    const app = require('express')();
    app.set('trust proxy', policy.trusted);
    const host = 'merchant.' + nextRuntime.NEXT_PUBLIC_PLATFORM_DOMAIN;
    const route = ['storefront', 'merchant', 'checkout', 'quote'];
    const forward = origin => proxyTarget(new Request('https://' + host + '/api/' + route.join('/') + '?lang=bn', {
        method: 'POST', headers: { host, origin }
    }), route, nextRuntime.API_URL);
    assert.equal(forward('https://other.invalid'), null);
    const { target, hostname } = forward('https://' + host);
    assert.equal(target.origin + '/api', api.PUBLIC_API_URL);
    const originalUrl = target.pathname + target.search;
    const headers = { host: target.hostname, 'x-forwarded-host': target.hostname, 'x-forwarded-proto': 'https',
        'x-forwarded-port': '443', 'x-forwarded-for': '192.0.2.44' };
    const accept = (extra, remoteAddress = api.TRUSTED_PROXY_IPS, url = originalUrl) => {
        const request = { app, method: 'POST', originalUrl: url, socket: { remoteAddress }, secure: true,
            get: name => ({ ...headers, ...extra })[name] };
        let status;
        const response = { status: code => ({ json: () => { status = code; } }) };
        policy.headers(request, response, () => { status = 200; });
        return { status, shop: getPlatformSubdomainFromHostname(request.storefrontHost) };
    };
    const signed = { 'x-storefront-host': hostname, ...signedHost(hostname, target, 'POST', secret) };
    assert.deepEqual(accept(signed), { status: 200, shop: 'merchant' });
    assert.equal(accept({}, undefined, '/api/health').status, 200);
    assert.equal(accept({ host: 'unapproved.invalid' }, undefined, '/api/health').status, 403);
    assert.equal(accept({ origin: api.ADMIN_APP_URL }).status, 200);
    assert.equal(accept({ origin: 'https://other.invalid' }).status, 403);
    assert.equal(accept(signed, '192.0.2.8').status, 403);
    assert.equal(accept({ ...signed, 'x-storefront-host': 'other.qa.invalid' }).status, 403);
    assert.equal(accept(signed, undefined, target.pathname).status, 403);
    assert.equal(accept({ ...signed, 'x-forwarded-host': 'other.invalid' }).status, 403);

    // Trace the actual browser hint and signed auth query into the tenant lookup.
    // Stop at the database boundary. A missing fixture must never log a user in.
    let query;
    t.mock.method(require('../models/Shop'), 'findOne', value => {
        query = value;
        return { select: async () => null };
    });
    const me = async hint => {
        query = undefined;
        const path = '/api/auth/me?subdomain=' + encodeURIComponent(hint);
        const proxied = proxyTarget(new Request('https://' + host + path, { headers: { host } }),
            ['auth', 'me'], nextRuntime.API_URL);
        const signed = { 'x-storefront-host': host, ...signedHost(host, proxied.target, 'GET', secret) };
        const request = { app, method: 'GET', originalUrl: proxied.target.pathname + proxied.target.search,
            path: proxied.target.pathname, query: Object.fromEntries(proxied.target.searchParams), params: {},
            socket: { remoteAddress: api.TRUSTED_PROXY_IPS }, secure: true, get: name => ({ ...headers, ...signed })[name] };
        let status;
        const response = { status: code => ({ json: () => { status = code; } }) };
        policy.headers(request, response, () => { status = 200; });
        assert.equal(status, 200);
        await bindStorefront(request, response, () => assert.fail('Unknown store admitted'));
        return { status, query };
    };
    assert.deepEqual(await me(getCurrentSubdomain(host)), { status: 404, query: { subdomain: 'merchant' } });
    assert.deepEqual(await me(host), { status: 403, query: undefined });
    assert.deepEqual(await me('other'), { status: 403, query: undefined });

    process.env = { ...worker, MARKETING_UNSUBSCRIBE_SECRET: randomBytes(32).toString('hex') };
    const { buildRegistrationLinks } = require('../services/registrationNotificationService');
    const { createUnsubscribeUrl } = require('../services/marketing/marketingPreferenceService');
    const { buildStoreBaseUrl } = require('../services/customerEmailCampaignService');
    assert.equal(buildStoreBaseUrl({ subdomain: 'merchant' }), 'https://' + host);
    const links = buildRegistrationLinks({ subdomain: 'merchant' });
    assert.equal(links.storefrontUrl, 'https://' + host);
    assert.equal(links.adminUrl, nextRuntime.NEXT_PUBLIC_ADMIN_URL + '/dashboard');
    const callback = new URL(createUnsubscribeUrl({ shopId: '1'.repeat(24), customerId: '2'.repeat(24) }));
    assert.equal(callback.origin + callback.pathname, api.PUBLIC_API_URL + '/public/marketing/unsubscribe');
});

test('synthetic staging checks compiled client settings and keeps the server API out of the storefront browser', () => {
    const { checkPublicChunks } = require(cli);
    const { admin, nextBuild } = synthetic();
    const client = [nextBuild.NEXT_PUBLIC_ADMIN_PANEL_URL, nextBuild.NEXT_PUBLIC_PLATFORM_DOMAIN].map(value => JSON.stringify(value));
    const dashboard = Object.values(admin).map(value => JSON.stringify(value));
    assert.equal(checkPublicChunks(true, dashboard).matchedPublicSettings, 3);
    assert.equal(checkPublicChunks(true, Object.values(admin).map(value => '`' + value + '`')).matchedPublicSettings, 3);
    assert.equal(checkPublicChunks(false, client).matchedPublicSettings, 2);
    for (const missing of dashboard) assert.throws(() => checkPublicChunks(true, dashboard.filter(s => s !== missing)));
    for (const missing of client) assert.throws(() => checkPublicChunks(false, client.filter(s => s !== missing)));
    assert.throws(() => checkPublicChunks(false, client.concat(dashboard)));
});
