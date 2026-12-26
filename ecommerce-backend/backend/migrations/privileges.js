'use strict';

const { latest, fail } = require('./manifest');

const metadata = '_schemaMigrations';
const allowRead = new Set(['listIndexes', 'listCollections', 'find', 'collStats', 'dbStats', 'indexStats']);
const crud = new Set(['insert', 'update', 'remove']);
const deny = () => { throw fail('DATABASE_ROLE_REVIEW_REQUIRED'); };

// Validate effective privileges including inherited roles. A role name alone
// cannot establish that runtime writers cannot modify the migration ledger.
async function verifyPrivileges(db, mode = 'runtime') {
    if (!['runtime', 'migration', 'inspection'].includes(mode)) deny();
    const { authInfo } = await db.command({ connectionStatus: 1, showPrivileges: true });
    if (authInfo?.authenticatedUsers?.length !== 1 ||
        !Array.isArray(authInfo.authenticatedUserPrivileges)) deny();
    const grants = new Map();
    for (const { resource, actions } of authInfo.authenticatedUserPrivileges) {
        if (!resource || resource.anyResource || resource.cluster || resource.db !== db.databaseName ||
            typeof resource.collection !== 'string' || !Array.isArray(actions)) deny();
        const name = resource.collection;
        const permissions = grants.get(name) || new Set();
        for (const action of actions) {
            if (['financeentries', 'financialfacts'].includes(name) && ['update', 'remove'].includes(action)) deny();
            if (name === 'plancheckoutfences' && action === 'remove') deny();
            const scopedWrite = crud.has(action) && (mode === 'runtime'
                ? Object.hasOwn(latest.manifest, name) : name === metadata);
            const schemaWrite = mode !== 'runtime' && (
                (action === 'createIndex' && (!name || Object.hasOwn(latest.manifest, name))) ||
                (action === 'createCollection' && (!name || name === metadata || Object.hasOwn(latest.manifest, name)))
            );
            if (!allowRead.has(action) && !scopedWrite && !schemaWrite) deny();
            permissions.add(action);
        }
        grants.set(name, permissions);
    }
    const has = (name, action) => grants.get('')?.has(action) || grants.get(name)?.has(action);
    if (!has(metadata, 'find') || !has(metadata, 'listIndexes')) deny();
    for (const name of Object.keys(latest.manifest)) {
        if (!has(name, 'listIndexes') || (mode !== 'runtime' && !has(name, 'find'))) deny();
        if (mode === 'migration' && (!has(name, 'createIndex') || !has(name, 'createCollection'))) deny();
    }
    // A checkout writer must be able to enroll a plan and touch a guard.
    // Read-only and dedicated background roles do not accept new orders.
    if (mode === 'runtime' && has('orders', 'insert') &&
        (!has('plancheckoutfences', 'update') || !has('plancheckoutfences', 'insert') ||
            !has('plancheckoutfences', 'find') || !has('vendorplans', 'update'))) deny();
    if (mode === 'migration' && (!has(metadata, 'createCollection') ||
        [...crud].some(action => !has(metadata, action)))) deny();
}

module.exports = { verifyPrivileges, metadata };
