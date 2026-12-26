'use strict';

const Joi = require('joi');
const { TransitionError, setCustomerStatus, updateSupportStaff } = require('../services/identity/actorTransitions');
const { SUPPORT_ROLES, SUPPORT_SKILLS, SUPPORT_AVAILABILITY } = require('../services/support/supportConstants');

// Each permission exposes exactly one set of mutable fields. Never forward arbitrary profile properties.
function transition(fields, apply) {
    const schema = Joi.object({
        expectedRevision: Joi.number().integer().min(0).required(), ...fields
    }).min(2).required().strict();
    return async (req, res) => {
        const { error, value } = schema.validate(req.body);
        if (error || req.bodyFieldsRemoved || !/^[0-9a-f]{24}$/i.test(req.params.id)) {
            return res.status(400).json({ success: false, error: 'Provide a valid target, state and expected revision.' });
        }
        try {
            const result = await apply(req, value);
            return res.json({ success: true, ...result });
        } catch (err) {
            if (err instanceof TransitionError) {
                return res.status(err.status).json({ success: false, error: err.message, code: err.code });
            }
            return res.status(500).json({ success: false, error: 'Could not commit the change. Refresh before retrying.' });
        }
    };
}

exports.setCustomerStatus = transition({ status: Joi.string().valid('Suspended', 'Active') }, setCustomerStatus);

const updateSupport = async (req, value) => ({ data: await updateSupportStaff(req, value) });
exports.updateSupportStaffProfile = transition({
    supportRole: Joi.string().valid(...SUPPORT_ROLES),
    isActive: Joi.boolean(),
    skills: Joi.array().items(Joi.string().valid(...SUPPORT_SKILLS)).unique().max(SUPPORT_SKILLS.length)
}, updateSupport);
exports.setSupportAvailability = transition({ manualStatus: Joi.string().valid(...SUPPORT_AVAILABILITY) }, updateSupport);
exports.setSupportCapacity = transition({
    maximumActiveTickets: Joi.number().integer().min(1).max(50),
    autoAssignmentEnabled: Joi.boolean()
}, updateSupport);
