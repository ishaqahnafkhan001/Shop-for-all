'use strict';

const assert = require('node:assert/strict');
const { once } = require('node:events');
const { readFileSync } = require('node:fs');
const http = require('node:http');
const { createRequire } = require('node:module');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const express = createRequire(path.resolve(__dirname, '../../ecommerce-backend/backend/package.json'))('express');

const format = { '.js': /^(?:application|text)\/javascript\b/, '.css': /^text\/css\b/,
    '.ttf': /^font\/ttf\b/, '.woff2': /^font\/woff2\b/, '.html': /^text\/html\b/ };
const asset = /^\/(?:assets|fonts)\/[\w.-]+\.(?:js|css|ttf|woff2)$/;

// Use the admin's locked Vite parser only during the compiled drill. Reading
// literal imports does not execute generated JavaScript or load any plugin.
async function moduleLinks(dir) {
    const vite = createRequire(path.join(dir, 'package.json')).resolve('vite');
    const { parseSync, Visitor } = await import(pathToFileURL(vite).href);
    return (file, source) => {
        const result = parseSync(file, source);
        assert.equal(result.errors.length, 0);
        const links = new Set(), lazy = new Set();
        const add = ref => {
            assert.match(ref, /^\.\/[\w.-]+\.js$/);
            links.add('/assets/' + ref.slice(2));
        };
        new Visitor({
            ImportDeclaration: node => add(node.source.value),
            ExportNamedDeclaration(node) { if (node.source) add(node.source.value); },
            ExportAllDeclaration: node => add(node.source.value),
            ImportExpression({ source }) {
                const ref = source.type === 'Literal' ? source.value :
                    source.type === 'TemplateLiteral' && !source.expressions.length ? source.quasis[0].value.cooked : null;
                if (ref !== null) { add(ref); lazy.add(ref); }
            },
            // The generated preload table can include route-specific CSS.
            Literal({ value }) {
                if (typeof value === 'string' && /^assets\/[\w.-]+\.(?:js|css)$/.test(value)) links.add('/' + value);
            }
        }).visit(result.program);
        return { links, lazy };
    };
}

// Rehearse the declared SPA fallback locally. Permit only the three fixture
// routes and public bundles. Never use the request path to read arbitrary files.
async function adminDelivery({ dir, layout, profile, request, close, imports }) {
    const dist = path.join(dir, 'dist');
    const login = new URL(profile.nextBuild.NEXT_PUBLIC_ADMIN_PANEL_URL);
    const routes = [login.pathname, '/dashboard/orders', '/super-admin/reconciliations'];
    assert.equal(login.origin, profile.api.ADMIN_APP_URL);
    assert.equal(layout.admin.outputDirectory, 'dist');
    assert.deepEqual(layout.admin.rewrites, [{ source: '/(.*)', destination: '/index.html' }]);
    const app = express();
    app.use((req, res, next) => {
        if (req.method !== 'GET' || req.headers.host !== login.host ||
            !(routes.includes(req.url) || asset.test(req.url))) return res.sendStatus(404);
        next();
    });
    app.use(express.static(dist, { index: false, redirect: false }));
    app.use((req, res) => res.sendFile(layout.admin.rewrites[0].destination.slice(1), { root: dist }));

    const server = http.createServer(app);
    const delivered = async (route, filename = route) => {
        const expected = readFileSync(path.join(dist, filename));
        assert.ok(expected.length > 0);
        const response = await request(server, login.host, route, 'GET', undefined, expected.length);
        assert.equal(response.status, 200);
        assert.match(response.headers['content-type'], format[path.extname(filename)]);
        assert.ok(expected.equals(response.bytes));
        return expected;
    };
    try {
        server.listen(0, '127.0.0.1');
        await once(server, 'listening');
        const links = new Set(), lazy = new Set();
        for (const route of routes) {
            const html = (await delivered(route, 'index.html')).toString('utf8');
            for (const [, ref] of html.matchAll(/<(?:script|link)\b[^>]*\b(?:src|href)="(\/assets\/[^"]+)"/g)) {
                links.add(ref);
            }
        }
        const counts = { modules: 0, styles: 0, fonts: 0 };
        // Set iteration visits newly discovered references and terminates on cycles.
        for (const file of links) {
            assert.match(file, asset);
            const bytes = await delivered(file);
            if (file.endsWith('.js')) {
                counts.modules++;
                const refs = imports(file, bytes.toString('utf8'));
                for (const ref of refs.links) links.add(ref);
                for (const ref of refs.lazy) lazy.add(ref);
            } else if (file.endsWith('.css')) {
                counts.styles++;
                for (const [, ref] of bytes.toString('utf8').matchAll(/url\(["']?(\/(?:assets|fonts)\/[^"')]+)["']?\)/g)) {
                    links.add(ref);
                }
            } else counts.fonts++;
        }
        assert.ok(counts.modules && counts.styles && lazy.size);
        return { deepLinks: routes.length, ...counts, lazyTargets: lazy.size };
    } finally {
        await close(server);
    }
}

module.exports = { adminDelivery, moduleLinks };
