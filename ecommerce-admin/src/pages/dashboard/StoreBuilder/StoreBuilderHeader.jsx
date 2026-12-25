import { useEffect, useRef, useState } from 'react';
import { AlertCircle, ChartNoAxesColumn, CalendarClock, Columns2, Sparkles, Cloud, Ellipsis, ExternalLink, History, LayoutTemplate, Redo2, RefreshCw, RotateCcw, Save, Trash2, Undo2 } from 'lucide-react';
import { useNarrowBuilder } from './hooks/useNarrowBuilder.js';
import { MobileBuilderDialog } from './shell/MobileBuilderDialog.jsx';
import { BuilderButton } from './builderUi.jsx';

const statusCopy = ({ saving, hasUnsavedChanges, autosaveStatus, conflict, offline }) => {
    if (conflict) return { label: 'Conflict detected', tone: 'bg-red-100 text-red-800' };
    if (autosaveStatus === 'conflict') return { label: 'Draft changed elsewhere — reload', tone: 'bg-red-100 text-red-800' };
    if (autosaveStatus === 'removing') return { label: 'Removing reverted draft…', tone: 'bg-blue-100 text-blue-800' };
    if (autosaveStatus === 'remove-error') return { label: 'Draft removal not confirmed', tone: 'bg-red-100 text-red-800' };
    if (autosaveStatus === 'error') return { label: 'Draft not saved — keep this page open', tone: 'bg-red-100 text-red-800' };
    if (hasUnsavedChanges && autosaveStatus === 'local-only') return { label: 'Saved on this device only', tone: 'bg-amber-100 text-amber-900' };
    if (offline) return { label: 'Offline', tone: 'bg-red-100 text-red-800' };
    if (saving) return { label: 'Publishing…', tone: 'bg-blue-100 text-blue-800' };
    if (autosaveStatus === 'saving') return { label: 'Saving draft…', tone: 'bg-blue-100 text-blue-800' };
    if (hasUnsavedChanges && autosaveStatus === 'saved') return { label: 'Draft saved', tone: 'bg-amber-100 text-amber-800' };
    if (hasUnsavedChanges) return { label: 'Unpublished changes', tone: 'bg-amber-100 text-amber-800' };
    return { label: 'Published', tone: 'bg-emerald-100 text-emerald-800' };
};

function ActionMenu({ mobile, dismiss, onKeyDown, children }) {
    const menu = <div role="menu" aria-label="Store Builder actions" onKeyDown={onKeyDown}
        className={mobile ? 'min-h-0 overflow-y-auto overscroll-contain p-2' : 'absolute right-0 top-12 z-50 max-h-[60dvh] w-64 overflow-y-auto rounded-lg border border-slate-200 bg-white p-2 shadow-xl'}>
        {children}
    </div>;
    return mobile ? <MobileBuilderDialog label="Store Builder actions" onDismiss={dismiss}>
        <div className="flex shrink-0 items-center justify-between border-b px-4 py-1">
            <h2 className="font-bold">More actions</h2>
            <button type="button" className="font-semibold text-indigo-700" onClick={dismiss}>Close</button>
        </div>
        {menu}
    </MobileBuilderDialog> : menu;
}

export const StoreBuilderHeader = ({
    hasUnsavedChanges,
    recoveryPending = false,
    lastSavedLabel,
    lastPublishedLabel,
    canUndo,
    canRedo,
    saving,
    uploading = false,
    validationCount,
    onUndo,
    onRedo,
    onResetStyling,
    onRestorePublished,
    onSaveDraft,
    onReload,
    onSave,
    onOpenIssues,
    onOpenHistory,
    onOpenThemes,
    onOpenTool,
    liveStoreUrl,
    autosaveStatus,
    revision,
    conflict,
    mobileWorkspace,
    onWorkspaceChange
}) => {
    const [menuOpen, setMenuOpen] = useState(false);
    const mobile = useNarrowBuilder();
    const menuRef = useRef(null);
    const menuButtonRef = useRef(null);
    const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
    const status = recoveryPending ? { label: 'Review saved draft', tone: 'bg-amber-100 text-amber-900' } : statusCopy({ saving, hasUnsavedChanges, autosaveStatus, conflict, offline });

    useEffect(() => {
        if (!menuOpen) return undefined;
        [...(menuRef.current?.querySelectorAll('[role="menuitem"]:not([disabled])') || [])].find(item => item.getClientRects().length)?.focus();
        const close = (event) => {
            if (!menuRef.current?.contains(event.target)) setMenuOpen(false);
        };
        document.addEventListener('pointerdown', close);
        return () => document.removeEventListener('pointerdown', close);
    }, [menuOpen]);

    const runMenuAction = (action) => {
        setMenuOpen(false);
        menuButtonRef.current?.focus();
        action?.();
    };

    const handleMenuKey = event => {
        if (event.key === 'Escape') {
            event.preventDefault();
            setMenuOpen(false);
            menuButtonRef.current?.focus();
        } else if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
            event.preventDefault();
            const items = [...menuRef.current.querySelectorAll('[role="menuitem"]:not([disabled])')].filter(item => item.getClientRects().length);
            const index = items.indexOf(document.activeElement);
            const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : (index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
            items[next]?.focus();
        } else if (event.key === 'Tab') setMenuOpen(false);
    };

    const locked = saving || recoveryPending || uploading;
    const tools = [
        { key: 'ai', label: 'AI assistant', icon: Sparkles },
        { key: 'compare', label: 'Compare', icon: Columns2 },
        { key: 'analytics', label: 'Analytics', icon: ChartNoAxesColumn }
    ];
    return (
        <header data-builder-header className="sticky top-0 z-50 border-b border-slate-200 bg-white/95 backdrop-blur">
            <div className="mx-auto flex max-w-[1800px] flex-wrap items-center justify-between gap-1 px-2 py-1 sm:gap-3 sm:px-4 sm:py-3">
                <div className="min-w-0 max-sm:max-w-[calc(100%-14rem)]">
                    <div className="flex flex-wrap items-center gap-2">
                        <h1 className="max-sm:sr-only text-lg font-black text-slate-950">Store Builder</h1>
                        <span role="status" aria-live="polite" className={`rounded-full px-2.5 py-1 text-xs font-black max-sm:rounded-xl max-sm:px-1.5 max-sm:leading-tight max-sm:[overflow-wrap:anywhere] ${status.tone}`}>{status.label}</span>
                    </div>
                    <p className="mt-1 hidden text-xs text-slate-500 sm:block">Revision {revision || 0} · Published {lastPublishedLabel || 'not yet'}</p>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-1 sm:gap-2">
                    <button type="button" disabled={locked} onClick={onOpenThemes} className="hidden min-h-10 items-center gap-2 rounded-lg border border-slate-200 px-3 text-sm font-black text-slate-700 hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-indigo-500 xl:inline-flex"><LayoutTemplate size={16} /> Themes</button>
                    {tools.map(({ key, label, icon: Icon }) => <button key={key} type="button"
                        onClick={() => onOpenTool(key)} disabled={locked}
                        className="hidden min-h-10 items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 text-sm font-bold text-slate-700 hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:opacity-50 min-[1380px]:inline-flex">
                        <Icon size={16} aria-hidden /> {label}
                    </button>)}
                    <button type="button" aria-label="Undo last change" title="Undo" onClick={onUndo} disabled={!canUndo || saving} className="min-h-10 min-w-10 rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:opacity-40"><Undo2 className="mx-auto" size={17} /></button>
                    <button type="button" aria-label="Redo last change" title="Redo" onClick={onRedo} disabled={!canRedo || saving} className="min-h-10 min-w-10 rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:opacity-40"><Redo2 className="mx-auto" size={17} /></button>
                    <button type="button" onClick={onOpenIssues} className={`hidden min-h-10 items-center gap-2 rounded-lg border px-3 text-sm font-black focus:outline-none focus:ring-2 focus:ring-indigo-500 xl:inline-flex ${validationCount ? 'border-red-200 bg-red-50 text-red-700' : 'border-slate-200 text-slate-600 hover:bg-slate-50'}`}><AlertCircle size={16} /> Issues {validationCount || 0}</button>
                    <BuilderButton type="button" className="max-sm:!gap-1 max-sm:!px-2 max-sm:[&_svg]:hidden" onClick={onSave} disabled={locked || validationCount > 0}><Save size={16} /> {saving ? 'Publishing…' : 'Publish'}</BuilderButton>

                    <div ref={menuRef} className="relative">
                        <button ref={menuButtonRef} type="button" aria-label="More Store Builder actions" aria-haspopup="menu" aria-expanded={menuOpen} onClick={() => setMenuOpen(value => !value)} className="min-h-10 min-w-10 rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-indigo-500"><Ellipsis className="mx-auto" size={18} /></button>
                        {menuOpen && (
                            <ActionMenu mobile={mobile} dismiss={() => setMenuOpen(false)} onKeyDown={handleMenuKey}>
                                <button role="menuitem" type="button" disabled={locked} onClick={() => runMenuAction(onOpenThemes)} className="flex min-h-11 w-full items-center gap-3 rounded-md px-3 text-left text-sm font-bold text-slate-700 hover:bg-slate-50 xl:hidden"><LayoutTemplate size={16} /> Choose a theme</button>
                                <button role="menuitem" type="button" onClick={() => runMenuAction(onOpenIssues)} className="flex min-h-11 w-full items-center gap-3 rounded-md px-3 text-left text-sm font-bold text-slate-700 hover:bg-slate-50 xl:hidden"><AlertCircle size={16} /> Issues {validationCount || 0}</button>
                                {tools.map(({ key, label, icon: Icon }) => <button key={key} role="menuitem" type="button" disabled={locked}
                                    onClick={() => runMenuAction(() => onOpenTool(key))}
                                    className="flex min-h-11 w-full items-center gap-3 rounded-md px-3 text-left text-sm font-bold text-slate-700 hover:bg-slate-50 min-[1380px]:hidden">
                                    <Icon size={16} aria-hidden /> {label}
                                </button>)}
                                <button role="menuitem" type="button" disabled={saving || uploading} onClick={() => runMenuAction(() => onOpenTool('schedule'))}
                                    className="flex min-h-11 w-full items-center gap-3 rounded-md px-3 text-left text-sm font-bold text-slate-700 hover:bg-slate-50">
                                    <CalendarClock size={16} aria-hidden /> Schedule publishing
                                </button>
                                <button role="menuitem" type="button" disabled={!hasUnsavedChanges || locked} onClick={() => runMenuAction(onSaveDraft)} className="flex min-h-10 w-full items-center gap-3 rounded-md px-3 text-left text-sm font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-40"><Cloud size={16} /> Save draft now</button>
                                {liveStoreUrl && <a role="menuitem" href={liveStoreUrl} target="_blank" rel="noreferrer" className="flex min-h-10 items-center gap-3 rounded-md px-3 text-sm font-bold text-slate-700 hover:bg-slate-50"><ExternalLink size={16} /> Open live store</a>}
                                <button role="menuitem" type="button" disabled={saving || uploading} onClick={() => runMenuAction(onReload)} className="flex min-h-10 w-full items-center gap-3 rounded-md px-3 text-left text-sm font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-40"><RefreshCw size={16} /> Reload published version</button>
                                <button role="menuitem" type="button" onClick={() => runMenuAction(onOpenHistory)} className="flex min-h-10 w-full items-center gap-3 rounded-md px-3 text-left text-sm font-bold text-slate-700 hover:bg-slate-50"><History size={16} /> Version history</button>
                                <div className="my-2 border-t border-slate-200" />
                                <button role="menuitem" type="button" disabled={locked} onClick={() => runMenuAction(() => window.confirm('Reset visual styling to defaults while keeping your content? This remains a draft until published.') && onResetStyling())} className="flex min-h-10 w-full items-center gap-3 rounded-md px-3 text-left text-sm font-bold text-amber-700 hover:bg-amber-50 disabled:opacity-40"><RotateCcw size={16} /> Reset styling</button>
                                <button role="menuitem" type="button" disabled={!hasUnsavedChanges || locked} onClick={() => runMenuAction(onRestorePublished)} className="flex min-h-10 w-full items-center gap-3 rounded-md px-3 text-left text-sm font-bold text-red-700 hover:bg-red-50 disabled:opacity-40"><Trash2 size={16} /> Discard all draft changes</button>
                            </ActionMenu>
                        )}
                    </div>
                </div>
            </div>
            {hasUnsavedChanges && ['local-only', 'error'].includes(autosaveStatus) && (
                <div role="alert" className="flex flex-wrap items-center justify-between gap-2 border-t border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-950">
                    <span>Keep this tab open. {lastSavedLabel ? `Last server save: ${lastSavedLabel}.` : 'No confirmed server save yet.'}</span>
                    <BuilderButton variant="secondary" disabled={locked} onClick={onSaveDraft}>Retry save</BuilderButton>
                </div>
            )}
            {validationCount > 0 && <button type="button" onClick={onOpenIssues} className="w-full border-t border-red-100 bg-red-50 px-4 py-2 text-center text-xs font-bold text-red-800">Review {validationCount} publish-blocking issue{validationCount === 1 ? '' : 's'}</button>}
            <nav className="mx-auto grid max-w-[1800px] grid-cols-3 gap-1 border-t border-slate-100 bg-slate-50 p-1 xl:hidden" aria-label="Store Builder workspace">
                {[
                    ['structure', 'Store'],
                    ['preview', 'Preview'],
                    ['edit', 'Settings']
                ].map(([id, label]) => <button key={id} type="button" aria-current={mobileWorkspace === id ? 'page' : undefined} aria-controls={`builder-workspace-${id}`} onClick={() => onWorkspaceChange(id)} className={`min-h-11 rounded-md px-3 text-sm font-black focus:outline-none focus:ring-2 focus:ring-indigo-500 ${mobileWorkspace === id ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-500'}`}>{label}</button>)}
            </nav>
        </header>
    );
};
