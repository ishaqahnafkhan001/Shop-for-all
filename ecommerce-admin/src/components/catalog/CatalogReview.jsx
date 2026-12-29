import { costShortfalls, publicationLabel } from '../../utils/catalogWorkspace.js';

const fieldNames = {
    title: 'Title', slug: 'URL slug', status: 'Status', isActive: 'Storefront enabled',
    category: 'Category', tags: 'Tags', buyingPrice: 'Buying cost', sellingPrice: 'Selling price',
    discount: 'Discount', lowStockThreshold: 'Default low-stock level', seoTitle: 'SEO title',
    seoDescription: 'SEO description', description: 'Description', image: 'Image', sku: 'SKU',
    stock: 'Opening stock'
};
const amount = value => value == null ? 'Unavailable' : `৳${Number(value).toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
const empty = value => value == null || value === '' || (Array.isArray(value) && !value.length);
const display = (field, value) => {
    if (empty(value)) return 'None';
    if (Array.isArray(value)) return value.join(', ');
    if (typeof value === 'boolean') return value ? 'Yes' : 'No';
    if (field === 'discount') return `${value}%`;
    if (['buyingPrice', 'sellingPrice'].includes(field)) return amount(value);
    return String(value);
};

export const ThresholdScope = ({ value, onChange, disabled }) => (
    <label className="block text-sm">Apply low-stock level to
        <select className="mt-1 block w-full rounded-lg border bg-white p-2" value={value} onChange={event => onChange(event.target.value)} disabled={disabled}>
            <option value="product">Product default only</option>
            <option value="all">Product and every variant</option>
        </select>
    </label>
);

export const CostWarnings = ({ rows }) => {
    const losses = costShortfalls(rows);
    if (!losses.length) return null;
    return <section role="alert" className="my-3 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-900 [overflow-wrap:anywhere]">
        <h3 className="font-bold">{losses.length} variant{losses.length === 1 ? '' : 's'} below cost</h3>
        <ul className="mt-2 max-h-48 space-y-2 overflow-auto">{losses.map((item, index) => (
            <li key={index}>
                <strong>{item.title} · {item.sku ? `SKU ${item.sku}` : item.label}</strong>
                <div>Net {amount(item.payableAfter)} after discount · Cost {amount(item.costAfter)} · Shortfall <strong>{amount(item.difference)}</strong> per unit</div>
            </li>
        ))}</ul>
    </section>;
};

const VariantReview = ({ variants }) => (
    <details className="mt-2">
        <summary className="cursor-pointer font-semibold text-indigo-700">Review {variants.length} variant{variants.length === 1 ? '' : 's'}</summary>
        <ul className="space-y-2">{variants.map((v, index) => <li key={index} className="mt-2 border-l-2 pl-2">
            <strong>{v.label}{v.sku && ` · ${v.sku}`}</strong>
            <div>{v.override ? 'Variant price' : 'Inherited price'} {v.before != null && `${amount(v.before)} → `}{amount(v.after)}</div>
            <div>After discount {v.payableBefore != null && `${amount(v.payableBefore)} → `}{amount(v.payableAfter)}</div>
            <div>Buying cost {v.costBefore != null && `${amount(v.costBefore)} → `}{amount(v.costAfter)}</div>
            {v.compareAtBefore !== v.compareAtAfter && <div>Compare-at price {display('sellingPrice', v.compareAtBefore)} → {display('sellingPrice', v.compareAtAfter)}</div>}
            {v.alertBefore !== v.alertAfter && <div>Low-stock alert {v.alertBefore != null && `${v.alertBefore} → `}{v.alertAfter}</div>}
            {v.belowCost && <strong className="text-rose-800">Below cost</strong>}
        </li>)}</ul>
    </details>
);

export const ChangeReview = ({ row, variants, creating = false }) => (
    <section className="rounded-lg border bg-white p-3 text-sm [overflow-wrap:anywhere]">
        <h4 className="font-bold">{row.row && `Row ${row.row} · `}{row.title}</h4>
        {row.row && row.id && <div className="text-xs text-slate-600">Product ID {row.id}</div>}
        <p className="mb-2 text-xs text-slate-600">{publicationLabel(row)} · {row.availableStock} available · {row.totalStock} on hand</p>
        {row.changed === false && <p>No changes</p>}
        {row.changes.map(({ field, before, after }) => {
            const cleared = !creating && empty(after) && !empty(before);
            return <div key={field} className={cleared ? 'font-semibold text-rose-800' : ''}>
                {fieldNames[field] || field}: {!creating && <>{display(field, before)} → </>}{cleared ? 'Clear' : display(field, after)}
            </div>;
        })}
        {row.warnings?.map(warning => <p key={warning} className="mt-1 font-semibold text-amber-800">{warning}</p>)}
        {variants?.length > 0 && <VariantReview variants={variants} />}
    </section>
);
