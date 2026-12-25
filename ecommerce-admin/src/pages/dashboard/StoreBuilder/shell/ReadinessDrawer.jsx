import { CheckCircle2, AlertCircle, ChevronRight, Lightbulb } from 'lucide-react';
import { BuilderDrawer } from './BuilderDrawer.jsx';

export function ReadinessDrawer({ open, onClose, readiness, onSelect, onPreview }) {
    const { checks, passed, blocking } = readiness;
    return (
        <BuilderDrawer open={open} title="Store readiness" onClose={onClose}
            description={blocking ? 'Resolve the publishing issues first. Suggestions are optional.' : 'You can publish. Any remaining suggestions are optional.'}>
            <div className="mb-4 rounded-xl bg-slate-950 p-4 text-white">
                <strong className="text-lg">{passed} of {checks.length} checks passed</strong>
                <progress aria-label="Store readiness" value={passed} max={checks.length} className="mt-3 block h-2 w-full overflow-hidden rounded-full accent-teal-400" />
            </div>
            <ol className="space-y-3">
                {checks.map(({ id, label, hints, passed, fallback }) => {
                    const Icon = passed ? CheckCircle2 : id === 'valid' ? AlertCircle : Lightbulb;
                    return <li key={id} className="rounded-xl border border-slate-200 p-3">
                        <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                            <Icon aria-hidden size={18} className={passed ? 'text-emerald-600' : id === 'valid' ? 'text-red-600' : 'text-amber-600'} />
                            <span className="sr-only">{passed ? 'Passed' : id === 'valid' ? 'Required' : 'Optional'}</span>{label}
                            {passed && id !== 'valid' && <button type="button" onClick={() => onSelect(fallback)} aria-label={'Review ' + label} className="ml-auto min-h-9 px-1 text-xs font-semibold text-indigo-700">Review</button>}
                        </div>
                        {hints.map((hint, i) => {
                            const link = hint.action === 'products';
                            const Element = link ? 'a' : 'button';
                            return <Element key={i} {...(link ? { href: '/dashboard/products', target: '_blank', rel: 'noopener noreferrer' } : { type: 'button', onClick: () => onSelect(hint) })}
                                className="mt-2 flex min-h-11 w-full items-center justify-between gap-2 rounded-lg bg-slate-50 p-2 text-left text-sm text-indigo-800 hover:bg-indigo-50">
                                <span>{hint.message}{link && ' (opens in a new tab)'}</span><ChevronRight size={16} className="shrink-0" />
                            </Element>;
                        })}
                    </li>;
                })}
            </ol>
            <button type="button" onClick={onPreview} className="mt-4 min-h-11 w-full rounded-lg bg-indigo-600 text-sm font-bold text-white hover:bg-indigo-700">Try as shopper</button>
        </BuilderDrawer>
    );
}
