'use strict';

// A verification child receives a single loopback API, a private HOME and
// the network guard. No backend credentials, fixture owner or dotenv files.
const http = require('node:http');
const { once } = require('node:events');
const path = require('node:path');
const [kind, target] = process.argv.slice(2);
const port = Number(target);
const hostname = '127.0.0.1';
const guard = require.resolve('../../../scripts/verification/local-only.cjs');
if (!process.send || !require.cache[guard]?.loaded || !Number.isInteger(port) || port < 1024 || port > 65535 ||
    !/^http:\/\/(localhost|127\.0\.0\.1):\d+\/api$/.test(process.env.API_URL) || process.env.SFA_TEST_OWNER) {
    throw new Error('Expected an isolated frontend verification child.');
}
process.on('disconnect', () => process.exit(0));

async function start() {
    if (kind === 'admin') {
        const { createServer } = await import('vite');
        const frontend = await createServer({
            envDir: false, cacheDir: path.join(process.env.HOME, 'vite-cache'),
            server: { host: hostname, port, strictPort: true, hmr: false }
        });
        await frontend.listen();
    } else if (kind === 'storefront') {
        const next = require(path.resolve('node_modules/next'));
        // Advertise the fixture's public host during Next rewrites. The listener
        // remains bound to numeric loopback and no external DNS is consulted.
        const app = next({ dev: false, dir: process.cwd(), hostname: 'launchshopa.localhost', port });
        await app.prepare();
        const frontend = http.createServer(app.getRequestHandler());
        frontend.listen(port, hostname);
        await once(frontend, 'listening');
    } else throw new Error('Unknown verification frontend.');
    process.send({ ready: true, port });
}

start().catch(error => {
    console.error('Verification frontend failed:', error.message);
    process.exitCode = 1;
    process.disconnect();
});
