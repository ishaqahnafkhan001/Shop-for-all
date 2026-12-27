'use strict';

// Local gate. No git history, untracked credentials, external catalogs or network.
// Only path and rule IDs are reported. Never print matched text or lockfile URLs.
const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../..');
const sha = data => createHash('sha256').update(data).digest('hex');
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' });
const rules = {
    privateMaterial: /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----/,
    cloudKey: /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/,
    vendorToken: /\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{50,}|sk-(?:proj-)?[A-Za-z0-9_-]{32,}|xox[baprs]-[A-Za-z0-9-]{24,})\b/,
    databaseAuth: /\b(?:mongodb(?:\+srv)?|rediss?|postgres(?:ql)?):\/\/[a-z0-9._%-]+:[a-z0-9._%+!-]{10,}@/i,
    assignedSecret: /\b(?:access_token|api[_-]?key|client[_-]?secret|password|secret[_-]?key|auth[_-]?token)\s*[:=]\s*['"][A-Za-z0-9+/=_-]{32,}['"]/i
};
const registryArtifact = pkg => Boolean(pkg?.version &&
    /^https:\/\/registry\.npmjs\.org\/[^?#]+\.tgz$/.test(pkg.resolved || '') &&
    /^sha512-[a-zA-Z0-9+/]{86}==$/.test(pkg.integrity || ''));

function verifiedPackage(packages, entry) {
    const pkg = packages[entry];
    if (!pkg?.inBundle) return registryArtifact(pkg);
    // Bundled children have no separate tarball. Only accept a direct child
    // listed by its verified parent, with no alternate download or link.
    const split = entry.lastIndexOf('/node_modules/');
    if (split < 0 || !pkg.version || pkg.link || 'resolved' in pkg || 'integrity' in pkg) return false;
    const parent = packages[entry.slice(0, split)];
    const child = entry.slice(split + '/node_modules/'.length);
    return pkg.inBundle === true && registryArtifact(parent) &&
        !parent.link && !parent.inBundle && Array.isArray(parent.bundleDependencies) &&
        parent.bundleDependencies.includes(child) && Object.hasOwn(parent.dependencies || {}, child);
}

function run() {
    const files = git('ls-files', '-z').split('\0').filter(Boolean).sort();
    const findings = [], locks = [], catalog = [];
    let textFiles = 0, binaries = 0;
    for (const name of files) {
        const location = path.join(root, name);
        if (!fs.lstatSync(location).isFile()) {
            findings.push({ name, rule: 'unexpectedFileType' });
            continue;
        }
        if (/(^|\/)(?:\.env(?:\..*)?|.*\.(?:p12|pfx|key))$/i.test(name) && !name.endsWith('.example')) {
            findings.push({ name, rule: 'credentialFile' });
        }
        const raw = fs.readFileSync(location);
        if (raw.includes(0)) { binaries++; continue; }
        textFiles++;
        const source = raw.toString('utf8').replaceAll('\r\n', '\n');
        catalog.push([name, sha(source)]);
        for (const [rule, pattern] of Object.entries(rules)) {
            if (pattern.test(source)) findings.push({ name, rule });
        }
        if (!/(^|\/)package-lock\.json$/.test(name)) continue;
        const lock = JSON.parse(source);
        const packages = [], installHooks = [];
        if (lock.lockfileVersion !== 3 || !lock.packages) findings.push({ name, rule: 'lockFormat' });
        for (const [entry, pkg] of Object.entries(lock.packages || {})) {
            if (!entry) continue;
            if (pkg.link || !entry.includes('node_modules/')) {
                const target = path.resolve(path.dirname(location), pkg.link ? pkg.resolved : entry);
                const relative = path.relative(root, target).replaceAll('\\', '/');
                if (!['packages/storefront-renderer', 'packages/storefront-theme'].includes(relative)) {
                    findings.push({ name, rule: 'unexpectedLocalDependency' });
                }
                continue;
            }
            if (!verifiedPackage(lock.packages, entry)) {
                findings.push({ name, entry, rule: 'registryOrIntegrity' });
            }
            if (pkg.hasInstallScript) installHooks.push(entry);
            packages.push([entry, pkg.version, pkg.integrity]);
        }
        locks.push({ name, sha256: sha(source), packages: packages.length, installHooks,
            deprecated: Object.values(lock.packages || {}).filter(p => p.deprecated).length });
    }
    for (const dir of ['ecommerce-backend/backend', 'ecommerce-admin', 'ecommerce-storefront', 'scripts/verification/browser']) {
        if (!locks.some(lock => lock.name === dir + '/package-lock.json' && lock.packages > 0)) {
            findings.push({ name: dir, rule: 'missingInstallGraph' });
        }
    }
    return { revision: git('rev-parse', 'HEAD').trim(), files: files.length, textFiles, binaries,
        catalogSha256: sha(JSON.stringify(catalog)), rules: Object.keys(rules), locks, findings,
        externalAdvisories: 'NOT_RUN', daybreak: 'NOT_RUN', scope: 'Tracked current text and npm lockfiles only' };
}

if (require.main === module) {
    const report = run();
    console.log(JSON.stringify(report));
    if (report.findings.length) process.exitCode = 1;
}
module.exports = { run, rules, verifiedPackage };
