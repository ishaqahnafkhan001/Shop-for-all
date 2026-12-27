'use strict';

const { fork } = require('node:child_process');
const { once } = require('node:events');
const fs = require('node:fs/promises');
const net = require('node:net');
const path = require('node:path');
const { safeEnvironment, verifyActiveFixture } = require('../../../ecommerce-backend/backend/tests/helpers/ownedMongo.cjs');

const workspace = path.resolve(__dirname, '../../..');
// CI discards captures with the owned replica. Manual gallery runs keep the
// documented report layout for the offline viewers.
const browserReportRoot = (env = process.env) =>
    path.join(env.CI === 'true' ? safeEnvironment(env).dbPath : workspace, 'reports');
const listen = async server => {
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    return server.address().port;
};
const reserve = async () => {
    const server = net.createServer();
    const port = await listen(server);
    await new Promise(resolve => server.close(resolve));
    return port;
};

async function browserFixture(t, { admin = true, storefront = false } = {}) {
    const owner = safeEnvironment(process.env);
    if (!require.cache[require.resolve('../../../ecommerce-backend/backend/tests/helpers/isolatedAcceptance.cjs')]?.loaded ||
        !process.env.SFA_TEST_CHROME || !process.env.SFA_TEST_PLAYWRIGHT_MODULE) {
        throw new Error('Use the isolated MongoDB runner with --browser.');
    }
    const cleanups = [];
    t.after(async () => {
        const errors = [];
        for (const action of cleanups.reverse()) {
            try { await action(); } catch (error) { errors.push(error); }
        }
        if (errors.length) throw new AggregateError(errors, 'Browser fixture cleanup failed.');
    });
    const origin = admin ? `http://localhost:${await reserve()}` : null;
    const storefrontOrigin = storefront ? `http://launchshopa.localhost:${await reserve()}` : null;
    process.env.STOREFRONT_PROXY_SECRET = require('node:crypto').randomBytes(32).toString('hex');
    process.env.CORS_ORIGINS = [origin, storefrontOrigin].filter(Boolean).join(',');
    if (origin) process.env.ADMIN_APP_URL = origin;
    const temp = owner.dbPath;
    const home = path.join(temp, 'browser-home');
    const local = path.join(home, 'AppData', 'Local');
    const roaming = path.join(home, 'AppData', 'Roaming');
    return {
        origin, storefrontOrigin, temp, after: action => cleanups.push(action),
        env: {
            ...(process.platform === 'win32' ? { SystemRoot: process.env.SystemRoot, WINDIR: process.env.WINDIR } : {}),
            TEMP: temp, TMP: temp, TMPDIR: temp, HOME: home, USERPROFILE: home,
            LOCALAPPDATA: local, APPDATA: roaming, PATH: path.dirname(process.execPath)
        }
    };
}

async function frontend(fixture, kind, origin, api) {
    const port = Number(new URL(origin).port);
    const guard = path.join(workspace, 'scripts/verification/local-only.cjs').replaceAll('\\', '/');
    const child = fork(path.join(__dirname, 'browserFrontend.cjs'), [kind, String(port)], {
        execArgv: [], windowsHide: true, cwd: path.join(workspace, 'ecommerce-' + kind),
        env: {
            ...fixture.env, CI: 'true', NODE_ENV: kind === 'admin' ? 'development' : 'production',
            ...(kind === 'storefront' ? { STOREFRONT_PROXY_SECRET: process.env.STOREFRONT_PROXY_SECRET } : {}),
            NEXT_PUBLIC_PLATFORM_DOMAIN: 'scaleup.codes', API_URL: api, VITE_API_URL: api, NEXT_PUBLIC_API_URL: api, NEXT_PUBLIC_USE_DIRECT_API: 'false',
            NEXT_TELEMETRY_DISABLED: '1', NODE_OPTIONS: `--require "${guard}"`
        },
        stdio: ['ignore', 'ignore', 'inherit', 'ipc']
    });
    fixture.after(async () => {
        if (child.exitCode === null && child.signalCode === null) {
            const exit = once(child, 'exit');
            child.kill();
            await exit;
        }
    });
    // Never probe a port unless this specific process confirmed its bind.
    await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(kind + ' startup timed out')), 45000);
        const fail = () => { clearTimeout(timer); reject(new Error(kind + ' startup failed')); };
        child.once('error', fail);
        child.once('exit', fail);
        child.once('message', message => {
            clearTimeout(timer);
            if (message.ready && message.port === port) resolve();
            else fail();
        });
    });
}

function allowRequest(url, origins) {
    const target = new URL(url);
    // WebKit routes local object URLs through the request guard when cropping.
    if (target.protocol === 'blob:') return origins.has(target.origin) && url.startsWith('blob:' + target.origin + '/');
    return target.protocol === 'http:' && origins.has(target.origin) && !target.username && !target.password;
}

async function openBrowser(fixture, context) {
    await verifyActiveFixture();
    if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(context.baseUrl)) throw new Error('Expected a loopback API.');
    await fs.mkdir(fixture.env.LOCALAPPDATA, { recursive: true });
    await fs.mkdir(fixture.env.APPDATA, { recursive: true });
    const { origin, storefrontOrigin } = fixture;
    const api = context.baseUrl.replace('127.0.0.1', 'localhost');
    if (origin) await frontend(fixture, 'admin', origin, api + '/api');
    if (storefrontOrigin) await frontend(fixture, 'storefront', storefrontOrigin, context.baseUrl + '/api');
    const origins = new Set([origin, storefrontOrigin, api].filter(Boolean));

    // Deny even background requests that do not pass through page routing.
    const deny = net.createServer(socket => socket.destroy());
    const port = await listen(deny);
    fixture.after(() => new Promise(resolve => deny.close(resolve)));
    const engine = process.env.SFA_TEST_ENGINE || 'chromium';
    const driver = require(process.env.SFA_TEST_PLAYWRIGHT_MODULE)[engine];
    const browser = await driver.launch(engine === 'chromium' ? {
        executablePath: process.env.SFA_TEST_CHROME, headless: true, chromiumSandbox: true, env: fixture.env,
        args: [
            '--disable-background-networking', '--disable-component-update', '--disable-extensions',
            '--disable-quic', '--force-webrtc-ip-handling-policy=disable_non_proxied_udp',
            '--host-resolver-rules=MAP launchshopa.localhost 127.0.0.1, MAP localhost 127.0.0.1, MAP * ~NOTFOUND',
            '--proxy-server=http://127.0.0.1:' + port,
            '--proxy-bypass-list=<-loopback>;' + [...origins].map(value => new URL(value).host).join(';')
        ]
    } : {
        env: fixture.env, headless: true,
        proxy: { server: 'http://127.0.0.1:' + port, bypass: 'localhost,127.0.0.1,launchshopa.localhost' },
        ...(engine === 'firefox' ? {firefoxUserPrefs: {
            'network.dns.localDomains':'launchshopa.localhost,localhost',
            'media.peerconnection.enabled':false, 'network.dns.disablePrefetch':true
        }} : {})
    });
    console.log('Test browser',engine,browser.version());
    fixture.after(() => browser.close());
    return {
        async newContext(options) {
            const isolated = await browser.newContext({ ...options, serviceWorkers: 'block' });
            await isolated.routeWebSocket('**/*', socket => socket.close());
            await isolated.route('**/*', route => {
                const url = route.request().url();
                if (allowRequest(url, origins)) return route.continue();
                if (url.startsWith('https://fonts.googleapis.com/')) return route.fulfill({ contentType: 'text/css', body: '' });
                return route.abort('blockedbyclient');
            });
            return isolated;
        }
    };
}

module.exports = { browserFixture, openBrowser, allowRequest, browserReportRoot };
