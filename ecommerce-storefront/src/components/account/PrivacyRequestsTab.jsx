'use client';

import { useEffect, useState } from 'react';
import API from '@/api/api';

const labels = { export: 'Copy of my data', delete: 'Deletion review' };

export default function PrivacyRequestsTab({ subdomain }) {
    const endpoint = `/storefront/${subdomain}/privacy/data-requests`;
    const [rows, setRows] = useState([]);
    const [type, setType] = useState('export');
    const [state, setState] = useState('loading');
    const [receipt, setReceipt] = useState('');
    const [revision, setRevision] = useState(0);

    useEffect(() => {
        const controller = new AbortController();
        API.get(endpoint, { signal: controller.signal }).then(({ data }) => {
            if (controller.signal.aborted) return;
            setRows(data.data);
            setState('ready');
        }).catch(() => {
            if (!controller.signal.aborted) setState('load-error');
        });
        return () => controller.abort();
    }, [endpoint, revision]);

    const busy = state === 'sending' || state === 'loading';
    const open = rows.some(row => row.type === type && ['requested', 'processing'].includes(row.status));
    const submit = async event => {
        event.preventDefault();
        if (state !== 'ready' || open) return;
        setState('sending');
        setReceipt('');
        try {
            const { data } = await API.post(endpoint, { type });
            setRows(current => [data.data, ...current].slice(0, 20));
            setReceipt(data.data._id);
            setState('ready');
        } catch {
            setState('send-error');
        }
    };

    return (
        <section className="space-y-5">
            <h2 className="text-xl font-bold">Privacy requests</h2>
            <p className="text-sm text-slate-600">Ask this store to review your data request. Submitting a request does not delete your account or send a copy of your information.</p>
            <form className="flex flex-wrap items-end gap-3" onSubmit={submit}>
                <label className="grid gap-1 text-sm font-semibold">Request type
                    <select className="rounded-xl border p-3" value={type} disabled={busy} onChange={event => setType(event.target.value)}>
                        {Object.entries(labels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                    </select>
                </label>
                <button type="submit" className="rounded-xl bg-slate-900 px-4 py-3 font-semibold text-white disabled:opacity-50"
                    disabled={state !== 'ready' || open}>{state === 'sending' ? 'Submitting…' : 'Submit request'}</button>
            </form>
            <div role="status" className="break-words text-sm">
                {state === 'loading' && 'Checking request status…'}
                {state === 'load-error' && 'Could not load your requests. Refresh to try again.'}
                {state === 'send-error' && 'Could not confirm submission. Refresh your request history before trying again.'}
                {state === 'ready' && (receipt ? `Request received. Reference ${receipt}` : open && 'You already have a request of this type in review.')}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="font-semibold">Latest 20 requests</h3>
                <button type="button" className="text-sm font-semibold underline" disabled={busy} onClick={() => {
                    setState('loading');
                    setReceipt('');
                    setRevision(value => value + 1);
                }}>Refresh status</button>
            </div>
            {state === 'ready' && !rows.length && <p className="text-sm">No requests yet.</p>}
            <ul className="divide-y">
                {rows.map(row => <li key={row._id} className="py-3 text-sm">
                    <div className="flex flex-wrap justify-between gap-2">
                        <strong>{labels[row.type]}</strong>
                        <span className="capitalize">{row.status}</span>
                    </div>
                    <p className="break-all text-slate-600">{new Date(row.requestedAt).toLocaleDateString()} · {row._id}</p>
                </li>)}
            </ul>
        </section>
    );
}
