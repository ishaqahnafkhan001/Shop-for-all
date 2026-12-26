import { useEffect, useRef, useState } from 'react';
import { toast } from 'react-hot-toast';
import { X } from 'lucide-react';
import API from '../../../api/api';

const amount = paisa => Number.isSafeInteger(paisa)
    ? '৳' + (paisa / 100).toLocaleString('en-BD', { maximumFractionDigits: 2 })
    : 'Under review';

export default function CustomerRecord({ customer, canEdit, onClose, onSaved }) {
    const dialog = useRef(null);
    const [label, setLabel] = useState(customer.customerLabel || '');
    const [page, setPage] = useState(1);
    const [history, setHistory] = useState(null);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');

    useEffect(() => {
        const node = dialog.current;
        node.showModal();
        return () => node.close();
    }, []);

    useEffect(() => {
        const controller = new AbortController();
        API.get(`/admin/customers/${customer._id}/purchases`, { params: { page }, signal: controller.signal })
            .then(({ data }) => {
                if (!controller.signal.aborted) setHistory(data.data);
            })
            .catch(() => {
                if (!controller.signal.aborted) setError('Could not load purchase history. Reopen to retry.');
            });
        return () => controller.abort();
    }, [customer._id, page]);

    async function save(event) {
        event.preventDefault();
        if (saving) return;
        setSaving(true);
        try {
            await API.patch(`/admin/customers/${customer._id}/label`, {
                label: label.trim(), expectedRevision: customer.customerLabelRevision ?? 0
            });
            toast.success('Customer label saved.');
            onSaved();
        } catch (err) {
            toast.error(err.response?.data?.error || 'Review the customer record before trying again.');
        } finally {
            setSaving(false);
        }
    }

    const busy = history?.page !== page;
    return <dialog ref={dialog} aria-labelledby="record-heading" onCancel={event => {
        event.preventDefault();
        if (!saving) onClose();
    }} className="m-auto max-h-[90dvh] w-[min(94vw,38rem)] rounded-2xl bg-white p-5 text-slate-900 shadow-xl backdrop:bg-slate-950/50 sm:p-7">
        <header className="flex items-start justify-between gap-3">
            <div>
                <p className="text-xs font-bold uppercase tracking-wider text-indigo-700">Customer record</p>
                <h2 className="mt-1 break-words text-xl font-bold" id="record-heading">{customer.fullName}</h2>
            </div>
            <button type="button" disabled={saving} aria-label="Close customer record" onClick={onClose} className="rounded-lg p-2 hover:bg-slate-100"><X size={18} /></button>
        </header>
        {canEdit && <form onSubmit={save} className="my-5">
            <label className="text-sm font-semibold" htmlFor="shop-label">Shop-only label</label>
            <div className="mt-1 flex gap-2">
                <input id="shop-label" value={label} onChange={event => setLabel(event.target.value)}
                    disabled={saving} maxLength={80} placeholder="e.g. Wholesale buyer"
                    className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                <button disabled={saving || label.trim() === (customer.customerLabel || '')} className="rounded-lg bg-indigo-600 px-3 text-sm font-semibold text-white disabled:opacity-50">Save label</button>
            </div>
            <p className="mt-1 text-xs text-slate-500">Visible to your team. The buyer’s identity and contact details stay unchanged.</p>
        </form>}
        <h3 className="mt-5 font-bold">Purchase history</h3>
        {error ? <p role="alert">{error}</p> : busy ? <p role="status">Loading orders…</p> : <>
            <div className="mt-2 grid grid-cols-2 gap-4 rounded-xl bg-slate-50 p-4 text-sm">
                <p>Orders <strong className="block text-lg">{history.total}</strong></p>
                <p>Net verified spend <strong className="block text-lg">{amount(history.paidPaisa)}</strong></p>
            </div>
            <p className="mt-2 text-xs text-slate-600">This page shows verified collections less completed refunds. Delivery alone does not count as payment.</p>
            <ul className="mt-3 divide-y divide-slate-100">
                {history.orders.map(order => <li key={order.id} className="flex flex-wrap justify-between gap-2 py-3 text-sm">
                    <div><strong>#{order.id.slice(-6).toUpperCase()}</strong> · {new Date(order.createdAt).toLocaleDateString('en-GB', { timeZone: 'Asia/Dhaka' })}
                        <p className="text-slate-600">{order.status} · Payment record {order.paymentStatus}</p></div>
                    <strong>{amount(order.totalPaisa)}</strong>
                </li>)}
            </ul>
            {!history.total && <p className="text-sm text-slate-500">No linked purchases yet.</p>}
            {history.pages > 1 && <div className="flex justify-between text-sm">
                <button disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</button>
                <span>{page} / {history.pages}</span>
                <button disabled={page >= history.pages} onClick={() => setPage(page + 1)}>Next</button>
            </div>}
        </>}
    </dialog>;
}
