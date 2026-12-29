export const MAX_VARIANTS = 500;
export const PRODUCT_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const PRODUCT_VIDEO_TYPES = ['video/mp4', 'video/quicktime'];
export const PRODUCT_FILE_BYTES = 10 * 1024 * 1024;
export const productImageLimit = value => value === null ? 15 : Math.min(15, Math.max(0, Number(value ?? 5)));

export const mergeProductFiles = (existing, incoming, { kind = 'image', limit, retained = 0 }) => {
    const allowed = kind === 'image' ? PRODUCT_IMAGE_TYPES : PRODUCT_VIDEO_TYPES;
    const files = Array.from(incoming || []);
    if (files.some(file => !allowed.includes(file.type))) throw new Error(kind === 'image' ? 'Use JPG, PNG, or WebP product images.' : 'Use MP4 or MOV product videos.');
    if (files.some(file => file.size > PRODUCT_FILE_BYTES)) throw new Error('Each product file must be 10 MiB or smaller.');
    const identity = file => `${file.name}:${file.size}:${file.lastModified}`;
    const merged = [...existing];
    const seen = new Set(existing.map(identity));
    for (const file of files) if (!seen.has(identity(file))) { merged.push(file); seen.add(identity(file)); }
    if (retained + merged.length > limit) throw new Error(`You can use up to ${limit} product ${kind === 'image' ? 'images' : 'videos'}. Remove a file before adding more.`);
    return merged;
};

export const toPublishInstant = value => {
    const date = new Date(value);
    if (!value || !Number.isFinite(date.getTime()) || date.getTime() <= Date.now()) throw new Error('Choose a valid future publish date and time.');
    return date.toISOString();
};

export const variantMetadataPayload = (variant, baseline) => {
    const payload = {};
    for (const key of ['attributes', 'priceOverride', 'pricing', 'image', 'sku', 'barcode', 'weight', 'dimensions', 'status', 'tax', 'isActive']) {
        if (variant[key] !== undefined) payload[key] = variant[key];
    }
    payload.inventory = {};
    for (const key of ['lowStockThreshold', 'trackQuantity', 'allowOversell']) if (variant.inventory?.[key] !== undefined) payload.inventory[key] = variant.inventory[key];
    if (variant._id) payload._id = variant._id;
    else { payload.stock = Number(variant.stock); payload.inventory.stock = Number(variant.stock); }
    if (variant._id && baseline) {
        for (const key of Object.keys(payload)) {
            if (key === '_id') continue;
            if (['pricing', 'inventory', 'dimensions', 'tax'].includes(key) && payload[key]) {
                payload[key] = Object.fromEntries(Object.entries(payload[key]).filter(([field, value]) => JSON.stringify(value) !== JSON.stringify(baseline[key]?.[field])));
                if (!Object.keys(payload[key]).length) delete payload[key];
            } else if (JSON.stringify(payload[key]) === JSON.stringify(baseline[key])) delete payload[key];
        }
    }
    return payload;
};

export const productCombinationCount = attributes => attributes.reduce((count, attr) => count * attr.options.length, 1);

export function productOptionsState(attributes) {
    const rows = attributes.map(row => ({ name: row.name.trim().toLowerCase(), options: row.options }));
    const validAttrs = rows.filter(row => row.name && row.options.length);
    const count = validAttrs.length ? productCombinationCount(validAttrs) : 0;
    let error = '';
    if (count > MAX_VARIANTS) {
        error = `${count} combinations exceed the limit of ${MAX_VARIANTS}. Remove values from ${validAttrs.map(row => row.name).join(' or ')} to continue.`;
    } else if (rows.some(row => Boolean(row.name) !== Boolean(row.options.length))) {
        error = 'Complete or remove unfinished variant attributes.';
    } else if (new Set(validAttrs.map(row => row.name)).size !== validAttrs.length) {
        error = 'Each variant attribute name must be unique.';
    } else if (validAttrs.length > 5 || validAttrs.some(row => row.name.length > 50 || row.options.length > 50 ||
        row.options.some(value => !value.trim() || value.trim().length > 80))) {
        error = 'Use up to five attributes, 50 characters per name and 50 values of up to 80 characters each.';
    }
    return { validAttrs, count, error };
}

export const firstListedPrice = (...choices) => {
    const value = choices.find(item => item != null && String(item).trim() !== '');
    return value !== undefined && Number.isFinite(Number(value)) ? Number(value) : undefined;
};

export function productTagError(tags) {
    const values = (Array.isArray(tags) ? tags : String(tags || '').split(',')).map(tag => tag.trim()).filter(Boolean);
    if (values.length > 30) return 'Use up to 30 tags.';
    if (values.some(tag => tag.length > 50)) return 'Keep each tag within 50 characters.';
    return '';
}

// Summarize the same active rows used in the writing prompt without exposing
// internal codes or buying prices to the generation service.
export function productAiOptions(variants = []) {
    const groups = new Map();
    let count = 0;
    for (const row of variants) {
        if (row.isActive === false || (row.status && row.status !== 'active') || !row.attributes?.length) continue;
        count++;
        for (const { name, value } of row.attributes) {
            if (!groups.has(name)) groups.set(name, new Set());
            groups.get(name).add(value);
        }
    }
    return { count, groups: Array.from(groups, ([name, values]) => ({ name, values: [...values] })) };
}

export const productVariantKey = variant => JSON.stringify((variant.attributes || [])
    .map(attribute => [String(attribute.name || '').trim().toLowerCase(), String(attribute.value || '').trim().toLowerCase()])
    .sort((a, b) => a[0].localeCompare(b[0])));

export const productOptionCombinationCount = (variants, attributeName, option = '') => {
    const name = attributeName.trim().toLowerCase();
    const combinations = new Set();
    const filled = new Set();
    for (const variant of variants) {
        const attrs = variant.attributes || [];
        if (attrs.some(attr => attr.name.trim().toLowerCase() === name)) {
            const key = productVariantKey({ attributes: attrs.filter(attr => attr.name.trim().toLowerCase() !== name) });
            combinations.add(key);
            if (attrs.some(attr => attr.name.trim().toLowerCase() === name && attr.value.trim().toLowerCase() === option.trim().toLowerCase())) filled.add(key);
        }
    }
    return combinations.size - filled.size;
};

export const productImageSources = ({ images = [], variants = [] } = {}) => [...new Set([
    ...images, ...variants.map(variant => variant.image)
].filter(source => source && !source.startsWith('product-image:')).map(source => {
    try { const url = new URL(source); url.search = ''; url.hash = ''; return url.toString(); }
    catch { return source.trim(); }
}))];
