import { createElement } from 'react';
import { getThemeCapabilities, HERO_TEXT_LIMITS } from '@scaleup/storefront-theme';
import { getBuilderHeroSlides, resolveBuilderHero, syncHeroLegacyFields } from './storeBuilderThemeUtils.js';
import { InlinePreviewText } from './InlinePreviewText.jsx';

const slideFields = {
    title: 'main banner heading', subtitle: 'main banner subtitle',
    primaryCtaText: 'primary button', secondaryCtaText: 'secondary button',
    badgeText: 'banner badge', discountText: 'banner offer',
};
const idOf = section => String(section.id || section._id);

// Return render-only labels. Strings used for image alt text, URL resolution,
// keys and saved data stay separate from the editing controls.
export function inlinePreviewFields(theme, planAccess, setTheme, branding) {
    if (!setTheme) return {};
    const access = getThemeCapabilities(theme, planAccess);
    if (!access.plan.editing.enabled) return {};

    const text = (key, value, [label, limit], write) => !value ? value : createElement(InlinePreviewText, {
        key, label, value, limit, onCommit: next => setTheme(previous => write(previous, next))
    });
    const sectionText = (section, field, value) => {
        if (!value) return value;
        const labels = { title: 'section heading', headline: 'banner heading', subtitle: 'banner subtitle',
            buttonText: 'section button', text: 'section text' };
        const limit = field === 'title' ? 120 : 2000;
        return text(`${idOf(section)}:${field}`, value, [labels[field], limit], (previous, next) => {
            const items = previous.homepageSections;
            const index = items.findIndex(item => idOf(item) === idOf(section));
            const item = items[index];
            if (!item || item.type !== section.type || item.settings?.isLocked) return previous;
            const homepageSections = [...items];
            homepageSections[index] = field === 'title' ? { ...item, title: next } : {
                ...item, settings: { ...item.settings, [field === 'headline' ? 'title' : field]: next }
            };
            return { ...previous, homepageSections };
        });
    };
    return {
        heroText(slide, field) {
            return text(`${slide.id}:${field}`, slide[field], [slideFields[field], HERO_TEXT_LIMITS[field]], (previous, next) => {
                const hero = resolveBuilderHero(previous.hero, branding);
                const slides = getBuilderHeroSlides(hero);
                const index = slides.findIndex(item => item.id === slide.id);
                if (index === -1) return previous;
                slides[index] = { ...slides[index], [field]: next };
                return { ...previous, hero: syncHeroLegacyFields(hero, slides) };
            });
        },
        catalogText(catalog, field) {
            return text(field, catalog[field], [field === 'title' ? 'catalog heading' : 'catalog subtitle', 250],
                (previous, next) => ({ ...previous, allProducts: { ...previous.allProducts, [field]: next } }));
        },
        menuText(item, child) {
            const link = child || item;
            const matches = (row, rendered) => row?.sortOrder === rendered.sortOrder && row.label?.trim() === rendered.label;
            const index = (theme.navigation || []).findIndex(row => matches(row, item));
            if (index < 0) return link.label;
            const childIndex = child ? (theme.navigation[index].children || []).findIndex(row => matches(row, child)) : -1;
            if (child && childIndex < 0) return link.label;
            return text(`menu-${index}-${childIndex}`, link.label, ['menu label', 80], (previous, next) => {
                const navigation = [...previous.navigation];
                const row = navigation[index];
                if (!matches(row, item) || (child && !matches(row.children?.[childIndex], child))) return previous;
                navigation[index] = child ? {
                    ...row, children: row.children.map((entry, i) => i === childIndex ? { ...entry, label: next } : entry)
                } : { ...row, label: next };
                return { ...previous, navigation };
            });
        },
        sectionCopy(section) {
            if (!access.sections[section.type]?.editable || section.settings?.isLocked) return section;
            const settings = { ...section.settings };
            if (section.type === 'Banner') {
                settings.title = sectionText(section, 'headline', settings.title || section.title);
                settings.subtitle = sectionText(section, 'subtitle', settings.subtitle);
                settings.buttonText = sectionText(section, 'buttonText', settings.buttonText);
                return { ...section, settings };
            }
            if (['BrandStory', 'PromoBlock', 'TextBlock', 'Newsletter', 'BrandShowcase'].includes(section.type)) {
                settings.text = sectionText(section, 'text', settings.text);
                settings.buttonText = sectionText(section, 'buttonText', settings.buttonText);
            }
            return { ...section, title: sectionText(section, 'title', section.title), settings };
        }
    };
}
