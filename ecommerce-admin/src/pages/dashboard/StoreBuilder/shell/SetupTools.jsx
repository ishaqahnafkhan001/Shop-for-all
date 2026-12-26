import { useState } from 'react';
import { ListChecks, Sparkles } from 'lucide-react';

export function SetupTools({ shopKey, firstVisit, readiness, onSetup, onCheck }) {
    const key = 'scaleup:builder:setup:' + shopKey;
    const [dismissed, setDismissed] = useState(() => {
        try { return window.localStorage.getItem(key) === 'seen'; } catch { return false; }
    });
    const dismiss = () => {
        setDismissed(true);
        try { window.localStorage.setItem(key, 'seen'); } catch { /* Keep it optional with blocked storage. */ }
    };
    const invite = firstVisit && !dismissed;
    return <div className="space-y-2">
        {invite && <div className="rounded-lg bg-indigo-50 p-3 text-xs leading-5 text-indigo-950">
            <p className="text-sm font-bold">Build your first storefront</p>
            Choose a theme, logo and featured products in six steps.
            <button type="button" onClick={dismiss} className="mt-1 block min-h-8 font-semibold text-(--sb-brand) underline underline-offset-2">Skip and edit manually</button>
        </div>}
        <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => { dismiss(); onSetup(); }} className="flex min-h-11 items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-1 text-xs font-bold text-white hover:bg-indigo-700">
                <Sparkles aria-hidden size={15} /> Store setup
            </button>
            <button type="button" onClick={onCheck} className="flex min-h-11 flex-wrap items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-1 text-xs font-bold text-slate-800 hover:bg-slate-50">
                <ListChecks aria-hidden size={15} /> Readiness <span className="text-indigo-700">{readiness.passed}/{readiness.checks.length}</span>
            </button>
        </div>
    </div>;
}
