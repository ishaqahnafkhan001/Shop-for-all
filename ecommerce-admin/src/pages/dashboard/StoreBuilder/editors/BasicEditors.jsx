import { getThemeCapabilities, getThemePropertyCapability } from '@scaleup/storefront-theme';
import { MediaTools } from '../media/MediaTools.jsx';
import { FileText, LayoutTemplate, Palette, Search, Smartphone, Upload } from 'lucide-react';
import { BuilderButton, BuilderCard, BuilderInput, BuilderSelect, BuilderTextarea, BuilderToggle, SettingsGroup } from '../builderUi.jsx';
import { POLICY_LABELS, getDefaultPolicyText } from '../../../../utils/storeBuilderPolicies.js';

export function BrandEditor({ theme, setTheme, uploadingLogo, onLogoUpload }) {
    return (
        <BuilderCard title="Brand" description="Set the core identity customers see in your storefront header." icon={Palette}>
            <BuilderInput
                label="Logo URL"
                value={theme.logoUrl || ''}
                onChange={event => setTheme(previous => ({ ...previous, logoUrl: event.target.value }))}
                placeholder="https://..."
                help="Shown in the storefront header/navigation. This is separate from the browser tab icon."
                data-field-path="logoUrl"
            />
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 focus-within:ring-2 focus-within:ring-indigo-500">
                <Upload size={16} />
                {uploadingLogo ? 'Uploading...' : 'Upload storefront logo'}
                <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" className="sr-only" disabled={uploadingLogo} onChange={event => onLogoUpload(event, 'storefront')} />
            </label>
            <MediaTools label="Store logo" value={theme.logoUrl} target="storefront" preset="original"
                onChoose={logoUrl => setTheme(previous => ({ ...previous, logoUrl }))} />
            <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-3">
                <BuilderInput
                    label="Browser tab icon URL"
                    value={theme.faviconUrl || ''}
                    onChange={event => setTheme(previous => ({ ...previous, faviconUrl: event.target.value }))}
                    placeholder="https://..."
                    help="Shown as the favicon in the browser tab. Upload a square PNG, WebP, JPG, ICO, or SVG icon. If empty, Scaleup generates a simple store initial icon."
                    data-field-path="faviconUrl"
                />
                <label className="mt-3 inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 focus-within:ring-2 focus-within:ring-indigo-500">
                    <Upload size={16} />
                    {uploadingLogo ? 'Uploading...' : 'Upload browser icon'}
                    <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml,image/x-icon" className="sr-only" disabled={uploadingLogo} onChange={event => onLogoUpload(event, 'favicon')} />
                </label>
                <MediaTools label="Browser icon" value={theme.faviconUrl} target="favicon" preset="square"
                    onChoose={faviconUrl => setTheme(previous => ({ ...previous, faviconUrl }))} />
                {theme.faviconUrl && (
                    <div className="mt-3 flex items-center gap-3 rounded-lg border border-slate-200 bg-white p-2 text-xs font-bold text-slate-500">
                        <img src={theme.faviconUrl} alt="" className="h-8 w-8 rounded-md border border-slate-200 object-contain" />
                        Browser icon is set separately from the navigation logo.
                    </div>
                )}
            </div>
        </BuilderCard>
    );
}

export function TypographyEditor({ theme, setThemeGroup }) {
    return (
        <BuilderCard title="Fonts & text" description="Choose readable fonts and heading weight for a polished storefront." icon={LayoutTemplate}>
            <BuilderSelect label="Heading font" data-field-path="typography.headingFont" value={theme.typography?.headingFont || 'Inter'} onChange={event => setThemeGroup('typography', 'headingFont', event.target.value)} help="Used for the main banner, section headings and page titles.">
                <option>Inter</option><option>Arial</option><option>Georgia</option><option>Roboto</option>{(theme.presentationVariant === 'atelier-editorial' || theme.typography?.headingFont === 'DM Sans') && <option>DM Sans</option>}
            </BuilderSelect>
            <BuilderSelect label="Body font" data-field-path="typography.bodyFont" value={theme.typography?.bodyFont || 'Inter'} onChange={event => setThemeGroup('typography', 'bodyFont', event.target.value)} help="Used for product names, descriptions, filters, and checkout text.">
                <option>Inter</option><option>Arial</option><option>Georgia</option><option>Roboto</option>{(theme.presentationVariant === 'atelier-editorial' || theme.typography?.bodyFont === 'DM Sans') && <option>DM Sans</option>}
            </BuilderSelect>
            <BuilderSelect label="Heading weight" data-field-path="typography.headingWeight" value={theme.typography?.headingWeight || '800'} onChange={event => setThemeGroup('typography', 'headingWeight', event.target.value)}>
                <option value="600">Semi bold</option><option value="700">Bold</option><option value="800">Extra bold</option><option value="900">Black</option>
            </BuilderSelect>
        </BuilderCard>
    );
}

export function LayoutEditor({ theme, setThemeGroup, capabilities = getThemeCapabilities(theme) }) {
    return (
        <BuilderCard title="Layout" description="Choose page width, spacing and how many products fit in a row." icon={LayoutTemplate}>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
                <p className="font-bold">{capabilities.composition.label} composition</p>
                <p className="mt-1">Change the composition by applying a theme from the theme gallery. Colors, content, and the controls below keep this composition.</p>
                <p className="mt-1">{capabilities.composition.orderingHelp}</p>
            </div>
            <BuilderSelect label="Container width" data-field-path="layout.containerWidth" value={theme.layout?.containerWidth || theme.layout?.maxWidth || 'Wide'} onChange={event => {
                setThemeGroup('layout', 'containerWidth', event.target.value);
                setThemeGroup('layout', 'maxWidth', event.target.value === 'Full Width' ? 'Full' : event.target.value === 'Narrow' ? 'Contained' : 'Wide');
            }} help="Controls the main storefront content width. Full Width uses the whole screen.">
                <option>Narrow</option><option>Standard</option><option>Wide</option><option>Full Width</option>
            </BuilderSelect>
            <BuilderSelect label="Content spacing" data-field-path="layout.contentSpacing" value={theme.layout?.contentSpacing || theme.layout?.sectionSpacing || 'Comfortable'} onChange={event => {
                setThemeGroup('layout', 'contentSpacing', event.target.value);
                setThemeGroup('layout', 'sectionSpacing', event.target.value);
            }} help="Sets the vertical rhythm between major sections.">
                <option>Compact</option><option>Comfortable</option><option>Spacious</option>
            </BuilderSelect>
            <BuilderSelect label="Section width" data-field-path="layout.sectionWidth" value={theme.layout?.sectionWidth || 'Full Width'} onChange={event => setThemeGroup('layout', 'sectionWidth', event.target.value)} help="Controls flexible homepage sections within the page container.">
                <option>Narrow</option><option>Standard</option><option>Wide</option><option>Full Width</option>
            </BuilderSelect>
            <SettingsGroup title="Appearance" hint="Product columns, spacing and alignment">
                <BuilderSelect label="Desktop product columns" data-field-path="layout.productColumnsDesktop" value={theme.layout?.productColumnsDesktop || 3} onChange={event => setThemeGroup('layout', 'productColumnsDesktop', Number(event.target.value))} help="Updates All Products and the default for sections without their own column setting.">
                    <option value={2}>2 columns</option><option value={3}>3 columns</option><option value={4}>4 columns</option><option value={5}>5 columns</option>
                </BuilderSelect>
                <BuilderSelect label="Tablet product columns" data-field-path="layout.productColumnsTablet" value={theme.layout?.productColumnsTablet ?? ''} onChange={event => setThemeGroup('layout', 'productColumnsTablet', Number(event.target.value))} help="768–1023px. Sets the catalog and featured-section default; section overrides still win.">
                    <option value="" disabled>Theme defaults</option><option value={1}>1 column</option><option value={2}>2 columns</option><option value={3}>3 columns</option><option value={4}>4 columns</option>
                </BuilderSelect>
                <BuilderSelect label="Mobile product columns" data-field-path="layout.productColumnsMobile" value={theme.layout?.productColumnsMobile || 2} onChange={event => setThemeGroup('layout', 'productColumnsMobile', Number(event.target.value))} help="Below 768px, including landscape phones. Section overrides still win.">
                    <option value={1}>1 column</option><option value={2}>2 columns</option>
                </BuilderSelect>
                <BuilderSelect label="Product gap" data-field-path="layout.productGap" value={theme.layout?.productGap || theme.productGridStyle || 'Comfortable'} onChange={event => setThemeGroup('layout', 'productGap', event.target.value)} help="Updates All Products spacing and the default gap for product sections.">
                    <option>Compact</option><option>Comfortable</option><option>Spacious</option><option>Editorial</option>
                </BuilderSelect>
                <BuilderSelect label="Card alignment" data-field-path="layout.cardAlignment" value={theme.layout?.cardAlignment || 'Left'} onChange={event => setThemeGroup('layout', 'cardAlignment', event.target.value)}>
                    <option>Left</option><option>Center</option><option>Right</option>
                </BuilderSelect>
            </SettingsGroup>
            <SettingsGroup title="Advanced settings" hint="Set exact margins and padding in pixels">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <BuilderInput label="Top padding" type="number" min="0" max="160" data-field-path="layout.sectionPaddingTop" value={theme.layout?.sectionPaddingTop ?? 40} onChange={event => setThemeGroup('layout', 'sectionPaddingTop', Number(event.target.value))} />
                    <BuilderInput label="Bottom padding" type="number" min="0" max="160" data-field-path="layout.sectionPaddingBottom" value={theme.layout?.sectionPaddingBottom ?? 40} onChange={event => setThemeGroup('layout', 'sectionPaddingBottom', Number(event.target.value))} />
                    <BuilderInput label="Top margin" type="number" min="0" max="160" data-field-path="layout.sectionMarginTop" value={theme.layout?.sectionMarginTop ?? 0} onChange={event => setThemeGroup('layout', 'sectionMarginTop', Number(event.target.value))} />
                    <BuilderInput label="Bottom margin" type="number" min="0" max="160" data-field-path="layout.sectionMarginBottom" value={theme.layout?.sectionMarginBottom ?? 40} onChange={event => setThemeGroup('layout', 'sectionMarginBottom', Number(event.target.value))} />
                </div>
                <p className="text-xs text-slate-500">Padding 40/40 and margins 0/40 restore the theme's automatic spacing. Changing either value in a pair applies both values as pixel overrides.</p>
            </SettingsGroup>
        </BuilderCard>
    );
}

export function SeoStatusEditor({ health }) {
    return (
        <BuilderCard title="Homepage SEO" description="Search appearance, identity, social sharing, indexing, AI suggestions, and health now live in a focused workspace." icon={Search}>
            <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-lg bg-slate-50 p-3"><p className="text-xs font-black uppercase tracking-wide text-slate-400">SEO health</p><p className="mt-1 text-2xl font-black text-slate-950">{health.score}/100</p></div>
                <div className="rounded-lg bg-slate-50 p-3"><p className="text-xs font-black uppercase tracking-wide text-slate-400">Open issues</p><p className="mt-1 text-2xl font-black text-slate-950">{health.missing?.length || 0}</p></div>
            </div>
            <a href="/dashboard/seo" className="inline-flex min-h-11 items-center justify-center rounded-lg bg-slate-950 px-4 py-2 text-sm font-bold text-white transition hover:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2">Manage Homepage SEO</a>
            <p className="text-xs leading-5 text-slate-500">Your current Store Builder draft is preserved when you open the SEO workspace.</p>
        </BuilderCard>
    );
}

export function MobileEditor({ theme, setThemeGroup, toggleThemeGroup, planAccess }) {
    const panelHero = ['split', 'editorial', 'minimal'].includes(theme.hero?.variant);
    return (
        <BuilderCard title="Mobile" description="Tune storefront controls for small screens." icon={Smartphone}>
            <BuilderSelect label="Mobile hero composition" data-field-path="mobile.heroComposition" value={theme.mobile?.heroComposition || 'Theme'} disabled={!panelHero} onChange={event => setThemeGroup('mobile', 'heroComposition', event.target.value)} help={panelHero ? 'Below 768px, choose whether the image or the text and buttons come first. Tablet and desktop keep the theme composition.' : 'Applies to Split, Editorial and Minimal heroes. Overlay heroes retain their image and text composition.'}>
                <option>Theme</option><option>Image first</option><option>Text first</option>
            </BuilderSelect>
            <BuilderSelect label="Mobile section spacing" data-field-path="mobile.sectionSpacing" value={theme.mobile?.sectionSpacing || 'Theme'} onChange={event => setThemeGroup('mobile', 'sectionSpacing', event.target.value)} help="Gap above flexible homepage sections below 768px: Compact 24px, Comfortable 32px, Spacious 40px. Explicit layout margins take priority. Theme keeps existing responsive spacing.">
                <option>Theme</option><option>Compact</option><option>Comfortable</option><option>Spacious</option>
            </BuilderSelect>
            {getThemePropertyCapability('mobile.stickyCheckoutButton', { theme, planAccess }).merchantEditable && (
                <BuilderToggle label="Sticky checkout button" data-field-path="mobile.stickyCheckoutButton" checked={Boolean(theme.mobile?.stickyCheckoutButton)} onChange={() => toggleThemeGroup('mobile', 'stickyCheckoutButton')} />
            )}
            <BuilderToggle label="Compact header" data-field-path="mobile.compactHeader" checked={Boolean(theme.mobile?.compactHeader)} onChange={() => toggleThemeGroup('mobile', 'compactHeader')} />
            <BuilderToggle label="Bottom navigation" data-field-path="mobile.showBottomNavigation" checked={Boolean(theme.mobile?.showBottomNavigation)} onChange={() => toggleThemeGroup('mobile', 'showBottomNavigation')} />
        </BuilderCard>
    );
}

export function PoliciesEditor({ theme, shopName, updatePolicy, resetPolicyToDefault }) {
    return (
        <BuilderCard title="Policies" description="Default policy templates are editable. Keep them accurate for your own store before publishing." icon={FileText}>
            {['refund', 'shipping', 'privacy', 'terms'].map(key => (
                <div key={key} className="rounded-2xl border border-slate-100 bg-slate-50/70 p-3">
                    <div className="mb-2 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                        <div><p className="text-sm font-black text-slate-950">{POLICY_LABELS[key]}</p><p className="text-xs text-slate-500">Shown on policy pages and checkout.</p></div>
                        <BuilderButton type="button" variant="secondary" onClick={() => resetPolicyToDefault(key)} className="text-xs">Reset template</BuilderButton>
                    </div>
                    <BuilderTextarea label={`${POLICY_LABELS[key]} body`} data-field-path={`policies.${key}`} value={theme.policies?.[key] || getDefaultPolicyText(key, { storeName: shopName || 'this store' })} onChange={event => updatePolicy(key, event.target.value)} help="Customers can read this before and during checkout. This is a basic template, not legal advice." />
                </div>
            ))}
        </BuilderCard>
    );
}
