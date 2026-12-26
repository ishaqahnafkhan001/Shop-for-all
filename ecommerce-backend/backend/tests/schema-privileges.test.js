'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { chain, compile } = require('../migrations/manifest');
const { verifyPrivileges, metadata } = require('../migrations/privileges');

const resource = (collection, ...actions) => ({ resource: { db: 'fixture', collection }, actions });
const reads = resource('', 'find', 'listIndexes');
const auth = (grants, users = [{ user: 'synthetic', db: 'fixture' }]) => ({
    databaseName: 'fixture',
    async command(command) {
        assert.deepEqual(command, { connectionStatus: 1, showPrivileges: true });
        return { authInfo: { authenticatedUsers: users, authenticatedUserPrivileges: grants } };
    }
});

test('manifest release order, cumulative hashes and inherited constraints cannot drift', () => {
    const entries = chain.map(stage => [stage.version, require('../migrations/' + stage.version + '.json'), stage.checksum]);
    assert.equal(compile(entries)[0].indexCount, 417);
    assert.equal(compile(entries)[1].indexCount, 418);
    assert.equal(compile(entries)[2].indexCount, 422);
    assert.equal(compile(entries)[10].indexCount, 449);
    const journeys = compile(entries)[11];
    assert.equal(journeys.version, '012-storefront-journeys');
    assert.equal(journeys.indexCount, 452);
    assert.equal(journeys.manifest.orders.length, 23);
    assert.equal(journeys.manifest.chapterpages.length, 2);
    assert.throws(() => compile(entries.slice(1)), { code: 'MANIFEST_ORDER_INVALID' });
    const altered = structuredClone(entries);
    altered[0][1].users[0][1].unique = false;
    assert.throws(() => compile(altered), { code: 'MANIFEST_CHANGED' });
    const shadowed = structuredClone(entries);
    shadowed[2][1].checkoutattempts.push(entries[1][1].checkoutattempts[0]);
    assert.throws(() => compile(shadowed), { code: 'MANIFEST_DUPLICATE_INDEX' });
    assert.ok(Object.isFrozen(chain.at(-1).manifest.users[0][1]));
});

test('application role admits scoped data writes and rejects effective DDL, ledger writes and global grants', async () => {
    const deny = { code: 'DATABASE_ROLE_REVIEW_REQUIRED' };
    const checkout = [reads, resource('orders', 'insert', 'update'), resource('vendorplans', 'update')];
    await verifyPrivileges(auth([...checkout, resource('plancheckoutfences', 'insert', 'update')]));
    for (const actions of [[], ['insert'], ['update'], ['insert', 'update', 'remove']]) {
        await assert.rejects(verifyPrivileges(auth([...checkout, resource('plancheckoutfences', ...actions)])), deny);
    }
    await assert.rejects(verifyPrivileges(auth([reads, resource('orders', 'insert', 'update')])), deny);
    await assert.rejects(verifyPrivileges(auth([reads], [])), deny);
    for (const extra of [
        resource('financeentries', 'update'), resource('financeentries', 'remove'),
        resource('financialfacts', 'update'), resource('', 'insert'), resource('orders', 'createIndex'), resource('orders', 'dropIndex'),
        resource('jobs', 'collMod'), resource(metadata, 'update'), resource(metadata, 'remove'),
        { resource: { anyResource: true }, actions: ['find'] },
        { resource: { db: 'other', collection: '' }, actions: ['find'] }
    ]) await assert.rejects(verifyPrivileges(auth([reads, extra])), deny);
});

test('migration principal needs additive DDL and metadata control but cannot update application documents', async () => {
    const ddl = resource('', 'createIndex', 'createCollection');
    const ledger = resource(metadata, 'insert', 'update', 'remove');
    const deny = { code: 'DATABASE_ROLE_REVIEW_REQUIRED' };
    await verifyPrivileges(auth([reads]), 'inspection');
    await verifyPrivileges(auth([reads, ddl, ledger]), 'migration');
    for (const grants of [
        [reads], [reads, ddl], [reads, ddl, ledger, resource('', 'dropIndex')],
        [reads, ddl, ledger, resource('users', 'update')], [reads, ddl, ledger, resource('orders', 'remove')]
    ]) await assert.rejects(verifyPrivileges(auth(grants), 'migration'), deny);
});
