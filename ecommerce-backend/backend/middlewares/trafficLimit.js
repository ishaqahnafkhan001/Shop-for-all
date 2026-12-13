'use strict';

const { createHash } = require('node:crypto');
const { rateLimit } = require('express-rate-limit');

// One Redis command establishes the anchored window and increments its count.
// Never retry a command with an unknown outcome or fall back to local counters.
const charge = `
local hits = redis.call('INCR', KEYS[1])
local ttl = redis.call('PTTL', KEYS[1])
if ttl < 0 then
    redis.call('PEXPIRE', KEYS[1], ARGV[1])
    ttl = tonumber(ARGV[1])
end
return {hits, ttl}`;
const unavailable = () => Object.assign(Error('Request quota unavailable.'), { code: 'QUOTA_UNAVAILABLE', statusCode: 503 });
let connection;
function client() {
    if (connection) return connection;
    const url = process.env.SFA_RATE_LIMIT_REDIS_URL;
    try {
        const parsed = new URL(url);
        if (parsed.protocol !== 'rediss:' || !parsed.hostname || !parsed.password ||
            parsed.search || parsed.hash || !/^\/(?:\d+)?$|^$/.test(parsed.pathname)) throw unavailable();
        const Redis = require('ioredis');
        connection = new Redis(url, {
            commandTimeout: 1500, connectTimeout: 2500, maxRetriesPerRequest: 0,
            enableOfflineQueue: false, autoResendUnfulfilledCommands: false, lazyConnect: true
        });
        connection.on('error', () => {}); // The public failure path never logs endpoint details.
        return connection;
    } catch {
        throw unavailable();
    }
}

class SharedWindow {
    constructor(scope, getClient = client) {
        this.prefix = 'sfa:v1:limit:' + scope + ':';
        this.getClient = getClient;
    }
    init(options) { this.windowMs = options.windowMs; }
    key(identity) {
        return this.prefix + createHash('sha256').update(identity).digest('hex');
    }
    async increment(identity) {
        try {
            const [totalHits, ttl] = await this.getClient().eval(charge, 1, this.key(identity), this.windowMs);
            if (!Number.isSafeInteger(totalHits) || totalHits < 1 || !Number.isSafeInteger(ttl) ||
                ttl < 0 || ttl > this.windowMs) throw unavailable();
            return { totalHits, resetTime: new Date(Date.now() + ttl) };
        } catch {
            throw unavailable();
        }
    }
    // None of these policies refunds a hit. Disallow resets from request paths.
    async decrement() { throw unavailable(); }
    async resetKey() { throw unavailable(); }
}

function trafficLimit(scope, options) {
    if (options.skipSuccessfulRequests || options.skipFailedRequests || options.store || options.passOnStoreError) {
        throw Error('Invalid request quota policy');
    }
    const shared = process.env.NODE_ENV === 'production';
    return rateLimit({ ...options, ...(shared && { store: new SharedWindow(scope) }) });
}
async function quotaReady() {
    if (process.env.NODE_ENV !== 'production') return true;
    try {
        const redis = client();
        if (redis.status === 'wait') await redis.connect();
        return await redis.ping() === 'PONG';
    } catch {
        return false;
    }
}
module.exports = { trafficLimit, SharedWindow, quotaReady };
