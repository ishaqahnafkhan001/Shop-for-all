import { useLinkRowKeys } from './useLinkRowKeys.js';
import { MENU_LINK_LIMIT } from '../storeBuilderLinks.js';
import { getThemeCapabilities } from '@scaleup/storefront-theme';
import { ChevronDown, ChevronUp, GripVertical, Link, Plus, Trash2, Upload } from 'lucide-react';
import { MediaTools } from '../media/MediaTools.jsx';
import { BuilderButton, BuilderCard, BuilderInput, BuilderSelect, BuilderToggle, SettingsGroup, inputClass } from '../builderUi.jsx';
import { LinkPicker } from './LinkPicker.jsx';
import { headerVariantOptions } from '../storeBuilderConstants.jsx';

function NestedLinks({ item, index, addNavigationChild, updateNavigationChild, removeNavigationChild }) {
    const [rowKeys, moveKey] = useLinkRowKeys(MENU_LINK_LIMIT);
    const remove = childIndex => {
        moveKey(childIndex);
        removeNavigationChild(index, childIndex);
    };
    return (
        <div className="mt-3 rounded-lg bg-slate-50 p-3">
            <div className="mb-3 flex items-center justify-between gap-3">
                <div><p className="text-xs font-bold uppercase tracking-wide text-slate-500">Nested menu links ({item.children?.length || 0}/{MENU_LINK_LIMIT})</p><p className="text-xs text-slate-500">Group related pages under this link.</p></div>
                <BuilderButton type="button" variant="subtle" disabled={item.children?.length >= MENU_LINK_LIMIT} onClick={() => addNavigationChild(index)}><Plus size={14} /> Add sub link</BuilderButton>
            </div>
            {(item.children || []).length === 0 ? <p className="rounded-lg border border-dashed border-slate-300 bg-white px-3 py-2 text-xs text-slate-500">No sub links yet.</p> : (
                <div className="space-y-2">{(item.children || []).map((child, childIndex) => (
                    <div key={rowKeys[childIndex]} className="space-y-2 rounded-lg border border-slate-200 bg-white p-2">
                        <div className="flex items-center gap-2">
                            <input data-field-path={`navigation.${index}.children.${childIndex}.label`} value={child.label || ''} onChange={event => updateNavigationChild(index, childIndex, 'label', event.target.value)} placeholder="Sub label" className={inputClass} aria-label="Sub menu label" />
                            <button type="button" aria-label="Delete sub link" onClick={() => remove(childIndex)} className="rounded-lg border border-red-200 px-3 text-red-600 hover:bg-red-50"><Trash2 size={15} /></button>
                        </div>
                        <LinkPicker label="Sub menu destination" path={`navigation.${index}.children.${childIndex}.url`}
                            value={child.url || ''} onChange={url => updateNavigationChild(index, childIndex, 'url', url)} />
                    </div>
                ))}</div>
            )}
        </div>
    );
}

export function NavigationEditor({
    theme,
    setTheme,
    uploadingLogo,
    onLogoUpload,
    addNavigation,
    addNavigationDropdown,
    moveNavigation,
    removeNavigation,
    updateNavigation,
    addNavigationChild,
    updateNavigationChild,
    removeNavigationChild,
    capabilities = getThemeCapabilities(theme)
}) {
    const links = theme.navigation || [];
    const full = links.length >= MENU_LINK_LIMIT;
    const [rowKeys, moveKey] = useLinkRowKeys(MENU_LINK_LIMIT);
    const move = (index, direction) => {
        moveKey(index, index + direction);
        moveNavigation(index, direction);
    };
    const remove = (index) => {
        moveKey(index);
        removeNavigation(index);
    };

    return (
        <BuilderCard
            title="Header & menu"
            description={`${links.length} of ${MENU_LINK_LIMIT} links. Choose a store destination or enter a full URL.`}
            icon={Link}
            actions={<div className="flex flex-wrap gap-2"><BuilderButton type="button" variant="secondary" disabled={full} onClick={addNavigation}><Plus size={16} /> Add link</BuilderButton><BuilderButton type="button" variant="secondary" disabled={full} onClick={addNavigationDropdown}><Plus size={16} /> Add dropdown</BuilderButton></div>}
        >
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <p className="mb-3 text-xs font-black uppercase tracking-wide text-slate-400">Store logo</p>
                <BuilderInput label="Logo URL" data-field-path="logoUrl" value={theme.logoUrl || ''} onChange={event => setTheme(previous => ({ ...previous, logoUrl: event.target.value }))} placeholder="https://..." help="Paste a public image URL or upload a logo file." />
                <label className="mt-3 inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 focus-within:ring-2 focus-within:ring-indigo-500">
                    <Upload size={16} />{uploadingLogo ? 'Uploading...' : 'Upload storefront logo'}
                    <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" disabled={uploadingLogo} onChange={event => onLogoUpload(event, 'storefront')} />
                </label>
                <MediaTools label="Store logo" value={theme.logoUrl} target="storefront" preset="original"
                    onChoose={logoUrl => setTheme(previous => ({ ...previous, logoUrl }))} />
            </div>
            {links.map((item, index) => (
                <div key={rowKeys[index] ?? index} className="rounded-lg border border-slate-200 p-3">
                    <div className="mb-3 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-slate-400"><GripVertical size={15} />Link {index + 1}</div>
                        <div className="flex items-center gap-1">
                            <button type="button" aria-label="Move link up" onClick={() => move(index, -1)} disabled={index === 0} className="rounded-md p-2 text-slate-500 hover:bg-slate-100 disabled:opacity-30"><ChevronUp size={16} /></button>
                            <button type="button" aria-label="Move link down" onClick={() => move(index, 1)} disabled={index === (theme.navigation || []).length - 1} className="rounded-md p-2 text-slate-500 hover:bg-slate-100 disabled:opacity-30"><ChevronDown size={16} /></button>
                            <button type="button" aria-label="Delete link" onClick={() => remove(index)} className="rounded-md p-2 text-red-500 hover:bg-red-50"><Trash2 size={16} /></button>
                        </div>
                    </div>
                    <div className="space-y-3">
                        <BuilderInput label="Label" data-field-path={`navigation.${index}.label`} value={item.label || ''} onChange={event => updateNavigation(index, 'label', event.target.value)} placeholder="Shop" error={item.url && !item.label ? 'Add a label for this link.' : ''} />
                        <LinkPicker label="Link destination" path={`navigation.${index}.url`} value={item.url || ''}
                            onChange={url => updateNavigation(index, 'url', url)} />
                        <BuilderToggle label="Wide desktop menu" data-field-path={`navigation.${index}.megaMenu`} checked={Boolean(item.megaMenu)} onChange={() => updateNavigation(index, 'megaMenu', !item.megaMenu)} />
                    </div>
                    <NestedLinks
                        item={item}
                        index={index}
                        addNavigationChild={addNavigationChild}
                        updateNavigationChild={updateNavigationChild}
                        removeNavigationChild={removeNavigationChild}
                    />
                </div>
            ))}
            <SettingsGroup title="Appearance" hint="Header layout">
                <BuilderSelect
                    label="Header layout" data-field-path="header.variant"
                    value={theme.header?.variant || 'standard'}
                    onChange={event => setTheme(previous => ({ ...previous, header: { ...(previous.header || {}), variant: event.target.value } }))}
                    disabled={!capabilities.header.merchantSelectable}
                    help={capabilities.header.merchantSelectable ? 'Changes the desktop composition while keeping the same navigation and mobile drawer.' : capabilities.header.reason}
                >
                    {headerVariantOptions.filter(option => capabilities.header.allowed.includes(option.value)).map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
                </BuilderSelect>
            </SettingsGroup>
        </BuilderCard>
    );
}

export default NavigationEditor;
