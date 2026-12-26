'use strict';

// Public settings contain data only. No component names, URLs or arbitrary styles.
const {definitions, checkRecords, references} = require('./journeys.cjs');
const STUDIO_DEFAULTS = Object.freeze({
    'express-market': { aisles: true, dense: true, basket: true, quickAdd: true, promotions: true },
    'nordic-living': { rooms: true, hotspots: true, gallery: 'paired', materials: '', points: [] },
    'brutalist-streetwear': { ticker: '', pattern: 'mixed', scale: 'oversize', sizeGuide: '', campaigns: true },
    'neon-gaming': { lighting: true, specifications: true, compare: true, panels: true, layout: 'grid' },
    'single-product': { productId: '', benefits: '', video: true, comparison: false, sticky: true, story: true },
    ...Object.fromEntries(Object.entries(definitions).map(([id,d])=>[id,{...d.options,...Object.fromEntries(Object.keys(d.tables).map(k=>[k,[]]))}]))
});
const STUDIO_IDS = Object.freeze(Object.keys(STUDIO_DEFAULTS));
const isStudio = id => STUDIO_IDS.includes(id);
const choices = { phone:['standard','expanded'], tileFit:['cover','contain'], gallery: ['paired','alternating'], pattern: ['mixed','uniform'], scale: ['oversize','regular'], layout: ['grid','list'] };
const validId = id => typeof id === 'string' && /^[a-f0-9]{24}$/.test(id);
const coordinate = n => Number.isFinite(n) && n >= 0 && n <= 1;
function validPoint(point) {
    return validId(point?.productId) && coordinate(point.x) && coordinate(point.y)
        && typeof point.slideId === 'string' && point.slideId.length > 0 && point.slideId.length <= 100;
}
function studioOptions(id, raw = {}) {
    const settings = isStudio(id) ? { ...STUDIO_DEFAULTS[id], phone:'standard', stickyDetails:true, tileFit:'cover' } : {};
    for (const [key, fallback] of Object.entries(settings)) {
        const value = raw?.[key];
        if (definitions[id]?.tables[key]) {
            settings[key] = Array.isArray(value) ? value.slice(0,80) : [];
        } else if (key === 'points') {
            settings.points = Array.isArray(value) ? value.filter(validPoint).slice(0,20)
                .map(({ slideId, productId, x, y }) => ({ slideId, productId, x, y })) : [];
        } else if (key === 'productId') settings[key] = validId(value) ? value : '';
        else if (choices[key]) settings[key] = choices[key].includes(value) ? value : fallback;
        else if (typeof value === typeof fallback) settings[key] = typeof value === 'string'
            ? value.trim().slice(0, key === 'ticker' ? 180 : 1800) : value;
    }
    return settings;
}
const designKeys = ['colors','layout','productGridStyle','typography','productCard','mobile'];
function designOf(theme) {
    return Object.fromEntries(designKeys.filter(key => theme?.[key] != null).map(key => [key,theme[key]]));
}
function cleanStudio(raw) {
    const studio = {};
    for (const id of STUDIO_IDS) {
        if (!raw?.[id]) continue;
        const entry = raw[id];
        studio[id] = studioOptions(id, entry);
        if (entry.design && JSON.stringify(entry.design).length < 20000) studio[id].design = designOf(entry.design);
    }
    return Object.keys(studio).length ? studio : undefined;
}
function validateStudio(raw, errors) {
    if (raw == null) return;
    const fail = path => errors.push({path,code:'INVALID_STUDIO',message:'Check the selected product and room image coordinates.'});
    if (typeof raw !== 'object' || Array.isArray(raw) || Object.keys(raw).some(id => !isStudio(id))) fail('studio');
    for (const [id, entry] of Object.entries(raw)) {
        if (!isStudio(id)) continue;
        if (!entry || typeof entry !== 'object' || Array.isArray(entry)) { fail('studio.'+id); continue; }
        const defaults = studioOptions(id);
        if(definitions[id]) checkRecords(id, entry, errors);
        for (const [key, value] of Object.entries(entry)) {
            if (key === 'design') {
                if (!value || typeof value !== 'object' || Array.isArray(value) || JSON.stringify(value).length >= 20000) fail('studio.'+id+'.design');
                continue;
            }
            const fallback = defaults[key];
            if (!Object.hasOwn(defaults, key) || typeof fallback !== typeof value ||
                (choices[key] && !choices[key].includes(value)) ||
                (typeof value === 'string' && value.length > (key === 'ticker' ? 180 : 1800))) fail('studio.'+id+'.'+key);
        }
    }
    const points = raw?.['nordic-living']?.points;
    if (points !== undefined && (!Array.isArray(points) || points.length > 20 || !points.every(validPoint))) fail('studio.nordic-living.points');
    const id = raw?.['single-product']?.productId;
    if (id !== undefined && id !== '' && !validId(id)) fail('studio.single-product.productId');
}
function studioProductIds(theme, all = false) {
    const studio = theme?.studio;
    return [...new Set([
        ...references(theme,all).flatMap(r=>r.products),
        ...(all || theme?.presentationVariant === 'nordic-living' ? (studio?.['nordic-living']?.points || []).map(p => p.productId) : []),
        ...(all || theme?.presentationVariant === 'single-product' ? [studio?.['single-product']?.productId] : [])
    ].filter(validId))];
}
module.exports = { STUDIO_IDS, isStudio, studioOptions, designOf, cleanStudio, validateStudio, studioProductIds };
