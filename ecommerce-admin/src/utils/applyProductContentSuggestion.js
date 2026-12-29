import { MAX_SELLING_POINTS, normalizeKeyValueRows, normalizeSellingPointRows } from './productContentRows.js';
const firstWords = (value = '', fallback = 'Detail') => {
    const words = String(value || '')
        .replace(/[^\p{L}\p{M}\p{N}\s-]/gu, ' ')
        .trim()
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 4)
        .join(' ');

    return words || fallback;
};

const pointsToRows = (points = []) => normalizeSellingPointRows(
    points.map((point, index) => {
        if (typeof point === 'string') {
            return {
                point: firstWords(point, `Benefit ${index + 1}`).slice(0, 50),
                reason: String(point).trim()
            };
        }

        return point;
    })
);

const notesToRows = (notes = []) => notes
    .filter(note => typeof note === 'string' && note.trim())
    .slice(0, 10)
    .map((note, index) => ({
        title: firstWords(note, `Note ${index + 1}`).slice(0, 100),
        value: String(note).trim()
    }));

const normalizeSpecs = (specifications = []) => specifications
    .filter(item => item?.label && item?.value)
    .slice(0, 10)
    .map(item => ({
        title: String(item.label).trim(),
        value: String(item.value).trim()
    }));

const rowSections = {
    sellingPoints: { field: 'features', normalize: pointsToRows },
    specifications: { field: 'specifications', normalize: rows => normalizeKeyValueRows(normalizeSpecs(rows)) },
    extraNotes: { field: 'comments', normalize: notesToRows }
};

// A template can contain a shortened copy of the existing listing. It is
// useful for filling blanks, but should never replace the seller's own rows.
export const preservedProductRows = (formData, meta = {}) => Object.keys(rowSections).filter(section =>
    (meta.fallback || meta.source === 'deterministic_fallback' || meta.fallbackFields?.includes(section))
    && formData[rowSections[section].field]?.length
);

export const applyProductContentSuggestion = (formData, suggestion, sections, mode = 'replace', meta = {}) => {
    const next = { ...formData };
    const selected = new Set(sections.flatMap(key => key === 'seo' ? ['seoTitle', 'seoDescription'] : [key]));
    const valid = key => selected.has(key) && typeof suggestion[key] === 'string' && suggestion[key].trim();
    if (valid('productTitle')) next.title = suggestion.productTitle;
    if (valid('description')) next.description = suggestion.description;
    if (valid('imageAlt')) next.imageAltText = suggestion.imageAlt;
    if (valid('seoTitle')) next.seo = { ...next.seo, title: suggestion.seoTitle };
    if (valid('seoDescription')) next.seo = { ...next.seo, description: suggestion.seoDescription };

    const preserve = preservedProductRows(formData, meta);
    for (const [section, { field, normalize }] of Object.entries(rowSections)) {
        if (!selected.has(section) || preserve.includes(section) || !Array.isArray(suggestion[section])) continue;
        const rows = normalize(suggestion[section]);
        if (!rows.length) continue;
        if (section === 'sellingPoints' && mode === 'append') {
            const existing = formData.features || [];
            const known = normalizeSellingPointRows(existing);
            const additions = normalizeSellingPointRows([...known, ...rows]).slice(known.length);
            next.features = [...existing, ...additions.slice(0, Math.max(0, MAX_SELLING_POINTS - existing.length))];
        } else {
            next[field] = rows;
        }
    }
    return next;
};
