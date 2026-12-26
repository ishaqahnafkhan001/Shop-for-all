'use strict';

// Local release triage. Do not print file contents, matched values, hashes,
// environment values, credentials, repository URLs or npm diagnostic streams.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawnSync } = require('node:child_process');
const { isDeepStrictEqual } = require('node:util');

const root = fs.realpathSync(path.resolve(__dirname, '../..'));
const projects = ['ecommerce-backend/backend', 'ecommerce-admin', 'ecommerce-storefront', 'scripts/verification/browser'];
const shared = ['packages/storefront-theme', 'packages/storefront-renderer'];
function inventory(project) {
    const read = name => JSON.parse(fs.readFileSync(path.join(root, project, name), 'utf8'));
    const manifest = read('package.json'), lock = read('package-lock.json');
    const rows = Object.entries(lock.packages);
    const declarations = ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies'];
    const match = declarations.every(key => isDeepStrictEqual(manifest[key] || {}, lock.packages[''][key] || {}));
    const registry = rows.filter(([, value]) => value.resolved?.startsWith('https://registry.npmjs.org/'));
    const scoped = location => shared.includes(path.posix.normalize(project + '/' + location));
    const unapproved = rows.filter(([name, value]) => {
        if (!name) return false;
        if (value.link) return !scoped(value.resolved);
        if (!value.resolved) return !scoped(name);
        return !value.resolved.startsWith('https://registry.npmjs.org/') ||
            !/^sha512-[A-Za-z0-9+/]{86}==$/.test(value.integrity || '');
    });
    return {
        project, lockfileVersion: lock.lockfileVersion, declarationsMatch: match,
        direct: Object.keys(manifest.dependencies || {}).length, dev: Object.keys(manifest.devDependencies || {}).length,
        registryEntries: registry.length, links: rows.filter(([, value]) => value.link).length,
        installScripts: rows.filter(([, value]) => value.hasInstallScript).length, reviewRequired: unapproved.length
    };
}

const knownCredential = /(?:-----BEGIN (?:OPENSSH |RSA |EC |DSA |ENCRYPTED )?PRIVATE KEY-----|(?:AKIA|ASIA)[A-Z0-9]{16}\b|(?:gh[pousr]_|github_pat_|sk_(?:live|test)_|sk-proj-|xox[baprs]-|whsec_)[a-zA-Z0-9_+/-]{20,}|(?:mongodb(?:\+srv)?|postgres(?:ql)?|redis|cloudinary):\/\/[^\s@/:]{1,128}:[^\s@/]{6,}@)/g;
const keyLiteral = /(?:secret|password|passwd|token|private[_-]?key|api[_-]?key|signing[_-]?key)["']?\s*[:=]\s*["']([a-zA-Z0-9+/_=-]{32,512})["']/gi;
function highEntropy(text) {
    const counts = new Map();
    for (const char of text) counts.set(char, (counts.get(char) || 0) + 1);
    let entropy = 0;
    for (const count of counts.values()) {
        const p = count / text.length;
        entropy -= p * Math.log2(p);
    }
    return entropy > 3.6;
}
function countCandidates(source) {
    let count = 0;
    for (const _ of source.matchAll(knownCredential)) count++;
    for (const hit of source.matchAll(keyLiteral)) if (highEntropy(hit[1])) count++;
    return count;
}
function inScope(name) {
    if (/(?:^|\/)(?:\.env[^/]*|\.npmrc|\.git|\.next|node_modules|dist|build|output|coverage)(?:\/|$)/i.test(name)) return false;
    return /(?:\.(?:[mc]?[jt]sx?|json|md|ya?ml|html|css|ps1|sh|txt|toml|ini|xml)|Dockerfile)$/i.test(name);
}
function inspectTracked() {
    const files = spawnSync('git', ['ls-files', '-z', '--cached'], {
        cwd: root, encoding: 'utf8', windowsHide: true, maxBuffer: 8 * 1024 * 1024
    });
    if (files.status !== 0) throw Error();
    const report = { tracked: 0, examined: 0, excluded: 0, unreadable: 0, candidates: 0, files: [] };
    for (const name of files.stdout.split('\0').filter(Boolean)) {
        report.tracked++;
        if (!inScope(name)) { report.excluded++; continue; }
        try {
            const file = path.resolve(root, name);
            const stat = fs.lstatSync(file);
            if (!file.startsWith(root + path.sep) || !stat.isFile() || fs.realpathSync(file) !== file ||
                stat.size > 4 * 1024 * 1024) { report.excluded++; continue; }
            const source = fs.readFileSync(file, 'utf8');
            if (source.includes('\0')) { report.excluded++; continue; }
            const count = countCandidates(source);
            report.examined++;
            report.candidates += count;
            if (count) report.files.push({ name, count });
        } catch { report.unreadable++; }
    }
    return report;
}

function offlineAudit(cli) {
    if (!path.isAbsolute(cli) || path.basename(cli) !== 'npm-cli.js' ||
        JSON.parse(fs.readFileSync(path.join(path.dirname(cli), '../package.json'), 'utf8')).name !== 'npm') throw Error();
    const tmp = fs.realpathSync(os.tmpdir());
    const home = fs.mkdtempSync(path.join(tmp, 'sfa-audit-'));
    const created = fs.lstatSync(home);
    const env = {
        ...(process.platform === 'win32' ? { SystemRoot: process.env.SystemRoot, WINDIR: process.env.WINDIR } : {}),
        PATH: path.dirname(process.execPath), HOME: home, USERPROFILE: home, TEMP: home, TMP: home, TMPDIR: home,
        APPDATA: home, LOCALAPPDATA: home, npm_config_cache: path.join(home, 'cache'),
        npm_config_userconfig: path.join(home, 'empty-user'), npm_config_globalconfig: path.join(home, 'empty-global'),
        npm_config_offline: 'true', npm_config_ignore_scripts: 'true', npm_config_update_notifier: 'false',
        npm_config_registry: 'http://127.0.0.1:1/', CI: 'true'
    };
    try {
        for (const project of [...projects, ...shared]) {
            fs.mkdirSync(path.join(home, project), { recursive: true });
            for (const name of shared.includes(project) ? ['package.json'] : ['package.json', 'package-lock.json']) {
                fs.copyFileSync(path.join(root, project, name), path.join(home, project, name));
            }
        }
        return projects.map(project => {
            const run = spawnSync(process.execPath, [
                '--require', path.join(__dirname, 'local-only.cjs'), cli, 'audit', '--offline', '--ignore-scripts',
                '--package-lock-only', '--no-fund', '--no-update-notifier', '--json'
            ], { cwd: path.join(home, project), env, windowsHide: true, timeout: 30000, encoding: 'utf8' });
            let report;
            try { report = JSON.parse(run.stdout); } catch { report = {}; }
            return { project, exitCode: run.status, reportFormat: report.auditReportVersion || null, advisoriesChecked: false };
        });
    } finally {
        const current = fs.lstatSync(home);
        if (!current.isDirectory() || current.dev !== created.dev || current.ino !== created.ino ||
            fs.realpathSync(home) !== home || path.dirname(home) !== tmp || !/^sfa-audit-[a-zA-Z0-9]{6}$/.test(path.basename(home))) throw Error();
        fs.rmSync(home, { recursive: true, maxRetries: 5 });
    }
}

if (require.main === module) {
    try {
        const locks = projects.map(inventory);
        const source = inspectTracked();
        const audit = process.argv[2] ? offlineAudit(process.argv[2]) : [];
        console.log(JSON.stringify({ locks, source, audit }));
        if (source.unreadable || source.candidates || locks.some(row => row.reviewRequired || !row.declarationsMatch) ||
            audit.some(row => row.exitCode !== 0 || !row.reportFormat)) process.exitCode = 1;
    } catch {
        console.error('Offline review incomplete. No raw diagnostics were emitted.');
        process.exitCode = 1;
    }
}
module.exports = { countCandidates, inScope };
