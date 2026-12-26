'use strict';

// Compare public settings only. No environment loading, service startup, DNS or network.
const { readFileSync, readdirSync } = require('node:fs');
const { isIP } = require('node:net');
const path = require('node:path');
const { isDeepStrictEqual } = require('node:util');
const { backendApiUrl, platformDomain } = require('../../ecommerce-storefront/src/lib/deployment.mjs');
const backend = 'ecommerce-backend/backend';
const descriptor = file => JSON.parse(readFileSync(path.resolve(__dirname, '../..', file), 'utf8'));

function deployment() {
    return {
        root: descriptor('railway.json'),
        api: descriptor(backend + '/railway.json'),
        worker: descriptor(backend + '/railway.worker.json'),
        dockerfile: readFileSync(path.resolve(__dirname, '../..', backend, 'Dockerfile'), 'utf8'),
        admin: descriptor('ecommerce-admin/vercel.json'),
        serverScripts: descriptor(backend + '/package.json').scripts,
        adminScripts: descriptor('ecommerce-admin/package.json').scripts,
        storefrontScripts: descriptor('ecommerce-storefront/package.json').scripts
    };
}

function serviceChecks(d) {
    const instructions = d.dockerfile.split(/\r?\n/).map(line => line.trim()).filter(line => line && !line.startsWith('#'));
    const lastStage = instructions.findLastIndex(line => /^FROM\s/i.test(line));
    const runtime = instructions.slice(lastStage);
    // A matching CMD alone says nothing about its working directory or the
    // packages copied into the final image. Check this repository's layout.
    const image = !Object.hasOwn(d.root, 'deploy') && [d.root, d.api, d.worker].every(service =>
        service.build.builder === 'DOCKERFILE' &&
        service.build.dockerfilePath.replace(/^\//, '') === backend + '/Dockerfile') &&
        lastStage > 0 && !instructions.some(line => /^ENTRYPOINT\s/i.test(line)) &&
        runtime.includes('COPY --chown=node:node packages/storefront-theme ./packages/storefront-theme') &&
        runtime.includes('COPY --chown=node:node ' + backend + ' ./' + backend) &&
        runtime.includes('COPY --from=dependencies --chown=node:node /app/' + backend + '/node_modules ./' + backend + '/node_modules') &&
        runtime.findLast(line => /^WORKDIR\s/i.test(line)) === 'WORKDIR /app/' + backend &&
        runtime.findLast(line => /^USER\s/i.test(line)) === 'USER node' &&
        runtime.at(-1) === 'CMD ["npm", "start"]';
    const probe = (service, route) => service.healthcheckPath === route &&
        !Object.hasOwn(service, 'preDeployCommand') &&
        service.restartPolicyType === 'ON_FAILURE' && service.restartPolicyMaxRetries === 5;
    // The local verifier invokes the binaries directly. Extra npm lifecycle
    // steps would change the hosted command without being exercised here.
    const command = (scripts, name, value) => scripts[name] === value &&
        !Object.hasOwn(scripts, 'pre' + name) && !Object.hasOwn(scripts, 'post' + name);
    return {
        image,
        apiService: probe(d.api.deploy, '/api/health') && !Object.hasOwn(d.api.deploy, 'startCommand') &&
            command(d.serverScripts, 'start', 'node app.js'),
        workerService: probe(d.worker.deploy, '/ready') && d.worker.deploy.startCommand === 'node workers/index.js' &&
            d.serverScripts.worker === d.worker.deploy.startCommand,
        adminBuild: command(d.adminScripts, 'build', 'vite build') && d.admin.buildCommand === 'npm run build' &&
            d.admin.outputDirectory === 'dist' &&
            isDeepStrictEqual(d.admin.rewrites, [{ source: '/(.*)', destination: '/index.html' }]),
        storefrontBuild: command(d.storefrontScripts, 'build', 'next build') &&
            command(d.storefrontScripts, 'start', 'next start')
    };
}

// One conservative topology to qualify. An alternate topology needs its own review.
function profile({ root, dnsTarget, proxyIp }) {
    const api = 'https://api.' + root + '/api';
    const admin = 'https://admin.' + root;
    const publicLinks = {
        NODE_ENV: 'production', PLATFORM_ROOT_DOMAIN: root, STOREFRONT_DOMAIN: root,
        ADMIN_APP_URL: admin, PUBLIC_API_URL: api
    };
    const next = {
        NODE_ENV: 'production', API_URL: api, NEXT_PUBLIC_PLATFORM_DOMAIN: root,
        NEXT_PUBLIC_BASE_DOMAIN: root, NEXT_PUBLIC_ADMIN_URL: admin, NEXT_PUBLIC_ADMIN_PANEL_URL: admin + '/login'
    };
    return {
        target: { root, dnsTarget, proxyIp },
        api: { ...publicLinks, API_HOSTS: 'api.' + root, CUSTOM_DOMAIN_DNS_TARGET: dnsTarget,
            CORS_ORIGINS: '', TRUSTED_PROXY_IPS: proxyIp },
        worker: publicLinks,
        admin: { VITE_API_URL: api, VITE_API_DOMAIN: root, VITE_CUSTOM_DOMAIN_DNS_TARGET: dnsTarget },
        nextBuild: { ...next },
        nextRuntime: { ...next }
    };
}

const synthetic = () => profile({ root: 'qa.invalid', dnsTarget: 'edge.qa.invalid', proxyIp: '192.0.2.9' });

function inspect(projection, layout = deployment()) {
    const result = { staging: 'BLOCKED', production: 'BLOCKED', passed: false, failures: [] };
    try {
        const { root, dnsTarget, proxyIp } = projection.target;
        const expected = profile(projection.target);
        const domain = host => typeof host === 'string' && platformDomain(host, 'production') === host &&
            !host.includes('localhost') && !/\.(?:local|lan|internal)$/.test(host);
        const checks = {
            ...serviceChecks(layout),
            topology: domain(root) && domain('admin.' + root) && domain(dnsTarget) &&
                typeof proxyIp === 'string' && Boolean(isIP(proxyIp)) &&
                !['0.0.0.0', '::'].includes(proxyIp),
            sections: isDeepStrictEqual(Object.keys(projection).sort(), Object.keys(expected).sort())
        };
        for (const field of Object.keys(expected)) {
            checks[field] = isDeepStrictEqual(projection[field], expected[field]);
        }
        for (const field of ['nextBuild', 'nextRuntime']) {
            if (checks[field]) checks[field] = backendApiUrl(projection[field]) === expected.api.PUBLIC_API_URL;
        }
        result.failures = Object.keys(checks).filter(key => !checks[key]);
        result.passed = result.failures.length === 0;
    } catch {
        // Never print a submitted field, URL, header, unknown key or parser error.
        result.failures = ['invalidInput'];
    }
    return result;
}

// Check the compiled public chunks for the reserved fixture only. This does
// not read environment files, maps, source files, server outputs or secrets.
function checkPublicChunks(admin, chunks) {
    const { target, api, nextBuild } = synthetic();
    const required = admin ? [api.PUBLIC_API_URL, target.root, target.dnsTarget] :
        [nextBuild.NEXT_PUBLIC_ADMIN_PANEL_URL, target.root];
    const found = new Set();
    for (const text of chunks) {
        if (!admin && text.includes(api.PUBLIC_API_URL)) throw Error('Storefront client contains server API URL');
        for (const value of required) {
            if (['"', "'", '`'].some(quote => text.includes(quote + value + quote))) found.add(value);
        }
    }
    if (found.size !== required.length) throw Error('Missing synthetic public build settings');
    return { staging: 'BLOCKED', production: 'BLOCKED', matchedPublicSettings: found.size };
}

function checkBuild(cwd, admin) {
    const dir = path.join(cwd, admin ? 'dist/assets' : '.next/static/chunks');
    function* chunks(folder) {
        for (const file of readdirSync(folder, { withFileTypes: true })) {
            const name = path.join(folder, file.name);
            if (file.isSymbolicLink()) throw Error('Unexpected link in public build output');
            if (file.isDirectory()) yield* chunks(name);
            else if (file.isFile() && name.endsWith('.js')) yield readFileSync(name, 'utf8');
        }
    }
    return checkPublicChunks(admin, chunks(dir));
}

async function main() {
    const mode = process.argv.length === 3 && process.argv[2];
    if (mode === '--example') return console.log(JSON.stringify(synthetic(), null, 2));
    let projection;
    if (mode === '--synthetic') projection = synthetic();
    else if (mode === '--stdin') {
        let input = '';
        for await (const chunk of process.stdin.setEncoding('utf8')) {
            input += chunk;
            if (Buffer.byteLength(input) > 8192) throw Error();
        }
        projection = JSON.parse(input);
        // The projection is exactly two object levels of strings. JSON.parse
        // collapses duplicate fields, including escaped spellings. Count the
        // structural separators outside strings before accepting the result.
        const fields = Object.values(projection).reduce((n, section) => n + 1 + Object.keys(section).length, 0);
        if (input.replace(/"(?:[^"\\]|\\.)*"/g, '').split(':').length - 1 !== fields) throw Error();
    } else throw Error();
    const result = inspect(projection);
    console.log(JSON.stringify({ mode, ...result }));
    if (!result.passed) process.exitCode = 1;
}

if (require.main === module) main().catch(() => {
    console.error('Invalid staging preflight input. Staging and production remain BLOCKED.');
    process.exitCode = 1;
});
module.exports = { inspect, deployment, synthetic, checkBuild, checkPublicChunks };
