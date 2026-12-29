import { useState } from 'react';
import { toast } from 'react-hot-toast';
import {
    buildProductSeoPreview, fillMissingProductSeo, PRODUCT_FIELD_LIMITS as limits,
    SEO_TITLE_MAX, SEO_DESCRIPTION_MIN, SEO_DESCRIPTION_MAX, slugifyForSeo
} from '../../utils/seoHealth.js';
import { SeoLengthHint, SeoSnippetPreview } from '../seo/SeoPreview.jsx';
import Input from '../ui/Input.jsx';

export function ProductCoverNotice({ cover }) {
    const [reviewed, setReviewed] = useState(cover);
    if (!cover || reviewed === cover) return null;
    return <div role="status" className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
        The cover changed. Check that the alt text describes this photo.
        <button type="button" onClick={() => setReviewed(cover)} className="ml-2 font-semibold underline">Looks correct</button>
    </div>;
}

export function ProductSlugField({ product, onChange, error, originalSlug }) {
    const suggested = originalSlug || slugifyForSeo(product.title);
    return <Input id="slug" label="Product URL slug" value={product.slug} onChange={onChange}
        maxLength={limits.slug} placeholder={suggested} error={error}
        helperText={originalSlug
            ? 'Changing the product URL may affect shared links. Leave blank to keep the current URL.'
            : `Optional. Use up to ${limits.slug} Latin letters, digits or hyphens. Leave blank to use the title.`} />;
}

export default function ProductSeoFields({ product, setFormData, shop, errors, originalSlug, imageUrl }) {
    const preview = buildProductSeoPreview({ product, shop, imageUrl, originalSlug });
    const canFill = Boolean(product.title.trim() && (!product.seo.title.trim() || !product.seo.description.trim()));
    const fill = () => {
        if (!canFill) return;
        setFormData(previous => ({ ...previous, seo: fillMissingProductSeo(previous, preview.titleRoom) }));
        toast.success('Empty SEO fields filled. Review before saving.');
    };
    const update = key => event => {
        const value = event.target.value;
        setFormData(previous => ({ ...previous, seo: { ...previous.seo, [key]: value } }));
    };

    return <div className="min-w-0 space-y-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
                <p className="text-sm font-black text-slate-950">Search result preview</p>
                <p className="text-xs text-slate-500">Use your product details to fill blank fields without spending an AI credit.</p>
            </div>
            <button type="button" onClick={fill} disabled={!canFill}
                className="shrink-0 rounded-lg border border-indigo-100 bg-white px-3 py-2 text-xs font-bold text-indigo-700 hover:bg-indigo-50 disabled:cursor-not-allowed disabled:opacity-50">
                Fill empty SEO fields
            </button>
        </div>
        <div>
            <Input id="seoTitle" label="SEO title" value={product.seo.title} onChange={update('title')}
                maxLength={limits.seoTitle} error={errors.seoTitle}
                helperText={`Aim for a clear title. About ${preview.titleRoom} of ${limits.seoTitle} characters remain after store branding.`} />
            <p className="mt-1 text-xs font-semibold text-slate-600">
                {product.seo.title.trim() ? `${product.seo.title.trim().length}/${limits.seoTitle} characters entered` : 'Using the product title'} · {preview.title.length}/{SEO_TITLE_MAX} in the search preview
            </p>
            {preview.shortened && <p role="status" className="mt-1 text-xs font-medium text-amber-800">
                Your store name shortens this title in the preview. Move the model, size or capacity closer to the start.
            </p>}
        </div>
        <div>
            <label htmlFor="seoDescription" className="admin-label">SEO description</label>
            <textarea id="seoDescription" rows={3} value={product.seo.description} onChange={update('description')}
                maxLength={limits.seoDescription} aria-invalid={Boolean(errors.seoDescription)} aria-describedby="seo-description-help"
                className="mt-1 block w-full resize-y rounded-lg border border-slate-300 p-3 text-sm focus:border-indigo-500" />
            <p id="seo-description-help" className={errors.seoDescription ? 'text-xs text-rose-700' : 'admin-help'}>
                {errors.seoDescription || `Aim for ${SEO_DESCRIPTION_MIN}–${SEO_DESCRIPTION_MAX} characters when you have enough details. A shorter, complete description is fine.`}
            </p>
            <SeoLengthHint value={product.seo.description} min={SEO_DESCRIPTION_MIN} max={SEO_DESCRIPTION_MAX}
                limit={limits.seoDescription} label="SEO description" />
        </div>
        <SeoSnippetPreview {...preview} />
    </div>;
}
