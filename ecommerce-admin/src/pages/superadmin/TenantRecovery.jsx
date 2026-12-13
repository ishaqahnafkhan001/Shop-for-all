import { useRef, useState } from 'react';
import API from '../../api/api';
import { hasPlatformPermission } from '../../utils/platformAccess';

const areas = [
    ['orders', 'Open orders'], ['checkout', 'Pending checkout'], ['stock', 'Stock balances'],
    ['history', 'Inventory history'], ['adjustments', 'Adjustments'], ['shipment', 'Shipments', 'platform.shipping.view'],
    ['returns', 'Return obligations', '*'], ['finance', 'Finance disputes', '*'],
    ['proposals', 'COD proposals (finance grant required)', '*'],
    ['payments', 'Pending billing reviews', '*'], ['campaigns', 'Campaign delivery reviews', '*'],
    ['plan', 'Failed plan changes'], ['spending', 'AI spending', '*'],
    ['evidence', 'Private evidence', 'compliance.documents.view'], ['jobs', 'Worker jobs', 'workers.jobs.view']
];
const referencesOnly = new Set(['proposals', 'payments', 'campaigns']);
const field = 'rounded-lg border border-slate-300 px-3 py-2 text-sm';
const button = field + ' font-semibold text-indigo-700 hover:bg-indigo-50 disabled:opacity-50';

export default function TenantRecovery({ user }) {
    const [shopId, setShopId] = useState('');
    const [lane, setLane] = useState('orders');
    const [page, setPage] = useState(null);
    const [reason, setReason] = useState('');
    const [notice, setNotice] = useState('');
    const lock = useRef(false);
    const [busy, setBusy] = useState(false);
    if (!hasPlatformPermission(user, 'platform.shops.read')) return null;
    const readOnly = referencesOnly.has(lane);
    const mayHold = !readOnly && hasPlatformPermission(user, 'platform.shops.suspend') &&
        hasPlatformPermission(user, 'platform.shops.restore');
    const route = '/super-admin/recovery/' + shopId;
    const reset = () => {
        setReason('');
        setNotice('');
        setPage(null);
    };

    const inspect = async after => {
        if (lock.current) return;
        lock.current = true;
        setBusy(true);
        reset();
        try {
            const { data } = await API.get(route, { params: { lane, after } });
            if (!data?.success || data.data?.shopId !== shopId || data.data.lane !== lane ||
                !Number.isSafeInteger(data.data.revision) || !Array.isArray(data.data.items)) throw new Error('Unexpected page');
            setPage(data.data);
        } catch (error) {
            setNotice(error.response?.data?.error || 'Review unavailable. Verify access and refresh.');
        } finally {
            setBusy(false);
            lock.current = false;
        }
    };

    const changeHold = async event => {
        event.preventDefault();
        if (lock.current || !page || page.shopId !== shopId || !mayHold) return;
        const hold = !page.held;
        const action = hold ? 'Pause new orders' : 'Release order hold';
        if (!window.confirm(action + ' for ' + page.name + '? Existing obligations remain open.')) return;
        lock.current = true;
        setBusy(true);
        reset();
        try {
            const { data } = await API.patch(route + '/order-hold', { hold, expectedVersion: page.revision, reason });
            if (!data?.success || data.outcome !== 'completed' || data.data?.shopId !== shopId ||
                data.data.revision !== page.revision + 1 || data.data.held !== hold) throw new Error('Unexpected response');
            setNotice(hold ? 'New orders paused. Continue reviewing obligations.' :
                'Closure hold released. Other restrictions may still apply.');
        } catch (error) {
            setNotice(error.response?.data?.error || 'Hold change unconfirmed. Review the shop again.');
        } finally {
            setBusy(false);
            lock.current = false;
        }
    };

    return <section className="space-y-4 rounded-xl border bg-white p-5 text-sm text-slate-700">
        <div>
            <h2 className="text-lg font-bold text-slate-950">Shop recovery</h2>
            <p>Inspect references for one shop at a time. A page with no matches does not clear the shop for closure.</p>
        </div>
        <form className="flex flex-wrap gap-2" onSubmit={event => { event.preventDefault(); inspect(); }}>
            <input required pattern="[0-9a-f]{24}" value={shopId} onChange={event => {
                reset();
                setShopId(event.target.value.trim().toLowerCase());
            }} aria-label="Shop ID" placeholder="Full shop ID" className={field} disabled={busy} />
            <select className={field} disabled={busy} aria-label="Review area" value={lane} onChange={event => {
                reset();
                setLane(event.target.value);
            }}>
                {areas.filter(([, , permission]) => !permission || hasPlatformPermission(user, permission))
                    .map(([key, title]) => <option key={key} value={key}>{title}</option>)}
            </select>
            <button className={button} disabled={busy}>{busy ? 'Checking…' : 'Review shop'}</button>
        </form>
        {notice && <p className="rounded bg-amber-50 p-3" role="status">{notice}</p>}
        {page && page.lane === lane && (!readOnly || hasPlatformPermission(user, '*')) && <>
            <p className="font-bold">{page.name} · {page.held ? 'New orders paused' : 'No closure hold'} · Revision {page.revision}</p>
            {readOnly && <p>References only. Check each outcome in its original workflow. Do not retry or settle from this list.</p>}
            {lane === 'proposals' && <p>Orders appear when approval is missing or the records disagree. Verify authority, evidence and settlement in the finance ledger even if this page is empty.</p>}
            {lane === 'campaigns' && <p>All cancelled campaigns appear here because delivery counts can be out of date.</p>}
            <p>Checked {page.scanned} records on this page · {page.items.length} to review</p>
            <ul className="divide-y">{page.items.map(({ ref, reason }, index) => (
                <li key={index} className="flex flex-wrap justify-between gap-1 py-2">
                    <code className="break-all">{ref}</code><span>{reason}</span>
                </li>
            ))}</ul>
            {page.next && <button className={button} onClick={() => inspect(page.next)} disabled={busy}>Next records</button>}
            {mayHold && <form onSubmit={changeHold} className="space-y-2 border-t pt-3">
                <p>Only new sales are affected. Existing orders, refunds, staff access, domains and subscriptions remain in place.</p>
                <div className="flex flex-wrap gap-2">
                    <input className={field} value={reason} required minLength={3} maxLength={500} disabled={busy}
                        onChange={event => setReason(event.target.value)} placeholder="Reason for hold change" aria-label="Reason for hold change" />
                    <button className={button} disabled={busy}>{page.held ? 'Release order hold' : 'Pause new orders'}</button>
                </div>
            </form>}
        </>}
    </section>;
}
