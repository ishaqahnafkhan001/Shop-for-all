import { AlertTriangle, Image as ImageIcon } from 'lucide-react';
import { publicationLabel } from '../../utils/catalogWorkspace.js';

const CatalogProductRow = ({ product, selected, disabled, onToggle, canEdit, canAdjust }) => {
    const total = product.totalStock ?? product.variants?.reduce((sum, variant) => sum + (variant.stock || 0), 0) ?? 0;
    const available = product.availableStock ?? total;
    const low = product.lowStockVariants || [];
    const count = product.lowStockVariantCount ?? low.length;
    const status = publicationLabel(product);
    const image = product.coverMediaId || product.images?.[0];
    const editUrl = `/dashboard/products/edit/${product._id}?from=catalog`;
    const skus = (product.skus || []).filter(Boolean);
    return <article className={`p-3 sm:p-4 ${selected ? 'bg-indigo-50' : 'hover:bg-slate-50'} [overflow-wrap:anywhere]`}>
        <label className="group flex cursor-pointer items-start gap-2 sm:gap-3">
            <input type="checkbox" checked={selected} disabled={disabled} aria-label={`Select ${product.title}`}
                onChange={() => onToggle(product._id)} className="mt-1 h-5 w-5 shrink-0 rounded border-slate-300 text-indigo-600 disabled:cursor-not-allowed" />
            <span className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-slate-100 text-slate-400 sm:h-14 sm:w-14">
                {image ? <img src={image} alt="" loading="lazy" className="h-full w-full object-cover" /> : <ImageIcon size={20} />}
            </span>
            <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-1.5">
                    <strong className="text-sm text-slate-900 sm:text-base">{product.title}</strong>
                    <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${status === 'Published' ? 'bg-emerald-50 text-emerald-800' : 'bg-slate-100 text-slate-700'}`}>{status}</span>
                </span>
                <span className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-600">
                    <span>{product.category || 'Uncategorized'}</span>
                    <span>৳{Number(product.pricing?.sellingPrice || 0).toLocaleString()}</span>
                    {product.pricing?.discount > 0 && <span>{product.pricing.discount}% off</span>}
                    <span>{available} available{total !== available && ` · ${total} on hand`}</span>
                    {skus.length > 0 && <span>{skus.join(', ')}</span>}
                    {product.tags?.length > 0 && <span>{product.tags.join(', ')}</span>}
                </span>
            </span>
        </label>
        {count > 0 && <div className="ml-7 mt-2 rounded-lg bg-amber-50 px-2 py-1.5 text-xs text-amber-900 sm:ml-8">
            <div className="flex items-center gap-1 font-bold"><AlertTriangle size={14} />{count} low-stock variant{count === 1 ? '' : 's'}</div>
            {low.map((variant, index) => <div key={index}>
                {variant.label || 'Default variant'}{variant.sku && ` · ${variant.sku}`} — {variant.stock} on hand · Alert level {variant.threshold}
            </div>)}
        </div>}
        {canEdit && <div className="ml-7 flex flex-wrap gap-x-4 text-xs font-bold text-indigo-700 sm:ml-8">
            <a href={editUrl} className="inline-flex min-h-10 items-center underline">Edit product</a>
            {canAdjust && <a href={`${editUrl}#edit-variants`} className="inline-flex min-h-10 items-center underline">Adjust stock</a>}
        </div>}
    </article>;
};

export default CatalogProductRow;
