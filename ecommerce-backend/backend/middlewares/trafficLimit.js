'use strict';

const { isIP } = require('node:net');
const { createHash } = require('node:crypto');
const { rateLimit, ipKeyGenerator } = require('express-rate-limit');

// Only the HTTP boundary can supply a verified storefront address. Leave
// Express's transport identity and the tenant/session context untouched.
const storefrontClients = new WeakMap();
const setStorefrontClient = (req, address) => storefrontClients.set(req, address);
const quotaIp = req => storefrontClients.get(req) || req.ip;
const quotaKey = req => ipKeyGenerator(quotaIp(req));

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
// A different Redis database number is not a separate failure domain.
// Operators still have to verify aliases, topology and eviction policy.
const endpoint = url => [url.hostname.toLowerCase().replace(/\.$/, ''), Number(url.port || 6379)].join(':');
function checkSeparation(quota, password) {
    const raw = process.env.REDIS_URL;
    if (!raw || !URL.canParse(raw)) return;
    const cache = new URL(raw);
    if (endpoint(cache) === endpoint(quota) ||
        (cache.password && decodeURIComponent(cache.password) === password)) throw unavailable();
}

function quotaSettings() {
    const parsed = new URL(process.env.SFA_RATE_LIMIT_REDIS_URL);
    if (parsed.protocol !== 'rediss:' || !parsed.hostname || !parsed.password ||
        parsed.search || parsed.hash || !/^\/(?:\d+)?$|^$/.test(parsed.pathname)) throw unavailable();
    const host = parsed.hostname.replace(/^\[|\]$/g, '');
    const port = parsed.port ? Number(parsed.port) : 6379;
    const db = Number(parsed.pathname.slice(1));
    if (!Number.isSafeInteger(db) || port < 1) throw unavailable();
    const credentials = [decodeURIComponent(parsed.password)];
    checkSeparation(parsed, credentials[0]);
    if (parsed.username) credentials.unshift(decodeURIComponent(parsed.username));
    return { host, port, db, credentials };
}

let connection;
let retryAt = 0;
function client() {
    if (connection) return connection;
    if (Date.now() < retryAt) throw unavailable();
    try {
        const { host, port, db, credentials } = quotaSettings();

        // The driver infers TLS from a case-sensitive URL prefix. Set TLS
        // explicitly and do not accept a best-effort AUTH or SELECT handshake.
        const Redis = require('ioredis');
        const redis = new Redis({
            host, port, tls: { rejectUnauthorized: true, ...(!isIP(host) && { servername: host }) },
            commandTimeout: 1500, socketTimeout: 1500, connectTimeout: 2500, maxRetriesPerRequest: 0,
            enableOfflineQueue: false, autoResendUnfulfilledCommands: false, lazyConnect: true,
            retryStrategy: null, enableReadyCheck: false, disableClientInfo: true
        });
        redis.on('error', () => {}); // Never log endpoint details.
        const ready = redis.connect().then(async () => {
            if (await redis.auth(...credentials) !== 'OK') throw unavailable();
            if (db && await redis.select(db) !== 'OK') throw unavailable();
            return redis;
        });
        // Share a single handshake. Only a later request can reconnect, and
        // only after a short delay. Never replay the previous socket's queue.
        connection = ready;
        const release = () => {
            if (connection !== ready) return;
            connection = undefined;
            retryAt = Date.now() + 500;
        };
        redis.once('close', release);
        ready.catch(() => {
            release();
            redis.disconnect();
        });
        return ready;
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
            const redis = await this.getClient();
            const [totalHits, ttl] = await redis.eval(charge, 1, this.key(identity), this.windowMs);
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
    return rateLimit({ keyGenerator: quotaKey, ...options, ...(shared && { store: new SharedWindow(scope) }) });
}

// PING alone also succeeds for a read-only or script-denied principal.
// A single short-lived probe key cannot consume a customer's quota.
const probe = new SharedWindow('readiness');
probe.init({ windowMs: 1000 });
async function quotaReady() {
    if (process.env.NODE_ENV !== 'production') return true;
    try {
        const redis = await client();
        if (await redis.ping() !== 'PONG') return false;
        await probe.increment('ready');
        return true;
    } catch {
        return false;
    }
}
module.exports = { trafficLimit, SharedWindow, quotaReady, quotaIp, setStorefrontClient,
    validateQuotaConfiguration() { quotaSettings(); } };
