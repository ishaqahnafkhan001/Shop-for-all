'use strict';

const mongoose = require('mongoose');
const Budget = require('../../models/AiSpendBudget');

const scopes = shopId => ['platform', 'tenant:' + shopId];
const unavailable = () => Object.assign(new Error('AI budget unavailable'), { code: 'AI_BUDGET_UNAVAILABLE' });
const transaction = work => mongoose.connection.transaction(work, {
    readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' }, readPreference: 'primary'
});

// All ledger decisions and both counter writes share a transaction. An
// ambiguous admission never authorizes dispatch. The money ceiling is burned
// on admission, even if no response, usage report or merchant credit follows.
async function admitSpend({ shopId, policy, attempt, claim }) {
    const micros = policy?.[attempt.phase + 'Micros'];
    if (!shopId || !policy?.approved || attempt.model !== policy.model ||
        !Number.isSafeInteger(micros) || micros < 1) throw unavailable();
    const keys = scopes(shopId);
    for (const key of keys) {
        try {
            await Budget.updateOne({ _id: key }, { $setOnInsert: {
                exposureMicros: 0, active: [], unknown: 0, attempts: 0
            } }, { upsert: true, timestamps: false, writeConcern: { w: 'majority' } });
        } catch (error) {
            if (error.code !== 11000) throw error;
        }
    }
    attempt.reservedMicros = micros;
    return transaction(async session => {
        for (const key of keys) {
            const field = key === 'platform' ? 'platform' : 'tenant';
            const available = policy[field + 'Micros'] - micros;
            const max = policy[field + 'Concurrency'];
            const result = await Budget.updateOne({
                _id: key, exposureMicros: { $gte: 0, $lte: available },
                active: { $type: 'array', $ne: attempt.attemptId },
                ['active.' + (max - 1)]: { $exists: false }
            }, {
                $inc: { exposureMicros: micros, attempts: 1 }, $push: { active: attempt.attemptId }
            }, { session });
            if (!result.modifiedCount) throw unavailable();
        }
        return claim(session);
    });
}

async function settleSpend({ shopId, attempt, record }) {
    return transaction(async session => {
        if (!(await record(session))) return;
        for (const key of scopes(shopId)) {
            const result = await Budget.updateOne({ _id: key, active: attempt.attemptId },
                attempt.outcome === 'unknown'
                    ? { $inc: { unknown: 1 } }
                    : { $pull: { active: attempt.attemptId } }, { session });
            if (!result.modifiedCount) throw unavailable();
        }
    });
}
module.exports = { admitSpend, settleSpend };
