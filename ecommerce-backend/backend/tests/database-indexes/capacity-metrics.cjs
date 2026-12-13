'use strict';

const assert = require('node:assert/strict');
const os = require('node:os');
const { monitorEventLoopDelay } = require('node:perf_hooks');
const { setTimeout: delay } = require('node:timers/promises');
const round = n => Math.round(n * 100) / 100;
const mib = bytes => round(bytes / 1048576);
const dist = values => {
    if (!values.length) return null;
    assert.ok(values.every(Number.isFinite));
    const sorted = values.slice().sort((a,b) => a - b);
    const rank = q => round(sorted[Math.ceil(q * sorted.length) - 1]);
    return { n: values.length, p50: rank(.5), p95: rank(.95), p99: rank(.99), max: rank(1) };
};

const host = () => os.cpus().reduce(({idle, total}, {times}) => ({
    idle: idle + times.idle, total: total + Object.values(times).reduce((a,b) => a+b, 0)
}), { idle: 0, total: 0 });

async function database(db) {
    const status = await db.admin().command({ serverStatus: 1 });
    const cache = status.wiredTiger.cache;
    return {
        residentMiB: status.mem.resident,
        wtCacheMiB: mib(cache['bytes currently in the cache']),
        wtMaxMiB: mib(cache['maximum bytes configured']),
        pagesRead: cache['pages read into cache'], pagesWritten: cache['pages written from cache']
    };
}

function meter(client) {
    let stats, phase, phaseStarted, phaseCpu, inUse = 0, queued = 0, peakHeap, peakRss, timer, wall, cpu, prev, loop, free;
    function enterPhase(key) {
        if (phaseStarted !== undefined) {
            const record = stats.phases[phase];
            const elapsed = process.cpuUsage(phaseCpu);
            record.wallMs += performance.now() - phaseStarted;
            record.cpuMs += (elapsed.user + elapsed.system) / 1000;
        }
        phase = key;
        phaseStarted = key ? performance.now() : undefined;
        if (key) phaseCpu = process.cpuUsage();
    }
    const operations = new Map(), sessions = new Set(), tx = new Set();
    const sample = () => {
        const memory = process.memoryUsage();
        peakHeap = Math.max(memory.heapUsed, peakHeap);
        peakRss = Math.max(memory.rss, peakRss);
        free = Math.min(free, os.freemem());
    };
    client.on('connectionCheckOutStarted', () => {
        queued++;
        if (stats) {
            stats.maxWaiting = Math.max(stats.maxWaiting, queued);
            const sample = stats.phases[phase];
            sample.maxWaiting = Math.max(sample.maxWaiting, queued);
        }
    });
    client.on('connectionCheckedOut', event => {
        queued--; inUse++;
        if (stats) {
            stats.maxInUse = Math.max(stats.maxInUse, inUse);
            const sample = stats.phases[phase];
            sample.maxInUse = Math.max(sample.maxInUse, inUse);
            sample.maxWaitMs = Math.max(sample.maxWaitMs, event.durationMS);
            stats.poolWait.push(event.durationMS);
        }
    });
    client.on('connectionCheckedIn', () => { inUse--; });
    client.on('connectionCheckOutFailed', () => {
        queued--;
        if (stats) stats.checkoutFailures++;
    });
    client.on('commandStarted', e => {
        if (!stats) return;
        const { command, commandName } = e;
        stats.commands[phase]++;
        const targetName = command[commandName];
        const group = typeof targetName === 'string' ? commandName + '/' + targetName : commandName;
        const groups = stats.phases[phase].commandCounts;
        groups[group] = (groups[group] || 0) + 1;
        if (command.autocommit !== false) return;
        const session = command.lsid.id.toString('hex');
        if (sessions.has(session)) stats.overlap++;
        sessions.add(session);
        if (command.startTransaction) {
            tx.add(session);
            stats.maxTransactions[phase] = Math.max(stats.maxTransactions[phase], tx.size);
        }
        const target = command[commandName];
        if (['update', 'findAndModify'].includes(commandName)) {
            if (target === 'vendorplans') stats.planWrites++;
            if (target === 'plancheckoutfences') stats.guardWrites++;
        }
        operations.set(e.requestId, { session, phase, commandName, target });
    });
    function finish(e) {
        const op = operations.get(e.requestId);
        if (!op) return;
        operations.delete(e.requestId);
        sessions.delete(op.session);
        if (e.failure?.code === 112 || e.reply?.writeErrors?.some(err => err.code === 112)) {
            const target = typeof op.target === 'string' ? op.target : op.commandName;
            stats.conflicts[target] = (stats.conflicts[target] || 0) + 1;
        }
        if (['commitTransaction', 'abortTransaction'].includes(op.commandName)) {
            tx.delete(op.session);
            if (op.commandName === 'abortTransaction') stats.aborts[op.phase]++;
            else if (e.failure) stats.commitFailures++;
            else stats.commits.push(e.duration);
        }
    }
    client.on('commandSucceeded', finish);
    client.on('commandFailed', finish);
    return {
        setPhase: enterPhase,
        start() {
            assert.ok(!stats && !operations.size && !tx.size && !sessions.size);
            const bucket = () => ({ maxWaiting: 0, maxInUse: 0, maxWaitMs: 0, cpuMs: 0, wallMs: 0, commandCounts: {} });
            const phases = () => ({ proof: 0, quote: 0, submit: 0, adjacent: 0 });
            stats = {
                phases: { proof: bucket(), quote: bucket(), submit: bucket(), adjacent: bucket() },
                commands: phases(), aborts: phases(), maxTransactions: phases(), conflicts: {},
                planWrites: 0, guardWrites: 0, commitFailures: 0, commits: [], overlap: 0,
                poolWait: [], maxInUse: 0, maxWaiting: 0, checkoutFailures: 0
            };
            enterPhase('proof');
            loop = monitorEventLoopDelay({ resolution: 10 });
            loop.enable();
            peakHeap = peakRss = 0;
            free = Infinity;
            sample();
            prev = host();
            wall = performance.now();
            cpu = process.cpuUsage();
            timer = setInterval(sample, 25);
            timer.unref();
        },
        async stop() {
            for (let i = 0; i < 100 && (queued || inUse); i++) await delay(10);
            const elapsedMs = performance.now() - wall;
            const used = process.cpuUsage(cpu), current = host();
            clearInterval(timer);
            sample();
            loop.disable();
            assert.ok(!inUse && !queued && !operations.size && !sessions.size && !tx.size);
            enterPhase(null);
            for (const [key, value] of Object.entries(stats.phases)) {
                value.cpuMs = round(value.cpuMs);
                value.wallMs = round(value.wallMs);
                assert.equal(Object.values(value.commandCounts).reduce((a,b) => a + b, 0), stats.commands[key]);
            }
            const { poolWait, commits, ...observed } = stats;
            stats = undefined;
            assert.equal(observed.overlap, 0);
            assert.equal(observed.checkoutFailures, 0);
            assert.equal(observed.commitFailures, 0);
            return {
                ...observed, elapsedMs: round(elapsedMs), minFreeMiB: mib(free),
                apiCpuCores: round((used.user + used.system) / (1000 * elapsedMs)),
                hostBusyPct: round(100 * (1 - (current.idle - prev.idle) / (current.total - prev.total))),
                rssPeakMiB: mib(peakRss), heapPeakMiB: mib(peakHeap),
                eventLoopMs: { count: loop.count, p95: round(loop.percentile(95) / 1e6),
                    p99: round(loop.percentile(99) / 1e6), max: round(loop.max / 1e6) },
                poolWaitMs: dist(poolWait), commitWireMs: dist(commits)
            };
        }
    };
}

module.exports = { round, mib, dist, database, meter };
