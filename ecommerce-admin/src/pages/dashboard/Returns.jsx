import { useProductImagePreviews } from '../../hooks/useProductImagePreviews';
import { downloadPrivateEvidence } from '../../api/privateEvidence';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RefreshCcw, Search, Eye, Trash2, Image as ImageIcon, Video, X } from 'lucide-react';
import toast from 'react-hot-toast';
import API from '../../api/api';
import Table from '../../components/ui/Table';
import Modal from '../../components/ui/Modal';
import Button from '../../components/ui/Button';
import PaginationBar from '../../components/ui/PaginationBar.jsx';
import PageRefreshButton from '../../components/ui/PageRefreshButton.jsx';
import { AdminLoadingState } from '../../components/ui/AdminState.jsx';
import { isAbortError, useAbortableRequest } from '../../hooks/useAbortableRequest.js';
import useDebouncedValue from '../../hooks/useDebouncedValue.js';

const statusOptions = ['All', 'Requested', 'Approved', 'Rejected', 'Received', 'Refunded', 'Cancelled', 'Closed'];
const nextStatuses = {
    Requested: ['Approved', 'Rejected', 'Cancelled'],
    Approved: ['Received', 'Rejected', 'Cancelled'],
    Received: [],
    Refunded: ['Closed'],
    Rejected: ['Closed'],
    Cancelled: [],
    Closed: []
};

const formatMoney = (value) => `৳ ${Number(value || 0).toLocaleString('en-BD')}`;
const shortId = (value) => `#${String(value || '').slice(-6).toUpperCase()}`;

const Returns = () => {
    const [returns, setReturns] = useState([]);
    const [loading, setLoading] = useState(true);
    const [status, setStatus] = useState('All');
    const [orderId, setOrderId] = useState('');
    const [pagination, setPagination] = useState({ page: 1, pages: 1, total: 0 });
    const [selectedReturn, setSelectedReturn] = useState(null);
    const [createOpen, setCreateOpen] = useState(false);
    const [saving, setSaving] = useState(false);
    const [form, setForm] = useState({ orderId: '', reason: '', customerNote: '' });
    const [proofImages, setProofImages] = useState([]);
    const proofPreviews = useProductImagePreviews(proofImages);
    const [proofVideo, setProofVideo] = useState(null);
    const [receiptDraft, setReceiptDraft] = useState({});
    const debouncedOrderId = useDebouncedValue(orderId, 300);
    const runAbortable = useAbortableRequest();
    const fetchIdRef = useRef(0);
    const detailId = useRef(0);
    const lock = useRef(false);
    const operation = useRef(null);
    const [warning, setWarning] = useState('');
    const [available, setAvailable] = useState(null);
    const [quantities, setQuantities] = useState({});
    const [lateReason, setLateReason] = useState('');
    const [checking, setChecking] = useState(false);
    const lookup = useRef(0);
    const start = () => {
        if (lock.current || warning) return false;
        lock.current = true;
        detailId.current++;
        setSaving(true);
        return true;
    };
    const finish = () => {
        lock.current = false;
        setSaving(false);
    };
    const report = error => {
        const response = error.response;
        const outcome = response?.data?.outcome;
        if (outcome === 'rejected' || [400, 403, 422].includes(response?.status)) {
            toast.error(response?.data?.error || 'Action rejected. Check the details.');
            return;
        }
        const message = outcome === 'reconciliation_required' ? 'Return history requires review.' :
            response?.status === 409 ? 'Return conflict. Check the latest quantities and status.' :
                'Return outcome unconfirmed. Check the current records before retrying.';
        setWarning(message);
        setSelectedReturn(null);
        setCreateOpen(false);
        fetchIdRef.current++;
        setLoading(false);
    };
    const checkUnits = async () => {
        const id = ++lookup.current;
        setChecking(true);
        setAvailable(null);
        setQuantities({});
        try {
            const { data } = await API.get('/admin/returns/available/' + encodeURIComponent(form.orderId));
            if (id !== lookup.current) return;
            if (!data?.success || data.data?.orderId !== form.orderId || !Array.isArray(data.data.items)) {
                throw new Error('Invalid order');
            }
            setAvailable(data.data);
        } catch (error) {
            if (id === lookup.current) toast.error(error.response?.data?.error || 'Unable to check return quantities.');
        } finally {
            if (id === lookup.current) setChecking(false);
        }
    };

    const fetchReturns = useCallback(async (page = 1) => {
        const fetchId = fetchIdRef.current + 1;
        fetchIdRef.current = fetchId;
        setLoading(true);
        try {
            await runAbortable(async ({ signal, isLatest }) => {
            const { data } = await API.get('/admin/returns', {
                params: {
                    page,
                    limit: 25,
                    status,
                    ...(debouncedOrderId.trim() ? { orderId: debouncedOrderId.trim() } : {})
                },
                signal
            });
            if (!isLatest() || fetchId !== fetchIdRef.current) return;
            if (data?.success !== true || !Array.isArray(data.data)) throw new Error('Invalid page.');
            setWarning('');
            setReturns(data.data);
            setPagination(data.pagination || { page, pages: 1, total: 0 });
            });
        } catch (err) {
            if (isAbortError(err)) return;
            toast.error(err.response?.data?.error || 'Failed to load returns');
        } finally {
            if (fetchId === fetchIdRef.current) setLoading(false);
        }
    }, [debouncedOrderId, runAbortable, status]);

    useEffect(() => {
        const timer = window.setTimeout(() => fetchReturns(1), 0);
        return () => window.clearTimeout(timer);
    }, [fetchReturns]);

    const selectedNextStatuses = useMemo(() => nextStatuses[selectedReturn?.status] || [], [selectedReturn]);

    const createReturn = async (event) => {
        event.preventDefault();
        if (proofImages.length < 1) {
            toast.error('Upload at least one proof image.');
            return;
        }
        if (proofImages.length > 3) {
            toast.error('You can upload up to 3 proof images.');
            return;
        }

        const items = available?.items.map(({ productId, variantId }, i) => ({
            productId, variantId, quantity: Number(quantities[i] || 0)
        })).filter(row => row.quantity > 0);
        if (available?.orderId !== form.orderId || !items?.length) {
            toast.error('Select at least one unit to return.');
            return;
        }
        if (!start()) return;
        const payload = new FormData();
        operation.current ??= crypto.randomUUID();
        payload.append('operationId', operation.current);
        payload.append('items', JSON.stringify(items));
        if (available.late) payload.append('exceptionReason', lateReason);
        payload.append('orderId', form.orderId);
        payload.append('reason', form.reason);
        payload.append('customerNote', form.customerNote || '');
        proofImages.forEach(file => payload.append('proofImages', file));
        if (proofVideo) payload.append('proofVideo', proofVideo);

        try {
            const { data } = await API.post('/admin/returns', payload, {
                headers: { 'Content-Type': 'multipart/form-data' }
            });
            if (data?.success !== true || !data.data?._id || data.data.order_id !== form.orderId ||
                !['completed', 'already_completed'].includes(data.outcome)) throw new Error('Unconfirmed');
            toast.success(data.outcome === 'completed' ? 'Return request created' : 'Return request already recorded');
            operation.current = null;
            setQuantities({});
            setLateReason('');
            setAvailable(null);
            setCreateOpen(false);
            setForm({ orderId: '', reason: '', customerNote: '' });
            setProofImages([]);
            setProofVideo(null);
            fetchReturns(1);
        } catch (err) {
            report(err);
        } finally {
            finish();
        }
    };

    const updateStatus = async (returnId, nextStatus) => {
        if (!start()) return;
        try {
            const { data } = await API.patch(`/admin/returns/${returnId}/status`, { expectedVersion: selectedReturn.__v, status: nextStatus, ...(nextStatus === 'Received' ? { receiptItems: (selectedReturn.items || []).map(item => ({ productId: item.productId, variantId: item.variantId, restockQuantity: receiptDraft[`${item.productId}:${item.variantId}`]?.quantity === '' ? undefined : Number(receiptDraft[`${item.productId}:${item.variantId}`]?.quantity), dispositionNote: receiptDraft[`${item.productId}:${item.variantId}`]?.note || '' })) } : {}) });
            if (data?.success !== true || data.outcome !== 'completed' || data.data?._id !== returnId ||
                data.data.status !== nextStatus || data.data.__v !== selectedReturn.__v + 1) throw new Error('Unconfirmed');
            toast.success('Return status updated');
            // The mutation deliberately omits proof links and populated people.
            // Keep the current authorized view locked until the detail GET succeeds.
            await loadDetails(data.data, data.data.__v);
            fetchReturns(pagination.page);
        } catch (err) {
            report(err);
        } finally {
            finish();
        }
    };

    const deleteReturn = async row => {
        if (lock.current || warning || !window.confirm('Delete this requested return?') || !start()) return;
        const id = row._id;
        try {
            const { data } = await API.delete('/admin/returns', { data: { ids: [id], expectedVersion: row.__v } });
            const result = data?.data;
            const matches = ids => Array.isArray(ids) && ids.length === 1 && ids[0] === id;
            const removed = data?.outcome === 'completed' && result?.deletedCount === 1 &&
                matches(result.removed) && result.alreadyDeleted?.length === 0;
            const already = data?.outcome === 'already_completed' && result?.deletedCount === 0 &&
                matches(result.alreadyDeleted) && result.removed?.length === 0;
            if (data?.success !== true || (!removed && !already)) throw new Error('Unconfirmed');
            if (removed) toast.success('Return request deleted');
            else toast('Return request already deleted');
            setReturns(previous => previous.filter(item => item._id !== id));
            fetchReturns(pagination.page);
        } catch (err) {
            report(err);
        } finally {
            finish();
        }
    };

    const loadDetails = async (item, minimumVersion) => {
        const id = ++detailId.current;
        try {
            const { data } = await API.get('/admin/returns/' + item._id);
            if (id !== detailId.current) return;
            if (!data?.success || data.data?._id !== item._id) throw new Error('Invalid return');
            if (minimumVersion !== undefined && !(data.data.__v >= minimumVersion)) throw new Error('Stale return');
            setSelectedReturn(data.data);
            setReceiptDraft(Object.fromEntries((data.data.items || []).map(line => [
                line.productId + ':' + line.variantId, { quantity: '', note: '' }
            ])));
        } catch {
            if (id !== detailId.current) return;
            setSelectedReturn(null);
            toast.error(minimumVersion === undefined ? 'Unable to load return details.' :
                'Status saved. Reopen the return to refresh its details.');
        }
    };

    const openDetails = item => {
        if (!lock.current && !warning) return loadDetails(item);
    };

    const handleImageChange = (event) => {
        const files = Array.from(event.target.files || []);
        const next = [...proofImages, ...files].slice(0, 3);
        if (proofImages.length + files.length > 3) toast.error('Only the first 3 proof images were added.');
        setProofImages(next);
        event.target.value = '';
    };

    const columns = [
        {
            key: 'order',
            label: 'Order',
            render: (row) => (
                <div>
                    <p className="font-mono font-semibold text-indigo-700">{shortId(row.order_id?._id || row.order_id)}</p>
                    <p className="text-xs text-slate-500">{new Date(row.createdAt).toLocaleString()}</p>
                </div>
            )
        },
        {
            key: 'customer',
            label: 'Customer',
            render: (row) => (
                <div>
                    <p className="font-medium text-slate-900">{row.customer_id?.fullName || 'Customer'}</p>
                    <p className="text-xs text-slate-500">{row.customer_id?.email}</p>
                </div>
            )
        },
        {
            key: 'status',
            label: 'Status',
            render: (row) => (
                <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-bold text-slate-700">
                    {row.status}
                </span>
            )
        },
        {
            key: 'refund',
            label: 'Refund',
            render: (row) => (
                <div>
                    <p className="font-semibold text-slate-900">{formatMoney(row.refund?.amount)}</p>
                    <p className="text-xs text-slate-500">{row.refund?.status || 'Pending'}</p>
                </div>
            )
        },
        {
            key: 'reason',
            label: 'Reason',
            render: (row) => <span className="max-w-xs truncate text-slate-700">{row.reason}</span>
        }
    ];

    const renderActions = (row) => (
        <div className="flex justify-end gap-2">
            <button
                disabled={saving || !!warning || loading} onClick={() => openDetails(row)}
                className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-sm font-semibold text-indigo-700 hover:bg-indigo-50"
            >
                <Eye size={16} /> View
            </button>
            {row.status === 'Requested' && (
                <button
                    disabled={saving || !!warning || loading} onClick={() => deleteReturn(row)}
                    className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-sm font-semibold text-rose-700 hover:bg-rose-50"
                >
                    <Trash2 size={16} /> Delete
                </button>
            )}
        </div>
    );

    return (
        <div className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                <div>
                    <div className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-teal-700">
                        <RefreshCcw size={16} /> Returns and refunds
                    </div>
                    <h1 className="mt-2 text-2xl font-bold text-slate-950">Return Management</h1>
                    <p className="mt-1 text-sm text-slate-500">Track requested and received units. Refund estimates may change until receipt and finance review.</p>
                </div>
                <Button disabled={saving || !!warning} onClick={() => setCreateOpen(true)}>Create return</Button>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                <div className="grid gap-3 md:grid-cols-[1fr_180px_auto]">
                    <label className="relative">
                        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                        <input
                            value={orderId}
                            onChange={(event) => setOrderId(event.target.value)}
                            placeholder="Filter by full order ID"
                            className="w-full rounded-lg border border-slate-200 py-2.5 pl-9 pr-3 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
                        />
                    </label>
                    <select
                        value={status}
                        onChange={(event) => setStatus(event.target.value)}
                        className="rounded-lg border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
                    >
                        {statusOptions.map(option => <option key={option} value={option}>{option}</option>)}
                    </select>
                    <PageRefreshButton
                        onClick={() => fetchReturns(pagination.page)}
                        loading={loading && returns.length > 0}
                        label="Refresh returns"
                    />
                </div>
            </div>

            {warning && <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm" role="alert">
                {warning} Use Refresh returns to check for changes.
            </div>}
            {loading && returns.length === 0 ? (
                <AdminLoadingState
                    title="Loading returns"
                    description="We are checking return requests, refund status, and proof files for this store."
                />
            ) : (
                <>
                    {loading && returns.length > 0 && (
                        <div className="rounded-lg border border-indigo-100 bg-indigo-50 px-3 py-2 text-sm text-indigo-700">
                            Refreshing returns...
                        </div>
                    )}
                    <Table
                        columns={columns}
                        data={returns}
                        actions={renderActions}
                        emptyTitle="No return requests"
                        emptyDescription="Create a return from an existing order when a customer asks for refund or replacement support."
                    />
                </>
            )}

            {(pagination.totalPages || pagination.pages || 1) > 1 && (
                <PaginationBar
                    pagination={pagination}
                    label="returns"
                    onPrevious={() => fetchReturns(pagination.page - 1)}
                    onNext={() => fetchReturns(pagination.page + 1)}
                />
            )}

            <Modal isOpen={createOpen} onClose={() => !saving && setCreateOpen(false)} title="Create return request">
                <form onSubmit={createReturn} className="space-y-4">
                    <label className="block">
                        <span className="text-sm font-semibold text-slate-700">Order ID</span>
                        <input
                            value={form.orderId}
                            onChange={event => {
                                lookup.current++;
                                setChecking(false);
                                setAvailable(null);
                                setForm({ ...form, orderId: event.target.value.trim().toLowerCase() });
                            }}
                            required
                            className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
                            placeholder="Paste the full order ID"
                        />
                    </label>
                    <label className="block">
                        <span className="text-sm font-semibold text-slate-700">Reason</span>
                        <input
                            value={form.reason}
                            onChange={(event) => setForm(prev => ({ ...prev, reason: event.target.value }))}
                            required
                            className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
                            placeholder="Wrong size, damaged item, customer request..."
                        />
                    </label>
                    <label className="block">
                        <span className="text-sm font-semibold text-slate-700">Customer note</span>
                        <textarea
                            value={form.customerNote}
                            onChange={(event) => setForm(prev => ({ ...prev, customerNote: event.target.value }))}
                            rows={3}
                            className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
                            placeholder="Optional note from the customer"
                        />
                    </label>
                    <Button type="button" variant="secondary" onClick={checkUnits}
                        disabled={saving || checking || !/^[a-f0-9]{24}$/.test(form.orderId)}>
                        {checking ? 'Checking…' : 'Check available units'}
                    </Button>
                    {available && <section className="space-y-2 rounded bg-slate-50 p-3 text-sm">
                        {!available.items.length && <p>No units available to return.</p>}
                        {available.items.map((line, index) => (
                            <label className="flex items-center justify-between gap-2" key={index}>
                                {line.title} · {line.sku} · {line.quantity} available
                                <input type="number" step={1} min={0} max={line.quantity} value={quantities[index] ?? ''}
                                    placeholder="0" className="w-20 rounded border p-2"
                                    onChange={e => setQuantities({ ...quantities, [index]: e.target.value })} />
                            </label>
                        ))}
                        {available.late && <label className="block">Reason for accepting a late return
                            <input required maxLength={300} value={lateReason} onChange={e => setLateReason(e.target.value)}
                                className="mt-1 block w-full rounded border p-2" />
                        </label>}
                    </section>}
                    <div className="rounded-xl border border-slate-200 p-4">
                        <div className="flex items-start gap-2">
                            <ImageIcon size={18} className="mt-0.5 text-indigo-600" />
                            <div>
                                <p className="text-sm font-bold text-slate-900">Proof files</p>
                                <p className="text-xs leading-5 text-slate-500">Upload at least 1 proof image. You can upload up to 3 images. Video is optional.</p>
                            </div>
                        </div>
                        <div className="mt-3 grid gap-3 sm:grid-cols-2">
                            <label className="rounded-lg border border-dashed border-slate-300 p-3 text-sm font-semibold text-slate-600 hover:bg-slate-50">
                                Add proof images
                                <input type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={handleImageChange} className="hidden" />
                            </label>
                            <label className="rounded-lg border border-dashed border-slate-300 p-3 text-sm font-semibold text-slate-600 hover:bg-slate-50">
                                Add optional video
                                <input type="file" accept="video/mp4" onChange={event => setProofVideo(event.target.files?.[0] || null)} className="hidden" />
                            </label>
                        </div>
                        <div className="mt-3 grid gap-3 sm:grid-cols-3">
                            {proofPreviews.map(({ file, url }, index) => (
                                <div key={`${file.name}-${index}`} className="relative overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
                                    <img src={url} alt={file.name} className="h-24 w-full object-cover" />
                                    <button type="button" onClick={() => setProofImages(prev => prev.filter((_, itemIndex) => itemIndex !== index))} className="absolute right-1 top-1 rounded-full bg-white p-1 text-slate-600 shadow">
                                        <X size={14} />
                                    </button>
                                </div>
                            ))}
                            {proofVideo && (
                                <div className="relative flex h-24 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-600">
                                    <Video size={20} className="mr-1 shrink-0" />
                                    <span className="truncate">{proofVideo.name}</span>
                                    <button type="button" onClick={() => setProofVideo(null)} className="absolute right-1 top-1 rounded-full bg-white p-1 text-slate-600 shadow">
                                        <X size={14} />
                                    </button>
                                </div>
                            )}
                        </div>
                    </div>
                    <div className="flex justify-end gap-2">
                        <Button type="button" variant="secondary" disabled={saving} onClick={() => setCreateOpen(false)}>Cancel</Button>
                        <Button type="submit" isLoading={saving} disabled={saving || !available?.items.length || proofImages.length < 1}>Create return</Button>
                    </div>
                </form>
            </Modal>

            <Modal isOpen={Boolean(selectedReturn)} onClose={() => !saving && setSelectedReturn(null)} title="Return details">
                {selectedReturn && (
                    <div className="space-y-5">
                        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                            <div className="grid gap-3 sm:grid-cols-2">
                                <div>
                                    <p className="text-xs font-bold uppercase text-slate-400">Return</p>
                                    <p className="font-mono text-sm font-semibold text-slate-900">{shortId(selectedReturn._id)}</p>
                                </div>
                                <div>
                                    <p className="text-xs font-bold uppercase text-slate-400">Order</p>
                                    <p className="font-mono text-sm font-semibold text-slate-900">{shortId(selectedReturn.order_id?._id || selectedReturn.order_id)}</p>
                                </div>
                                <div>
                                    <p className="text-xs font-bold uppercase text-slate-400">Customer</p>
                                    <p className="text-sm font-semibold text-slate-900">{selectedReturn.customer_id?.fullName || 'Customer'}</p>
                                </div>
                                <div>
                                    <p className="text-xs font-bold uppercase text-slate-400">Status</p>
                                    <p className="text-sm font-semibold text-slate-900">{selectedReturn.status}</p>
                                </div>
                            </div>
                        </div>

                        <div>
                            <h3 className="text-sm font-bold text-slate-950">Items</h3>
                            <div className="mt-2 space-y-2">
                                {(selectedReturn.items || []).map((item) => (
                                    <div key={`${item.productId}-${item.variantId}`} className="flex items-center justify-between rounded-lg border border-slate-100 p-3 text-sm">
                                        <div>
                                            <p className="font-semibold text-slate-900">{item.title}</p>
                                            <p className="text-xs text-slate-500">Qty {item.quantity} · {item.sku || 'No SKU'}</p>
                                            {Number.isInteger(item.restockQuantity) && <p className="text-xs">
                                                Sellable {item.restockQuantity} · Held out of stock {item.quantity - item.restockQuantity}
                                            </p>}
                                        </div>
                                        <p className="font-semibold text-slate-900">{formatMoney(item.refundAmount)}</p>
                                    </div>
                                ))}
                            </div>
                        </div>

                        {(selectedReturn.proof?.images?.length > 0 || selectedReturn.proof?.video?.url) && (
                            <div>
                                <h3 className="text-sm font-bold text-slate-950">Proof files</h3>
                                <div className="mt-2 grid gap-3 sm:grid-cols-3">
                                    {(selectedReturn.proof?.images || []).map((image, index) => (
                                        <button type="button" key={index}
                                            className="rounded-lg border border-slate-200 px-3 py-3 text-sm font-semibold text-indigo-700"
                                            onClick={() => downloadPrivateEvidence(image.url)}>
                                            Download image {index + 1}
                                        </button>
                                    ))}
                                    {selectedReturn.proof?.video?.url && (
                                        <button type="button"
                                            onClick={() => downloadPrivateEvidence(selectedReturn.proof.video.url)}
                                            className="flex items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-sm font-semibold text-slate-600">
                                            <Video size={20} className="mr-2" />
                                            Download video
                                        </button>
                                    )}
                                </div>
                            </div>
                        )}

                        <div className="grid gap-2 sm:grid-cols-2">
                            {selectedNextStatuses.filter(option => !['Received', 'Refunded'].includes(option)).map(option => (
                                <Button key={option} disabled={saving} variant="secondary" onClick={() => updateStatus(selectedReturn._id, option)}>
                                    Mark {option}
                                </Button>
                            ))}
                        </div>

                        {['Approved', 'Received'].includes(selectedReturn.status) && !selectedReturn.receivedAt && !selectedReturn.inventoryRestoredAt && (
                            <section className="space-y-3 rounded-xl border border-slate-200 p-4">
                                <h3 className="text-sm font-bold">Receive returned items</h3>
                                <p className="text-sm text-slate-600">Record how many units can be sold again. Only those units are added to stock. Finance reviewers record refunds separately.</p>
                                {(selectedReturn.items || []).map(item => {
                                    const key = `${item.productId}:${item.variantId}`;
                                    return <div key={key} className="space-y-2 rounded border p-3">
                                        <p className="font-semibold">{item.title} · Receiving {item.quantity}</p>
                                        <label className="block text-sm">Sellable units<input type="number" min="0" max={item.quantity} step="1" value={receiptDraft[key]?.quantity ?? ''} onChange={event => setReceiptDraft(previous => ({ ...previous, [key]: { ...previous[key], quantity: event.target.value } }))} className="ml-2 w-24 rounded border p-2" /></label>
                                        <label className="block text-sm">Reason for units not restocked<input value={receiptDraft[key]?.note || ''} maxLength={300} onChange={event => setReceiptDraft(previous => ({ ...previous, [key]: { ...previous[key], note: event.target.value } }))} placeholder="Damaged, missing catalog variant, etc." className="mt-1 w-full rounded border p-2" /></label>
                                    </div>;
                                })}
                                <Button isLoading={saving} disabled={saving || (selectedReturn.items || []).some(item => receiptDraft[`${item.productId}:${item.variantId}`]?.quantity === '' || receiptDraft[`${item.productId}:${item.variantId}`]?.quantity === undefined)} onClick={() => updateStatus(selectedReturn._id, 'Received')}>Record receipt and restock</Button>
                            </section>
                        )}
                        {(selectedReturn.receivedAt || selectedReturn.inventoryRestoredAt) && <p className="rounded bg-emerald-50 p-3 text-sm text-emerald-900">Receipt recorded. Refund completion will not add stock again.</p>}

                        <section className="space-y-3 rounded-xl border border-slate-200 p-4">
                            <h3 className="text-sm font-bold text-slate-950">Refund record</h3>
                            <p className="text-sm font-semibold">{selectedReturn.refund?.status || 'Pending'}</p>
                            {selectedReturn.refund?.status === 'Refunded' ? (
                                <dl className="grid grid-cols-2 gap-1 text-sm">
                                    <dt>Total refund</dt><dd>{formatMoney(selectedReturn.refund.amount)}</dd>
                                    <dt>Delivery</dt><dd>{formatMoney(selectedReturn.refund.shippingAmount)}</dd>
                                    <dt>Tax</dt><dd>{formatMoney(selectedReturn.refund.taxAmount)}</dd>
                                </dl>
                            ) : (
                                <p className="text-sm text-slate-600">
                                    Only authorized finance reviewers can record a completed refund. Provide the order and return IDs when requesting review.
                                </p>
                            )}
                            <dl className="grid gap-1 text-xs">
                                <dt>Order ID</dt><dd className="break-all font-mono">{selectedReturn.order_id?._id || selectedReturn.order_id}</dd>
                                <dt>Return ID</dt><dd className="break-all font-mono">{selectedReturn._id}</dd>
                            </dl>
                        </section>
                    </div>
                )}
            </Modal>
        </div>
    );
};

export default Returns;
