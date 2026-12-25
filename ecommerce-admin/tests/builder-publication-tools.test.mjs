import assert from 'node:assert/strict';
import test from 'node:test';
import { localMinute, scheduleTime } from '../src/pages/dashboard/StoreBuilder/schedule/dateTime.js';
import { comparisonPages, linkScroll } from '../src/pages/dashboard/StoreBuilder/comparison/compareStorefront.js';

test('local scheduling round trips across midnight and rejects rolled over dates and past or distant minutes', () => {
    const now = new Date(2027, 0, 1, 23, 59, 15).getTime();
    const requested = new Date(2027, 0, 2, 0, 7);
    assert.equal(localMinute(requested), '2027-01-02T00:07');
    assert.deepEqual(scheduleTime(localMinute(requested), now), { publishAt: requested.toISOString() });
    for (const invalid of ['', 'not-a-date', '2027-02-29T11:02', '2027-01-01T23:59', '2029-08-08T13:00']) {
        assert.ok(scheduleTime(invalid, now).error);
    }
});

test('comparison follows stable page IDs through renames, additions and removals', () => {
    const old = [{ id: '1', title: 'Story' }, { id: '2', title: 'Outlet' }];
    const draft = [{ id: '1', title: 'Our story' }, { id: '3', title: 'Contact' }];
    const result = comparisonPages({ customPages: old }, { customPages: draft }, [{ id: 'home', label: 'Home' }]);
    assert.deepEqual(result.map(item => item.label), ['Home', 'Our story', 'Outlet (removed)', 'Contact (new)']);
    assert.equal(result[1].published, old[0]);
    assert.equal(result[1].draft, draft[0]);
    assert.equal(result[2].draft, undefined);
    assert.equal(result[3].published, undefined);
});

test('scroll linking accounts for different heights, handles empty documents, unlinks and cleans up', () => {
    function doc(height) {
        const target = new EventTarget();
        target.documentElement = { clientHeight: 800, scrollHeight: height };
        target.defaultView = { scrollY: 0, scrollTo({ top }) {
            this.scrollY = top;
            target.dispatchEvent(new Event('scroll'));
        } };
        return target;
    }
    const group = linkScroll();
    const a = doc(1800), b = doc(3800), c = doc(600);
    group.attach(a);
    const detach = group.attach(b);
    group.attach(c);
    a.defaultView.scrollTo({ top: 250 });
    assert.equal(b.defaultView.scrollY, 750);
    assert.equal(c.defaultView.scrollY, 0);
    group.setEnabled(false);
    b.defaultView.scrollTo({ top: 1500 });
    assert.equal(a.defaultView.scrollY, 250);
    group.setEnabled(true);
    assert.equal(a.defaultView.scrollY, 500);
    detach();
    a.defaultView.scrollTo({ top: 50 });
    assert.equal(b.defaultView.scrollY, 1500);
});
