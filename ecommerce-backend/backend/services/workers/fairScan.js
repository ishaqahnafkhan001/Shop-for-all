'use strict';

const { acquireLease, releaseLease } = require('./distributedLeaseService');

// Advance over examined rows, including rows we must retain. Freeze the end
// of a pass so a continuous stream of new rows cannot prevent wraparound.
async function fairScan({ key, Model, filter, select, limit, visit }) {
    const lease = await acquireLease({ key: 'scan:' + key, timeoutMs: 120000 });
    if (!lease) return { scanned: 0, busy: true };
    const cursor = lease.lease.lastSummary || {};
    let after = cursor.after || null;
    let end = cursor.end || null;
    let result = { scanned: 0 };
    let failure;
    try {
        if (!end) end = (await Model.findOne(filter).select('_id').sort({ _id: -1 }).lean())?._id;
        if (end) {
            const page = await Model.find({ ...filter, _id: { $lte: end, ...(after && { $gt: after }) } })
                .select(select).sort({ _id: 1 }).limit(limit).lean();
            result = { scanned: page.length, ...await visit(page) };
            after = page.at(-1)?._id;
            if (page.length < limit || String(after) === String(end)) end = after = null;
        }
        return result;
    } catch (error) {
        failure = new Error('Page processing failed.');
        throw error;
    } finally {
        await releaseLease(lease, { summary: { after, end, ...result }, error: failure });
    }
}
module.exports = { fairScan };
