import { useLayoutEffect, useRef, useState } from 'react';
import { CalendarClock, X } from 'lucide-react';
import { toast } from 'react-hot-toast';
import { formatSchedule, localMinute, scheduleTime } from './dateTime.js';

const statusLabels = {
    scheduled: 'Publication scheduled', cancelled: 'Schedule cancelled', skipped: 'Publication skipped',
    published: 'Published on schedule', failed: 'Scheduled publication failed'
};

export function ScheduleNotice({ entry, onOpen, revision, onReload }) {
    const [dismissed, setDismissed] = useState('');
    if (!entry || entry.status === 'cancelled' || entry.id === dismissed) return null;
    const pending = entry.status === 'scheduled';
    const completed = entry.status === 'published';
    if (completed && revision >= entry.publishedRevision) return null;
    return <div role="status" className={`mx-auto flex max-w-[1800px] flex-wrap items-center gap-x-3 gap-y-1 border-b px-4 py-2 text-xs ${pending || completed ? 'border-indigo-100 bg-indigo-50 text-indigo-950' : 'border-amber-200 bg-amber-50 text-amber-950'}`}>
        <CalendarClock size={16} aria-hidden />
        <strong>{statusLabels[entry.status]} · {formatSchedule(entry.publishAt)}</strong>
        <span className="min-w-0 flex-1 basis-48">{pending ? 'Saving another edit will invalidate this schedule.' : entry.message}</span>
        {completed && <button type="button" className="min-h-9 font-bold underline" onClick={onReload}>Load published version</button>}
        <button type="button" className="min-h-10 scroll-mt-[var(--builder-header-height,190px)] font-bold underline" onClick={onOpen}>{pending ? 'Manage schedule' : 'View schedule'}</button>
        {!pending && <button type="button" aria-label="Dismiss schedule update" onClick={() => setDismissed(entry.id)} className="p-2"><X size={16} /></button>}
    </div>;
}

export function ScheduleDialog({ controller, confirmDraft, onClose, blocked, changes, revision, shopName, scheduledHeadline, matchesEditor }) {
    const dialog = useRef(null);
    const [time, setTime] = useState(() => localMinute(new Date(Date.now() + 3600000)));
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [cancelTarget, setCancelTarget] = useState(null);
    const { entry, pending, refresh, loading } = controller;
    // A focus refresh or poll can replace the job while this dialog is open.
    const confirmCancel = pending && cancelTarget && cancelTarget.id === entry.id && cancelTarget.publishAt === entry.publishAt;
    const { publishAt, error: timeError } = scheduleTime(time);
    useLayoutEffect(() => {
        const node = dialog.current;
        const trigger = document.activeElement;
        node.showModal();
        return () => {
            node.close();
            trigger?.focus?.({ preventScroll: true });
        };
    }, []);
    const submit = async event => {
        event.preventDefault();
        if (busy || pending || blocked) return;
        const requested = scheduleTime(time);
        if (requested.error) return setError(requested.error);
        setError('');
        setBusy(true);
        try {
            const version = await confirmDraft();
            await controller.schedule(requested.publishAt, version);
            toast.success('Publication scheduled for ' + formatSchedule(requested.publishAt));
            onClose();
        } catch (failure) {
            setError(failure.response?.data?.error || failure.message || 'Could not schedule this draft.');
        } finally {
            setBusy(false);
        }
    };
    const cancel = async () => {
        if (!confirmCancel || busy) return;
        setBusy(true);
        setError('');
        try {
            await controller.cancel(cancelTarget.id);
            toast.success('Schedule cancelled. Your draft is still available.');
            onClose();
        } catch (failure) {
            setError(failure.response?.data?.error || failure.message || 'Could not cancel publication.');
        } finally {
            setCancelTarget(null);
            setBusy(false);
        }
    };
    const review = <div className="rounded-lg border border-slate-200 p-3">
        <h3 className="font-bold">{pending ? 'Scheduled changes' : `Changes for revision ${revision + 1}`}</h3>
        {changes.length ? <ul className="mt-2 max-h-40 space-y-1 overflow-y-auto break-words text-xs leading-5">
            {changes.map((change, i) => <li key={i}><strong>{change.area}</strong> {change.message}</li>)}
        </ul> : <p className="mt-2 text-xs">Your draft differs from the published storefront.</p>}
    </div>;
    return <dialog ref={dialog} aria-labelledby="schedule-heading" onCancel={event => {
        event.preventDefault();
        if (!busy) onClose();
    }} className="fixed inset-0 m-auto max-h-[92dvh] w-[min(94vw,520px)] max-w-none space-y-4 overflow-y-auto rounded-2xl bg-white p-5 text-sm text-slate-800 shadow-lg backdrop:bg-slate-950/60">
        <div className="flex items-center justify-between gap-2">
            <div>
                <p className="break-words text-xs font-semibold text-slate-500">{shopName}</p>
                <h2 id="schedule-heading" className="text-lg font-bold text-slate-950">Schedule publishing</h2>
            </div>
            <button type="button" disabled={busy} aria-label="Close schedule" className="min-h-10 rounded-lg border border-slate-200 px-3" onClick={onClose}><X size={17} /></button>
        </div>
        {loading && <p role="status">Checking schedule…</p>}
        {entry && <div className="space-y-1 rounded-lg bg-slate-50 p-3 text-sm">
            <strong>{statusLabels[entry.status]}</strong>
            <p>{formatSchedule(entry.publishAt)}</p>
            <p className="text-xs leading-5 text-slate-600">{pending ? 'Draft saved ' + formatSchedule(entry.expectedDraftUpdatedAt) + ' · Based on revision ' + entry.expectedRevision : entry.message}</p>
        </div>}
        {controller.error && <p role="alert">{controller.error} <button className="font-bold underline" type="button" onClick={refresh}>Retry</button></p>}
        {error && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-rose-800">{error}</p>}
        {pending ? <>
            {scheduledHeadline && <p className="break-words font-semibold">Scheduled headline · {scheduledHeadline}</p>}
            {changes.length > 0 && review}
            {!matchesEditor && <p role="status" className="text-amber-900">The editor may differ from the scheduled draft. Check the saved version and time before leaving.</p>}
            <p>Only this saved draft will go live. If anyone saves another edit, discards the draft or publishes a new revision first, the schedule will be skipped.</p>
            {cancelTarget && !confirmCancel && <p role="alert" className="text-amber-900">The schedule changed. Review the new time before cancelling.</p>}
            {confirmCancel ? <div className="space-y-2">
                <strong>Cancel scheduled publication?</strong>
                <p>Your draft and live store will stay unchanged.</p>
                <div className="flex flex-wrap justify-end gap-2">
                    <button className="min-h-11 px-3 font-bold" type="button" disabled={busy} onClick={() => setCancelTarget(null)}>Keep schedule</button>
                    <button className="min-h-11 rounded-lg bg-rose-700 px-3 font-bold text-white" type="button" disabled={busy} onClick={cancel}>Confirm cancellation</button>
                </div>
            </div> : <button className="min-h-11 rounded-lg border border-rose-200 px-4 font-bold text-rose-700" type="button" onClick={() => setCancelTarget(entry)}>Cancel schedule</button>}
        </> : !loading && !controller.error && (blocked ? <p>{blocked}</p> :
            <form onSubmit={submit} noValidate className="space-y-4">
                {review}
                <label className="block min-w-0 font-semibold">Publication date and time
                    <input className="mt-1 block min-h-11 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-2"
                        type="datetime-local" value={time} required disabled={busy} onChange={e => { setTime(e.target.value); setError(''); }} />
                </label>
                <p className="text-xs text-slate-600">Your time zone · {Intl.DateTimeFormat().resolvedOptions().timeZone}</p>
                {timeError ? <p role="alert" className="text-rose-700">{timeError}</p> : <p className="rounded-lg bg-indigo-50 p-3 font-semibold text-indigo-950">Goes live on {formatSchedule(publishAt)}</p>}
                <p className="text-xs leading-5 text-slate-600">We’ll save and schedule this draft. If the saved draft or published revision changes before then, publication will be skipped. You can cancel from the builder.</p>
                <button type="submit" className="min-h-11 w-full rounded-lg bg-indigo-700 px-4 font-bold text-white disabled:opacity-50" disabled={busy || Boolean(timeError)}>
                    {busy ? 'Saving schedule…' : 'Schedule publication'}
                </button>
            </form>)}
    </dialog>;
}
