import { useCallback, useEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import API from '../../api/api';
import { useAuth } from '../../context/AuthContext';
import Modal from '../../components/ui/Modal';
import { useAbortableRequest, isAbortError } from '../../hooks/useAbortableRequest';

const inbox = '/admin/privacy/data-requests';
const actions = { processing: 'Review', prepare: 'Prepare profile', completed: 'Record delivery', rejected: 'Decline' };
const button = 'rounded-lg border bg-white px-3 py-2 text-sm font-semibold text-indigo-700 hover:bg-indigo-50 disabled:opacity-50';
const initial = { type: 'all', status: 'all', page: 1 };

function downloadProfile(data) {
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'profile-' + data.requestId + '.json';
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function PrivacyRequests() {
    const { user } = useAuth();
    const owner = user?.role === 'VendorAdmin';
    const [query, setQuery] = useState(initial);
    const [result, setResult] = useState(null);
    const [pending, setPending] = useState(null);
    const [busy, setBusy] = useState(false);
    const lock = useRef(false);
    const run = useAbortableRequest();
    const load = useCallback(async () => {
        setResult(null);
        try {
            await run(async ({ signal, isLatest }) => {
                const { data } = await API.get(inbox, { params: { ...query, limit: 20 }, signal });
                if (!isLatest()) return;
                if (!data?.success || !Array.isArray(data.data) || data.pagination?.page !== query.page) {
                    throw new Error('Unexpected page.');
                }
                setResult(data);
            });
        } catch (error) {
            if (!isAbortError(error)) setResult({ error: true });
        }
    }, [query, run]);
    useEffect(() => {
        const timer = window.setTimeout(load, 0);
        return () => window.clearTimeout(timer);
    }, [load]);

    const review = async event => {
        event.preventDefault();
        if (lock.current) return;
        lock.current = true;
        setBusy(true);
        const { row, action } = pending;
        const url = inbox + '/' + row._id;
        const fields = { ...Object.fromEntries(new FormData(event.currentTarget)), expectedVersion: row.__v };
        try {
            const prepare = action === 'prepare';
            const { data } = prepare ? await API.post(url + '/export', fields) :
                await API.patch(url, { ...fields, status: action });
            const value = data?.data;
            if (data?.success !== true || value?.version !== row.__v + 1 ||
                (prepare ? value.requestId !== row._id || value.scope !== 'shop_profile' || !value.profile :
                    value._id !== row._id || value.status !== action)) throw new Error('Unexpected response.');
            if (prepare) downloadProfile(value);
            toast.success(prepare ? 'Profile prepared. Verify delivery separately.' : 'Review recorded');
        } catch (error) {
            toast.error(error.response?.data?.error || 'Review unconfirmed. Check the refreshed request.');
        } finally {
            setPending(null);
            await load();
            setBusy(false);
            lock.current = false;
        }
    };
    const page = result?.pagination;
    return (
        <div className="mx-auto max-w-6xl space-y-5 p-6">
            <header>
                <p className="text-xs font-bold uppercase tracking-widest text-indigo-600">Privacy</p>
                <h1 className="my-1 text-2xl font-bold">Data Requests</h1>
                <p className="text-sm text-slate-600">Review requests for this shop. Deletion requests stay on hold during retention review.
                    No customer accounts or financial records are erased here.</p>
            </header>
            <div className="flex flex-wrap gap-2">
                {Object.entries({ status: ['all', 'requested', 'processing', 'completed', 'rejected'],
                    type: ['all', 'export', 'delete'] }).map(([key, options]) => (
                    <select aria-label={'Filter by ' + key} key={key} className={button} value={query[key]} disabled={busy}
                        onChange={event => setQuery({ ...query, [key]: event.target.value, page: 1 })}>
                        {options.map(value => <option key={value} value={value}>{value === 'all' ? 'Any ' + key : value}</option>)}
                    </select>
                ))}
                <button className={button} disabled={busy} onClick={load}>Refresh requests</button>
            </div>
            {!result && <p role="status">Loading requests…</p>}
            {result?.error && <p role="alert">Could not load requests. Check your access and refresh.</p>}
            {page && <nav aria-label="Privacy inbox" className="flex flex-wrap items-center gap-3 text-sm">
                <span>Page {page.page} of {page.pages} · {page.total} requests · {page.remaining} remaining</span>
                <button className={button} disabled={busy || page.page <= 1}
                    onClick={() => setQuery({ ...query, page: page.page - 1 })}>Previous</button>
                <button className={button} disabled={busy || !page.remaining}
                    onClick={() => setQuery({ ...query, page: page.page + 1 })}>Next</button>
            </nav>}
            {page && !result.data.length && <p>No requests on this page.</p>}
            <div className="divide-y rounded-xl border bg-white">
                {result?.data?.map(row => (
                    <article key={row._id} className="flex flex-wrap items-center justify-between gap-4 p-4 text-sm">
                        <div>
                            <h2 className="font-bold capitalize">{row.type} · {row.status}</h2>
                            <p>{row.customer_id?.fullName || 'Verify requester'} {row.customer_id?.email}</p>
                            <p className="text-slate-600">{new Date(row.requestedAt).toLocaleString()} · {row.handledBy?.fullName || 'Unassigned'}
                                {row.disposition && ' · ' + row.disposition.replaceAll('_', ' ')}</p>
                        </div>
                        <div className="flex flex-wrap gap-2">
                            {(row.status === 'requested' ? ['processing'] : row.status === 'processing' && owner ? [
                                ...(row.type === 'export' ? ['prepare'] : []),
                                ...(row.disposition === 'profile_prepared' ? ['completed'] : []), 'rejected'
                            ] : []).map(action => <button className={button} key={action} disabled={busy}
                                onClick={() => setPending({ row, action })}>{actions[action]}</button>)}
                        </div>
                    </article>
                ))}
            </div>
            <Modal isOpen={!!pending} onClose={() => !busy && setPending(null)} title={actions[pending?.action]}>
                {pending && <form className="space-y-4 text-sm" onSubmit={review}>
                    <p>{pending.row.type} request · {pending.row.customer_id?.email || 'Verify requester'}</p>
                    {pending.action !== 'processing' && <p>The shop owner must have signed in within 15 minutes. Verify identity before sharing any information.</p>}
                    {pending.action === 'prepare' && <p>This downloads the shop profile only. Keep it private. Review other records and delivery obligations separately.</p>}
                    <label className="block">Review reason
                        <textarea required name="reason" minLength={3} maxLength={500} className="mt-1 block w-full rounded border p-2" />
                    </label>
                    {pending.action === 'completed' && <label className="block">Verified delivery record ID
                        <input required name="deliveryReference" pattern="(?:[A-Za-z0-9_]|-){6,100}" className="mt-1 block w-full rounded border p-2" />
                    </label>}
                    <button className={button} disabled={busy}>{actions[pending.action]}</button>
                </form>}
            </Modal>
        </div>
    );
}
