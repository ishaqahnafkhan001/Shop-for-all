import { BuilderSelect } from '../builderUi.jsx';
import { CollectionSearch } from './LinkPicker.jsx';

const choices = [
    ['manual', 'Choose products manually', 'Select specific products and keep them in the order you choose.'],
    ['newest', 'New arrivals', 'Show the most recently added published products first.'],
    ['bestSellers', 'Best sellers', 'Rank products by units sold in delivered orders. Cancelled and returned orders are excluded.'],
    ['discounted', 'Discounted products', 'Show products with a reduced price, including active scheduled sales.'],
    ['collection', 'Selected collection', 'Show the newest published products in one active collection.']
];

export function ProductSourceControls({ path, source, productIds, collections, locked, onChange }) {
    const type = source.type || 'manual';
    const changeType = next => onChange({
        type: next, productIds,
        ...(next === 'manual' ? {} : { limit: source.limit || 8 }),
        ...(next === 'collection' ? { collectionId: collections[0]._id } : {})
    });
    const selected = collections.find(item => String(item._id) === source.collectionId);
    return <div className="space-y-3">
        <BuilderSelect label="Product source" aria-label="Product source" data-field-path={path('settings.source.type')}
            help={choices.find(([key]) => key === type)?.[2]} disabled={locked} value={type}
            onChange={event => changeType(event.target.value)}>
            {choices.map(([key, label]) => <option key={key} value={key} disabled={key === 'collection' && !collections.length}>
                {label}{key === 'collection' && !collections.length ? ' (no active collections)' : ''}
            </option>)}
        </BuilderSelect>
        {type === 'collection' && <BuilderSelect label="Collection" aria-label="Collection" disabled={locked || !collections.length}
            value={source.collectionId || ''} data-field-path={path('settings.source.collectionId')}
            error={!selected ? 'Choose an active collection or a different source.' : undefined}
            onChange={event => onChange({ ...source, collectionId: event.target.value })}>
            {!selected && <option value={source.collectionId || ''} disabled>Collection unavailable</option>}
            {collections.map(item => <option key={item._id} value={item._id}>{item.title}</option>)}
        </BuilderSelect>}
        {type === 'collection' && collections.length >= 50 && <CollectionSearch selected={selected} disabled={locked}
            onChange={collectionId => onChange({ ...source, collectionId })} />}
        {type !== 'manual' && <BuilderSelect label="Maximum products" aria-label="Maximum products" disabled={locked}
            value={source.limit || 8} data-field-path={path('settings.source.limit')}
            help="Updates automatically. If no products match, this section stays hidden."
            onChange={event => onChange({ ...source, limit: Number(event.target.value) })}>
            {Array.from({ length: 12 }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}
        </BuilderSelect>}
    </div>;
}
