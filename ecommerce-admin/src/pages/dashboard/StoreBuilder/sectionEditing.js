import { createDefaultSection } from '@scaleup/storefront-theme';

// Never carry a source or presentation variant into an incompatible renderer.
export function convertSection(section, type) {
    if (section.type === type) return section;
    const next = createDefaultSection(type);
    if (!next) return section;
    const { id, title, isEnabled, sortOrder, desktopSettings, mobileSettings } = section;
    const old = section.settings || {};
    const settings = { ...next.settings };
    const heading = section.type === 'Banner' ? old.title || title : title;
    const text = section.type === 'Banner' ? old.subtitle : old.text;
    if ('text' in settings && text) settings.text = text;
    if (type === 'Banner') {
        settings.title = heading;
        settings.subtitle = text || '';
        if (old.imageUrl) settings.desktopImage = old.imageUrl;
    }
    if (type === 'BrandStory' && section.type === 'Banner') {
        settings.imageUrl = old.desktopImage || old.desktopImages?.[0] || old.mobileImage || '';
    }
    return { ...next, id, title: heading, isEnabled, sortOrder, desktopSettings, mobileSettings, settings };
}

export function unavailableIds(ids, choices) {
    const available = new Set(choices.filter(item => item.previewCard !== null).map(item => String(item._id)));
    return ids.filter(id => !available.has(String(id)));
}

export function withoutSelections(ids, remove) {
    const removed = new Set([remove].flat().map(String));
    return ids.filter(id => !removed.has(String(id)));
}

export function emptyProductSections(sections, products, automaticIds) {
    const empty = new Set(automaticIds);
    for (const section of sections || []) {
        if (section.type !== 'FeaturedProducts') continue;
        const source = section.settings?.source || section.source;
        if (source?.type && source.type !== 'manual') continue;
        const ids = section.settings?.productIds || source?.productIds || [];
        if (unavailableIds(ids, products).length === ids.length) empty.add(section.id);
    }
    return empty;
}
