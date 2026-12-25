import { useLinkRowKeys } from './useLinkRowKeys.js';
import { FOOTER_LINK_LIMIT } from '../storeBuilderLinks.js';
import { LinkPicker } from './LinkPicker.jsx';
import { FileText, Plus, Trash2 } from 'lucide-react';
import { BuilderButton, BuilderCard, BuilderInput, BuilderTextarea, SettingsGroup } from '../builderUi.jsx';

const socialFields = [
    { key: 'facebookUrl', label: 'Facebook URL', placeholder: 'https://facebook.com/your-store' },
    { key: 'instagramUrl', label: 'Instagram URL', placeholder: 'https://instagram.com/your-store' },
    { key: 'twitterUrl', label: 'X / Twitter URL', placeholder: 'https://x.com/your-store' },
    { key: 'youtubeUrl', label: 'YouTube URL', placeholder: 'https://youtube.com/@your-store' },
    { key: 'tiktokUrl', label: 'TikTok URL', placeholder: 'https://tiktok.com/@your-store' }
];

export function FooterEditor({ theme, updateFooter, addFooterLink, removeFooterLink, updateFooterLink }) {
    const links = theme.footer?.links || [];
    const [rowKeys, moveKey] = useLinkRowKeys(FOOTER_LINK_LIMIT);
    const remove = index => {
        moveKey(index);
        removeFooterLink(index);
    };
    return (
        <BuilderCard title="Footer" description="Add a short description and ways to reach your store." icon={FileText}>
            <div className="rounded-2xl border border-slate-100 bg-slate-50/70 p-3">
                <p className="mb-3 text-sm font-black text-slate-950">Brand story</p>
                <BuilderTextarea label="Short footer description" data-field-path="footer.text" value={theme.footer?.text || ''} onChange={event => updateFooter('text', event.target.value)} placeholder="Elegant accessories and jewellery selected for everyday and occasion wear." help="Shown beside your logo in the footer. Keep it short, warm, and customer-facing." />
            </div>
            <div className="rounded-2xl border border-slate-100 bg-slate-50/70 p-3">
                <p className="mb-3 text-sm font-black text-slate-950">Support contact</p>
                <div className="space-y-3">
                    <BuilderInput label="Contact link text" data-field-path="footer.contactLabel" value={theme.footer?.contactLabel || ''} onChange={event => updateFooter('contactLabel', event.target.value)} placeholder="Contact store" />
                    <BuilderInput label="Contact email" type="email" data-field-path="footer.contactEmail" value={theme.footer?.contactEmail || ''} onChange={event => updateFooter('contactEmail', event.target.value)} placeholder="support@yourstore.com" help="Creates a mail link in the support column." />
                </div>
            </div>
            <div className="rounded-2xl border border-slate-100 bg-slate-50/70 p-3">
                <div className="mb-3 flex items-center justify-between gap-3">
                    <div><p className="text-sm font-black text-slate-950">Extra support links ({links.length}/{FOOTER_LINK_LIMIT})</p><p className="text-xs text-slate-500">Policy links are added automatically. Add custom pages, collections, or help links here.</p></div>
                    <BuilderButton type="button" variant="secondary" disabled={links.length >= FOOTER_LINK_LIMIT} onClick={addFooterLink} className="text-xs"><Plus size={14} /> Add link</BuilderButton>
                </div>
                {links.length === 0 && <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-4 text-sm text-slate-500">No custom support links yet. Your policy links still appear automatically.</div>}
                {links.map((item, index) => (
                    <div key={rowKeys[index]} className="rounded-lg border border-slate-200 p-3">
                        <div className="mb-3 flex items-center justify-between gap-3">
                            <p className="text-xs font-black uppercase tracking-wide text-slate-500">Link {index + 1}</p>
                            <BuilderButton type="button" variant="subtle" onClick={() => remove(index)} className="text-xs text-red-600"><Trash2 size={14} /> Remove</BuilderButton>
                        </div>
                        <div className="space-y-3">
                            <BuilderInput label="Label" data-field-path={`footer.links.${index}.label`} value={item.label || ''} onChange={event => updateFooterLink(index, 'label', event.target.value)} placeholder="Refund policy" />
                            <LinkPicker label="Link destination" path={`footer.links.${index}.url`} value={item.url || ''}
                                onChange={url => updateFooterLink(index, 'url', url)} />
                        </div>
                    </div>
                ))}
            </div>
            <SettingsGroup title="Social profiles" hint="Facebook, Instagram, X, YouTube and TikTok">
                {socialFields.map(field => (
                    <BuilderInput key={field.key} label={field.label} data-field-path={`footer.${field.key}`} value={theme.footer?.[field.key] || ''} onChange={event => updateFooter(field.key, event.target.value)} placeholder={field.placeholder} />
                ))}
            </SettingsGroup>
        </BuilderCard>
    );
}

export default FooterEditor;
