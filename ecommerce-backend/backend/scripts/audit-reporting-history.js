'use strict';

// Read only. The caller supplies an explicit, independently authorized connection.
const mongoose = require('mongoose');
const { manifestPage, rollupManifest } = require('../services/orders/reportReconciliation');

async function main() {
    const [shopId, section = 'orders', cursor] = process.argv.slice(2);
    if (!process.env.REPORTING_AUDIT_URI || !mongoose.isObjectIdOrHexString(shopId))
        throw Error('Explicit read-only connection and shop required.');
    await mongoose.connect(process.env.REPORTING_AUDIT_URI, { autoCreate: false, autoIndex: false, serverSelectionTimeoutMS: 5000 });
    const result = section === 'rollups'
        ? await rollupManifest({ shopId, date: cursor })
        : await manifestPage({ shopId, section, after: cursor });
    process.stdout.write(JSON.stringify(result) + '\n');
}
if (require.main === module) main()
    .catch(() => { console.error('Read-only reporting audit failed. Check scope, cursor, date and connection.'); process.exitCode = 1; })
    .finally(() => mongoose.disconnect());
