import { ChevronRight } from 'lucide-react';

export function SettingResults({ matches, onSelect }) {
    if (!matches.length) return null;
    return (
        <section aria-label="Matching settings" className="border-b border-slate-100 pb-2">
            <h2 className="px-3 pt-2 text-xs font-bold text-slate-500">Matching settings ({matches.length})</h2>
            {matches.map(item => (
                <button type="button" key={item.path} onClick={() => onSelect(item)}
                    className="flex min-h-12 w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left hover:bg-indigo-50 focus-visible:ring-2 focus-visible:ring-indigo-500">
                    <span className="min-w-0">
                        <span className="block text-sm font-bold text-slate-900">{item.label}</span>
                        <span className="block truncate text-xs text-slate-500">{item.area}</span>
                    </span>
                    <ChevronRight aria-hidden className="shrink-0 text-indigo-500" size={15} />
                </button>
            ))}
        </section>
    );
}
