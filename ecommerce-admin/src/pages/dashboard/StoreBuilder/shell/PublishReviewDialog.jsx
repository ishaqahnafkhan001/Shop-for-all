import { useLayoutEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { BuilderButton } from '../builderUi.jsx';

export function PublishReviewDialog({ readiness, onReview, revision, changes, saving, onClose, onPublish, onSchedule, scheduled, error }) {
    const dialog = useRef(null);
    const heading = useRef(null);
    const message = useRef(null);
    useLayoutEffect(() => {
        const modal = dialog.current;
        const trigger = document.activeElement;
        modal.showModal();
        heading.current.focus({ preventScroll: true });
        modal.scrollTop = 0;
        return () => {
            modal.close();
            trigger?.focus?.({ preventScroll: true });
        };
    }, []);
    useLayoutEffect(() => {
        if (!error) return;
        message.current.focus({ preventScroll: true });
        message.current.scrollIntoView({ block: 'nearest' });
    }, [error]);

    return (
        <dialog ref={dialog} aria-labelledby="publish-store-title" aria-modal="true"
            className="fixed inset-0 mx-auto mb-0 mt-auto max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-white p-0 shadow-2xl backdrop:bg-slate-950/50 sm:my-auto sm:rounded-xl"
            onCancel={event => { event.preventDefault(); if (!saving) onClose(); }}
            onClick={event => { if (!saving && event.target === dialog.current) onClose(); }}
            onKeyDown={event => {
                if (event.key !== 'Tab') return;
                const controls = dialog.current.querySelectorAll('button:enabled');
                const first = controls[0], last = controls[controls.length - 1];
                if (saving || !first) event.preventDefault();
                else if (event.shiftKey && (event.target === first || event.target === heading.current)) { event.preventDefault(); last.focus(); }
                else if (!event.shiftKey && event.target === last) { event.preventDefault(); first.focus(); }
            }}>
            <section className="p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-6">
                <div className="flex items-start justify-between gap-4">
                    <div>
                        <p className="text-xs font-semibold text-(--sb-brand)">Revision {revision}</p>
                        <h2 ref={heading} tabIndex={-1} id="publish-store-title" className="mt-1 text-xl font-semibold tracking-tight text-(--sb-ink)">Publish storefront changes?</h2>
                        <p className="mt-2 text-sm leading-5 text-slate-600">Check your content and offers. Shoppers will see these changes as soon as you publish.</p>
                    </div>
                    <button type="button" aria-label="Close publish review" onClick={onClose} disabled={saving} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100">
                        <X size={20} />
                    </button>
                </div>
                <div className="mt-4 rounded-xl border border-(--sb-line) bg-slate-50 p-3 sm:p-4">
                    <p className="text-sm font-semibold text-(--sb-ink)">Change summary</p>
                    {changes.length ? (
                        <ul className="mt-3 space-y-2 break-words text-sm text-slate-700">
                            {changes.map(change => <li key={change.id || change.area + change.message}><strong>{change.area}</strong> {change.message}</li>)}
                        </ul>
                    ) : <p className="mt-2 text-sm text-slate-500">The draft differs from the published snapshot.</p>}
                </div>
                {readiness && <button type="button" disabled={saving} onClick={onReview}
                    className="mt-4 min-h-11 w-full rounded-lg bg-indigo-50 px-3 py-2 text-left text-sm font-semibold text-indigo-900 hover:bg-indigo-100">
                    Store readiness · {readiness.passed}/{readiness.checks.length} checks passed
                    <span className="block text-xs font-normal">{readiness.suggestions.length ? 'Review optional suggestions before publishing' : 'View checklist'}</span>
                </button>}
                {scheduled && <p className="mt-3 text-sm text-amber-800">Publishing now will supersede the existing schedule.</p>}
                {error && <p ref={message} role="alert" tabIndex={-1}
                    className="mt-4 rounded-lg bg-red-50 p-3 text-sm font-semibold text-red-900 [overflow-wrap:anywhere]">
                    {error}
                </p>}
                <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:flex-wrap sm:justify-end">
                    <BuilderButton variant="secondary" onClick={onClose} disabled={saving}>Continue editing</BuilderButton>
                    {onSchedule && <BuilderButton variant="secondary" onClick={onSchedule} disabled={saving}>{scheduled ? 'Manage schedule' : 'Schedule'}</BuilderButton>}
                    <BuilderButton onClick={onPublish} disabled={saving}>{saving ? 'Publishing…' : 'Publish to live store'}</BuilderButton>
                </div>
            </section>
        </dialog>
    );
}
