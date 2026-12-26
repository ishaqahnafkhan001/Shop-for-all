import { useEffect, useRef, useState } from 'react';
import { AlertCircle, ChartNoAxesColumn, CalendarClock, Columns2, Sparkles, Cloud, Ellipsis, ExternalLink, History, LayoutTemplate, Redo2, RefreshCw, RotateCcw, ArrowRight, Eye, PanelRightOpen, Pencil, ShoppingBag, Trash2, Undo2 } from 'lucide-react';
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
    shopperMode,
    onToggleShopper,
    inspectorOpen,
    onOpenInspector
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
        <header data-builder-header className="sb-toolbar">
            <div className="sb-toolbar-row">
                <div className="sb-toolbar-title">
                    <span className="sb-logo" aria-hidden><ShoppingBag size={20} /></span>
                    <div>
                        <h1>Store Builder</h1>
                        <p className="hidden text-xs text-slate-500 xl:block">Revision {revision || 0} · Published {lastPublishedLabel || 'not yet'}</p>
                    </div>
                    <span className={`sb-status ${status.tone}`} role="status" aria-live="polite">
                        <Cloud size={15} aria-hidden /><span>{status.label}</span>
                    </span>
                </div>
                <div className="sb-toolbar-actions">
                    <button type="button" disabled={locked} onClick={onOpenThemes} className="sb-secondary-tool">
                        <LayoutTemplate size={16} aria-hidden /> Themes
                    </button>
                    {tools.filter(tool => tool.key !== 'ai').map(({ key, label, icon: Icon }) => <button key={key} type="button"
                        onClick={() => onOpenTool(key)} disabled={locked} className="sb-secondary-tool">
                        <Icon size={16} aria-hidden /> {label}
                    </button>)}
                    {!inspectorOpen && !shopperMode && onOpenInspector && <button type="button" className="sb-secondary-tool"
                        onClick={onOpenInspector} aria-label="Open settings panel" title="Open settings panel">
                        <PanelRightOpen size={17} aria-hidden />
                    </button>}
                    <span className="sb-toolbar-rule" />
                    <button type="button" aria-label="Undo last change" title="Undo" onClick={onUndo} disabled={!canUndo || saving}><Undo2 size={17} /></button>
                    <button type="button" aria-label="Redo last change" title="Redo" onClick={onRedo} disabled={!canRedo || saving}><Redo2 size={17} /></button>
                    {onToggleShopper && <button type="button" className="sb-secondary-tool sb-preview-action" onClick={() => onToggleShopper(!shopperMode)}
                        disabled={locked}>{shopperMode ? <><Pencil size={16} /> Back to editor</> : <><Eye size={16} /> Preview</>}</button>}
                    <button type="button" className="sb-publish" onClick={onSave} disabled={locked || validationCount > 0}>
                        {saving ? 'Publishing…' : 'Publish'} <ArrowRight size={16} aria-hidden />
                    </button>
                    <div ref={menuRef} className="relative">
                        <button ref={menuButtonRef} type="button" className="sb-more" aria-label="More Store Builder actions" aria-haspopup="menu"
                            aria-expanded={menuOpen} onClick={() => setMenuOpen(value => !value)}><Ellipsis size={19} /></button>
                        {menuOpen && (
                            <ActionMenu mobile={mobile} dismiss={() => setMenuOpen(false)} onKeyDown={handleMenuKey}>
                                <button role="menuitem" type="button" disabled={locked} onClick={() => runMenuAction(onOpenThemes)} className="flex min-h-11 w-full items-center gap-3 rounded-md px-3 text-left text-sm font-bold text-slate-700 hover:bg-slate-50 xl:hidden"><LayoutTemplate size={16} /> Choose a theme</button>
                                <button role="menuitem" type="button" onClick={() => runMenuAction(onOpenIssues)} className="flex min-h-11 w-full items-center gap-3 rounded-md px-3 text-left text-sm font-bold text-slate-700 hover:bg-slate-50"><AlertCircle size={16} /> Issues {validationCount || 0}</button>
                                {tools.map(({ key, label, icon: Icon }) => <button key={key} role="menuitem" type="button" disabled={locked}
                                    onClick={() => runMenuAction(() => onOpenTool(key))}
                                    className={`flex min-h-11 w-full items-center gap-3 rounded-md px-3 text-left text-sm font-bold text-slate-700 hover:bg-slate-50 ${key !== 'ai' ? 'xl:hidden' : ''}`}>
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
            {validationCount > 0 && <button type="button" onClick={onOpenIssues}
                className="flex w-full items-center justify-center gap-2 border-t border-red-100 bg-red-50 px-4 py-2 text-xs font-semibold text-red-800">
                <AlertCircle size={16} aria-hidden /> Issues {validationCount} · Review before publishing
            </button>}
        </header>
    );
};
