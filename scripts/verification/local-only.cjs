'use strict';

// Preload for verification children only. Native bundlers additionally use
// local font fixtures, explicit loopback API URLs and disabled telemetry.
const net = require('node:net');
const local = host => ['127.0.0.1', 'localhost', '::1', '[::1]'].includes(String(host).toLowerCase());
const connect = net.Socket.prototype.connect;
net.Socket.prototype.connect = function (...args) {
    const first = Array.isArray(args[0]) ? args[0][0] : args[0];
    const host = typeof first === 'object'
        ? first.host || first.hostname || 'localhost'
        : typeof args[1] === 'string' ? args[1] : 'localhost';
    if (!local(host)) throw new Error('Non-local socket blocked in verification');
    return connect.apply(this, args);
};
const fetch = globalThis.fetch;
globalThis.fetch = async (input, ...args) => {
    const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url);
    if (!local(url.hostname)) throw new Error('Non-local fetch blocked in verification');
    return fetch(input, ...args);
};
