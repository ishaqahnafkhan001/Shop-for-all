"use client";

import { getEnabledHomepageSections, getStorefrontPresentationVariant, normalizeHomepageSections, resolveEffectiveTheme as normalizeTheme } from "@scaleup/storefront-theme";
import {
    DefaultLink,
    getContainerClass,
    getReferenceThemeStyle,
    headingStyle,
    isPreviewMobile,
    isPreviewNarrow,
    noop,
} from "./referenceCore";
import { studios, StudioHome } from '../studio/registry';
import { StorefrontAllProducts } from "./StorefrontAllProducts";
import { StorefrontHero } from "./StorefrontHero";
import { StorefrontComposition } from "./StorefrontComposition";
import { HomepageSection } from "./StorefrontSectionRenderer";

// Campaigns can end after publishing. Keep an arrival point for existing
// links, while unreferenced rows with no qualifying products stay hidden.
function sectionDestinations(theme) {
    const urls = new Set();
    const collect = links => (links || []).forEach(link => {
        urls.add(link.url);
        if (link.children) collect(link.children);
    });
    collect(theme.navigation);
    collect(theme.footer?.links);
    urls.add(theme.hero?.ctaUrl);
    for (const slide of theme.hero?.bannerSlides || []) {
        urls.add(slide.primaryCtaLink);
        urls.add(slide.secondaryCtaLink);
    }
    for (const section of [...theme.homepageSections, ...(theme.customPages || []).flatMap(page => page.sections)]) {
        urls.add(section.settings?.buttonLink);
    }
    return urls;
}

export function ReferenceStorefrontHome(props) {
    const {
    theme: themeCandidate,
    customPage,
    identifySlides = false,
    shopName = "",
    products = [],
    categories = [],
    categoryDetails = [],
    sectionProducts = {},
    sectionReviews = {},
    storewideDiscount = 0,
    loading = false,
    pagination = { page: 1, pages: 1 },
    filters = { category: "All", sort: "newest", page: 1 },
    priceInput = { min: "", max: "" },
    catalogSearch = "",
    mobileFiltersOpen = false,
    onCatalogSearchChange = noop,
    onSortChange = noop,
    onFilterOpen = noop,
    onFilterClose = noop,
    onCategoryChange = noop,
    onMinPriceChange = noop,
    onMaxPriceChange = noop,
    onPriceApply = noop,
    onClearFilters = noop,
    onRatingChange = noop,
    onStockChange = noop,
    onPageChange = noop,
    onProductAdd = noop,
    onProductBuyNow,
    onWishlistToggle,
    isProductWishlisted,
    LinkComponent = DefaultLink,
    afterHeroContent = null,
    previewDevice,
    editor,
} = props;
    const theme = normalizeTheme(themeCandidate);
    const presentationVariant = getStorefrontPresentationVariant(theme);
    const layout = theme.layout || {};
    const productCard = {
        ...(theme.productCard || {}),
        cardAlignment: layout.cardAlignment,
        colors: theme.colors?.productCard || {},
    };
    const sectionColors = theme.colors?.sections || {};
    const allProducts = theme.allProducts || {};
    const enabledSections = customPage
        ? normalizeHomepageSections(customPage.sections).filter(section => section.isEnabled)
        : getEnabledHomepageSections(theme);
    const catalogProducts = products || [];
    const destinations = customPage ? new Set() : sectionDestinations(theme);
    const forcedMobilePreview = isPreviewMobile(previewDevice);
    const forcedNarrowPreview = isPreviewNarrow(previewDevice);

    const isAvailable = (section) => {
        if (section.type === 'CategoryList') return Boolean(categoryDetails.length || categories.length || catalogProducts.some(product => product.category));
        if (section.type === 'BrandStory') {
            const settings = section.settings || {};
            return Boolean(settings.text || settings.imageUrl || settings.image || settings.desktopImage);
        }
        if (['Collection', 'CollectionShowcase'].includes(section.type)) {
            const id = section.id || section._id;
            const ids = section.settings?.productIds || section.settings?.source?.productIds || [];
            const products = sectionProducts?.[id] || catalogProducts.filter(product => ids.map(String).includes(String(product._id)));
            return products.length > 0;
        }
        return true;
    };
    const renderSection = (section, index) => (
        <HomepageSection
            catalogEnabled={allProducts.isEnabled !== false}
            catalogHref={customPage ? "/#products" : "#products"}
            key={section.id || section._id || `${section.type}-${index}`}
            section={section}
            linked={destinations.has('/#section-' + encodeURIComponent(section.id)) || destinations.has('#section-' + encodeURIComponent(section.id))}
            sectionIndex={index}
            categories={categoryDetails.length ? categoryDetails : categories}
            sectionProducts={sectionProducts}
            sectionReviews={sectionReviews}
            catalogProducts={catalogProducts}
            storewideDiscount={storewideDiscount}
            productCard={productCard}
            presentationVariant={presentationVariant}
            sectionColors={sectionColors}
            layout={layout}
            mobile={theme.mobile}
            onProductAdd={onProductAdd}
            onProductBuyNow={onProductBuyNow}
            onWishlistToggle={onWishlistToggle}
            isProductWishlisted={isProductWishlisted}
            LinkComponent={LinkComponent}
            previewDevice={previewDevice}
            editor={editor}
        />
    );
    if (customPage) {
        const container = presentationVariant === "atelier-editorial"
            ? "atelier-container atelier-home-content" : getContainerClass(layout);
        return (
            <article data-store-page={customPage.slug} className={`${container} min-w-0 overflow-x-hidden py-6 sm:py-10`} style={getReferenceThemeStyle(theme)}>
                <h1 className="break-words text-3xl font-black tracking-tight sm:text-5xl" style={{ ...headingStyle, color: "var(--sf-section-title)" }}>
                    {customPage.title}
                </h1>
                {enabledSections.map(renderSection)}
            </article>
        );
    }
    if (Object.hasOwn(studios,presentationVariant)) return <StudioHome {...props} {...{theme,enabledSections,renderSection,LinkComponent}}/>;
    const hero = (
        <StorefrontHero
            identifySlides={identifySlides}
            theme={theme}
            shopName={shopName}
            storewideDiscount={storewideDiscount}
            LinkComponent={LinkComponent}
            previewDevice={previewDevice}
            editor={editor}
        />
    );
    const catalog = (
        <StorefrontAllProducts
            allProducts={allProducts}
            catalogProducts={catalogProducts}
            catalogSearch={catalogSearch}
            categories={categories}
            filters={filters}
            forcedMobilePreview={forcedMobilePreview}
            forcedNarrowPreview={forcedNarrowPreview}
            layout={layout}
            loading={loading}
            mobileFiltersOpen={mobileFiltersOpen}
            onCatalogSearchChange={onCatalogSearchChange}
            onCategoryChange={onCategoryChange}
            onClearFilters={onClearFilters}
            onFilterClose={onFilterClose}
            onFilterOpen={onFilterOpen}
            onMaxPriceChange={onMaxPriceChange}
            onMinPriceChange={onMinPriceChange}
            onPageChange={onPageChange}
            onPriceApply={onPriceApply}
            onProductAdd={onProductAdd}
            onProductBuyNow={onProductBuyNow}
            onWishlistToggle={onWishlistToggle}
            isProductWishlisted={isProductWishlisted}
            onRatingChange={onRatingChange}
            onStockChange={onStockChange}
            onSortChange={onSortChange}
            pagination={pagination}
            previewDevice={previewDevice}
            priceInput={priceInput}
            productCard={productCard}
            storewideDiscount={storewideDiscount}
            editor={editor}
            LinkComponent={LinkComponent}
            theme={theme}
        />
    );

    return (
        <div data-homepage-composition={layout.homepageComposition} data-atelier-home={presentationVariant === 'atelier-editorial' ? '' : undefined} className="min-w-0 overflow-x-hidden bg-white" style={getReferenceThemeStyle(theme)}>
            <StorefrontComposition
                presentationVariant={presentationVariant}
                layout={layout}
                sections={enabledSections}
                isAvailable={isAvailable}
                renderSection={renderSection}
                hero={hero}
                afterHeroContent={afterHeroContent}
                catalog={catalog}
                previewDevice={previewDevice}
            />
        </div>
    );
}
