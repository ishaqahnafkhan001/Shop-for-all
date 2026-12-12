'use strict';

// Dedicated credentials only. Never load the application's dotenv file.
const { mongo: { MongoClient } } = require('mongoose');
const { migrate, VERSION } = require('../migrations/schema');
const { verifyPrivileges } = require('../migrations/privileges');
const { chain } = require('../migrations/manifest');

async function main(args) {
    const name = process.env.SFA_MIGRATION_DATABASE;
    const uri = process.env.SFA_MIGRATION_URI;
    const resume = args[0] === '--resume' || (args[0] === '--dry-run' && args.length > 1);
    const apply = args[0] === '--apply' || args[0] === '--resume';
    const target = resume ? chain.some(stage => stage.version === args[1]) : args[1] === VERSION;
    if (!uri || !/^[a-zA-Z0-9_-]{1,63}$/.test(name || '') ||
        (apply || resume ? args.length !== 3 || !target || args[2] !== name :
            args.length > 1 || (args.length && args[0] !== '--dry-run'))) {
        throw new Error('Invalid migration configuration');
    }
    const client = new MongoClient(uri, { serverSelectionTimeoutMS: 10000, readPreference: 'primary' });
    try {
        await client.connect();
        if (client.db().databaseName !== name) throw new Error('Database mismatch');
        await verifyPrivileges(client.db(), apply ? 'migration' : 'inspection');
        const blocked = await require('../migrations/identityReview').identityReview(client.db());
        if (blocked.length) {
            console.log(JSON.stringify({ blocked }));
            process.exitCode = 1;
            return;
        }
        const result = await migrate(client.db(), { apply, ...(resume && { resume: args[1] }) });
        console.log(JSON.stringify(result, null, 2));
        if (result.blocked.length || result.retained.length || (apply && result.missing.length)) process.exitCode = 1;
    } finally { await client.close(); }
}
main(process.argv.slice(2)).catch(error => {
    console.error('Schema migration stopped.', /^[A-Z_]+$/.test(error.code || '') ? error.code : 'Review the migration runbook.');
    process.exitCode = 1;
});
