import { useState } from 'react';
import { BuilderButton } from './builderUi.jsx';
import { publicationChanges } from './publicationReview.js';
import { formatBuilderDate } from './storeBuilderThemeUtils.js';

export function DraftRecovery({ recovery, revision, onDiscard, onRestore }) {
    const [selected, setSelected] = useState(0);
    const [keepSettings, setKeepSettings] = useState(true);
    const { choices, published } = recovery;
    const choice = choices[selected] || choices[0];
    const preserve = choice.stale && keepSettings;
    const document = preserve ? {
        ...published,
        theme: { ...choice.document.theme, policies: published.theme.policies, seo: published.theme.seo }
    } : choice.document;
    const changes = publicationChanges(published, document);
    return (
        <section aria-label="Recover unpublished changes" className="mx-auto max-w-4xl p-4">
            <div className="space-y-3 rounded-lg border border-blue-200 bg-blue-50 p-4 text-sm text-blue-950">
                <h2 className="font-black">Unpublished draft found</h2>
                <p>Editing is paused. Choose which draft to open or discard the saved changes to start from the live store.</p>
                {choices.length > 1 && <label className="block font-semibold">Recovery copy
                    <select className="ml-2 rounded border bg-white p-2" value={selected} onChange={event => setSelected(Number(event.target.value))}>
                        {choices.map((copy, index) => <option key={copy.source} value={index}>{copy.source === 'server' ? 'Server' : 'This device'} · {formatBuilderDate(copy.time)}</option>)}
                    </select>
                </label>}
                <p>{choice.source === 'server' ? 'Server draft' : 'Device draft'} · {formatBuilderDate(choice.time) || 'Earlier session'} · Based on revision {choice.version ?? 0}</p>
                {choice.stale && <>
                    <p className="font-semibold">The live store has changed to revision {revision}. Review the differences before restoring this older draft.</p>
                    <label className="flex items-center gap-2"><input type="checkbox" checked={keepSettings} onChange={event => setKeepSettings(event.target.checked)} /> Keep current policies, SEO, search aliases and storewide discount</label>
                </>}
                {!!changes.length && <ul className="list-disc space-y-1 pl-5">{changes.map(change =>
                    <li key={change.id || change.area + change.message}><strong>{change.area}</strong> {change.message}</li>)}</ul>}
                <div className="flex flex-wrap gap-2">
                    <BuilderButton onClick={() => onRestore(choice, document)}>Restore draft</BuilderButton>
                    <BuilderButton variant="secondary" onClick={onDiscard}>Discard</BuilderButton>
                </div>
            </div>
        </section>
    );
}
