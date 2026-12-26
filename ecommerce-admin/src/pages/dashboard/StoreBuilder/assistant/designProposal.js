import { getSectionDisplayTitles, getThemeCapabilities } from '@scaleup/storefront-theme';
import { applyColorPalette, colorPalettePresets } from '../storeBuilderColorConfig.js';
import { getBuilderHeroSlides, resolveBuilderHero, syncHeroLegacyFields, updateBuilderThemeSetting } from '../storeBuilderThemeUtils.js';

export const layouts = {
    showcase: { label: 'Showcase', columns: 2, gap: 'Spacious' },
    balanced: { label: 'Balanced', columns: 3, gap: 'Comfortable' },
    catalog: { label: 'Catalog', columns: 4, gap: 'Compact' }
};

export const palettes = colorPalettePresets.filter(item => ['Emerald Fresh', 'Royal Blue', 'Purple Premium', 'Rose Boutique', 'Slate Minimal'].includes(item.name));

// The generated copy describes products. Other destinations need a deliberate
// choice from the merchant, and clearing a URL must leave the button absent.
function buttonTarget(button, destination, theme) {
    if (!destination) return {};
    const catalog = ['#products', '/#products', '/products', '/products/'].includes(destination);
    if (catalog && theme.allProducts?.isEnabled === false) return {};
    const productPath = /^\/(?:products|categories|collections)\/[^/?#]+\/?(?:[?#].*)?$/.test(destination);
    return { button, destination: catalog ? '/#products' : destination, suggestButton: catalog || productPath };
}

export function designTargets(theme, page, planAccess, branding) {
    const targets = [];
    const caps = getThemeCapabilities(theme, planAccess);
    if (!page) {
        const slides = getBuilderHeroSlides(resolveBuilderHero(theme.hero, branding));
        slides.forEach((slide, index) => {
            if (slide.enabled === false || slides.some((other, i) => i !== index && other.id === slide.id)) return;
            targets.push({ id: 'slide:' + slide.id, kind: 'banner', slideId: slide.id,
                label: 'Main banner · Slide ' + (index + 1), headline: slide.title, description: slide.subtitle,
                ...buttonTarget(slide.primaryCtaText, slide.primaryCtaLink, theme) });
        });
    }
    const sections = (page ? page.sections : theme.homepageSections) || [];
    const titles = getSectionDisplayTitles(sections);
    sections.forEach((section, index) => {
        const settings = section.settings || {};
        if (!caps.sections[section.type]?.editable || settings.isLocked || section.isEnabled === false ||
            (section.desktopSettings?.isVisible === false && section.mobileSettings?.isVisible === false)) return;
        const banner = section.type === 'Banner';
        if (!banner && !['BrandStory', 'PromoBlock', 'TextBlock'].includes(section.type)) return;
        targets.push({
            id: 'section:' + section.id, sectionId: section.id, pageId: page?.id, kind: banner ? 'banner' : 'section',
            label: (page?.title || 'Homepage') + ' · ' + titles[index],
            headline: banner ? (settings.title || section.title) : section.title, description: banner ? settings.subtitle : settings.text,
            ...(banner && buttonTarget(settings.buttonText, settings.buttonLink, theme))
        });
    });
    return targets.length ? targets : [{ id: 'style', kind: 'style', pageId: page?.id, label: 'Store design' }];
}

export function templateFor(goal, shopName, products) {
    const store = (shopName || 'our store').slice(0, 48);
    const category = products.find(item => item.previewCard !== null && typeof item.category === 'string')?.category?.slice(0, 45);
    const selection = category ? category.toLowerCase() : 'our selection';
    if (goal === 'story') return {
        headline: 'Welcome to ' + store, description: 'Get to know ' + store + ' through ' + selection + '.',
        button: 'Explore the store', palette: 'Purple Premium', layout: 'showcase',
        explanation: 'Larger cards give each product more space. Violet accents draw attention to actions.'
    };
    if (goal === 'browse') return {
        headline: 'Browse ' + store, description: 'Compare products and find the right option for you.',
        button: 'View products', palette: 'Royal Blue', layout: 'catalog',
        explanation: 'A compact grid shows more products at once. Blue buttons help shoppers spot the next step.'
    };
    return {
        headline: 'Discover ' + selection, description: 'Find your next favorite at ' + store + '.',
        button: 'Shop the collection', palette: 'Emerald Fresh', layout: 'balanced',
        explanation: 'A three-column grid balances browsing and detail. Green accents highlight product links and buttons.'
    };
}

// Accept only the suggested fields selected in this dialog. All URLs, assets,
// scheduling, section order and manual settings come from the current draft.
export function applyDesign({ theme, page, planAccess, branding, target, suggestion, selected }) {
    // Resolve the same item in the current draft, even if it moved while the
    // suggestion was being generated. Never substitute a different target.
    const current = designTargets(theme, page, planAccess, branding).find(item => item.id === target.id);
    if (!current || current.kind !== target.kind || current.pageId !== target.pageId || current.slideId !== target.slideId ||
        current.sectionId !== target.sectionId || (suggestion.targetId && suggestion.targetId !== current.id)) return theme;
    const caps = getThemeCapabilities(theme, planAccess);
    let next = { ...theme };
    if (selected.palette && caps.colors.editable) {
        const palette = palettes.find(item => item.name === suggestion.palette);
        if (palette) next.colors = applyColorPalette(theme.colors, palette.colors);
    }
    if (selected.layout && caps.layout.editable && Object.hasOwn(layouts, suggestion.layout)) {
        const { columns, gap } = layouts[suggestion.layout];
        next.layout = { ...theme.layout, contentSpacing: gap, sectionSpacing: gap };
        next = updateBuilderThemeSetting(next, 'layout', 'productColumnsDesktop', columns);
        next = updateBuilderThemeSetting(next, 'layout', 'productGap', gap);
    }
    if (target.kind === 'style' || !(selected.headline || selected.description || selected.button)) return next;
    const headline = selected.headline && suggestion.headline.trim();
    const description = selected.description && suggestion.description.trim();
    const button = selected.button && Object.hasOwn(current, 'button') && suggestion.button.trim();
    if (target.slideId && !page) {
        const hero = resolveBuilderHero(theme.hero, branding);
        const slides = getBuilderHeroSlides(hero);
        const index = slides.findIndex(slide => slide.id === target.slideId);
        slides[index] = { ...slides[index], ...(headline && { title: headline }),
            ...(description && { subtitle: description }), ...(button && { primaryCtaText: button }) };
        next.hero = syncHeroLegacyFields(hero, slides);
        return next;
    }
    const update = sections => sections.map(section => {
        if (section.id !== target.sectionId || section.settings?.isLocked || !caps.sections[section.type]?.editable) return section;
        if (section.type === 'Banner') return { ...section, settings: { ...section.settings,
            ...(headline && { title: headline }), ...(description && { subtitle: description }), ...(button && { buttonText: button }) } };
        return { ...section, ...(headline && { title: headline }),
            ...(description && { settings: { ...section.settings, text: description } }) };
    });
    if (page) next.customPages = theme.customPages.map(item => item.id === page.id ? { ...item, sections: update(item.sections) } : item);
    else next.homepageSections = update(theme.homepageSections);
    return next;
}
