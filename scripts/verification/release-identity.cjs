'use strict';

// Output identities only. Verification builds contain fixture URLs and must never ship.
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { chain } = require('../../ecommerce-backend/backend/migrations/manifest');
const root = path.resolve(__dirname, '../..');
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
const digest = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const targets = {
    admin: 'ecommerce-admin/dist',
    deployment: 'ecommerce-storefront/.next',
    webpack: 'ecommerce-storefront/.next'
};

function buildIdentity(kind, checkout = root) {
    if (!Object.hasOwn(targets, kind)) throw Error('Unknown build target');
    const dir = path.join(checkout, targets[kind]);
    const entries = [];
    const excluded = kind === 'admin' ? [] : ['cache', 'dev', 'diagnostics', 'trace', 'trace-build'];
    function visit(relative) {
        const filename = path.join(dir, relative);
        const stat = fs.lstatSync(filename);
        if (stat.isSymbolicLink()) throw Error('Unexpected link in output');
        if (stat.isDirectory()) {
            for (const name of fs.readdirSync(filename).sort()) {
                if (!relative && excluded.includes(name)) continue;
                visit(relative ? relative + '/' + name : name);
            }
        } else if (stat.isFile()) {
            entries.push([relative, stat.size, digest(fs.readFileSync(filename))]);
        } else throw Error('Unexpected entry in output');
    }
    visit('');
    const required = kind === 'admin' ? ['index.html', 'assets/'] : ['BUILD_ID', 'server/', 'static/'];
    if (required.some(name => !entries.some(([file, size]) => size > 0 &&
        (name.endsWith('/') ? file.startsWith(name) : file === name)))) throw Error('Incomplete build output');
    return { kind, directory: targets[kind], excluded, files: entries.length,
        bytes: entries.reduce((total, [, size]) => total + size, 0), sha256: digest(JSON.stringify(entries)) };
}

function sourceIdentity() {
    if (git('status', '--porcelain', '--untracked-files=normal').trim()) throw Error('Use a clean source checkout');
    const revision = git('rev-parse', 'HEAD').trim();
    const locks = git('ls-files', '-z').split('\0').filter(name => /(^|\/)package-lock\.json$/.test(name)).sort()
        .map(name => ({ name, sha256: digest(git('show', revision + ':' + name)) }));
    return {
        revision, tree: git('rev-parse', 'HEAD^{tree}').trim(), node: process.version,
        platform: process.platform, architecture: process.arch,
        backendTree: git('rev-parse', 'HEAD:ecommerce-backend/backend').trim(),
        locks, schema: chain.map(({ version, checksum, indexCount }) => ({ version, checksum, indexCount })),
        release: chain.at(-1).version, deployable: false,
        purpose: 'Local or CI verification only. Uses synthetic configuration. No signed package or image.'
    };
}

if (require.main === module) {
    const source = sourceIdentity();
    console.log(JSON.stringify({ ...source, output: buildIdentity(process.argv[2]) }));
}
module.exports = { buildIdentity, sourceIdentity };
