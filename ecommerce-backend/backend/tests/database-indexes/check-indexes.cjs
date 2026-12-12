'use strict';

// This is an independent release gate. Report every model, including index
// failures the general HTTP fixtures can tolerate. Never drop or sync indexes.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const mongoose = require('mongoose');
const { connectTestDatabase, closeTestDatabase } = require('../helpers/ownedMongo.cjs');

const directory = path.resolve(__dirname, '../../models');
for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    if (entry.isFile() && entry.name.endsWith('.js')) require(path.join(directory, entry.name));
}
const models = Object.values(mongoose.models);
assert.ok(models.length, 'No MongoDB models registered.');

test.before(connectTestDatabase);
test.after(closeTestDatabase);
for (const model of models) {
    test(model.modelName + ' initializes its declared indexes on an empty replica', async () => {
        await model.init();
    });
}
