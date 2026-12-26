import test from 'node:test';
import assert from 'node:assert/strict';
import { shipmentControls } from '../src/utils/shipmentControls.js';

test('only confirmed non-submission permits a new parcel and only pre-handoff orders permit cancellation', () => {
    for (const shipmentState of ['not_dispatched', 'queued', 'claimed', 'submitting', 'accepted', 'in_transit',
        'delivered', 'confirmed_failed', 'cancelled', 'unknown', 'reconciliation_required', 'unexpected']) {
        const controls = shipmentControls({ status: 'Confirmed', shipmentState });
        assert.equal(controls.hasShipment, !['not_dispatched', 'confirmed_failed'].includes(shipmentState));
        assert.equal(controls.canCancel, ['not_dispatched', 'queued', 'claimed', 'confirmed_failed'].includes(shipmentState));
        assert.equal(controls.accepted, ['accepted', 'in_transit'].includes(shipmentState));
        assert.equal(shipmentControls({ status: 'Shipped', shipmentState }).canCancel, false);
    }
});

test('legacy failed, queued and tracking evidence fail closed and the new outcome takes precedence', () => {
    for (const order of [{ pathaoSyncStatus: 'failed' }, { courierShipment: { status: 'queued' } },
        { isPathaoSynced: true }, { shipping: { trackingId: 'synthetic' } }]) {
        const controls = shipmentControls({ ...order, status: 'Confirmed' });
        assert.equal(controls.review, true);
        assert.equal(controls.canCancel, false);
        assert.equal(controls.statusLocked, true);
    }
    const controls = shipmentControls({ shipmentState: 'unknown', courierShipment: { status: 'failed' } });
    assert.equal(controls.label, 'Outcome unknown');
    assert.equal(controls.review, true);
});
