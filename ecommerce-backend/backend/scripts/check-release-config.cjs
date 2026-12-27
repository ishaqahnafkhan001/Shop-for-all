'use strict';

// Offline only. Do not initialize the app, a worker, provider, database or Redis.
if (require.main === module) require('dotenv').config({ quiet: true });
const { mongo } = require('mongoose');
const { notificationConfiguration } = require('./check-notification-config');
const { apiConfigurationIssues } = require('../services/identity/apiConfiguration');
const { ring } = require('../services/identity/keys');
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
    for (const name of apiConfigurationIssues()) issues.push('Missing or invalid ' + name);
    check('MONGO_URI must explicitly select a non-test application database', () => {
        const client = new mongo.MongoClient(env.MONGO_URI || env.MONGODB_URI);
        return Boolean(client.options.dbName) && !/^(test|admin|config|local)$/i.test(client.options.dbName);
    });
    check('Invalid or non-isolated SFA_RATE_LIMIT_REDIS_URL', validateQuotaConfiguration);
    check('Missing or invalid SFA_ASSET_KEYS', () => ring('SFA_ASSET_KEYS'));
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
