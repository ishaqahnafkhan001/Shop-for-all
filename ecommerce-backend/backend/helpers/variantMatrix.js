'use strict';

/**
 * variantMatrix.js
 * ─────────────────────────────────────────────────────────────────────────────
 * Helpers for the "variant matrix" system.
 *
 * Instead of manually listing every combination (black+S, black+M, white+S…),
 * callers describe the attribute *dimensions* and the system generates all
 * combinations via cartesian product.
 *
 * Example input:
 *   attributes: [
 *     { name: "color", options: ["black", "white"] },
 *     { name: "size",  options: ["s", "m", "l", "xl"] }
 *   ]
 *
 * Generates 8 variants. Each can be individually overridden via the
 * `overrides` map, keyed by pipe-joined option values: "black|s", "white|xl"…
 * ─────────────────────────────────────────────────────────────────────────────
 */

// ─── Cartesian product ────────────────────────────────────────────────────────

/**
 * Recursively generate cartesian product of attribute definitions.
 *
 * @param  {Array<{name:string, options:string[]}>} attributeDefs
 * @returns {Array<Array<{name:string, value:string}>>}
 *
 * cartesian([{name:"color",options:["black","white"]},{name:"size",options:["s","m"]}])
 *  → [
 *      [{name:"color",value:"black"},{name:"size",value:"s"}],
 *      [{name:"color",value:"black"},{name:"size",value:"m"}],
 *      [{name:"color",value:"white"},{name:"size",value:"s"}],
 *      [{name:"color",value:"white"},{name:"size",value:"m"}],
 *    ]
 */
function cartesian(attributeDefs) {
    if (!attributeDefs || attributeDefs.length === 0) return [[]];

    function recurse(index) {
        if (index === attributeDefs.length) return [[]];
        const { name, options } = attributeDefs[index];
        const tail = recurse(index + 1);
        const result = [];
        for (const opt of options) {
            for (const combo of tail) {
                result.push([{ name, value: opt }, ...combo]);
            }
        }
        return result;
    }

    return recurse(0);
}

// ─── Stable key helpers ───────────────────────────────────────────────────────

/**
 * Build a stable lookup key from a variant's attributes array.
 * Sorted by attribute name so order doesn't matter.
 *
 * Uses JSON pairs to avoid ambiguity when names or values contain separators.
 *
 * Used to match incoming variants against existing DB variants.
 */
function makeVariantKey(attributes) {
    return JSON.stringify((attributes || [])
        .map(a => [String(a.name).trim().toLowerCase(), String(a.value).trim().toLowerCase()])
        .sort((a, b) => a[0].localeCompare(b[0])));
}

/**
 * Build the user-facing pipe key from an attribute combo array.
 * Preserves definition order (not sorted).
 *
 * [{name:"color",value:"black"},{name:"size",value:"m"}] → "black|m"
 *
 * Used to look up overrides in the input payload.
 */
function makePipeKey(attributes) {
    return attributes.map(a => a.value).join('|');
}

function normalizeOptionText(value) {
    return String(value || '').trim();
}

function normalizeOptionName(value) {
    return normalizeOptionText(value).toLowerCase();
}

function normalizeAttributes(attributes = []) {
    return attributes
        .map(attr => ({
            name: normalizeOptionName(attr.name),
            value: normalizeOptionText(attr.value)
        }))
        .filter(attr => attr.name && attr.value);
}

function normalizeProductOptions(attributeDefs = []) {
    return attributeDefs
        .map((attr, attrIndex) => {
            const name = normalizeOptionName(attr.name);
            const rawOptions = attr.options || attr.values || [];
            const seen = new Set();
            const values = rawOptions
                .map((option, valueIndex) => {
                    const rawValue = typeof option === 'string' ? option : option.value;
                    const value = normalizeOptionText(rawValue);
                    const key = value.toLowerCase();
                    if (!value || seen.has(key)) return null;
                    seen.add(key);
                    return {
                        value,
                        label: typeof option === 'object' ? option.label || value : value,
                        swatch: typeof option === 'object' ? option.swatch || '' : '',
                        sortOrder: typeof option === 'object' && Number.isFinite(Number(option.sortOrder))
                            ? Number(option.sortOrder)
                            : valueIndex
                    };
                })
                .filter(Boolean);

            if (!name || values.length === 0) return null;
            return {
                name,
                values,
                sortOrder: Number.isFinite(Number(attr.sortOrder)) ? Number(attr.sortOrder) : attrIndex
            };
        })
        .filter(Boolean);
}

function resolveVariantStock(override = {}, existing, defaultStock = 0) {
    if (override.stock !== undefined) return Number(override.stock);
    if (override.inventory?.stock !== undefined) return Number(override.inventory.stock);
    if (typeof existing === 'number') return existing;
    if (existing?.inventory?.stock !== undefined) return Number(existing.inventory.stock);
    if (existing?.stock !== undefined) return Number(existing.stock);
    return Number(defaultStock);
}

function buildVariantRecord(attrCombo, override = {}, existing, defaults = {}) {
    const stock = resolveVariantStock(override, existing, defaults.defaultStock);
    const clearsPrice = override.priceOverride === null || override.pricing?.price === null;
    const priceOverride = clearsPrice ? undefined : override.priceOverride
        ?? override.pricing?.price
        ?? existing?.priceOverride
        ?? existing?.pricing?.price
        ?? defaults.defaultPrice;

    const pricing = {
        ...(existing?.pricing || {}),
        ...(override.pricing || {})
    };
    if (priceOverride !== undefined) pricing.price = Number(priceOverride);
    if (clearsPrice) pricing.price = undefined;

    const inventory = {
        trackQuantity: true,
        allowOversell: false,
        reservedStock: 0,
        lowStockThreshold: existing?.inventory?.lowStockThreshold ?? override.lowStockThreshold ?? defaults.lowStockThreshold ?? 5,
        ...(existing?.inventory || {}),
        ...(override.inventory || {}),
        stock
    };

    const status = override.status || existing?.status || ((override.isActive ?? existing?.isActive ?? true) ? 'active' : 'draft');

    return {
        ...(existing && typeof existing === 'object' ? existing : {}),
        attributes: normalizeAttributes(attrCombo),
        optionKey: makeVariantKey(attrCombo),
        stock,
        inventory,
        ...(Object.keys(pricing).length > 0 && { pricing }),
        ...(priceOverride !== undefined && { priceOverride: Number(priceOverride) }),
        ...(clearsPrice && { priceOverride: undefined }),
        sku: override.sku ?? existing?.sku ?? '',
        barcode: override.barcode ?? existing?.barcode ?? '',
        image: override.image ?? existing?.image ?? '',
        weight: override.weight ?? existing?.weight ?? undefined,
        dimensions: override.dimensions ?? existing?.dimensions ?? undefined,
        tax: {
            taxable: true,
            ...(existing?.tax || {}),
            ...(override.tax || {})
        },
        status,
        isActive: status === 'active' && (override.isActive ?? existing?.isActive ?? true) !== false
    };
}

// ─── Matrix expansion ─────────────────────────────────────────────────────────

/**
 * Expand a variantMatrix config into a flat variants array ready for MongoDB.
 *
 * @param {Object} matrix
 * @param {Array<{name:string, options:string[]}>} matrix.attributes
 * @param {number} [matrix.defaultStock=0]   - stock for combinations not in overrides
 * @param {number} [matrix.defaultPrice]     - priceOverride applied to all (optional)
 * @param {Object} [matrix.overrides]        - { "black|m": { stock, priceOverride, image, sku, isActive } }
 *
 * @param {Map<string,number>} [existingStockMap]
 *   Map<stableKey, stock> from the current DB document.
 *   When provided, matching variants KEEP their existing stock instead of
 *   receiving defaultStock — so re-generating the matrix doesn't wipe real data.
 *
 * @returns {Array} variants
 */
function expandMatrix(matrix, existingStockMap = new Map(), validateExistingOverride) {
    const {
        attributes,
        defaultStock = 0,
        defaultPrice,
        overrides = {}
    } = matrix;

    const combinations = cartesian(attributes);

    const structuredKey = combo => JSON.stringify(combo.map(attr => attr.value));
    const structuredKeys = new Set(combinations.map(structuredKey));
    const usedLegacyKeys = new Set();
    return combinations.map(attrCombo => {
        const key = structuredKey(attrCombo);
        const legacyKey = makePipeKey(attrCombo);
        const stableKey = makeVariantKey(attrCombo);
        let override = {};
        if (Object.hasOwn(overrides, key)) {
            override = overrides[key];
        } else if (!structuredKeys.has(legacyKey) && Object.hasOwn(overrides, legacyKey)) {
            if (usedLegacyKeys.has(legacyKey)) {
                throw Object.assign(new Error('Ambiguous variant override. Use JSON arrays of option values as keys.'), { statusCode: 400 });
            }
            usedLegacyKeys.add(legacyKey);
            override = overrides[legacyKey];
        }
        const existing = existingStockMap.get(stableKey);
        if (existing && validateExistingOverride) validateExistingOverride(override);
        return buildVariantRecord(attrCombo, override, existing, {
            defaultStock,
            defaultPrice
        });
    });
}

// ─── addAttributeOption helper ────────────────────────────────────────────────

/**
 * Given existing product variants and a new attribute option to add,
 * generate only the NEW variant combinations.
 *
 * Example: product already has color×size.
 * Adding color "red" → generates red+s, red+m, red+l, red+xl
 * (not the full matrix, only the rows for "red").
 *
 * @param {Array}  existingVariants  — product.variants from DB
 * @param {string} attrName          — e.g. "color"
 * @param {string} attrValue         — e.g. "red"
 * @param {number} [defaultStock=0]
 * @param {number} [defaultPrice]
 *
 * @returns {{ newVariants: Array, error: string|null }}
 */
function generateNewOptionCombos(existingVariants, attrName, attrValue, defaultStock = 0, defaultPrice, maxVariants = 500) {
    attrName = normalizeOptionName(attrName);
    attrValue = normalizeOptionText(attrValue);
    const existingKeys = new Set(existingVariants.map(v => makeVariantKey(v.attributes)));
    const savedValue = existingVariants.flatMap(v => v.attributes || []).find(a =>
        normalizeOptionName(a.name) === attrName && normalizeOptionText(a.value).toLowerCase() === attrValue.toLowerCase());
    if (savedValue) attrValue = normalizeOptionText(savedValue.value);
    const combinations = new Map();
    for (const variant of existingVariants) {
        const attrs = normalizeAttributes(variant.attributes);
        const target = attrs.find(attr => attr.name === attrName);
        if (!target) continue;
        target.value = attrValue;
        const key = makeVariantKey(attrs);
        if (!existingKeys.has(key) && !combinations.has(key)) combinations.set(key, attrs);
    }
    if (!combinations.size && savedValue) return { newVariants: [], error: `Option "${attrValue}" already exists in every matching combination.` };
    if (!combinations.size) return { newVariants: [], error: `Attribute "${attrName}" does not exist on this product.` };
    if (existingVariants.length + combinations.size > maxVariants) {
        return { newVariants: [], error: `Maximum allowed is ${maxVariants} variants.` };
    }
    const newVariants = Array.from(combinations.values(), attrs =>
        buildVariantRecord(attrs, {}, null, { defaultStock, defaultPrice })
    );
    return { newVariants, error: null };
}

module.exports = {
    cartesian,
    makeVariantKey,
    makePipeKey,
    normalizeAttributes,
    normalizeProductOptions,
    buildVariantRecord,
    expandMatrix,
    generateNewOptionCombos
};
