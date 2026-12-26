'use strict';

const {
    FALLBACK_THEME,
    SECTION_REGISTRY,
    HOMEPAGE_COMPOSITIONS,
    cloneTheme,
    createDefaultSection,
    normalizeTheme,
    validateTheme
} = require('./index.cjs');

const PREBUILT_THEME_CATALOG_VERSION = 3;
const SUPPORTED_INDUSTRIES = new Set(['General', 'Fashion', 'Jewellery', 'Beauty', 'Electronics', 'Grocery', 'Home']);
const SUPPORTED_STYLES = new Set(['Modern', 'Minimal', 'Editorial', 'Luxury', 'Soft', 'Fresh']);
const SUPPORTED_FONTS = new Set(['Inter', 'Arial', 'Georgia', 'Roboto', 'DM Sans']);
const SUPPORTED_CARD_STYLES = new Set(['Minimal', 'Modern', 'Premium']);
const SUPPORTED_PRESENTATION_KEYS = new Set(['colors', 'typography', 'layout', 'productGridStyle', 'productCard', 'header', 'hero', 'mobile', 'allProducts', 'presentationVariant']);
const HEX_COLOR = /^#(?:[0-9a-f]{3}){1,2}$/i;

const deepFreeze = (value) => {
    if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
    Object.values(value).forEach(deepFreeze);
    return Object.freeze(value);
};

const palette = ({
    accent,
    accentHover,
    accentSoft,
    accentBg,
    accentStrong,
    accentMuted,
    accentLight,
    accentRing,
    background,
    foreground,
    surface,
    border,
    muted,
    dark,
    heroBackground = dark,
    heroTitle = '#ffffff',
    heroSubtitle = '#e2e8f0',
    footerBackground = dark,
    footerText = '#cbd5e1',
    footerHeading = '#ffffff',
    sale = '#dc2626',
    rating = '#f59e0b'
}) => ({
    accent,
    accentHover,
    accentSoft,
    accentBg,
    accentStrong,
    accentMuted,
    accentLight,
    accentRing,
    background,
    foreground,
    headerBackground: surface,
    primaryButtonBg: accent,
    primaryButtonText: '#ffffff',
    primaryButtonHoverBg: accentHover,
    secondaryButtonBg: surface,
    secondaryButtonText: foreground,
    secondaryButtonHoverBg: accentBg,
    navbarBackground: surface,
    navbarText: foreground,
    navbarHover: accent,
    cardBackground: surface,
    cardBorder: border,
    cardHoverBorder: accentSoft,
    priceColor: foreground,
    saleBadgeBg: sale,
    saleBadgeText: '#ffffff',
    ratingColor: rating,
    footerBackground,
    footerText,
    footerLink: footerHeading,
    brand: {
        primary: accent,
        secondary: dark,
        accent,
        hover: accentHover,
        soft: accentBg,
        ring: accentRing
    },
    header: {
        background: surface,
        text: foreground,
        mutedText: muted,
        icon: foreground,
        border,
        hover: accent,
        cartBadgeBackground: accent,
        cartBadgeText: '#ffffff'
    },
    hero: {
        background: heroBackground,
        title: heroTitle,
        subtitle: heroSubtitle,
        overlay: heroBackground,
        primaryButtonBackground: accent,
        primaryButtonText: '#ffffff',
        secondaryButtonBackground: surface,
        secondaryButtonText: foreground
    },
    productCard: {
        background: surface,
        border,
        shadow: border,
        title: foreground,
        category: muted,
        price: foreground,
        compareAtPrice: muted,
        saleBadgeBackground: sale,
        saleBadgeText: '#ffffff',
        ratingStar: rating,
        ratingText: muted,
        wishlistIcon: muted,
        wishlistActive: '#e11d48',
        addToCartBackground: accent,
        addToCartText: '#ffffff',
        buyNowBackground: dark,
        buyNowText: '#ffffff',
        outOfStockBackground: '#fff1f2',
        outOfStockText: '#be123c',
        stockBackground: accentBg,
        stockText: accentStrong,
        variantChipBackground: background,
        variantChipText: muted,
        variantChipSelectedBackground: accent,
        variantChipSelectedText: '#ffffff'
    },
    allProducts: {
        background,
        title: foreground,
        subtitle: muted,
        filterBackground: surface,
        filterText: muted,
        dropdownBackground: surface,
        paginationBackground: surface,
        paginationText: muted,
        paginationActiveBackground: accent,
        paginationActiveText: '#ffffff'
    },
    sections: {
        background: surface,
        title: foreground,
        subtitle: muted,
        bannerOverlay: heroBackground,
        bannerText: heroTitle,
        faqBackground: background,
        faqText: muted,
        testimonialBackground: background,
        testimonialText: muted,
        trustIcon: accent,
        trustText: muted
    },
    footer: {
        background: footerBackground,
        heading: footerHeading,
        text: footerText,
        link: footerHeading,
        linkHover: accentLight,
        border: accentStrong,
        poweredBy: footerText
    },
    checkout: {
        background,
        cardBackground: surface,
        text: foreground,
        buttonBackground: accent,
        buttonText: '#ffffff',
        accent,
        inputBackground: surface,
        inputBorder: border,
        inputFocus: accent,
        error: '#dc2626',
        success: '#047857'
    }
});

const layout = ({
    composition = 'standard',
    containerWidth = 'Wide',
    spacing = 'Comfortable',
    width = 'Full Width',
    desktopColumns = 3,
    mobileColumns = 2,
    gap = 'Comfortable',
    alignment = 'Left',
    padding = 40,
    margin = 40
} = {}) => ({
    homepageComposition: composition,
    maxWidth: containerWidth === 'Narrow' ? 'Contained' : containerWidth === 'Full Width' ? 'Full' : 'Wide',
    containerWidth,
    sectionSpacing: spacing,
    contentSpacing: spacing,
    sectionWidth: width,
    sectionPaddingTop: padding,
    sectionPaddingBottom: padding,
    sectionMarginTop: 0,
    sectionMarginBottom: margin,
    productColumnsDesktop: desktopColumns,
    productColumnsMobile: mobileColumns,
    productGap: gap,
    cardAlignment: alignment
});

const productCard = ({
    style = 'Modern',
    imageFit = 'Contain',
    aspectRatio = 'Square',
    imageRadius = 'Rounded',
    shadow = 'Soft',
    buttonShape = 'Rounded',
    titleSize = 'Medium',
    showCategory = true,
    showRating = true,
    showStock = true,
    showWishlist = true
} = {}) => ({
    style,
    imageFit,
    aspectRatio,
    imageRadius,
    hoverZoom: true,
    showCategory,
    showRating,
    showReviews: showRating,
    showStock,
    showSku: false,
    showDiscountBadge: true,
    showQuickBuy: true,
    showWishlist,
    borderRadius: imageRadius,
    shadow,
    titleSize,
    titleWeight: style === 'Premium' ? '800' : '700',
    priceSize: titleSize,
    buttonStyle: style === 'Minimal' ? 'Outline' : 'Solid',
    buttonShape
});

const blueprintItem = (type, {
    variant,
    presentationSettings = {},
    desktopColumns,
    mobileColumns
} = {}) => ({
    type,
    presentationSettings: {
        ...(type === 'CategoryList' ? { columns: 4, maxCategories: 8 } : {}),
        ...(variant ? { variant } : {}),
        ...presentationSettings
    },
    desktopSettings: {
        ...(type === 'FeaturedProducts' ? { columns: desktopColumns || 4 } : {})
    },
    mobileSettings: {
        ...(type === 'FeaturedProducts' ? { columns: mobileColumns || 2 } : {})
    }
});

const blueprint = (...items) => items.map(item => (
    typeof item === 'string'
        ? blueprintItem(item)
        : blueprintItem(item.type, item)
));

const defineTheme = (definition) => deepFreeze({
    catalogVersion: PREBUILT_THEME_CATALOG_VERSION,
    status: 'active',
    ...definition
});

const themes = [
    defineTheme({
        id: 'modern-general', version: 2, name: 'Modern General', industry: 'General', style: 'Modern', thumbnailKey: 'modern-general',
        description: 'A split campaign hero and balanced product rhythm for versatile everyday catalogues.',
        tags: ['split hero', 'balanced', 'versatile'],
        presentation: {
            colors: palette({ accent: '#0f766e', accentHover: '#115e59', accentSoft: '#99f6e4', accentBg: '#ecfdf5', accentStrong: '#064e3b', accentMuted: '#14b8a6', accentLight: '#5eead4', accentRing: '#ccfbf1', background: '#f8fafc', foreground: '#0f172a', surface: '#ffffff', border: '#e2e8f0', muted: '#64748b', dark: '#0f172a' }),
            typography: { headingFont: 'Inter', bodyFont: 'Inter', baseSize: 16, headingWeight: '800' },
            layout: layout({ desktopColumns: 4 }), productGridStyle: 'Comfortable',
            productCard: productCard({ style: 'Modern' }),
            header: { variant: 'standard', menuStyle: 'Simple' }, hero: { variant: 'split', overlayOpacity: 12, height: 'Medium' },
            mobile: { stickyCheckoutButton: true, compactHeader: true, showBottomNavigation: true },
            allProducts: { desktopColumns: 4, tabletColumns: 3, mobileColumns: 2, spacing: 'Comfortable' }
        },
        homepageBlueprint: blueprint(
            { type: 'CategoryList', variant: 'cards' },
            'FeaturedProducts',
            { type: 'PromoBlock', variant: 'strip' },
            { type: 'CollectionShowcase', variant: 'grid' },
            { type: 'Reviews', variant: 'cards' },
            { type: 'Newsletter', variant: 'boxed' }
        )
    }),
    defineTheme({
        id: 'minimal-general', version: 2, name: 'Minimal General', industry: 'General', style: 'Minimal', thumbnailKey: 'minimal-general',
        description: 'A restrained header, minimal hero, and spacious three-column catalogue with quiet typography.',
        tags: ['minimal hero', 'neutral', 'spacious'],
        presentation: {
            colors: palette({ accent: '#111827', accentHover: '#000000', accentSoft: '#d1d5db', accentBg: '#f3f4f6', accentStrong: '#030712', accentMuted: '#4b5563', accentLight: '#9ca3af', accentRing: '#e5e7eb', background: '#ffffff', foreground: '#111827', surface: '#ffffff', border: '#e5e7eb', muted: '#6b7280', dark: '#111827', footerBackground: '#f9fafb', footerText: '#6b7280', footerHeading: '#111827' }),
            typography: { headingFont: 'Arial', bodyFont: 'Arial', baseSize: 16, headingWeight: '700' },
            layout: layout({ containerWidth: 'Standard', spacing: 'Spacious', desktopColumns: 3, gap: 'Spacious', padding: 56, margin: 56 }), productGridStyle: 'Spacious',
            productCard: productCard({ style: 'Minimal', imageRadius: 'Soft', shadow: 'None', showWishlist: false }),
            header: { variant: 'minimal', menuStyle: 'Simple' }, hero: { variant: 'minimal', overlayOpacity: 6, height: 'Compact' },
            mobile: { stickyCheckoutButton: true, compactHeader: true, showBottomNavigation: false },
            allProducts: { desktopColumns: 3, tabletColumns: 2, mobileColumns: 2, spacing: 'Spacious' }
        },
        homepageBlueprint: blueprint(
            { type: 'FeaturedProducts', desktopColumns: 3 },
            { type: 'CategoryList', variant: 'cards', presentationSettings: { columns: 3, maxCategories: 6 } },
            { type: 'BrandStory', variant: 'standard' },
            { type: 'Newsletter', variant: 'minimal' }
        )
    }),
    defineTheme({
        id: 'editorial-fashion', version: 3, name: 'Editorial Fashion', industry: 'Fashion', style: 'Editorial', thumbnailKey: 'editorial-fashion',
        description: 'An asymmetrical editorial composition with serif type, mosaic collections, and generous whitespace.',
        tags: ['editorial hero', 'mosaic', 'asymmetric'],
        presentation: {
            colors: palette({ accent: '#7f1d1d', accentHover: '#651515', accentSoft: '#e7c3b8', accentBg: '#fff7ed', accentStrong: '#450a0a', accentMuted: '#b45309', accentLight: '#fdba74', accentRing: '#ffedd5', background: '#fffdf8', foreground: '#241c18', surface: '#ffffff', border: '#e7e0d7', muted: '#786b61', dark: '#241c18', heroBackground: '#1c1917', footerBackground: '#1c1917' }),
            typography: { headingFont: 'Georgia', bodyFont: 'Georgia', baseSize: 17, headingWeight: '700' },
            layout: layout({ composition: 'editorial', containerWidth: 'Full Width', spacing: 'Spacious', width: 'Full Width', desktopColumns: 3, gap: 'Editorial', alignment: 'Center', padding: 64, margin: 64 }), productGridStyle: 'Editorial',
            productCard: productCard({ style: 'Minimal', imageFit: 'Cover', aspectRatio: 'Portrait', imageRadius: 'Square', shadow: 'None', buttonShape: 'Square', showStock: false }),
            header: { variant: 'minimal', menuStyle: 'Mega' }, hero: { variant: 'editorial', overlayOpacity: 10, height: 'Tall' },
            mobile: { stickyCheckoutButton: true, compactHeader: false, showBottomNavigation: false },
            allProducts: { desktopColumns: 3, tabletColumns: 2, mobileColumns: 2, spacing: 'Spacious' }
        },
        homepageBlueprint: blueprint(
            { type: 'BrandStory', variant: 'editorial' },
            { type: 'CategoryList', variant: 'editorial', presentationSettings: { columns: 3, maxCategories: 6 } },
            { type: 'CollectionShowcase', variant: 'mosaic' },
            { type: 'FeaturedProducts', desktopColumns: 3 },
            { type: 'Reviews', variant: 'minimal' },
            { type: 'Newsletter', variant: 'minimal' }
        )
    }),
    defineTheme({
        id: 'soft-beauty', version: 2, name: 'Soft Beauty', industry: 'Beauty', style: 'Soft', thumbnailKey: 'soft-beauty',
        description: 'A soft split hero, circular discovery, portrait products, and story-led beauty merchandising.',
        tags: ['soft', 'portrait', 'story-led'],
        presentation: {
            colors: palette({ accent: '#c0266d', accentHover: '#9d174d', accentSoft: '#fbcfe8', accentBg: '#fdf2f8', accentStrong: '#831843', accentMuted: '#f472b6', accentLight: '#f9a8d4', accentRing: '#fce7f3', background: '#fffafb', foreground: '#3f2733', surface: '#ffffff', border: '#f2dbe6', muted: '#8a6074', dark: '#3f2733', heroBackground: '#6b2748', footerBackground: '#3f2733', footerText: '#f3dce7', footerHeading: '#ffffff' }),
            typography: { headingFont: 'Georgia', bodyFont: 'Arial', baseSize: 16, headingWeight: '700' },
            layout: layout({ containerWidth: 'Standard', spacing: 'Spacious', desktopColumns: 3, gap: 'Comfortable', padding: 48, margin: 48 }), productGridStyle: 'Comfortable',
            productCard: productCard({ style: 'Modern', imageFit: 'Contain', aspectRatio: 'Portrait', imageRadius: 'Rounded', shadow: 'Soft', buttonShape: 'Pill' }),
            header: { variant: 'centered', menuStyle: 'Nested' }, hero: { variant: 'split', overlayOpacity: 8, height: 'Medium' },
            mobile: { stickyCheckoutButton: true, compactHeader: true, showBottomNavigation: true },
            allProducts: { desktopColumns: 3, tabletColumns: 2, mobileColumns: 2, spacing: 'Comfortable' }
        },
        homepageBlueprint: blueprint(
            { type: 'CategoryList', variant: 'circles', presentationSettings: { columns: 4, maxCategories: 8 } },
            { type: 'FeaturedProducts', desktopColumns: 3 },
            { type: 'Banner', variant: 'split' },
            { type: 'BrandStory', variant: 'imageRight' },
            { type: 'Reviews', variant: 'cards' },
            'FAQ',
            { type: 'Newsletter', variant: 'boxed' }
        )
    }),
    defineTheme({
        id: 'modern-electronics', version: 3, name: 'Modern Electronics', industry: 'Electronics', style: 'Modern', thumbnailKey: 'modern-electronics',
        description: 'A compact split hero and dense four-column catalogue built for quick technical comparison.',
        tags: ['split hero', 'technical', 'dense'],
        presentation: {
            colors: palette({ accent: '#2563eb', accentHover: '#1d4ed8', accentSoft: '#bfdbfe', accentBg: '#eff6ff', accentStrong: '#1e3a8a', accentMuted: '#60a5fa', accentLight: '#93c5fd', accentRing: '#dbeafe', background: '#f8fafc', foreground: '#0f172a', surface: '#ffffff', border: '#cbd5e1', muted: '#64748b', dark: '#0f172a', heroBackground: '#0f172a', footerBackground: '#0f172a' }),
            typography: { headingFont: 'Inter', bodyFont: 'Roboto', baseSize: 15, headingWeight: '800' },
            layout: layout({ composition: 'discovery', containerWidth: 'Wide', spacing: 'Compact', desktopColumns: 4, gap: 'Compact', padding: 32, margin: 32 }), productGridStyle: 'Compact',
            productCard: productCard({ style: 'Modern', imageFit: 'Contain', imageRadius: 'Soft', shadow: 'Soft', buttonShape: 'Soft', titleSize: 'Small', showStock: true }),
            header: { variant: 'standard', menuStyle: 'Mega' }, hero: { variant: 'split', overlayOpacity: 12, height: 'Compact' },
            mobile: { stickyCheckoutButton: true, compactHeader: true, showBottomNavigation: true },
            allProducts: { desktopColumns: 4, tabletColumns: 3, mobileColumns: 2, spacing: 'Compact' }
        },
        homepageBlueprint: blueprint(
            { type: 'CategoryList', variant: 'cards', presentationSettings: { columns: 1, maxCategories: 8 } },
            'FeaturedProducts',
            { type: 'PromoBlock', variant: 'strip' },
            { type: 'CollectionShowcase', variant: 'grid' },
            'TrustBadges',
            'FAQ'
        )
    }),
    defineTheme({
        id: 'fresh-grocery', version: 2, name: 'Fresh Grocery', industry: 'Grocery', style: 'Fresh', thumbnailKey: 'fresh-grocery',
        description: 'A friendly centered hero, circular aisles, visible stock, and compact everyday shopping flow.',
        tags: ['centered hero', 'fresh', 'compact'],
        presentation: {
            colors: palette({ accent: '#15803d', accentHover: '#166534', accentSoft: '#bbf7d0', accentBg: '#f0fdf4', accentStrong: '#14532d', accentMuted: '#4ade80', accentLight: '#86efac', accentRing: '#dcfce7', background: '#f7fee7', foreground: '#1a2e1f', surface: '#ffffff', border: '#d9e8c6', muted: '#5f735f', dark: '#15351f', heroBackground: '#14532d', footerBackground: '#15351f', footerText: '#d8eadb', footerHeading: '#ffffff', sale: '#ea580c' }),
            typography: { headingFont: 'Arial', bodyFont: 'Inter', baseSize: 16, headingWeight: '800' },
            layout: layout({ containerWidth: 'Wide', spacing: 'Comfortable', desktopColumns: 4, gap: 'Compact', padding: 36, margin: 36 }), productGridStyle: 'Compact',
            productCard: productCard({ style: 'Modern', imageFit: 'Contain', imageRadius: 'Rounded', shadow: 'Soft', buttonShape: 'Pill', showRating: false, showStock: true }),
            header: { variant: 'standard', menuStyle: 'Nested' }, hero: { variant: 'centered', overlayOpacity: 7, height: 'Compact' },
            mobile: { stickyCheckoutButton: true, compactHeader: true, showBottomNavigation: true },
            allProducts: { desktopColumns: 4, tabletColumns: 3, mobileColumns: 2, spacing: 'Compact' }
        },
        homepageBlueprint: blueprint(
            { type: 'CategoryList', variant: 'circles' },
            'FeaturedProducts',
            { type: 'PromoBlock', variant: 'split' },
            { type: 'CollectionShowcase', variant: 'spacious' },
            'TrustBadges',
            { type: 'Newsletter', variant: 'fullWidth' }
        )
    })
];

const atelierColors = palette({ accent: '#4653c9', accentHover: '#3742a8', accentSoft: '#dbec8b', accentBg: '#eeedf9', accentStrong: '#202721', accentMuted: '#606cf0', accentLight: '#dfdaf5', accentRing: '#dadbd1', background: '#f7f5ee', foreground: '#202721', surface: '#f7f5ee', border: '#dadbd1', muted: '#5f655e', dark: '#202721', heroBackground: '#f7f5ee', heroTitle: '#202721', heroSubtitle: '#202721', footerBackground: '#f7f5ee', footerText: '#5f655e', footerHeading: '#202721' });
atelierColors.primaryButtonBg = '#202721';
// Unreleased Atelier checkout defaults; saved merchant color overrides still win.
atelierColors.checkout.cardBackground = '#ffffff';
atelierColors.checkout.inputBackground = '#ffffff';
atelierColors.checkout.buttonBackground = '#202721';
atelierColors.checkout.buttonText = '#f7f5ee';
atelierColors.hero.primaryButtonBackground = '#202721';
atelierColors.productCard.addToCartBackground = '#202721';

// Additive candidate. Original definitions and catalog version are immutable.
themes.push(defineTheme({
    id: 'atelier-editorial', version: 1, status: 'hidden', name: 'Atelier Editorial', industry: 'General', style: 'Editorial', thumbnailKey: 'atelier-editorial',
    description: 'An expressive editorial homepage with paper surfaces, generous imagery and considered typography.',
    tags: ['editorial', 'asymmetric hero', 'paper surfaces'],
    presentation: {
        presentationVariant: 'atelier-editorial',
        colors: atelierColors,
        typography: { headingFont: 'DM Sans', bodyFont: 'DM Sans', baseSize: 16, headingWeight: '800' },
        layout: layout({ composition: 'standard', desktopColumns: 4, spacing: 'Spacious', padding: 24, margin: 40 }), productGridStyle: 'Editorial',
        productCard: productCard({ style: 'Minimal', aspectRatio: 'Portrait', imageRadius: 'Soft', shadow: 'None', showCategory: false }),
        header: { variant: 'standard', menuStyle: 'Nested' }, hero: { variant: 'split', overlayOpacity: 0, height: 'Tall' },
        mobile: { stickyCheckoutButton: true, compactHeader: true, showBottomNavigation: false },
        allProducts: { desktopColumns: 4, tabletColumns: 3, mobileColumns: 2, spacing: 'Editorial' }
    },
    homepageBlueprint: blueprint(
        { type: 'PromoBlock', variant: 'strip' },
        { type: 'CategoryList', variant: 'editorial' },
        'FeaturedProducts',
        { type: 'BrandStory', variant: 'editorial' },
        'TrustBadges'
    )
}));

const { isStudio, designOf, studioOptions } = require('./studio.cjs');
const studioPresets = [
    ["forma","FORMA","General","Modern","Design both sides, review the proof and order a personalized product.","Inter",4,"Comfortable",["#2345be","#163390","#e7edff","#f6f6f3","#22262e","#ffffff","#d1d3dd","#505865","#20232c"],["FeaturedProducts","FAQ"]],
    ["chapter","CHAPTER","General","Editorial","Browse curated shelves, read an authorized excerpt and choose a physical edition.","Georgia",4,"Spacious",["#162c4c","#111f37","#ebe0c5","#faf6e9","#172a43","#fffef8","#ccc1a6","#625939","#162c4c"],["CategoryList","BrandStory"]],
    ["boxly","BOXLY","General","Soft","Fill an illustrated gift box, choose wrapping and attach a personal message.","DM Sans",4,"Comfortable",["#813853","#59263b","#eee4fc","#fffaf5","#372438","#ffffff","#e6d4cc","#725766","#442943"],["FeaturedProducts","CategoryList"]],
    ["pitstop","PITSTOP","General","Modern","Search by part number, choose a vehicle and check documented fitment.","Roboto",4,"Compact",["#bd2425","#8c1617","#f4e5e6","#f6f7f8","#1c2026","#ffffff","#cdd1d5","#4b535d","#161b20"],["CategoryList","FeaturedProducts"]],
    ["jora","JORA","Fashion","Luxury","Build a complete look from occasion edits, clothing and jewellery.","Georgia",3,"Spacious",["#722337","#581628","#f5eada","#fffaf2","#351722","#fcf5eb","#decbb9","#735b52","#4c1224"],["CategoryList","FeaturedProducts"]],
    ['express-market','Express Market','Grocery','Fresh','Search aisles, preview groceries and fill an editable basket in place.', 'Inter',5,'Compact',
        ['#086345','#05452f','#eef7f1','#ffffff','#132f26','#ffffff','#dce7de','#496659','#09392c'], ['CategoryList','FeaturedProducts']],
    ['nordic-living','Nordic Living','Home','Minimal','Shop room photographs and explore materials in a spacious furniture gallery.', 'Georgia',2,'Spacious',
        ['#565f40','#3e452d','#f1e9dc','#faf8f2','#382f25','#f5f0e7','#dcd3c4','#6e6153','#352e25'], ['CategoryList','BrandStory','FeaturedProducts']],
    ['brutalist-streetwear','Brutalist Streetwear','Fashion','Editorial','Campaigns, mixed-scale drops and direct size selection.', 'Arial',4,'Editorial',
        ['#111111','#292929','#edff21','#ffffff','#090909','#ffffff','#161616','#505050','#090909'], ['FeaturedProducts','CategoryList','BrandStory']],
    ['neon-gaming','Neon Gaming','Electronics','Modern','Evaluate hardware specs and compare up to three products side by side.', 'Roboto',4,'Compact',
        ['#6834d8','#5025a4','#272039','#0c0d14','#f6f5ff','#181924','#303142','#b8b7cc','#080911'], ['CategoryList','FeaturedProducts','BrandStory']],
    ['single-product','Single Product','General','Minimal','Build an immersive product story with a synchronized purchase bar.', 'DM Sans',3,'Comfortable',
        ['#214c8f','#163566','#e0e9f6','#f7f8fa','#131f34','#ffffff','#d3dce9','#505e71','#101d33'], ['BrandStory','Reviews','FAQ']]
];
for (const [id,name,industry,style,description,headingFont,desktopColumns,spacing,values,sections] of studioPresets) {
    const [accent,accentHover,accentSoft,background,foreground,surface,border,muted,dark] = values;
    const colors = palette({accent,accentHover,accentSoft,accentBg:accentSoft,accentStrong:accentHover,accentMuted:muted,
        accentLight:accentSoft,accentRing:accent,background,foreground,surface,border,muted,dark});
    colors.brand.secondary = foreground;
    // Ensure the default error text clears AA against JORA's warm checkout paper.
    if (id === 'jora') colors.checkout.error = '#a71938';
    themes.push(defineTheme({
        id, name, version: 1, industry, style, description, thumbnailKey:id, tags:[industry,style],
        presentation: {
            presentationVariant:id,
            colors,
            typography:{headingFont,bodyFont:headingFont === 'Georgia' ? 'Inter' : headingFont,baseSize:16,headingWeight:headingFont === 'Georgia' ? '500':'800'},
            layout:layout({desktopColumns,spacing:spacing === 'Editorial' ? 'Comfortable' : spacing}),
            productGridStyle:spacing,
            productCard:productCard({style:'Minimal',imageRadius:'Soft',shadow:'None',imageFit:'Cover'}),
            header:{variant:'standard',menuStyle:'Simple'}, hero:{variant:'split',overlayOpacity:0,height:'Tall'},
            mobile:{stickyCheckoutButton:true,compactHeader:true,showBottomNavigation:false},
            allProducts:{desktopColumns,tabletColumns:Math.min(3,desktopColumns),mobileColumns:2,spacing}
        },
        homepageBlueprint:blueprint(...sections)
    }));
}

const PREBUILT_THEMES = deepFreeze(themes);
const PREBUILT_THEME_BY_ID = new Map(PREBUILT_THEMES.map(theme => [theme.id, theme]));

const getPrebuiltThemes = ({ includeHidden = false } = {}) => PREBUILT_THEMES.filter(theme => includeHidden || theme.status === 'active');
const getPrebuiltTheme = (presetId) => PREBUILT_THEME_BY_ID.get(String(presetId || '').trim().toLowerCase()) || null;

const createUniqueSectionId = ({ preset, type, usedIds, createSectionId }) => {
    let attempt = 0;
    while (attempt < 100) {
        attempt += 1;
        const proposed = typeof createSectionId === 'function'
            ? createSectionId(type)
            : `${preset.id}-${String(type).replace(/[^a-z0-9]+/gi, '-').toLowerCase()}-${attempt}`;
        const candidate = String(proposed || '').slice(0, 80);
        if (candidate && !usedIds.has(candidate)) {
            usedIds.add(candidate);
            return candidate;
        }
    }
    throw new Error('Unable to create a unique Store Builder section ID.');
};

const normalizeUniqueExistingSections = ({ sections, preset, createSectionId }) => {
    const usedIds = new Set();
    return sections.map(section => {
        const currentId = String(section?.id || '').slice(0, 80);
        if (currentId && !usedIds.has(currentId)) {
            usedIds.add(currentId);
            return section;
        }
        return {
            ...section,
            id: createUniqueSectionId({ preset, type: section.type || 'section', usedIds, createSectionId })
        };
    });
};

const AUTOMATICALLY_SAFE_SECTION_TYPES = new Set(['FeaturedProducts', 'CategoryList']);

const hasText = (value) => typeof value === 'string' && value.trim().length > 0;
const hasItems = (value) => Array.isArray(value) && value.some(item => (
    typeof item === 'string' ? hasText(item) : Boolean(item && typeof item === 'object')
));

const hasCustomTitle = (section) => {
    const title = String(section?.title || '').trim();
    const defaultTitle = String(SECTION_REGISTRY[section?.type]?.label || '').trim();
    return Boolean(title) && title.toLowerCase() !== defaultTitle.toLowerCase();
};

const hasMerchantSectionContent = (section = {}) => {
    const settings = section.settings || {};
    switch (section.type) {
        case 'Reviews':
            return hasText(settings.text) || hasItems(settings.reviewIds);
        case 'FAQ':
        case 'TrustBadges':
        case 'BrandStory':
            return hasText(settings.text);
        case 'Newsletter':
        case 'PromoBlock':
        case 'TextBlock':
        case 'BrandShowcase':
            return hasText(settings.text) || hasCustomTitle(section);
        case 'Banner':
            return hasText(settings.desktopImage)
                || hasText(settings.mobileImage)
                || hasItems(settings.desktopImages)
                || hasItems(settings.mobileImages)
                || hasText(settings.title)
                || hasText(settings.subtitle)
                || hasCustomTitle(section);
        case 'Collection':
        case 'CollectionShowcase':
            return hasItems(settings.productIds) || hasItems(settings.source?.productIds);
        default:
            return false;
    }
};

const shouldEnableBlueprintSection = ({ section, blueprintItem }) => {
    if (blueprintItem?.isEnabled === false) return false;
    if (AUTOMATICALLY_SAFE_SECTION_TYPES.has(section.type)) return true;
    return hasMerchantSectionContent(section);
};

const buildHomepageSections = ({ currentTheme, preset, createSectionId }) => {
    const existing = normalizeUniqueExistingSections({
        sections: cloneTheme(currentTheme.homepageSections || []),
        preset,
        createSectionId
    });
    const usedIds = new Set(existing.map(section => String(section.id)));
    const consumed = new Set();
    // The theme contract caps sections at 30. Reserve space for every
    // merchant block before adding any optional blueprint sections.
    let freeSlots = Math.max(0, 30 - existing.length);
    const ordered = preset.homepageBlueprint.map(item => {
        const existingIndex = existing.findIndex((section, index) => !consumed.has(index) && section.type === item.type);
        if (existingIndex >= 0) {
            consumed.add(existingIndex);
            const section = existing[existingIndex];
            // A preset can restyle a block, but visibility is an explicit
            // merchant decision even when a hidden offer still contains copy.
            return {
                ...section,
                settings: { ...(section.settings || {}), ...(item.presentationSettings || {}) },
                desktopSettings: { ...section.desktopSettings, ...item.desktopSettings, isVisible: section.desktopSettings.isVisible },
                mobileSettings: { ...section.mobileSettings, ...item.mobileSettings, isVisible: section.mobileSettings.isVisible }
            };
        }

        if (!freeSlots) return null;
        freeSlots -= 1;
        const generated = createDefaultSection(item.type, {
            id: createUniqueSectionId({ preset, type: item.type, usedIds, createSectionId }),
            settings: {
                ...cloneTheme(SECTION_REGISTRY[item.type]?.defaultSettings || {}),
                ...(item.presentationSettings || {})
            },
            desktopSettings: { isVisible: true, ...(item.desktopSettings || {}) },
            mobileSettings: { isVisible: true, ...(item.mobileSettings || {}) }
        });
        return generated && {
            ...generated,
            isEnabled: shouldEnableBlueprintSection({ section: generated, blueprintItem: item })
        };
    }).filter(Boolean);

    existing.forEach((section, index) => {
        if (consumed.has(index)) return;
        ordered.push(section);
    });

    if (preset.id === 'atelier-editorial') {
        const byId = new Map(ordered.map(section => [section.id, section]));
        const retained = [...existing].sort((left, right) => left.sortOrder - right.sortOrder).map(section => byId.get(section.id));
        return [...retained, ...ordered.filter(section => !existing.some(previous => previous.id === section.id))]
            .map((section, index) => ({ ...section, sortOrder: index }));
    }
    return ordered.map((section, index) => ({ ...section, sortOrder: index }));
};

const applyPresentation = ({ currentTheme, preset, createSectionId, appliedAt }) => {
    const presentation = preset.presentation;
    const candidate = {
        ...cloneTheme(currentTheme),
        presentationVariant: presentation.presentationVariant || null,
        preset: { id: preset.id, version: preset.version, appliedAt },
        fontFamily: presentation.typography.bodyFont,
        productGridStyle: presentation.productGridStyle,
        colors: cloneTheme(presentation.colors),
        header: { ...(currentTheme.header || {}), ...presentation.header, logoPosition: 'Left' },
        typography: cloneTheme(presentation.typography),
        hero: { ...(currentTheme.hero || {}), ...presentation.hero },
        layout: cloneTheme(presentation.layout),
        productCard: cloneTheme(presentation.productCard),
        mobile: cloneTheme(presentation.mobile),
        allProducts: {
            ...(currentTheme.allProducts || {}),
            ...presentation.allProducts,
            title: currentTheme.allProducts?.title,
            subtitle: currentTheme.allProducts?.subtitle,
            isEnabled: currentTheme.allProducts?.isEnabled
        },
        homepageSections: buildHomepageSections({ currentTheme, preset, createSectionId }),
        // Merchant-owned content is always carried across unchanged.
        logoUrl: currentTheme.logoUrl,
        faviconUrl: currentTheme.faviconUrl,
        navigation: cloneTheme(currentTheme.navigation),
        footer: cloneTheme(currentTheme.footer),
        policies: cloneTheme(currentTheme.policies),
        seo: cloneTheme(currentTheme.seo),
        paymentSettings: cloneTheme(currentTheme.paymentSettings),
        checkoutBranding: cloneTheme(currentTheme.checkoutBranding),
        migrations: cloneTheme(currentTheme.migrations)
    };
    return normalizeTheme(candidate);
};

const applyLimitedPlanBoundary = ({ currentTheme, resolvedTheme }) => normalizeTheme({
    ...resolvedTheme,
    presentationVariant: currentTheme.presentationVariant || null,
    header: {
        ...(resolvedTheme.header || {}),
        variant: currentTheme.header?.variant
    },
    hero: {
        ...(resolvedTheme.hero || {}),
        variant: currentTheme.hero?.variant
    },
    productGridStyle: currentTheme.productGridStyle,
    layout: cloneTheme(currentTheme.layout),
    homepageSections: cloneTheme(currentTheme.homepageSections),
    migrations: cloneTheme(currentTheme.migrations)
});

const resolvePrebuiltTheme = ({
    currentTheme = FALLBACK_THEME,
    presetId,
    planAccess = { storeBuilderAccess: 'full' },
    createSectionId,
    appliedAt = new Date().toISOString()
} = {}) => {
    const preset = getPrebuiltTheme(presetId);
    if (!preset) {
        const error = new Error('Unknown prebuilt storefront theme.');
        error.code = 'PREBUILT_THEME_NOT_FOUND';
        throw error;
    }
    const access = planAccess?.storeBuilderAccess || 'full';
    if (access === 'none') {
        const error = new Error('Prebuilt storefront themes are not available on the current plan.');
        error.code = 'PREBUILT_THEME_NOT_AVAILABLE';
        throw error;
    }

    const normalizedCurrent = normalizeTheme(currentTheme);
    const resolved = applyPresentation({
        currentTheme: normalizedCurrent,
        preset,
        createSectionId,
        appliedAt: String(appliedAt || new Date().toISOString()).slice(0, 40)
    });
    if (access === 'full') {
        const previous = normalizedCurrent.presentationVariant;
        const id = resolved.presentationVariant;
        if (isStudio(previous) && previous !== id) {
            resolved.studio = { ...resolved.studio, [previous]: {
                ...studioOptions(previous, normalizedCurrent.studio?.[previous]), design: designOf(normalizedCurrent)
            }};
        }
        const saved = resolved.studio?.[id]?.design;
        if (isStudio(id) && previous !== id && saved) {
            Object.assign(resolved, designOf(saved));
            resolved.fontFamily = resolved.typography.bodyFont;
            resolved.allProducts.desktopColumns = resolved.layout.productColumnsDesktop;
            resolved.allProducts.mobileColumns = resolved.layout.productColumnsMobile;
        }
    }
    const planSafeTheme = access === 'full'
        ? resolved
        : applyLimitedPlanBoundary({ currentTheme: normalizedCurrent, resolvedTheme: resolved });
    const validation = validateTheme(planSafeTheme);
    if (!validation.valid) {
        const error = new Error(validation.errors[0]?.message || 'The resolved storefront theme is invalid.');
        error.code = 'PREBUILT_THEME_INVALID';
        error.validation = validation.errors;
        throw error;
    }
    return planSafeTheme;
};

const validatePrebuiltThemeRegistry = () => {
    const errors = [];
    const ids = new Set();
    PREBUILT_THEMES.forEach((theme, index) => {
        const path = `themes.${index}`;
        if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(theme.id)) errors.push({ path: `${path}.id`, message: 'Theme ID must be a lowercase slug.' });
        if (ids.has(theme.id)) errors.push({ path: `${path}.id`, message: `Duplicate theme ID: ${theme.id}` });
        ids.add(theme.id);
        if (!theme.name || !theme.description || !theme.industry || !theme.style || !theme.thumbnailKey) errors.push({ path, message: 'Theme metadata is incomplete.' });
        if (!Number.isInteger(theme.version) || theme.version < 1) errors.push({ path: `${path}.version`, message: 'Theme version must be a positive integer.' });
        if (!['active', 'hidden', 'deprecated'].includes(theme.status)) errors.push({ path: `${path}.status`, message: 'Theme status is unsupported.' });
        if (!SUPPORTED_INDUSTRIES.has(theme.industry)) errors.push({ path: `${path}.industry`, message: `Unsupported theme industry: ${theme.industry}` });
        if (!SUPPORTED_STYLES.has(theme.style)) errors.push({ path: `${path}.style`, message: `Unsupported theme style: ${theme.style}` });
        if (!SUPPORTED_FONTS.has(theme.presentation.typography?.headingFont) || !SUPPORTED_FONTS.has(theme.presentation.typography?.bodyFont)) errors.push({ path: `${path}.presentation.typography`, message: 'Theme typography uses an unsupported font.' });
        if (!Object.hasOwn(HOMEPAGE_COMPOSITIONS, theme.presentation.layout?.homepageComposition)) errors.push({ path: `${path}.presentation.layout.homepageComposition`, message: 'Theme composition is unregistered.' });
        if (!SUPPORTED_CARD_STYLES.has(theme.presentation.productCard?.style)) errors.push({ path: `${path}.presentation.productCard.style`, message: 'Theme product card style is unsupported.' });
        Object.keys(theme.presentation).forEach(key => {
            if (!SUPPORTED_PRESENTATION_KEYS.has(key)) errors.push({ path: `${path}.presentation.${key}`, message: `Unsupported presentation group: ${key}` });
        });
        const validateColors = (value, colorPath) => Object.entries(value || {}).forEach(([key, color]) => {
            const nextPath = `${colorPath}.${key}`;
            if (color && typeof color === 'object') validateColors(color, nextPath);
            else if (!HEX_COLOR.test(String(color || ''))) errors.push({ path: nextPath, message: 'Preset colors must use valid hex values.' });
        });
        validateColors(theme.presentation.colors, `${path}.presentation.colors`);
        if (!['Compact', 'Comfortable', 'Spacious', 'Editorial'].includes(theme.presentation.productGridStyle)) errors.push({ path: `${path}.presentation.productGridStyle`, message: 'Theme product grid style is unsupported.' });
        theme.homepageBlueprint.forEach((section, sectionIndex) => {
            if (!SECTION_REGISTRY[section.type]) errors.push({ path: `${path}.homepageBlueprint.${sectionIndex}`, message: `Unsupported section type: ${section.type}` });
        });
        try {
            const resolved = resolvePrebuiltTheme({
                currentTheme: FALLBACK_THEME,
                presetId: theme.id,
                appliedAt: '2026-01-01T00:00:00.000Z'
            });
            const validation = validateTheme(resolved);
            if (!validation.valid) validation.errors.forEach(error => errors.push({ path: `${path}.${error.path}`, message: error.message }));
        } catch (error) {
            errors.push({ path, message: error.message });
        }
    });
    if (PREBUILT_THEMES.length !== 17 || getPrebuiltThemes().length !== 16) errors.push({ path: 'themes', message: 'The catalog must contain the registered active themes and the hidden Atelier candidate.' });
    return { valid: errors.length === 0, errors };
};

module.exports = {
    PREBUILT_THEME_CATALOG_VERSION,
    PREBUILT_THEMES,
    getPrebuiltThemes,
    getPrebuiltTheme,
    resolvePrebuiltTheme,
    validatePrebuiltThemeRegistry
};
