import { useLayoutEffect, useRef, useState } from 'react';
import { Sparkles, X } from 'lucide-react';
import { getThemeCapabilities } from '@scaleup/storefront-theme';
import API from '../../../../api/api.js';
import { useAiOperation } from '../../../../hooks/useAiOperation.js';
import CreditRefresh from './CreditRefresh.jsx';
import { applyDesign, designTargets, layouts, palettes, templateFor } from './designProposal.js';

const field = 'mt-1 block min-h-11 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2 text-base font-normal text-slate-900';
const secondary = 'min-h-11 rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50';
const primary = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-indigo-700 px-4 text-sm font-bold text-white hover:bg-indigo-800 disabled:opacity-50';
const copyFields = [['headline', 'Headline', 70], ['description', 'Description', 160], ['button', 'Button text', 32]];
const sessionKey = item => JSON.stringify([item.pageId, item.targetId]);

function Choice({ label, checked, toggle, children }) {
    return <div className={'min-w-0 rounded-xl border p-3 ' + (checked ? 'border-indigo-200 bg-indigo-50/40' : 'border-slate-200')}>
        <label className="flex min-h-8 cursor-pointer items-center gap-2 text-sm font-bold">
            <input type="checkbox" className="h-4 w-4" checked={!!checked} onChange={toggle} />{label}
        </label>
        {children}
    </div>;
}

// Keep the operation hook (including its original request ID) alive only for
// open or unresolved requests. Re-read each target from the current draft.
export default function DesignAssistant({ pages = [], page, open = true, onApply, onClose, ...props }) {
    const [pending, setPending] = useState([]);
    const [choice, setChoice] = useState(null);
    const targetsFor = item => designTargets(props.theme, item, props.planAccess, props.branding);
    const targets = targetsFor(page);
    const last = pending.find(item => item.pageId === page?.id);
    const targetId = choice?.targetId || last?.targetId;
    const selected = targets.find(item => item.id === targetId);
    const target = selected || targets[0];
    const current = { pageId: page?.id, targetId: target.id };
    const sessions = pending.flatMap(item => {
        if (open && item.pageId === current.pageId && item.targetId === current.targetId) return [];
        const owner = item.pageId && pages.find(candidate => candidate.id === item.pageId);
        if (item.pageId && !owner) return [];
        const original = targetsFor(owner).find(t => t.id === item.targetId);
        return original ? [{ item, owner, target: original }] : [];
    });
    const others = sessions.map(s => s.item);
    const retain = preserve => {
        const next = preserve ? [current, ...others] : others;
        setPending(next);
        return next.length > 0;
    };
    if (open) sessions.push({ item: current, owner: page, target });
    // Opening a pending request must not move its mounted hook among siblings.
    // React Strict Mode replays effect cleanup on moves, cancelling the result.
    sessions.sort((a, b) => sessionKey(a.item).localeCompare(sessionKey(b.item)));
    return sessions.map(({ item, owner, target: sessionTarget }) => {
        return <AssistantDialog key={sessionKey(item)} {...props}
            page={owner} targets={targets} target={sessionTarget} open={item === current}
            missingTarget={Boolean(targetId && !selected)} initial={choice}
            onSwitch={(id, preserve, fields) => {
                retain(preserve);
                setChoice({ targetId: id, ...fields });
            }}
            onClose={preserve => {
                setChoice(null);
                onClose(retain(preserve));
            }}
            onApply={(nextTheme, preserve) => {
                setChoice(null);
                onApply(nextTheme, retain(preserve));
            }} />;
    });
}

function AssistantDialog({ shopKey, theme, shopName, planAccess, branding, products = [], page, targets, target,
    initial, missingTarget, onApply, onClose, onSwitch, open }) {
    const dialog = useRef(null);
    const review = useRef(null);
    const [goal, setGoal] = useState(initial?.goal || 'discover');
    const [brief, setBrief] = useState(initial?.brief || '');
    const [language, setLanguage] = useState(initial?.language || 'auto');
    const [proposal, setProposal] = useState(null);
    const [selected, setSelected] = useState({});
    const input = { expectedShopId: shopKey, goal, brief: brief.trim(), language, target: target.kind };
    const operation = useAiOperation({ feature: 'store.design', entity: page?.id ?? null, input: { ...input, targetId: target.id } });
    const caps = getThemeCapabilities(theme, planAccess);
    const copy = target.kind === 'style' ? [] : copyFields.filter(([key]) => Object.hasOwn(target, key));
    const layout = proposal && layouts[proposal.layout];
    const palette = proposal && palettes.find(option => option.name === proposal.palette);
    const active = proposal && (proposal.local || operation.canApply()) && proposal.targetId === target.id;
    const invalid = proposal && copy.some(([key, , limit]) => selected[key] && (!proposal[key]?.trim() || proposal[key].length > limit));
    const canApply = active && !invalid && Object.values(selected).some(Boolean);
    const retryable = operation.state === 'retryable' || operation.state === 'cancelled';
    const dismiss = () => {
        // A local preview must not cover a pending request when reopened.
        if (proposal?.local) setProposal(null);
        onClose(operation.loading || retryable);
    };

    useLayoutEffect(() => {
        if (!open) return;
        const node = dialog.current;
        const trigger = document.activeElement;
        node.showModal();
        if (initial) node.querySelector('select')?.focus({ preventScroll: true });
        return () => { node.close(); trigger?.focus?.({ preventScroll: true }); };
    }, [open, initial]);
    useLayoutEffect(() => {
        if (open && active) review.current?.focus();
    }, [active, open]);

    const show = (suggestion, local) => {
        setProposal({ ...suggestion, local, targetId: target.id });
        setSelected(copy.length ? Object.fromEntries(copy.map(([key]) => [key, key !== 'button' || target.suggestButton])) : { palette: true });
    };
    const generate = async retry => {
        setProposal(null);
        const response = await (retry ? operation.retry() : operation.run(options =>
            API.post('/store-builder/admin/design/ai-suggest', input, { ...options, timeout: 75000 })));
        if (response?.data?.data?.suggestion) show(response.data.data.suggestion, false);
    };
    const toggle = key => () => setSelected(prev => ({ ...prev, [key]: !prev[key] }));

    if (!open) return null;
    return <dialog ref={dialog} aria-labelledby="assistant-title" onCancel={dismiss}
        className="fixed inset-0 m-auto max-h-[92dvh] w-[min(94vw,660px)] max-w-none rounded-2xl bg-white text-slate-900 shadow-xl backdrop:bg-slate-950/50">
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-100 bg-white px-4 py-3">
            <h2 id="assistant-title" className="flex items-center gap-2 font-bold"><Sparkles size={18} aria-hidden /> AI design assistant</h2>
            <button type="button" aria-label="Close assistant" className="grid h-11 w-11 place-items-center rounded-lg hover:bg-slate-100" onClick={dismiss}><X size={18} /></button>
        </div>
        <div className="space-y-4 p-4 sm:p-5">
            {!active && <>
                <p className="text-sm text-slate-600">Get ideas for your store, then choose what to keep. Your draft stays unchanged until you apply them.</p>
                {missingTarget && <p role="alert" className="text-sm text-amber-900">The previous section or slide is unavailable. Choose a target for a new suggestion.</p>}
                <fieldset className="grid min-w-0 gap-3 text-sm font-semibold sm:grid-cols-2" disabled={operation.loading}>
                    <label className="min-w-0 sm:col-span-2">Edit suggestions for
                        <select className={field} value={target.id}
                            onChange={e => onSwitch(e.target.value, retryable, { goal, brief, language })}>
                            {targets.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}
                        </select>
                    </label>
                    {target.kind === 'style' && <p className="text-xs font-normal text-slate-600 sm:col-span-2">Add an unlocked banner or text section for copy suggestions on this page.</p>}
                    <label className="min-w-0">Goal
                        <select className={field} value={goal} onChange={e => setGoal(e.target.value)}>
                            <option value="discover">Highlight products</option>
                            <option value="story">Introduce my store</option>
                            <option value="browse">Make browsing easier</option>
                        </select>
                    </label>
                    <label className="min-w-0">AI language
                        <select className={field} value={language} onChange={e => setLanguage(e.target.value)}>
                            <option value="auto">Brand default</option><option value="en">English</option><option value="bn">Bangla</option>
                            <option value="banglish">Banglish</option><option value="mixed">Bangla and English</option>
                        </select>
                    </label>
                    <label className="sm:col-span-2">AI brief (optional)
                        <textarea maxLength={220} rows={2} className={field} value={brief} onChange={e => setBrief(e.target.value)}
                            placeholder="Highlight everyday essentials in a friendly tone." />
                    </label>
                </fieldset>
                <p className="text-xs leading-5 text-slate-600">AI uses your brief, brand preferences, store name and a sample of public product names and categories. Leave out private details and links. A successful generation uses one shared AI credit.</p>
                {(!operation.access.allowed || operation.error) && <p role="alert" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{operation.error || operation.access.message}</p>}
                {['pending', 'exhausted'].includes(operation.access.reason) && <CreditRefresh shopKey={shopKey} />}
                <div className="flex flex-wrap gap-2">
                    {retryable
                        ? <button type="button" className={primary} onClick={() => generate(true)}>Retry request</button>
                        : <button type="button" className={primary} disabled={!operation.access.allowed || operation.loading} onClick={() => generate(false)}>
                            {operation.loading ? 'Generating…' : 'Generate with AI'}
                        </button>}
                    {operation.loading && <button type="button" className={secondary} onClick={operation.cancel}>Cancel request</button>}
                    <button type="button" className={secondary} disabled={operation.loading} onClick={() => show(templateFor(goal, shopName, products), true)}>Use built-in template</button>
                </div>
                <p className="text-xs text-slate-500">The English template uses your goal locally. It skips the AI brief and costs no credits.</p>
            </>}
            {active && <>
                <div>
                    <h3 ref={review} tabIndex={-1} className="font-bold">{proposal.local ? 'Built-in template · No AI used' : 'AI suggestion · Review before applying'}</h3>
                    <p className="mt-1 break-words text-sm text-slate-700">{proposal.explanation}</p>
                    <p className="mt-2 break-words text-xs font-semibold text-indigo-700">{target.label}</p>
                </div>
                {copy.map(([key, label, limit]) => {
                    const Input = key === 'description' ? 'textarea' : 'input';
                    return <Choice key={key} label={label} checked={selected[key]} toggle={toggle(key)}>
                        <p className="mt-1 break-words text-xs text-slate-500">Current · {target[key] || 'Empty'}</p>
                        {key === 'button' && <p className="mt-1 break-all text-xs text-slate-700">
                            Links to {target.destination}. {!target.suggestButton && 'Check that the wording matches this destination before applying.'}
                        </p>}
                        <Input aria-label={'Suggested ' + label.toLowerCase()} className={field} maxLength={limit} value={proposal[key]}
                            onChange={e => {
                                const value = e.target.value;
                                setProposal(prev => ({ ...prev, [key]: value }));
                                setSelected(prev => ({ ...prev, [key]: true }));
                            }} />
                    </Choice>;
                })}
                <div className="grid gap-3 sm:grid-cols-2">
                    {palette && <Choice label="Store colors" checked={selected.palette} toggle={toggle('palette')}>
                        <p className="mb-2 text-sm">{palette.name}</p>
                        <div className="flex overflow-hidden rounded-lg border border-slate-200">{palette.swatches.map(color =>
                            <span key={color} title={color} className="h-8 flex-1" style={{ backgroundColor: color }} />)}</div>
                    </Choice>}
                    {layout && caps.layout.editable && <Choice label="Store layout" checked={selected.layout} toggle={toggle('layout')}>
                        <p className="text-sm">{layout.label}</p>
                        <p className="mt-1 text-xs leading-5 text-slate-600">
                            {layout.columns === 4 ? '4 product columns from 1280 px, 3 on smaller desktops' : layout.columns + ' desktop product columns'} · {layout.gap} spacing
                        </p>
                    </Choice>}
                </div>
                <p className="text-xs leading-5 text-slate-600">Colors and spacing apply throughout the store. Existing links and images stay in place. You can undo the change in the builder.</p>
                {invalid && <p role="alert" className="text-sm text-rose-700">Fill in or deselect each empty field.</p>}
            </>}
        </div>
        {active && <div className="sticky bottom-0 flex flex-wrap justify-end gap-2 border-t border-slate-100 bg-white p-3">
            <button className={secondary} type="button" onClick={() => setProposal(null)}>Back</button>
            <button className={primary} type="button" disabled={!canApply} onClick={() => {
                const next = applyDesign({ theme, page, planAccess, branding, target, suggestion: proposal, selected });
                if (proposal.local) setProposal(null);
                onApply(next, retryable);
            }}>Apply to draft</button>
        </div>}
    </dialog>;
}
