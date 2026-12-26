const mongoose = require('mongoose');
const { migrate, verifyRuntime, verifyDevelopmentRuntime } = require('../migrations/schema');
const { verifyPrivileges, metadata } = require('../migrations/privileges');
const { fail, latest } = require('../migrations/manifest');

mongoose.set('bufferCommands', false);

// This development account can have broader grants. Check for missing permissions
// before the first write so a read-only account cannot start a partial install.
async function checkInstallAccess(db) {
    const { authInfo } = await db.command({ connectionStatus: 1, showPrivileges: true });
    const grants = authInfo?.authenticatedUserPrivileges;
    const permits = (name, action) => grants.some(({ resource, actions }) =>
        actions.includes(action) && (resource.anyResource || (!resource.cluster &&
            ['', db.databaseName].includes(resource.db) && ['', name].includes(resource.collection))));
    const covers = (name, actions) => actions.every(action => permits(name, action));
    if (authInfo?.authenticatedUsers?.length !== 1 || !Array.isArray(grants) ||
        !covers(metadata, ['find', 'listIndexes', 'createCollection', 'insert', 'update', 'remove']) ||
        !Object.keys(latest.manifest).every(name => covers(name, ['find', 'listIndexes', 'createCollection', 'createIndex']))) {
        throw fail('DATABASE_ROLE_REVIEW_REQUIRED');
    }
}

const localTest = (db, host) => host === '127.0.0.1' && process.env.NODE_ENV === 'development' &&
    process.env.SFA_ISOLATED_DEV === '1' && db.databaseName === 'test';

// Schema 011 has all the order integrity constraints, but no page expiry
// index. Never create fixed-layout samples on this connection.
const withoutChapterStorage = new WeakSet();
async function verifyLocal(db) {
    const release = await verifyDevelopmentRuntime(db);
    if (release === latest) {
        withoutChapterStorage.delete(db);
    } else {
        withoutChapterStorage.add(db);
        console.warn('Verified development schema 011. CHAPTER page uploads require schema 012. Text excerpts remain available.');
    }
}

async function verifyWorker(db, allowSavedLogin) {
    try {
        await verifyPrivileges(db);
    } catch (error) {
        if (!allowSavedLogin || error.code !== 'DATABASE_ROLE_REVIEW_REQUIRED') throw error;
        const { authInfo } = await db.command({ connectionStatus: 1, showPrivileges: true });
        const users = authInfo?.authenticatedUsers;
        const grants = authInfo?.authenticatedUserPrivileges;
        const covers = (name, action) => grants.some(({ resource, actions }) =>
            resource && !resource.cluster && ['', db.databaseName].includes(resource.db) &&
            ['', name].includes(resource.collection) && Array.isArray(actions) && actions.includes(action));
        if (!Array.isArray(users) || users.length !== 1 || !users[0]?.user || !Array.isArray(grants) ||
            !['jobs', 'workerleases'].every(name => ['find', 'insert', 'update'].every(action => covers(name, action)))) {
            throw error;
        }
        console.warn('Local development worker using the saved test login. Its database permissions exceed the restricted worker role.');
    }
    // A worker must never enter the API's empty-database initialization path.
    return allowSavedLogin ? verifyLocal(db) : verifyRuntime(db);
}

async function verifyDatabase(db, { apiHost, worker }, mongoUri) {
    if (worker) {
        return verifyWorker(db, localTest(db, worker.host) && worker.savedUri === mongoUri);
    }
    if (!localTest(db, apiHost)) {
        await verifyPrivileges(db);
        return verifyRuntime(db);
    }

    const { authInfo } = await db.command({ connectionStatus: 1 });
    if (!Array.isArray(authInfo?.authenticatedUsers) || authInfo.authenticatedUsers.length !== 1) {
        throw fail('DATABASE_ROLE_REVIEW_REQUIRED');
    }
    console.warn('Local development API using test. MongoDB account permissions may exceed application requirements.');
    try {
        return await verifyLocal(db);
    } catch (error) {
        if (error.code !== 'SCHEMA_REVIEW_REQUIRED') throw error;
    }

    // Only a completely empty catalog may proceed. Never repair or resume on startup.
    const preview = await migrate(db, { emptyOnly: true });
    if (preview.blocked.length || preview.retained.length || preview.missing.length !== latest.indexCount ||
        (await require('../migrations/identityReview').identityReview(db)).length) {
        throw fail('SCHEMA_REVIEW_REQUIRED');
    }
    await checkInstallAccess(db);
    console.log('Initializing empty development database test. Keep the server running until verification finishes.');
    let built = 0;
    await migrate(db, { apply: true, emptyOnly: true, afterCreate: () => {
        if (++built % 50 === 0) console.log(`Development indexes created: ${built}/${latest.indexCount}`);
    } });
    return verifyRuntime(db);
}

const connect = async (context, open = mongoose.connect.bind(mongoose),
    mongoUri = process.env.MONGO_URI || process.env.MONGODB_URI) => {

    if (!mongoUri) throw new Error('MONGO_URI is not configured. For a new disposable database use npm run dev:isolated.');
    try {

        const conn = await open(mongoUri, {
            autoIndex: false,
            autoCreate: false,
            readPreference: 'primary',
            serverSelectionTimeoutMS: 10000,
            connectTimeoutMS: 10000
        });
        await verifyDatabase(conn.connection.db, context, mongoUri);

        console.log('MongoDB connected. Schema verified.');
    } catch (error) {
        if (['SCHEMA_REVIEW_REQUIRED', 'DATABASE_ROLE_REVIEW_REQUIRED'].includes(error.code)) throw error;
        throw new Error('Database unavailable. Check configuration, credentials, connectivity and schema readiness.');
    }
};

// Maintenance commands always require the restricted role.
module.exports = (open, mongoUri) => connect({}, open, mongoUri);
module.exports.forApi = (apiHost, open, mongoUri) => connect({ apiHost }, open, mongoUri);
module.exports.forWorker = (host, savedUri, open, mongoUri) => connect({ worker: { host, savedUri } }, open, mongoUri);
module.exports.hasChapterStorage = (db = mongoose.connection.db) => !withoutChapterStorage.has(db);
