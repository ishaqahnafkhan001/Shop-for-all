'use strict';

// Offline only. Do not initialize the app, a worker, provider, database or Redis.
if (require.main === module) require('dotenv').config({ quiet: true });
const { mongo } = require('mongoose');
const { notificationConfiguration } = require('./check-notification-config');
const { apiConfigurationIssues } = require('../services/identity/apiConfiguration');
const { ring } = require('../services/identity/keys');
const { httpPolicy } = require('../middlewares/httpSecurity');
const { validateQuotaConfiguration } = require('../middlewares/trafficLimit');
const { readAiConfig } = require('../config/ai');

function releaseConfiguration() {
    const env = process.env;
    const { issues, warnings } = notificationConfiguration();
    const check = (name, validate, list = issues) => {
        try { if (validate() === false) list.push(name); } catch { list.push(name); }
    };
    check('NODE_ENV must be production', () => env.NODE_ENV === 'production');
    check('Remove SFA_ISOLATED_DEV', () => !env.SFA_ISOLATED_DEV);
    check('Invalid API_HOSTS, ADMIN_APP_URL, CORS_ORIGINS or TRUSTED_PROXY_IPS', () => {
        httpPolicy({ ...env, NODE_ENV: 'production' });
        return Boolean(env.API_HOSTS && env.ADMIN_APP_URL && !env.ADMIN_APP_URL.includes(','));
    });
    check('PLATFORM_ROOT_DOMAIN must be a public hostname', () => {
        if (!env.PLATFORM_ROOT_DOMAIN || env.PLATFORM_ROOT_DOMAIN.includes(',')) return false;
        httpPolicy({ NODE_ENV: 'production', API_HOSTS: env.PLATFORM_ROOT_DOMAIN });
    });
    check('PUBLIC_API_URL must use HTTPS on an allowed API host', () => {
        const url = new URL(env.PUBLIC_API_URL);
        return url.protocol === 'https:' && !url.username && !url.password && !url.search && !url.hash &&
            ['/', '/api', '/api/'].includes(url.pathname) && env.API_HOSTS.split(',').some(h => h.trim() === url.hostname);
    });
    check('MONGO_URI must explicitly select a non-test application database', () => {
        const client = new mongo.MongoClient(env.MONGO_URI || env.MONGODB_URI);
        return Boolean(client.options.dbName) && !/^(test|admin|config|local)$/i.test(client.options.dbName);
    });
    check('Invalid or non-isolated SFA_RATE_LIMIT_REDIS_URL', validateQuotaConfiguration);
    for (const name of apiConfigurationIssues()) issues.push('Missing or invalid ' + name);
    check('Missing or invalid SFA_ASSET_KEYS', () => ring('SFA_ASSET_KEYS'));
    check('Set a registration recipient in SUPER_ADMIN_EMAIL or PLATFORM_OWNER_EMAIL', () =>
        /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(env.SUPER_ADMIN_EMAIL || env.PLATFORM_OWNER_EMAIL || ''));
    for (const key of ['CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET']) {
        check('Missing ' + key, () => Boolean(env[key]?.trim()));
    }
    check('Courier credentials need a valid SFA_COURIER_KEYS ring', () => ring('SFA_COURIER_KEYS'), warnings);
    check('Private finance evidence needs distinct COD_EVIDENCE_KEYS and COD_EVIDENCE_DEDUP_KEY', () => {
        const dedup = env.COD_EVIDENCE_DEDUP_KEY;
        return /^[a-f0-9]{64}$/.test(dedup || '') &&
            (env.COD_EVIDENCE_KEY === undefined || env.COD_EVIDENCE_KEY === dedup) &&
            ring('COD_EVIDENCE_KEYS').every(entry => entry.key.toString('hex') !== dedup);
    }, env.COD_FINANCE_GRANTS ? issues : warnings);
    check('AI requires a valid accounting version, provider key and approved spending policy', () => {
        const ai = readAiConfig();
        return Boolean(ai.accountingVersion === 2 && ai.apiKey && ai.spendingPolicy);
    }, warnings);
    return { issues, warnings };
}

if (require.main === module) {
    const { issues, warnings } = releaseConfiguration();
    for (const issue of issues) console.error('ERROR', issue);
    for (const warning of warnings) console.warn('WARN', warning);
    console.log('Offline configuration checks only. Production BLOCKED. No live services or approvals verified.');
    process.exitCode = issues.length ? 1 : 0;
}
module.exports = { releaseConfiguration };
