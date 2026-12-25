const categories = {
    General: ['General', '#4338ca'], Fashion: ['Fashion', '#9d174d'], Electronics: ['Electronics', '#1d4ed8'],
    Grocery: ['Grocery', '#047857'], Beauty: ['Beauty', '#be185d'], Jewellery: ['Jewellery', '#92400e'],
    Furniture: ['General', '#785537']
};

export const industries = Object.keys(categories);
export const recommend = industry => categories[industry] || categories.General;

export function featuredTarget(theme, capabilities) {
    const sections = theme.homepageSections || [];
    if (!capabilities.sections.FeaturedProducts?.editable) return null;
    const index = sections.findIndex(section => section.type === 'FeaturedProducts'
        && (section.settings?.source?.type || section.source?.type || 'manual') === 'manual'
        && section.isEnabled !== false && !section.settings?.isLocked
        && section.mobileSettings?.isVisible !== false && section.desktopSettings?.isVisible !== false);
    if (index !== -1) return index;
    return capabilities.sectionStructure.editable && sections.length < 30 ? sections.length : null;
}

export function addFeaturedPicks(theme, index, ids, template, newId) {
    if (!ids.length || index == null) return theme;
    const sections = [...(theme.homepageSections || [])];
    const section = sections[index] || {
        id: newId, type: 'FeaturedProducts', title: template.title, isEnabled: true,
        sortOrder: index, settings: template.settings, mobileSettings: template.mobileSettings
    };
    const existing = section.settings?.productIds || section.settings?.source?.productIds || section.source?.productIds || [];
    const productIds = [...new Set([...existing.map(String), ...ids.map(String)])];
    const source = { type: 'manual', productIds };
    sections[index] = { ...section, source, settings: { ...section.settings, productIds, source } };
    return { ...theme, homepageSections: sections };
}
