'use strict';

const { getPublication, schedulePublication, cancelPublication } = require('../services/storeBuilder/scheduledPublication');
const { assertDraftTenant } = require('../services/storeBuilder/draftConcurrency');

function endpoint(operation) {
    return async (req, res) => {
        try {
            assertDraftTenant(req);
            const data = await operation(req);
            res.set('Cache-Control', 'private, no-store');
            return res.json({ success: true, shopId: String(req.tenantId), data });
        } catch (error) {
            const expected = error.statusCode >= 400 && error.statusCode < 500;
            return res.status(expected ? error.statusCode : 500).json({
                success: false, code: expected ? error.code : 'SCHEDULE_UNAVAILABLE',
                error: expected ? error.message : 'Unable to access scheduled publication. Try again.'
            });
        }
    };
}

exports.read = endpoint(req => getPublication(req.tenantId));
exports.create = endpoint(schedulePublication);
exports.cancel = endpoint(cancelPublication);
