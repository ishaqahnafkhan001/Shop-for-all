import { useContext, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Crop, Images, X } from 'lucide-react';
import { BuilderButton, inputClass } from '../builderUi.jsx';
import CropEditor from './CropEditor.jsx';
import { MediaContext } from './mediaContext.js';

const buttonClass = 'inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2 text-xs font-bold text-slate-700 hover:border-indigo-300 disabled:opacity-50';
const statusLabels = { temporary: 'Temporary', retired: 'Previously published', active: 'Published' };

function MediaResults({ search, selected, setSelected }) {
    const { api } = useContext(MediaContext);
    const [cursors, setCursors] = useState(['']);
    const [result, setResult] = useState(null);
    const [retry, setRetry] = useState(0);
    const before = cursors.at(-1);

    useEffect(() => {
        const controller = new AbortController();
        const { signal } = controller;
        const timer = setTimeout(async () => {
            try {
                const { data } = await api.get('/store-builder/admin/assets', { params: { search, before }, signal });
                if (!signal.aborted) setResult(data.data);
            } catch {
                if (!signal.aborted) setResult({ error: true });
            }
        }, search ? 240 : 0);
        return () => { clearTimeout(timer); controller.abort(); };
    }, [api, search, before, retry]);

    const changePage = next => {
        setResult(null);
        setSelected(null);
        setCursors(next);
    };

    if (!result) return <p role="status" className="p-6 text-sm">Loading images…</p>;
    if (result.error) return <div role="alert" className="space-y-3 p-4 text-sm">
        <p>Could not load your library. Check your connection and try again.</p>
        <BuilderButton variant="secondary" onClick={() => { setResult(null); setRetry(retry + 1); }}>Try again</BuilderButton>
    </div>;
    return <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
        {result.images.length ? <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4">
            {result.images.map(asset => {
                const name = asset.originalName || asset.target + ' image';
                return <button key={asset._id} type="button" aria-label={name} aria-pressed={selected?._id === asset._id}
                    onClick={() => setSelected({ ...asset, name })}
                    className="min-w-0 rounded-xl border-2 border-slate-200 p-1.5 text-left hover:border-indigo-300 aria-pressed:border-indigo-600 aria-pressed:bg-indigo-50">
                    <img src={asset.url} loading="lazy" referrerPolicy="no-referrer" alt="" className="h-24 w-full rounded-lg bg-slate-100 object-contain" />
                    <span className="mt-1 block truncate text-xs font-bold" title={name}>{name}</span>
                    <span className="block text-xs text-slate-500">
                        {asset.width && asset.height ? asset.width + ' × ' + asset.height + ' · ' : ''}{statusLabels[asset.status]}
                    </span>
                </button>;
            })}
        </div> : <p role="status" className="rounded-xl bg-slate-50 p-5 text-sm">
            {search ? 'No images match your search.' : 'No images yet. Upload an image in the builder or choose a file to crop.'}
        </p>}
        {(before || result.next) && <div className="mt-3 flex items-center justify-between text-sm">
            <BuilderButton variant="secondary" disabled={!before} onClick={() => changePage(cursors.slice(0, -1))}>Previous</BuilderButton>
            <span>Page {cursors.length}</span>
            <BuilderButton variant="secondary" disabled={!result.next} onClick={() => changePage([...cursors, result.next])}>Next</BuilderButton>
        </div>}
    </div>;
}

function MediaDialog({ label, preset, target, initialSource, onChoose, close }) {
    const { uploadLogo, uploadImage, disabled } = useContext(MediaContext);
    const dialog = useRef(null);
    const titleId = useId();
    const [search, setSearch] = useState('');
    const [selected, setSelected] = useState(null);
    const [source, setSource] = useState(initialSource);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');

    useLayoutEffect(() => {
        const node = dialog.current;
        const trigger = document.activeElement;
        node.showModal();
        return () => {
            node.close();
            trigger?.focus?.({ preventScroll: true });
        };
    }, []);

    useEffect(() => () => {
        if (source?.local) URL.revokeObjectURL(source.url);
    }, [source]);

    const chooseFile = event => {
        const file = event.target.files[0];
        event.target.value = '';
        if (!file) return;
        if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 10 * 1024 ** 2) {
            setError('Choose a PNG, JPG or WebP image up to 10 MB.');
            return;
        }
        setError('');
        setSource({ name: file.name, url: URL.createObjectURL(file), local: true });
    };

    const applyImage = url => { onChoose(url); close(); };
    const save = file => target ? uploadLogo(file, target, applyImage) : uploadImage(file, applyImage);
    return <dialog ref={dialog} aria-labelledby={titleId}
        onKeyDown={event => event.stopPropagation()}
        onCancel={event => { event.preventDefault(); event.stopPropagation(); if (!saving) close(); }}
        className="fixed inset-0 m-auto w-[min(96vw,800px)] max-w-none overflow-hidden rounded-2xl bg-white p-0 text-slate-900 shadow-xl backdrop:bg-slate-950/50">
        <div className="flex max-h-[90dvh] flex-col">
            <div className="flex items-center justify-between gap-3 border-b px-4 py-2">
                <div>
                    <h2 className="text-lg font-bold" id={titleId}>{source ? 'Edit image' : 'Media library'}</h2>
                    <p className="text-xs text-slate-600">{label}</p>
                </div>
                <button type="button" disabled={saving} aria-label="Close media tools" className="grid size-11 place-items-center rounded-lg hover:bg-slate-100" onClick={close}><X size={18} /></button>
            </div>
            {source ? <CropEditor source={source} preset={preset} target={target} saving={saving} setSaving={setSaving}
                onSave={save} onBack={() => setSource(null)} /> : <>
                <div className="space-y-2 px-4 pt-3">
                    <div className="flex flex-wrap items-center gap-2">
                        <input type="search" className={inputClass + ' flex-1 basis-44'} maxLength={80} placeholder="Search by filename"
                            aria-label="Search media" value={search} onChange={event => { setSelected(null); setSearch(event.target.value); }} />
                        <label className={buttonClass + ' cursor-pointer focus-within:ring-2 focus-within:ring-indigo-500'}>
                            <Crop size={16} /> Crop a file
                            <input type="file" className="sr-only" accept="image/png,image/jpeg,image/webp" onChange={chooseFile} />
                        </label>
                    </div>
                    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
                    <p className="text-xs text-slate-500">Choose a Store Builder upload. Unused temporary and previously published images may expire.</p>
                </div>
                <MediaResults key={search} search={search.trim()} selected={selected} setSelected={setSelected} />
                <div className="flex flex-wrap items-center justify-end gap-2 border-t p-3">
                    <BuilderButton variant="secondary" disabled={!selected || disabled} onClick={() => setSource(selected)}>Edit image</BuilderButton>
                    <BuilderButton disabled={!selected || disabled} onClick={() => applyImage(selected.url)}>Use image</BuilderButton>
                </div>
            </>}
        </div>
    </dialog>;
}

export function MediaTools({ label, value, target, preset = 'desktop', onChoose, disabled, editOnly = false }) {
    const media = useContext(MediaContext);
    const [open, setOpen] = useState('');
    if (!media) return null;
    const locked = disabled || media.disabled;
    return <div className="flex flex-wrap items-center gap-2">
        {!editOnly && <button type="button" aria-label={'Media library for ' + label} disabled={locked} className={buttonClass}
            onClick={() => setOpen('library')}><Images size={15} /> Media library</button>}
        {value && <button type="button" aria-label={'Edit image for ' + label} disabled={locked} className={buttonClass}
            onClick={() => setOpen('edit')}><Crop size={15} /> Edit image</button>}
        {open && <MediaDialog label={label} target={target} preset={preset} initialSource={open === 'edit' ? { url: value, name: label } : null}
            onChoose={onChoose} close={() => setOpen('')} />}
    </div>;
}
