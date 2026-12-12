'use strict';

const path = require('node:path');
const fs = require('node:fs');
const { spawnSync } = require('node:child_process');

const tasks = {
    backend: ['ecommerce-backend/backend', '--test', '--test-concurrency=3', 'tests/*.test.js'],
    admin: ['ecommerce-admin', '--test', 'tests/*.test.mjs'],
    'lint-admin': ['ecommerce-admin', 'node_modules/eslint/bin/eslint.js', '.'],
    'lint-storefront': ['ecommerce-storefront', 'node_modules/eslint/bin/eslint.js', '.'],
    'build-admin': ['ecommerce-admin', 'node_modules/vite/bin/vite.js', 'build'],
    'build-storefront': ['ecommerce-storefront', 'node_modules/next/dist/bin/next', 'build', '--webpack']
};

const task = process.argv[2];
if (!Object.hasOwn(tasks, task)) throw new Error('Pass one of ' + Object.keys(tasks).join(', '));
if (process.versions.node.split('.')[0] !== '22') throw new Error('Release checks require Node 22');
const [dir, ...args] = tasks[task];
const cwd = path.resolve(__dirname, '../..', dir);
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
    API_URL: api, NEXT_PUBLIC_API_URL: api, VITE_API_URL: api,
    NODE_OPTIONS: '--require "' + path.join(__dirname, 'local-only.cjs').replaceAll('\\', '/') + '"'
});
if (task === 'backend' || task === 'admin') {
    Object.assign(env, {
        NODE_ENV: 'test', JWT_SECRET: 'test-only-session', CSRF_SECRET: 'test-only-csrf',
        DOTENV_CONFIG_QUIET: 'true'
    });
}
const result = spawnSync(process.execPath, args, { cwd, env, stdio: 'inherit', windowsHide: true });
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
