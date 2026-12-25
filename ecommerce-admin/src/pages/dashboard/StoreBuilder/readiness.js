import { unavailableIds } from './sectionEditing.js';

export function evaluateReadiness({ theme, products, slides, issues, reviews = [], emptySections }) {
    const checks = [];
    const check = (id, label, hints, fallback) => {
        checks.push({ id, label, hints, fallback, passed: hints.length === 0 });
    };
    check('valid', 'Publishing checks', issues, { group: 'navigation' });
    check('logo', 'Store logo', theme.logoUrl?.trim() ? [] : [
        { path: 'logoUrl', group: 'brand', message: 'Add a logo to replace your store name in the header.' }
    ], { path: 'logoUrl', group: 'brand' });
    const bannerHints = [];
    slides.forEach((slide, index) => {
        const path = 'hero.bannerSlides.' + index;
        if (!slide.title?.trim() && !slide.desktopImage && !slide.mobileImage) {
            bannerHints.push({ path: path + '.title', group: 'hero', message: 'Give banner slide ' + (index + 1) + ' a headline or image.' });
        } else if (slide.desktopImage && !slide.mobileImage) {
            bannerHints.push({ path: path + '.mobileImage', group: 'hero', message: 'Slide ' + (index + 1) + ' uses the desktop image on phones. Check its crop or add a mobile image.' });
        }
    });
    check('banner', 'Main banner on phones', bannerHints, { group: 'hero' });
    const usable = products.filter(product => product.previewCard !== null);
    const missing = usable.filter(product => !(product.images?.length || product.imageUrl || product.previewCard?.images?.length));
    const productHints = [];
    if (!usable.length) productHints.push({ message: 'Add a published product to your catalog.', action: 'products' });
    else if (missing.length) productHints.push({ message: 'Missing photos in the products loaded for preview (' + missing.length + '). Review your catalog.', action: 'products' });
    check('catalog', 'Products in preview', productHints, { group: 'products' });
    const sectionHints = [];
    const checkSections = (sections, prefix, pageName = '') => (sections || []).forEach((section, index) => {
        if (!section.isEnabled && section.isEnabled !== undefined) return;
        if (section.mobileSettings?.isVisible === false && section.desktopSettings?.isVisible === false) return;
        const settings = section.settings || {};
        const issue = (key, message) => sectionHints.push({
            group: 'sections', path: prefix + '.' + index + '.settings.' + key,
            message: pageName + (section.title || 'Section ' + (index + 1)) + ' — ' + message
        });
        if (section.type === 'FeaturedProducts' && (settings.source?.type || section.source?.type || 'manual') === 'manual') {
            const ids = settings.productIds || settings.source?.productIds || section.source?.productIds || [];
            if (!ids.length) issue('productIds', 'Choose featured products.');
            else if (unavailableIds(ids, usable).length) issue('productIds', 'Remove or replace unavailable products.');
        } else if (prefix === 'homepageSections' && emptySections?.has(section.id)) {
            issue('source.type', 'No products match. Links to this section will show an availability message until products match.');
        }
        if (section.type === 'Banner' && !(settings.desktopImages?.length || settings.desktopImage || settings.mobileImages?.length || settings.mobileImage)) {
            issue('desktopImages', 'Add a banner image.');
        }
        if (section.type === 'Reviews' && settings.mode !== 'text' && !settings.reviewIds?.length && !settings.text) {
            issue('reviewIds', 'Choose reviews or add a quote.');
        } else if (section.type === 'Reviews' && settings.mode !== 'text' && unavailableIds(settings.reviewIds || [], reviews).length) {
            issue('reviewIds', 'Remove or replace unavailable reviews.');
        }
        if (/Tell customers what makes your store special|Add your email, phone number|Describe your offer and when it ends|Add your answer here|Share customer quotes and social proof|Free delivery on selected products today\./i.test(settings.text || '')) {
            issue('text', 'Review the example text before publishing.');
        }
    });
    checkSections(theme.homepageSections, 'homepageSections');
    (theme.customPages || []).forEach((page, i) => {
        const path = 'customPages.' + i + '.sections';
        if (!page.sections?.some(item => item.isEnabled !== false && (item.desktopSettings?.isVisible !== false || item.mobileSettings?.isVisible !== false))) {
            sectionHints.push({ group: 'sections', path, message: page.title + ' — Add a visible section to this page.' });
        }
        checkSections(page.sections, path, page.title + ' · ');
    });
    check('sections', 'Visible page sections', sectionHints, { group: 'sections' });
    const menu = theme.navigation || [];
    check('menu', 'Header navigation', menu.length ? [] : [
        { message: 'Add a menu link so shoppers can browse your store.', group: 'navigation' }
    ], { group: 'navigation' });
    return { checks, passed: checks.filter(item => item.passed).length,
        suggestions: checks.slice(1).flatMap(item => item.hints), blocking: issues.length };
}
