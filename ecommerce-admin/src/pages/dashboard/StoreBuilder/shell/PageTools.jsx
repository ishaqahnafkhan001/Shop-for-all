import { useEffect, useRef, useState } from 'react';
import { Bookmark, ChevronDown, FilePlus2, FileText, House, Pencil, Trash2, X } from 'lucide-react';
import { pageProblem, pageSlug } from '../pageWorkspace.js';
import { MENU_LINK_LIMIT } from '../storeBuilderLinks.js';

const button = 'inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50';
const primary = 'min-h-11 rounded-lg bg-[var(--sb-brand)] px-4 text-sm font-semibold text-white hover:brightness-90 disabled:opacity-50';
const input = 'mt-1 block min-h-11 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 text-sm font-normal text-slate-900';

export function PageTools({ page, pages, saved, onSwitch, onOpen }) {
    const PageIcon = page ? FileText : House;
    const pageAction = 'inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg text-xs font-medium text-[var(--sb-brand)] hover:bg-[var(--sb-soft)]';
    return <div className="mb-2 border-b border-[var(--sb-line)] pb-1">
        <div className="flex items-center gap-1">
            <label className="relative flex min-w-0 flex-1 items-center">
                <PageIcon size={16} aria-hidden className="pointer-events-none absolute left-3" />
                <select id="builder-page-picker" aria-label="Editing page"
                    className="min-h-11 w-full min-w-0 appearance-none truncate rounded-[9px] border border-[var(--sb-line)] bg-white pr-8 pl-9 text-[13px] font-semibold hover:border-[var(--sb-brand)] xl:min-h-10"
                    value={page?.id || ''} onChange={e => onSwitch(e.target.value)}>
                    <option value="">Homepage</option>
                    {pages.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}
                </select>
                <ChevronDown size={15} aria-hidden className="pointer-events-none absolute right-3" />
            </label>
            {page && <button type="button" aria-label="Page settings" title="Page settings" className={button + ' h-11 w-11 shrink-0'} onClick={() => onOpen({ kind: 'page', page })}><Pencil size={16} /></button>}
        </div>
        <div className="mt-1 grid grid-cols-2 gap-1">
            <button type="button" onClick={() => onOpen({ kind: 'page' })} className={pageAction} disabled={pages.length >= 10}><FilePlus2 size={15} aria-hidden /> Add page</button>
            <button type="button" onClick={() => onOpen({ kind: 'library' })} className={pageAction}><Bookmark size={15} aria-hidden /> Saved ({saved.length})</button>
        </div>
    </div>;
}

const starters = [
    ['blank', 'Blank page'], ['about', 'About us'], ['contact', 'Contact us'], ['promotion', 'Special offers']
];

function PageForm({ page, pages, menuFull, onSave, onDelete, onClose }) {
    const [title, setTitle] = useState(page?.title || '');
    const [slug, setSlug] = useState(page?.slug);
    const [starter, setStarter] = useState('blank');
    const [inMenu, setInMenu] = useState(!menuFull);
    const [remove, setRemove] = useState(false);
    const [attempted, setAttempted] = useState(false);
    const address = slug ?? pageSlug(title);
    const details = { id: page?.id, title: title.trim(), slug: address };
    const problem = pageProblem(pages, details);
    if (remove) return <div className="space-y-4">
        <p className="break-words text-sm">Remove “{page.title}” and all its sections from this draft? Menu and banner links to this page will need updating before publishing.</p>
        <div className="flex justify-end gap-2"><button type="button" className={button} onClick={() => setRemove(false)}>Keep page</button>
            <button type="button" className="rounded-lg bg-rose-700 px-4 text-sm font-bold text-white" onClick={() => onDelete(page.id)}>Confirm removal</button></div>
    </div>;
    return <form className="space-y-4 text-sm font-semibold" onSubmit={event => {
        event.preventDefault();
        setAttempted(true);
        if (!problem) onSave(details, starter, inMenu);
    }}>
        {!page && <label className="block">Start with
            <select value={starter} className={input} onChange={e => {
                const value = e.target.value;
                setStarter(value);
                if (!title || title === starters.find(([key]) => key === starter)[1]) {
                    setTitle(value === 'blank' ? '' : starters.find(([key]) => key === value)[1]);
                }
            }}>{starters.map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select>
        </label>}
        <label className="block">Page title
            <input className={input} value={title} maxLength={100} placeholder="Our story" onChange={e => setTitle(e.target.value)} />
        </label>
        <label className="block">Page address
            <span className="mt-1 flex items-center gap-1.5 text-sm font-normal text-slate-500">/pages/
                <input className={input} aria-label="Page address" maxLength={80} value={address}
                    placeholder="our-story" onChange={e => setSlug(e.target.value.toLowerCase())} />
            </span>
        </label>
        {page && page.slug !== address && <p className="text-xs font-normal text-amber-800">Links inside the builder will be updated. Shared links to the old address will stop working when you publish.</p>}
        {!page && <label className="flex items-center gap-2"><input className="h-4 w-4" type="checkbox" checked={inMenu} disabled={menuFull} onChange={e => setInMenu(e.target.checked)} />
            {menuFull ? 'Header menu is full' : 'Add to header menu'}</label>}
        <p className="text-xs font-normal leading-5 text-slate-600">This page will go live with your next publish. Use the link picker to link to it from another page.</p>
        {attempted && problem && <p role="alert" className="text-sm text-rose-700">{problem}</p>}
        <div className="flex flex-wrap items-center justify-end gap-2">
            {page && <button type="button" className="mr-auto min-h-10 text-xs text-rose-700" onClick={() => setRemove(true)}>Remove page</button>}
            <button type="button" className={button} onClick={onClose}>Cancel</button>
            <button className={primary} type="submit">{page ? 'Save page' : 'Create page'}</button>
        </div>
    </form>;
}

function SectionLibrary({ saved, page, onInsert, onRemove }) {
    const [removing, setRemoving] = useState(null);
    return <div className="space-y-3 text-sm">
        <p className="break-words text-slate-600">{saved.length ? 'Insert an independent copy on ' + (page?.title || 'the homepage') + '. Changes to the copy stay on that page.' : 'Select a section and choose “Save section” to reuse it here or on another page.'}</p>
        {saved.map(item => <div key={item.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 p-3">
            <div className="min-w-0 flex-1 basis-28 break-words"><p className="font-semibold">{item.name}</p><p className="text-xs text-slate-500">{item.section.settings?.visualLabel || item.section.type}</p></div>
            {removing === item.id ? <>
                <button type="button" className={button} onClick={() => setRemoving(null)}>Cancel</button>
                <button type="button" className={button + ' text-rose-700'} onClick={() => onRemove(item.id)}>Remove saved copy</button>
            </> : <>
                <button type="button" className={button} onClick={() => onInsert(item.section)}>Insert</button>
                <button type="button" className={button} aria-label={'Remove ' + item.name} onClick={() => setRemoving(item.id)}><Trash2 size={15} /></button>
            </>}
        </div>)}
    </div>;
}

export function WorkspaceDialog({ action, theme, page, onSave, onDelete, onStore, onInsert, onRemove, onClose }) {
    const dialog = useRef(null);
    const [name, setName] = useState((action.section?.title || action.section?.type || '').slice(0, 100));
    useEffect(() => {
        const element = dialog.current;
        element.showModal();
        return () => element.close();
    }, []);
    return <dialog ref={dialog} aria-labelledby="workspace-title" className="fixed inset-0 m-auto max-h-[90dvh] w-[min(94vw,460px)] max-w-none rounded-2xl bg-white text-slate-900 shadow-xl backdrop:bg-slate-950/50"
        onCancel={onClose}>
        <div className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-slate-100 bg-white px-5 py-3">
            <h2 className="font-bold" id="workspace-title">{action.kind === 'page' ? (action.page ? 'Page settings' : 'Add a page') : action.kind === 'save' ? 'Save section' : 'Saved sections'}</h2>
            <button type="button" className={button} aria-label="Close dialog" onClick={onClose}><X size={18} /></button>
        </div>
        <div className="p-5">
            {action.kind === 'page' && <PageForm page={action.page} pages={theme.customPages || []} menuFull={theme.navigation?.length >= MENU_LINK_LIMIT}
                onSave={onSave} onDelete={onDelete} onClose={onClose} />}
            {action.kind === 'save' && <form className="space-y-4" onSubmit={e => {
                e.preventDefault();
                if (name.trim()) onStore(name.trim(), action.section);
            }}>
                <label className="block text-sm font-semibold">Section name<input className={input} value={name} maxLength={100} onChange={e => setName(e.target.value)} /></label>
                <p className="text-sm text-slate-600">Keep a private copy in this store’s draft. Insert it from Saved on any page.</p>
                <button type="submit" disabled={!name.trim()} className={primary}>Save copy</button>
            </form>}
            {action.kind === 'library' && <SectionLibrary saved={theme.savedSections || []} page={page} onInsert={onInsert} onRemove={onRemove} />}
        </div>
    </dialog>;
}
