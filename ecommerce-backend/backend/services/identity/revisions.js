'use strict';

// Revision changes live in the same document write as the authority change.
// User is the per-login revocation boundary, Account covers every workspace.
function revisions(schema, paths, field = 'authRevision') {
    if (!schema.path(field)) schema.add({ [field]: { type: Number, min: 0, default: 0, validate: Number.isSafeInteger } });
    const relevant = key => paths.includes(key.split('.')[0]);
    const invalid = () => { throw Error('Invalid identity mutation'); };
    schema.pre('save', function () {
        if (this.isNew) return;
        if (this.isModified(field)) {
            const prior = this.$locals.loadedRevision;
            if (!Number.isSafeInteger(this[field]) || this[field] !== (prior ?? 0) + 1) invalid();
            this.$where = { ...this.$where, [field]: prior || { $in: [0, null] } };
        } else if (this.modifiedPaths().some(relevant)) this.$inc(field, 1);
    });
    for (const event of ['init', 'save']) schema.post(event, function () { this.$locals.loadedRevision = this[field]; });
    schema.pre(['updateOne', 'updateMany', 'findOneAndUpdate'], function () {
        const update = this.getUpdate() || {};
        if (Array.isArray(update)) invalid();
        const keys = Object.entries(update).flatMap(([k, fields]) => {
            if (k === '$setOnInsert') return [];
            if (k === '$rename') return Object.keys(fields).concat(Object.values(fields));
            return k.startsWith('$') ? Object.keys(fields) : [k];
        });
        if (keys.includes(field) && update.$inc?.[field] !== 1) invalid();
        if (!keys.some(relevant)) return;
        if (update.$setOnInsert) delete update.$setOnInsert[field];
        update.$inc = { ...update.$inc, [field]: 1 };
        this.setUpdate(update);
    });
    for (const method of ['replaceOne', 'findOneAndReplace', 'bulkWrite']) schema.pre(method, invalid);
}
module.exports = revisions;
