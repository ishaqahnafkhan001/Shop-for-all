import { lazy, Suspense } from 'react';
import { CreditCard, Upload } from 'lucide-react';
import { MediaTools } from '../media/MediaTools.jsx';
import { BuilderCard, BuilderInput, BuilderSelect, SettingsGroup } from '../builderUi.jsx';

const CheckoutBrandingPreview = lazy(() => import('../StorefrontPreview.jsx').then(module => ({ default: module.CheckoutBrandingPreview })));

export function CheckoutEditor({ theme, shopName, uploadingLogo, onLogoUpload, setThemeGroup }) {
    return (
        <BuilderCard title="Checkout" description="Build trust at the moment customers place an order." icon={CreditCard}>
            <BuilderInput label="Checkout logo URL" data-field-path="checkoutBranding.logoUrl" value={theme.checkoutBranding?.logoUrl || ''} onChange={event => setThemeGroup('checkoutBranding', 'logoUrl', event.target.value)} placeholder="https://..." />
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 focus-within:ring-2 focus-within:ring-indigo-500">
                <Upload size={16} />
                {uploadingLogo ? 'Uploading...' : 'Upload checkout logo'}
                <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" disabled={uploadingLogo} onChange={event => onLogoUpload(event, 'checkout')} />
            </label>
            <MediaTools label="Checkout logo" value={theme.checkoutBranding?.logoUrl} target="checkout" preset="original"
                onChoose={url => setThemeGroup('checkoutBranding', 'logoUrl', url)} />
            <BuilderInput label="Checkout banner text" data-field-path="checkoutBranding.bannerText" value={theme.checkoutBranding?.bannerText || ''} onChange={event => setThemeGroup('checkoutBranding', 'bannerText', event.target.value)} placeholder="Free returns for 7 days" />
            <BuilderInput label="Trust message" data-field-path="checkoutBranding.trustMessage" value={theme.checkoutBranding?.trustMessage || ''} onChange={event => setThemeGroup('checkoutBranding', 'trustMessage', event.target.value)} placeholder="Secure checkout" />
            <SettingsGroup title="Appearance" hint="Checkout button style">
                <BuilderSelect label="Button style" data-field-path="checkoutBranding.buttonStyle" value={theme.checkoutBranding?.buttonStyle || 'Rounded'} onChange={event => setThemeGroup('checkoutBranding', 'buttonStyle', event.target.value)}>
                    <option>Solid</option><option>Rounded</option><option>Pill</option>
                </BuilderSelect>
            </SettingsGroup>
            <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-4">
                <div className="flex items-start gap-3">
                    <span className="rounded-lg bg-white p-2 text-slate-600 shadow-sm"><CreditCard size={18} /></span>
                    <div>
                        <p className="text-sm font-bold text-slate-900">Cash on delivery</p>
                        <p className="mt-1 text-sm text-slate-600">Customers review the final amount before they confirm.</p>
                    </div>
                </div>
            </div>
            <Suspense fallback={<div className="h-72 animate-pulse rounded-lg border border-slate-200 bg-slate-100" aria-label="Loading checkout preview" />}>
                <CheckoutBrandingPreview theme={theme} shopName={shopName} />
            </Suspense>
        </BuilderCard>
    );
}

export default CheckoutEditor;
