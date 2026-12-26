const buildStatusUpdate = (status) => {
    const update = { status };
    if (status === 'Shipped') update['shipping.shippedAt'] = new Date();
    if (status === 'Delivered') update['shipping.deliveredAt'] = new Date();
    return update;
};

const isStockRestorationStatus = (status) => ['Cancelled', 'Returned'].includes(status);

const shouldBlockStatusUpdateForStockRestoration = (status) => isStockRestorationStatus(status);

const stages = new Set(['Pending', 'Confirmed', 'Processing', 'Shipped', 'Delivered']);
const statusEvent = (from, to, createdAt) => ({
    type: 'order.status_updated', actorType: 'vendor', message: `${from} → ${to}`, createdAt
});

// Part of the same conditional database write as the state transition.
const appendStatus = (from, to) => from === to ? undefined : ({
    $concatArrays: [{ $ifNull: ['$timeline', []] }, [statusEvent(from, to, '$$NOW')]]
});

// Historical activity is a read-only fallback. New orders have their own
// timestamped events, which precede their post-commit audit records.
function mergeStatusHistory(timeline = [], activity = []) {
    const events = [...timeline];
    const firstRecorded = Math.min(...events.filter(e => e.type === 'order.status_updated')
        .map(e => new Date(e.createdAt).getTime()));
    const seen = new Set();
    for (const {before, after, createdAt} of activity) {
        const from = before?.status;
        const to = after?.status;
        if (from === to || !stages.has(from) || !stages.has(to) ||
            !(createdAt instanceof Date && createdAt.getTime() < firstRecorded)) continue;
        const key = `${createdAt.getTime()}|${from}|${to}`;
        if (seen.has(key)) continue;
        seen.add(key);
        events.push(statusEvent(from, to, createdAt));
    }
    return events.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
}

module.exports = {
    statusEvent, appendStatus, mergeStatusHistory,
    buildStatusUpdate,
    isStockRestorationStatus,
    shouldBlockStatusUpdateForStockRestoration
};
