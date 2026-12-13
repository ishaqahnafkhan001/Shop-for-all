'use strict';

// Only the test parent supplies an in-memory trust anchor and disposable
// credentials. No .env, real application listener, provider or database.
const tls = require('node:tls');
const express = require('express');
const { once } = require('node:events');

if (!process.send || process.env.NODE_ENV !== 'production') throw Error('Owned test parent required');
process.once('message', async ({ port, password, certificate, uppercase, cache }) => {
    try {
        if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('Invalid fixture');
        tls.setDefaultCACertificates(certificate ? [certificate] : []);
        const scheme = uppercase ? 'ReDiSs' : 'rediss';
        process.env.SFA_RATE_LIMIT_REDIS_URL =
            scheme + '://fixture:' + encodeURIComponent(password) + '@127.0.0.1:' + port + '/7';
        if (cache === 'endpoint') process.env.REDIS_URL = 'redis://other:other@127.0.0.1:' + port + '/1';
        if (cache === 'credential') process.env.REDIS_URL =
            'rediss://cache:' + encodeURIComponent(password) + '@127.0.0.1:1/1';
        const { trafficLimit, quotaReady } = require('../../middlewares/trafficLimit');
        const app = express();
        app.get('/ready', async (_req, res) => res.sendStatus(await quotaReady() ? 200 : 503));
        for (const scope of ['alpha', 'beta']) {
            app.get('/' + scope, trafficLimit(scope, { windowMs: 60000, limit: 3, legacyHeaders: false }),
                (_req, res) => res.sendStatus(200));
        }
        app.use((error, _req, res, next) => {
            if (error?.code !== 'QUOTA_UNAVAILABLE') return next(error);
            res.status(error.statusCode).send(error.message);
        });
        const server = app.listen(0, '127.0.0.1');
        await once(server, 'listening');
        process.send(server.address().port);
    } catch {
        process.exit(1);
    }
});
process.on('disconnect', () => process.exit(0));
