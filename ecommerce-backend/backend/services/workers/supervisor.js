'use strict';

// One timer and one in-flight operation per lane. An overdue operation
// triggers an unhealthy probe, never a second overlapping invocation.
function createSupervisor({ tasks, warn = () => {}, clock = Date.now }) {
    let stopping = false;
    const lanes = new Map();
    const running = new Set();
    const schedule = (lane, delay) => {
        if (stopping) return;
        lane.nextAt = clock() + delay;
        lane.timer = setTimeout(() => {
            const promise = tick(lane);
            running.add(promise);
            promise.finally(() => running.delete(promise));
        }, delay);
    };
    const tick = async lane => {
        if (stopping) return;
        lane.started = clock();
        let delay = lane.every;
        try {
            const more = await lane.run();
            lane.completed = clock();
            lane.failures = 0;
            if (more === true && lane.drain) delay = 5;
        } catch {
            lane.failures++;
            warn(lane.name, lane.failures);
            delay = Math.min(30000, lane.every * Math.min(4, lane.failures));
        } finally {
            lane.started = null;
            schedule(lane, delay);
        }
    };
    const start = () => {
        if (lanes.size || stopping) throw new Error('Supervisor already started.');
        for (const [name, task] of Object.entries(tasks)) {
            const lane = { name, failures: 0, started: null, ...task };
            lanes.set(name, lane);
            schedule(lane, 0);
        }
    };
    const snapshot = () => {
        const overdue = [], failing = [];
        for (const lane of lanes.values()) {
            if (lane.failures >= 3) failing.push(lane.name);
            if (lane.started !== null ? clock() - lane.started > (lane.timeout || 60000)
                : clock() - lane.nextAt > 15000) overdue.push(lane.name);
        }
        return { ready: Boolean(!stopping && lanes.size && !overdue.length && !failing.length),
            overdue, failing, running: running.size };
    };
    const stop = async (timeoutMs = 15000) => {
        stopping = true;
        for (const lane of lanes.values()) clearTimeout(lane.timer);
        let timer;
        try {
            return await Promise.race([
                Promise.allSettled([...running]).then(() => true),
                new Promise(resolve => { timer = setTimeout(() => resolve(false), timeoutMs); })
            ]);
        } finally { clearTimeout(timer); }
    };
    return { start, stop, snapshot };
}
module.exports = { createSupervisor };
