import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Check, X } from 'lucide-react';
import { getThemeCapabilities } from '@scaleup/storefront-theme';
import { resolvePrebuiltTheme } from '@scaleup/storefront-theme/prebuilt';
import { BuilderButton } from '../builderUi.jsx';
import { MediaTools } from '../media/MediaTools.jsx';
import { getAvailableGalleryThemes } from '../themes/themeAvailability.js';
import { ThemeGalleryPreview } from '../themes/ThemeGallery.jsx';
import { createBuilderSectionId } from '../storeBuilderThemeUtils.js';
import { inlineSectionPresets } from '../storeBuilderConstants.jsx';
import { applyCompatibleColorUpdates, buildBrandColorSet } from '../storeBuilderColorConfig.js';
import { addFeaturedPicks, featuredTarget, industries, recommend } from '../guidedSetup.js';

const steps = ['What do you sell?', 'Choose a theme', 'Add your logo', 'Choose a brand color', 'Feature products', 'Review your storefront'];
const option = active => 'flex min-h-14 items-center justify-between gap-3 rounded-xl border px-4 py-3 text-left text-sm font-semibold ' +
    (active ? 'border-indigo-600 bg-indigo-50 text-indigo-900 ring-1 ring-indigo-600' : 'border-slate-200 bg-white hover:border-indigo-300');

export default function SetupWizard({ theme, themeAvailability, preview, uploading, uploadLogo, onClose, onApply,
    loadProductOptions, productPicker, productOptions }) {
    const dialog = useRef(null);
    const heading = useRef(null);
    const [step, setStep] = useState(0);
    const [industry, setIndustry] = useState('General');
    const [preset, setPreset] = useState('');
    const [logo, setLogo] = useState('');
    const [color, setColor] = useState('');
    const [ids, setIds] = useState([]);
    const [search, setSearch] = useState('');
    const [searched, setSearched] = useState(false);
    const [sectionId] = useState(() => createBuilderSectionId('FeaturedProducts'));
    const { planAccess, products } = preview;
    const [category, suggestedColor] = recommend(industry);
    const recommended = item => category === 'Jewellery' ? item.id === 'jora' : item.industry === category;
    const themes = getAvailableGalleryThemes(themeAvailability).sort((a, b) =>
        Number(recommended(b)) - Number(recommended(a)));
    const base = useMemo(() => preset ? resolvePrebuiltTheme({
        currentTheme: theme, presetId: preset, planAccess, createSectionId: createBuilderSectionId
    }) : theme, [theme, preset, planAccess]);
    const target = featuredTarget(base, getThemeCapabilities(base, planAccess));
    const candidate = useMemo(() => addFeaturedPicks({
        ...base, ...(logo ? { logoUrl: logo } : {}),
        ...(color ? { colors: applyCompatibleColorUpdates(base.colors || {}, buildBrandColorSet(color)) } : {})
    }, target, ids, inlineSectionPresets[0], sectionId), [base, logo, color, target, ids, sectionId]);
    const selectable = (searched ? productOptions : products).filter(product => product.previewCard !== null);
    const last = step === steps.length - 1;

    useLayoutEffect(() => {
        const node = dialog.current;
        const trigger = document.activeElement;
        node.showModal();
        return () => { node.close(); trigger?.focus?.({ preventScroll: true }); };
    }, []);
    useLayoutEffect(() => {
        heading.current.focus({ preventScroll: true });
        heading.current.parentElement.scrollTop = 0;
    }, [step]);

    return <dialog ref={dialog} aria-labelledby="setup-step" className="fixed inset-0 m-auto w-[min(94vw,640px)] max-w-none rounded-2xl bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-slate-950/50"
        onCancel={event => { event.preventDefault(); if (!uploading) onClose(); }}>
        <div className="flex max-h-[90dvh] flex-col">
            <header className="border-b border-slate-200 px-5 pb-4 pt-3">
                <div className="flex items-center justify-between">
                    <span className="text-sm font-bold text-indigo-700">Store setup · Step {step + 1} of {steps.length}</span>
                    <button type="button" disabled={uploading} aria-label="Close setup" className="grid size-11 place-items-center rounded-lg hover:bg-slate-100" onClick={onClose}><X size={18} /></button>
                </div>
                <progress aria-label="Setup progress" className="block h-1.5 w-full overflow-hidden rounded-full accent-indigo-600" value={step + 1} max={steps.length} />
            </header>
            <section className="min-h-0 space-y-4 overflow-y-auto p-5 text-sm">
                <h2 ref={heading} tabIndex={-1} id="setup-step" className="text-xl font-bold tracking-tight outline-none">{steps[step]}</h2>
                {step === 0 && <>
                    <p>We’ll suggest a theme and color for your store. You can skip any step. Changes go into your draft only after you apply them.</p>
                    <div className="grid grid-cols-2 gap-2">{industries.map(name => <button type="button" key={name}
                        aria-pressed={industry === name} className={option(industry === name)} onClick={() => setIndustry(name)}>
                        {name}{industry === name && <Check size={17} />}
                    </button>)}</div>
                </>}
                {step === 1 && <>
                    <p>Choose a starting design. Your products, navigation and policies stay in place.</p>
                    <button type="button" className={option(!preset) + ' w-full'} aria-pressed={!preset} onClick={() => setPreset('')}>Keep current design{!preset && <Check size={17} />}</button>
                    <div className="grid gap-2 sm:grid-cols-2">{themes.map(item =>
                        <button type="button" key={item.id} className={option(preset === item.id)} aria-pressed={preset === item.id} onClick={() => setPreset(item.id)}>
                            <span>{item.name}<span className="mt-1 block text-xs font-normal">{recommended(item) ? 'Recommended · ' : ''}{item.style}</span></span>
                            <span className="flex shrink-0 -space-x-1">{[item.presentation.colors.background, item.presentation.colors.accent, item.presentation.colors.foreground].map((value, i) =>
                                <span key={i} className="size-4 rounded-full border border-slate-200" style={{ backgroundColor: value }} />)}</span>
                        </button>)}</div>
                </>}
                {step === 2 && <>
                    <p>Use your existing logo or choose an image. You can also continue with your store name.</p>
                    {candidate.logoUrl && <img src={candidate.logoUrl} alt="Proposed store logo" className="max-h-24 max-w-full rounded-lg border p-2 object-contain" />}
                    <label className="block font-bold">Upload logo
                        <input type="file" className="mt-2 block w-full rounded-lg border p-3 font-normal" disabled={uploading} accept="image/png,image/jpeg,image/webp" onChange={event => uploadLogo(event, 'storefront', setLogo)} />
                    </label>
                    <MediaTools label="Store logo" value={candidate.logoUrl} target="storefront" preset="original" onChoose={setLogo} />
                    {uploading && <p role="status">Uploading logo…</p>}
                    {logo && <button type="button" className="text-indigo-700 underline" onClick={() => setLogo('')}>Undo logo change</button>}
                </>}
                {step === 3 && <>
                    <p>Use the theme palette or choose a color for buttons, links and highlights.</p>
                    <button type="button" className={option(!color)} aria-pressed={!color} onClick={() => setColor('')}>Keep theme colors</button>
                    <div className="flex flex-wrap gap-3">{[...new Set([suggestedColor, '#4338ca', '#0f766e', '#be185d', '#1e293b'])].map(hex =>
                        <button key={hex} type="button" aria-pressed={color === hex} className="size-12 rounded-full border-2 border-white shadow ring-indigo-400 aria-pressed:ring-2" style={{ backgroundColor: hex }}
                            aria-label={hex === suggestedColor ? 'Recommended color for ' + industry : 'Use ' + hex} onClick={() => setColor(hex)}>
                            {color === hex && <Check size={20} className="mx-auto text-white" />}
                        </button>)}</div>
                    <label className="flex items-center gap-3">Custom brand color<input type="color" value={color || suggestedColor} className="size-11" onChange={event => setColor(event.target.value)} /></label>
                    <p>Suggested for {industry} · {suggestedColor}</p>
                </>}
                {step === 4 && (target == null ? <p>There’s no editable featured row available. Your product layout will stay as it is.</p> : <>
                    <p>Add picks to {base.homepageSections?.[target]?.title || 'a new Featured products section'}. Existing picks will stay in place.</p>
                    <form className="flex gap-2" onSubmit={event => {
                        event.preventDefault();
                        setSearched(true);
                        loadProductOptions({ search: search.trim(), category: 'All' });
                    }}>
                        <input type="search" aria-label="Find products for setup" className="min-w-0 flex-1 rounded-lg border p-2" value={search} onChange={event => setSearch(event.target.value)} placeholder="Product name" />
                        <BuilderButton type="submit" disabled={productPicker.loading} variant="secondary">Search</BuilderButton>
                    </form>
                    <p aria-live="polite">{ids.length} selected</p>
                    {!selectable.length && <p>{productPicker.loading ? 'Loading…' : 'No matching products. You can add products after setup.'}</p>}
                    {selectable.map(item => <label key={item._id} className="flex min-h-12 cursor-pointer items-center gap-3 rounded-lg border p-3">
                        <input type="checkbox" className="size-5" checked={ids.includes(item._id)} onChange={event => setIds(event.target.checked ? [...ids, item._id] : ids.filter(id => id !== item._id))} />
                        {item.title}
                    </label>)}
                    {searched && productPicker.page < productPicker.pages && <BuilderButton variant="secondary" disabled={productPicker.loading} onClick={() => loadProductOptions({ page: productPicker.page + 1, append: true })}>Load more</BuilderButton>}
                </>)}
                {last && <>
                    <p>Apply these choices to an unpublished draft. Check the preview and use Publish when you’re ready.</p>
                    <div className="overflow-hidden rounded-xl border bg-slate-50 p-2">
                        <ThemeGalleryPreview {...preview} theme={candidate} device="mobile" />
                    </div>
                </>}
            </section>
            <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 p-4">
                {step > 0 ? <BuilderButton variant="secondary" disabled={uploading} onClick={() => setStep(step - 1)}><ArrowLeft size={15} /> Back</BuilderButton>
                    : <button type="button" className="min-h-11 text-sm text-slate-600 underline" onClick={onClose}>Skip and edit manually</button>}
                <BuilderButton disabled={uploading} onClick={() => last ? onApply(candidate) : setStep(step + 1)}>{last ? 'Apply to draft' : 'Continue'}</BuilderButton>
            </footer>
        </div>
    </dialog>;
}
