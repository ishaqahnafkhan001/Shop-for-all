'use strict';

const path = require('node:path');
const fs = require('node:fs');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { createServer } = require('node:http');

const tasks = {
    backend: ['ecommerce-backend/backend', '--test', '--test-concurrency=3', 'tests/*.test.js'],
    admin: ['ecommerce-admin', '--test', 'tests/*.test.mjs'],
    'lint-admin': ['ecommerce-admin', 'node_modules/eslint/bin/eslint.js', '.'],
    'lint-storefront': ['ecommerce-storefront', 'node_modules/eslint/bin/eslint.js', '.'],
    'build-admin': ['ecommerce-admin', 'node_modules/vite/bin/vite.js', 'build'],
    'build-storefront': ['ecommerce-storefront', 'node_modules/next/dist/bin/next', 'build', '--webpack'],
    'build-deployment': ['ecommerce-storefront', 'node_modules/next/dist/bin/next', 'build']
};

const task = process.argv[2];
if (!Object.hasOwn(tasks, task)) throw new Error('Pass one of ' + Object.keys(tasks).join(', '));
if (process.versions.node.split('.')[0] !== '22') throw new Error('Release checks require Node 22');
const [dir, ...args] = tasks[task];
const cwd = path.resolve(__dirname, '../..', dir);
if (task === 'build-deployment' && require(path.join(cwd, 'package.json')).scripts.build !== 'next build') {
    throw new Error('Update the verification command to match the deployment build script');
}
if (fs.readdirSync(cwd).some(file => /^\.env(?:$|\.)/.test(file) && !file.endsWith('.example'))) {
    throw new Error('Use a clean checkout without local environment files');
}
if (task.startsWith('build-') && fs.existsSync(path.join(cwd, task === 'build-admin' ? 'dist' : '.next'))) {
    throw new Error('Use a fresh build directory');
}
const env = {};
for (const key of ['PATH', 'SystemRoot', 'TEMP', 'TMP', 'TMPDIR', 'HOME', 'USERPROFILE', 'COMSPEC', 'PATHEXT', 'LOCALAPPDATA']) {
    if (process.env[key]) env[key] = process.env[key];
}
const api = 'http://127.0.0.1:1/api';
Object.assign(env, {
    CI: 'true', NEXT_TELEMETRY_DISABLED: '1', NEXT_FONT_GOOGLE_MOCKED_RESPONSES: path.join(__dirname, 'google-fonts.cjs'),
    NEXT_PUBLIC_PLATFORM_DOMAIN: 'scaleup.codes', API_URL: api, NEXT_PUBLIC_API_URL: api, VITE_API_URL: api,
    HTTP_PROXY: 'http://127.0.0.1:1', HTTPS_PROXY: 'http://127.0.0.1:1', NO_PROXY: 'localhost,127.0.0.1,::1',
    NODE_OPTIONS: '--require "' + path.join(__dirname, 'local-only.cjs').replaceAll('\\', '/') + '"'
});
const staging = process.argv[3] === '--synthetic-staging';
if (process.argv.length > 3 && (!staging || !task.startsWith('build-') || process.argv.length !== 4)) {
    throw Error('Expected a build and --synthetic-staging');
}
if (staging) {
    const { synthetic, inspect } = require('./staging-preflight.cjs');
    const settings = synthetic();
    if (!inspect(settings).passed) throw Error('Synthetic staging configuration mismatch');
    for (const key of ['API_URL', 'NEXT_PUBLIC_API_URL', 'NEXT_PUBLIC_PLATFORM_DOMAIN', 'VITE_API_URL']) delete env[key];
    Object.assign(env, task === 'build-admin' ? settings.admin : settings.nextBuild);
}
if (task === 'backend' || task === 'admin') {
    Object.assign(env, {
        NODE_ENV: 'test', JWT_SECRET: 'test-only-session', CSRF_SECRET: require('node:crypto').randomBytes(32).toString('hex'),
        ...Object.fromEntries(['SFA_PROOF_KEYS','SFA_SESSION_KEYS','SFA_CHECKOUT_KEYS','SFA_COURIER_KEYS','SFA_ASSET_KEYS']
            .map(name => [name, JSON.stringify({ active:'unit', keys:{ unit:require('node:crypto').randomBytes(32).toString('hex') } })])),
        DOTENV_CONFIG_QUIET: 'true'
    });
}
async function run() {
    let server;
    try {
        if (task === 'build-deployment') {
            // Turbopack resolves font URLs through its native HTTP client.
            // Only these two local responses are served. No filesystem routing.
            const fonts = new Map(['geist-latin.woff2', 'geist-mono-latin.woff2'].map(name => [
                '/' + name, fs.readFileSync(path.join(cwd, 'node_modules/next/dist/next-devtools/server/font', name))
            ]));
            server = createServer((req, res) => {
                if (req.method !== 'GET' || !fonts.has(req.url)) return res.writeHead(404).end();
                res.writeHead(200, { 'content-type': 'font/woff2' }).end(fonts.get(req.url));
            });
            server.listen(0, '127.0.0.1');
            await once(server, 'listening');
            env.SFA_FONT_ORIGIN = 'http://127.0.0.1:' + server.address().port;
        }
        const child = spawn(process.execPath, args, { cwd, env, stdio: 'inherit', windowsHide: true });
        const [status] = await once(child, 'close');
        process.exitCode = status ?? 1;
        if (status === 0 && staging) {
            const { checkBuild } = require('./staging-preflight.cjs');
            console.log(JSON.stringify(checkBuild(cwd, task === 'build-admin')));
        }
        if (status === 0 && (task === 'build-deployment' || task === 'build-storefront')) {
            const media = path.join(cwd, '.next/static/media');
            const outputs = fs.readdirSync(media).filter(name => name.endsWith('.woff2'))
                .map(name => fs.readFileSync(path.join(media, name)));
            for (const name of ['geist-latin.woff2', 'geist-mono-latin.woff2']) {
                const input = fs.readFileSync(path.join(cwd, 'node_modules/next/dist/next-devtools/server/font', name));
                if (!outputs.some(output => output.equals(input))) throw new Error('Font output mismatch for ' + name);
            }
            console.log('Both bundled font files match the locked fixtures.');
        }
    } finally {
        server?.close();
    }
}
run().catch(error => { console.error(error.message); process.exitCode = 1; });
