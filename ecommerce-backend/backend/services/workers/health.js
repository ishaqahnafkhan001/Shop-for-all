'use strict';

const mongoose = require('mongoose');
const http = require('node:http');
const WorkerLease = require('../../models/WorkerLease');
const Job = require('../../models/Job');

const HEARTBEAT = 'scheduler:healthy';
const FRESH_MS = 30000;

async function databaseReady(connection = mongoose.connection) {
    if (connection.readyState !== 1 || !connection.db) return false;
    try {
        const result = await connection.db.command({ ping: 1, maxTimeMS: 1500 }, { signal: AbortSignal.timeout(1500), readPreference: 'primary' });
        return result.ok === 1;
    } catch { return false; }
}
async function workerReady() {
    if (!await databaseReady()) return false;
    try {
        return Boolean(await WorkerLease.exists({ key: HEARTBEAT, lockedUntil: { $gt: new Date() } })
            .setOptions({ maxTimeMS: 1500 }));
    } catch { return false; }
}
async function queueMetrics(now = new Date()) {
    const [due, stale, held, legacy] = await Promise.all([
        Job.findOne({ status: { $in: ['queued', 'failed'] }, runAt: { $lte: now } })
            .select('runAt').sort({ runAt: 1 }).setOptions({ maxTimeMS: 2500 }).lean(),
        Job.countDocuments({ status: 'running', lockedAt: { $lte: new Date(+now - 300000) } }).setOptions({ maxTimeMS: 2500 }),
        Job.countDocuments({ status: 'dead', handoffAt: { $type: 'date' } }).setOptions({ maxTimeMS: 2500 }),
        Job.countDocuments({ status: { $in: ['running', 'queued', 'failed'] },
            $or: [{ inputFingerprint: null }, { idempotencyKey: null }] }).setOptions({ maxTimeMS: 2500 })
    ]);
    return { oldestDueMs: due ? +now - due.runAt : 0, stale, held, legacy };
}
function heartbeat({ ownerId, snapshot, onMetrics = () => {} }) {
    let stopping = false, lastBeat = 0;
    const pulse = async () => {
        const state = snapshot();
        if (stopping || !state.ready) return;
        const now = new Date();
        await WorkerLease.updateOne({ key: HEARTBEAT }, { $set: { ownerId, lastCompletedAt: now,
            lockedUntil: new Date(+now + FRESH_MS), lastSummary: state } },
        { upsert: true, writeConcern: { w: 'majority' }, maxTimeMS: 2500 });
        lastBeat = +now;
        if (stopping) await revoke();
    };
    const revoke = async () => {
        stopping = true;
        await WorkerLease.updateOne({ key: HEARTBEAT, ownerId }, { $set: { lockedUntil: new Date(0) } },
            { maxTimeMS: 2500, writeConcern: { w: 'majority' } });
    };
    const ready = async () => !stopping && Date.now() - lastBeat < FRESH_MS && snapshot().ready && await databaseReady();
    return { pulse, revoke, ready, report: async () => onMetrics(await queueMetrics()) };
}

async function startProbe({ ready, port, host }) {
    const server = http.createServer(async (req, res) => {
        res.setHeader('Cache-Control', 'no-store');
        const path = req.url;
        if (req.method !== 'GET' || !['/live', '/ready'].includes(path)) {
            res.writeHead(404).end();
            return;
        }
        const ok = path === '/live' || await ready().catch(() => false);
        res.writeHead(ok ? 200 : 503, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: ok }));
    });
    await new Promise((resolve, reject) => server.once('error', reject).listen(port, host, resolve));
    return server;
}
module.exports = { databaseReady, workerReady, queueMetrics, heartbeat, startProbe };
