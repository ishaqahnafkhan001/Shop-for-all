const mongoose = require('mongoose');
const { normalizeCustomDomain, parseCustomDomainAssignment } = require('../utils/domainUtils');
const {
    FALLBACK_THEME,
    PRODUCT_CARD_STYLE_FIELDS,
    normalizeSearchAliases,
    normalizeSearchText,
    SECTION_TYPES,
    STRUCTURAL_VARIANTS,
    THEME_SCHEMA_VERSION
} = require('@scaleup/storefront-theme');

const linkSchema = new mongoose.Schema({
    label: { type: String, trim: true, maxlength: 80 },
    url: { type: String, trim: true, maxlength: 300 },
    isExternal: { type: Boolean, default: false },
    sortOrder: { type: Number, default: 0 },
    megaMenu: { type: Boolean, default: false },
    children: { type: [mongoose.Schema.Types.Mixed], default: [] }
}, { _id: false });

const homepageSectionSchema = new mongoose.Schema({
    id: { type: String, trim: true, maxlength: 80 },
    type: {
        type: String,
        enum: ['Hero', 'BannerGrid', ...SECTION_TYPES],
        default: 'FeaturedProducts'
    },
    title: { type: String, trim: true, maxlength: 120 },
    isEnabled: { type: Boolean, default: true },
    sortOrder: { type: Number, default: 0 },
    settings: { type: mongoose.Schema.Types.Mixed, default: {} },
    desktopSettings: { type: mongoose.Schema.Types.Mixed, default: {} },
    mobileSettings: { type: mongoose.Schema.Types.Mixed, default: {} },
    source: { type: mongoose.Schema.Types.Mixed, default: {} }
}, { _id: true });

const customPageSchema = new mongoose.Schema({
    id: { type: String, required: true, maxlength: 100 },
    title: { type: String, required: true, trim: true, maxlength: 100 },
    slug: { type: String, required: true, maxlength: 80, match: /^[a-z0-9]+(?:-[a-z0-9]+)*$/ },
    sections: { type: [homepageSectionSchema], default: [] }
}, { _id: false });

const savedSectionSchema = new mongoose.Schema({
    id: { type: String, required: true, maxlength: 100 },
    name: { type: String, required: true, trim: true, maxlength: 100 },
    section: { type: homepageSectionSchema, required: true }
}, { _id: false });

const heroSlideSchema = new mongoose.Schema({
    id: { type: String, trim: true, maxlength: 80 },
    enabled: { type: Boolean, default: true },
    desktopImage: { type: String, trim: true, default: '' },
    mobileImage: { type: String, trim: true, default: '' },
    title: { type: String, trim: true, maxlength: 140, default: '' },
    subtitle: { type: String, trim: true, maxlength: 280, default: '' },
    badgeText: { type: String, trim: true, maxlength: 80, default: '' },
    discountText: { type: String, trim: true, maxlength: 80, default: '' },
    primaryCtaText: { type: String, trim: true, maxlength: 80, default: 'Shop Now' },
    primaryCtaLink: { type: String, trim: true, maxlength: 300, default: '#products' },
    secondaryCtaText: { type: String, trim: true, maxlength: 80, default: 'Explore Collection' },
    secondaryCtaLink: { type: String, trim: true, maxlength: 300, default: '#products' },
    desktopFocalPoint: {
        x: { type: Number, min: 0, max: 100, default: 50 },
        y: { type: Number, min: 0, max: 100, default: 50 }
    },
    mobileFocalPoint: {
        x: { type: Number, min: 0, max: 100, default: 50 },
        y: { type: Number, min: 0, max: 100, default: 50 }
    }
}, { _id: false });

const themePresetSchema = new mongoose.Schema({
    id: { type: String, trim: true, lowercase: true, maxlength: 80, required: true },
    version: { type: Number, min: 1, required: true },
    appliedAt: { type: Date, default: null }
}, { _id: false });

const essentialBrandingSchema = new mongoose.Schema({
    logoAssetId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'StoreBuilderAsset',
        default: null
    },
    faviconAssetId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'StoreBuilderAsset',
        default: null
    },
    heroImageAssetId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'StoreBuilderAsset',
        default: null
    },
    logoRemoved: { type: Boolean, default: false },
    faviconRemoved: { type: Boolean, default: false },
    heroImageRemoved: { type: Boolean, default: false },
    heroTitle: { type: String, trim: true, maxlength: 80, default: '' },
    heroSubtitle: { type: String, trim: true, maxlength: 180, default: '' },
    heroCtaLabel: { type: String, trim: true, maxlength: 30, default: '' },
    heroCtaType: {
        type: String,
        enum: ['SHOP', 'PRODUCT', 'CATEGORY', 'COLLECTION', 'CUSTOM_URL', 'NONE'],
        default: 'SHOP'
    },
    heroCtaTargetId: { type: String, trim: true, maxlength: 120, default: '' },
    heroCtaUrl: { type: String, trim: true, maxlength: 500, default: '' },
    heroHidden: { type: Boolean, default: false },
    source: {
        type: String,
        enum: ['default', 'derived', 'migrated', 'explicit'],
        default: 'default'
    },
    version: { type: Number, min: 0, default: 0 },
    updatedAt: { type: Date, default: null },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null }
}, { _id: false });

const colorField = (defaultValue) => ({ type: String, trim: true, default: defaultValue });

const themeColorGroups = {
    brand: {
        primary: colorField('#0f766e'),
        secondary: colorField('#0f172a'),
        accent: colorField('#0f766e'),
        hover: colorField('#115e59'),
        soft: colorField('#ecfdf5'),
        ring: colorField('#ccfbf1')
    },
    header: {
        background: colorField('#ffffff'),
        text: colorField('#0f172a'),
        mutedText: colorField('#64748b'),
        icon: colorField('#0f172a'),
        border: colorField('#e2e8f0'),
        hover: colorField('#0f766e'),
        cartBadgeBackground: colorField('#0f766e'),
        cartBadgeText: colorField('#ffffff')
    },
    hero: {
        background: colorField('#020617'),
        title: colorField('#ffffff'),
        subtitle: colorField('#e2e8f0'),
        overlay: colorField('#020617'),
        primaryButtonBackground: colorField('#ffffff'),
        primaryButtonText: colorField('#0f172a'),
        secondaryButtonBackground: colorField('#ffffff'),
        secondaryButtonText: colorField('#0f172a')
    },
    productCard: {
        background: colorField('#ffffff'),
        border: colorField('#e2e8f0'),
        shadow: colorField('#e2e8f0'),
        title: colorField('#0f172a'),
        category: colorField('#64748b'),
        price: colorField('#0f172a'),
        compareAtPrice: colorField('#94a3b8'),
        saleBadgeBackground: colorField('#dc2626'),
        saleBadgeText: colorField('#ffffff'),
        ratingStar: colorField('#f59e0b'),
        ratingText: colorField('#94a3b8'),
        wishlistIcon: colorField('#64748b'),
        wishlistActive: colorField('#e11d48'),
        addToCartBackground: colorField('#0f766e'),
        addToCartText: colorField('#ffffff'),
        buyNowBackground: colorField('#0f172a'),
        buyNowText: colorField('#ffffff'),
        outOfStockBackground: colorField('#fff1f2'),
        outOfStockText: colorField('#e11d48'),
        stockBackground: colorField('#ecfdf5'),
        stockText: colorField('#047857'),
        variantChipBackground: colorField('#f8fafc'),
        variantChipText: colorField('#475569'),
        variantChipSelectedBackground: colorField('#0f766e'),
        variantChipSelectedText: colorField('#ffffff')
    },
    allProducts: {
        background: colorField('#f8fafc'),
        title: colorField('#0f172a'),
        subtitle: colorField('#64748b'),
        filterBackground: colorField('#ffffff'),
        filterText: colorField('#475569'),
        dropdownBackground: colorField('#ffffff'),
        paginationBackground: colorField('#ffffff'),
        paginationText: colorField('#475569'),
        paginationActiveBackground: colorField('#0f766e'),
        paginationActiveText: colorField('#ffffff')
    },
    sections: {
        background: colorField('#ffffff'),
        title: colorField('#0f172a'),
        subtitle: colorField('#64748b'),
        bannerOverlay: colorField('#020617'),
        bannerText: colorField('#ffffff'),
        faqBackground: colorField('#f8fafc'),
        faqText: colorField('#475569'),
        testimonialBackground: colorField('#f8fafc'),
        testimonialText: colorField('#475569'),
        trustIcon: colorField('#0f766e'),
        trustText: colorField('#475569')
    },
    footer: {
        background: colorField('#ffffff'),
        heading: colorField('#0f172a'),
        text: colorField('#64748b'),
        link: colorField('#0f172a'),
        linkHover: colorField('#0f766e'),
        border: colorField('#e2e8f0'),
        poweredBy: colorField('#94a3b8')
    },
    checkout: {
        background: colorField('#f8fafc'),
        cardBackground: colorField('#ffffff'),
        text: colorField('#0f172a'),
        buttonBackground: colorField('#0f172a'),
        buttonText: colorField('#ffffff'),
        accent: colorField('#0f766e'),
        inputBackground: colorField('#ffffff'),
        inputBorder: colorField('#cbd5e1'),
        inputFocus: colorField('#0f766e'),
        error: colorField('#dc2626'),
        success: colorField('#047857')
    }
};

const aiPreferencesSchema = new mongoose.Schema({
    version: { type: Number, min: 0, default: 0 },
    language: { type: String, enum: ['auto', 'en', 'bn', 'banglish', 'mixed'], default: 'auto' },
    tone: { type: String, enum: ['neutral', 'friendly', 'professional'], default: 'neutral' },
    length: { type: String, enum: ['concise', 'detailed'], default: 'concise' },
    terminology: { type: [String], default: [] }, avoidPhrases: { type: [String], default: [] },
    brandDescription: { type: String, maxlength: 300, default: '' }, updatedAt: Date
}, { _id: false });
const shopSchema = new mongoose.Schema({
    deliveryRates: {
        configured: { type: Boolean, default: false },
        baseArea: { type: String, trim: true, maxlength: 80, default: 'Dhaka' },
        insideCharge: { type: Number, min: 0, max: 100000, default: 80 },
        outsideCharge: { type: Number, min: 0, max: 100000, default: 120 },
        version: { type: Number, min: 0, default: 0 }
    },
    aiPreferences: { type: aiPreferencesSchema, select: false, default: undefined },
    shopName: {
        type: String,
        required: [true, 'Shop name is required'],
        trim: true,
        minlength: 3,
        maxlength: 50
    },
    subdomain: {
        type: String,
        required: [true, 'Subdomain is required'],
        unique: true,
        lowercase: true,
        trim: true,
        minlength: 3,
        maxlength: 40,
        match: [/^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/, 'Subdomain can only contain lowercase letters, numbers, and hyphens and must start and end with a letter or number']
    },
    searchAliases: {
        type: [String],
        default: [],
        validate: {
            validator(value) {
                const update = typeof this?.getUpdate === 'function' ? this.getUpdate() : null;
                const officialName = this?.shopName || update?.$set?.shopName || update?.shopName;

                // Query validators cannot read an unchanged sibling field. The
                // findOneAndUpdate middleware below loads the official name and
                // performs the complete relationship validation before writing.
                if (!officialName && update) return true;

                return normalizeSearchAliases({ aliases: value, officialName }).errors.length === 0;
            },
            message: 'Search aliases must be short, genuine spelling variants of the official store name.'
        }
    },
    searchAliasesNormalized: { type: [String], default: [], select: false },
    searchNameNormalized: { type: String, default: '', select: false },
    isActive: {
        type: Boolean,
        default: true
    },
    approvalStatus: {
        type: String,
        enum: ['Pending', 'Approved', 'Suspended'],
        default: 'Approved',
        index: true
    },
    verification: {
        status: {
            type: String,
            enum: ['not_submitted', 'pending', 'approved', 'rejected', 'expired', 'suspended'],
            default: 'not_submitted',
            index: true
        },
        deadline: {
            type: Date,
            default: () => {
                const deadline = new Date();
                deadline.setDate(deadline.getDate() + 20);
                return deadline;
            },
            index: true
        },
        approvedAt: Date,
        suspendedAt: Date,
        phoneVerified: { type: Boolean, default: false },
        phoneVerifiedAt: Date,
        registrationOtpChannel: {
            type: String,
            enum: ['email', 'sms', ''],
            default: ''
        },
        isVendorVerified: { type: Boolean, default: false },
        verifiedAt: Date
    },
    saleFence: { type: Number, default: 0, select: false },
    closureReview: {
        held: { type: Boolean, default: false, select: false },
        revision: { type: Number, default: 0, min: 0, select: false }
    },
    restrictions: {
        manual: { type: Boolean, default: false },
        verification: { type: Boolean, default: false },
        security: { type: Boolean, default: false }
    },
    suspensionReason: {
        type: String,
        trim: true,
        default: ''
    },
    plan: {
        name: { type: String, default: 'Starter' },
        activePlanSlug: String,
        activePlanName: String,
        intendedPlanName: String,
        intendedPlanSlug: String,
        status: {
            type: String,
            enum: ['Trialing', 'Active', 'PastDue', 'Cancelled'],
            default: 'Trialing'
        },
        trialEndsAt: Date,
        renewsAt: Date,
        productLimit: { type: Number, default: 100 }
    },
    customDomain: {
        domain: {
            type: String,
            default: null,
            set(value) {
                // Read predicates can include a regex or an empty-string bound.
                if (this instanceof mongoose.Query && !this.getUpdate()) {
                    return typeof value === 'string' ? normalizeCustomDomain(value) : value;
                }
                return parseCustomDomainAssignment(value);
            }
        },
        status: {
            type: String,
            enum: ['NotConfigured', 'PendingVerification', 'OwnershipVerified', 'RoutingPending', 'Verified', 'Failed'],
            default: 'NotConfigured'
        },
        ownershipVerified: { type: Boolean, default: false },
        routingVerified: { type: Boolean, default: false },
        manuallyVerifiedRouting: { type: Boolean, default: false },
        verifiedAt: Date,
        lastCheckedAt: Date,
        adminNote: { type: String, trim: true, default: '' },
        verificationToken: { type: String, trim: true, default: '' },
        verificationMethod: {
            type: String,
            enum: ['TXT', 'CNAME'],
            default: 'TXT'
        },
        dnsTarget: { type: String, trim: true, lowercase: true, default: '' },
        expectedTxtValue: { type: String, trim: true, default: '' },
        lastDnsCheckStatus: { type: String, trim: true, default: '' },
        lastDnsCheckError: { type: String, trim: true, default: '' },
        lastOwnershipCheckStatus: { type: String, trim: true, default: '' },
        lastRoutingCheckStatus: { type: String, trim: true, default: '' },
        lastDnsRecords: {
            txt: { type: [String], default: [] },
            cname: { type: [String], default: [] },
            a: { type: [String], default: [] }
        },
        planInactive: { type: Boolean, default: false },
        planInactiveAt: Date
    },
    branding: { type: essentialBrandingSchema, default: () => ({}) },
    theme: {
        presentationVariant: { type: String, enum: ['atelier-editorial', ...require('@scaleup/storefront-theme').STUDIO_IDS], default: undefined },
        studio: { type: mongoose.Schema.Types.Mixed, default: undefined },
        extensions: { type: mongoose.Schema.Types.Mixed, default: undefined },
        version: { type: Number, default: THEME_SCHEMA_VERSION, STRUCTURAL_VARIANTS, min: 1 },
        preset: { type: themePresetSchema, default: null },
        logoUrl: { type: String, default: '' },
        faviconUrl: { type: String, default: '' },
        fontFamily: { type: String, default: 'Inter' },
        productGridStyle: {
            type: String,
            enum: ['Comfortable', 'Compact', 'Spacious', 'Editorial'],
            default: 'Comfortable'
        },
        header: {
            variant: {
                type: String,
                enum: ['standard', 'minimal', 'centered'],
                default: 'standard'
            },
            logoPosition: {
                type: String,
                enum: ['Left', 'Center', 'Right'],
                default: 'Left'
            },
            menuStyle: {
                type: String,
                enum: ['Simple', 'Nested', 'Mega'],
                default: 'Simple'
            }
        },
        colors: {
            accent: colorField('#0f766e'),
            accentHover: colorField('#115e59'),
            accentSoft: colorField('#99f6e4'),
            accentBg: colorField('#ecfdf5'),
            accentStrong: colorField('#042f2e'),
            accentMuted: colorField('#14b8a6'),
            accentLight: colorField('#5eead4'),
            accentRing: colorField('#ccfbf1'),
            background: colorField('#ffffff'),
            foreground: colorField('#111827'),
            headerBackground: colorField('#ffffff'),
            primaryButtonBg: colorField('#0f766e'),
            primaryButtonText: colorField('#ffffff'),
            primaryButtonHoverBg: colorField('#115e59'),
            secondaryButtonBg: colorField('#ffffff'),
            secondaryButtonText: colorField('#0f172a'),
            secondaryButtonHoverBg: colorField('#f8fafc'),
            navbarBackground: colorField('#ffffff'),
            navbarText: colorField('#0f172a'),
            navbarHover: colorField('#0f766e'),
            cardBackground: colorField('#ffffff'),
            cardBorder: colorField('#e2e8f0'),
            cardHoverBorder: colorField('#99f6e4'),
            priceColor: colorField('#0f172a'),
            saleBadgeBg: colorField('#dc2626'),
            saleBadgeText: colorField('#ffffff'),
            ratingColor: colorField('#f59e0b'),
            footerBackground: colorField('#ffffff'),
            footerText: colorField('#64748b'),
            footerLink: colorField('#0f172a'),
            ...themeColorGroups
        },
        typography: {
            headingFont: { type: String, default: 'Inter' },
            bodyFont: { type: String, default: 'Inter' },
            baseSize: { type: Number, default: 16, min: 12, max: 20 },
            headingWeight: {
                type: String,
                enum: ['600', '700', '800', '900'],
                default: '800'
            }
        },
        hero: {
            // Leave unset for older shops that still inherit basic branding.
            hidden: Boolean,
            variant: {
                type: String,
                enum: ['fullBleed', 'split', 'centered', 'editorial', 'minimal'],
                default: 'fullBleed'
            },
            title: { type: String, default: '' },
            subtitle: { type: String, default: '' },
            imageUrl: { type: String, default: '' },
            ctaLabel: { type: String, default: 'Shop Now' },
            ctaUrl: { type: String, default: '/' },
            overlayOpacity: { type: Number, default: 25, min: 0, max: 80 },
            height: {
                type: String,
                enum: ['Compact', 'Medium', 'Tall'],
                default: 'Medium'
            },
            bannerSlides: { type: [heroSlideSchema], default: [] }
        },
        layout: {
            homepageComposition: { type: String, enum: STRUCTURAL_VARIANTS.homepage.values, default: 'standard' },
            maxWidth: {
                type: String,
                enum: ['Contained', 'Wide', 'Full'],
                default: 'Wide'
            },
            containerWidth: {
                type: String,
                enum: ['Narrow', 'Standard', 'Wide', 'Full Width'],
                default: 'Wide'
            },
            sectionSpacing: {
                type: String,
                enum: ['Compact', 'Comfortable', 'Spacious'],
                default: 'Comfortable'
            },
            contentSpacing: {
                type: String,
                enum: ['Compact', 'Comfortable', 'Spacious'],
                default: 'Comfortable'
            },
            sectionWidth: {
                type: String,
                enum: ['Narrow', 'Standard', 'Wide', 'Full Width'],
                default: 'Full Width'
            },
            sectionPaddingTop: { type: Number, default: 40, min: 0, max: 160 },
            sectionPaddingBottom: { type: Number, default: 40, min: 0, max: 160 },
            sectionMarginTop: { type: Number, default: 0, min: 0, max: 160 },
            sectionMarginBottom: { type: Number, default: 40, min: 0, max: 160 },
            productColumnsDesktop: { type: Number, default: 3, min: 2, max: 5 },
            productColumnsTablet: { type: Number, default: undefined, min: 1, max: 4 },
            productColumnsMobile: { type: Number, default: 2, min: 1, max: 2 },
            productGap: {
                type: String,
                enum: ['Compact', 'Comfortable', 'Spacious', 'Editorial'],
                default: 'Comfortable'
            },
            cardAlignment: {
                type: String,
                enum: ['Left', 'Center', 'Right'],
                default: 'Left'
            }
        },
        productCard: {
            inheritedStyleFields: {
                type: [{ type: String, enum: PRODUCT_CARD_STYLE_FIELDS }],
                default: undefined
            },
            style: {
                type: String,
                enum: ['Minimal', 'Modern', 'Premium'],
                default: 'Modern'
            },
            imageFit: {
                type: String,
                enum: ['Contain', 'Cover'],
                default: 'Contain'
            },
            aspectRatio: {
                type: String,
                enum: ['Square', 'Portrait', 'Landscape'],
                default: 'Square'
            },
            imageRadius: {
                type: String,
                enum: ['Soft', 'Rounded', 'Square'],
                default: 'Rounded'
            },
            hoverZoom: { type: Boolean, default: true },
            showCategory: { type: Boolean, default: true },
            showRating: { type: Boolean, default: true },
            showReviews: { type: Boolean, default: true },
            showStock: { type: Boolean, default: true },
            showSku: { type: Boolean, default: false },
            showDiscountBadge: { type: Boolean, default: true },
            showQuickBuy: { type: Boolean, default: true },
            showWishlist: {
                type: Boolean,
                default: function () {
                    // Keep historical defaults when hydrating existing sparse themes.
                    return this?.$isNew === false ? false : FALLBACK_THEME.productCard.showWishlist;
                }
            },
            borderRadius: {
                type: String,
                enum: ['Soft', 'Rounded', 'Square'],
                default: 'Rounded'
            },
            shadow: {
                type: String,
                enum: ['None', 'Soft', 'Elevated'],
                default: 'Soft'
            },
            titleSize: {
                type: String,
                enum: ['Small', 'Medium', 'Large'],
                default: 'Medium'
            },
            titleWeight: {
                type: String,
                enum: ['600', '700', '800', '900'],
                default: '800'
            },
            priceSize: {
                type: String,
                enum: ['Small', 'Medium', 'Large'],
                default: 'Medium'
            },
            priceColor: { type: String, default: '#0f172a' },
            buttonStyle: {
                type: String,
                enum: ['Solid', 'Outline', 'Ghost'],
                default: 'Solid'
            },
            buttonShape: {
                type: String,
                enum: ['Soft', 'Rounded', 'Pill', 'Square'],
                default: 'Rounded'
            },
            buttonColor: { type: String, default: '#0f766e' }
        },
        checkoutBranding: {
            logoUrl: { type: String, default: '' },
            bannerText: { type: String, default: '' },
            buttonStyle: {
                type: String,
                enum: ['Solid', 'Rounded', 'Pill'],
                default: 'Rounded'
            },
            trustMessage: { type: String, default: 'Secure checkout' }
        },
        mobile: {
            heroComposition: { type: String, enum: ['Theme', 'Image first', 'Text first'], default: 'Theme' },
            sectionSpacing: { type: String, enum: ['Theme', 'Compact', 'Comfortable', 'Spacious'], default: 'Theme' },
            stickyCheckoutButton: { type: Boolean, default: true },
            compactHeader: { type: Boolean, default: true },
            showBottomNavigation: { type: Boolean, default: false }
        },
        paymentSettings: {
            additionalMethodsEnabled: { type: Boolean, default: false },
            providers: {
                stripe: { type: Boolean, default: false },
                sslcommerz: { type: Boolean, default: false },
                bkash: { type: Boolean, default: false },
                nagad: { type: Boolean, default: false },
                rocket: { type: Boolean, default: false },
                paypal: { type: Boolean, default: false }
            }
        },
        seo: {
            mode: { type: String, enum: ['auto', 'manual'], default: 'auto' },
            siteName: { type: String, trim: true, maxlength: 80, default: '' },
            title: { type: String, trim: true, maxlength: 70, default: '' },
            description: { type: String, trim: true, maxlength: 170, default: '' },
            keywords: { type: [String], default: [] },
            topics: { type: [String], default: [] },
            socialTitle: { type: String, trim: true, maxlength: 70, default: '' },
            socialDescription: { type: String, trim: true, maxlength: 170, default: '' },
            socialImage: { type: String, trim: true, default: '' },
            socialImageAssetId: { type: mongoose.Schema.Types.ObjectId, default: null },
            socialImageAlt: { type: String, trim: true, maxlength: 160, default: '' },
            socialImageWidth: { type: Number, default: null, min: 1 },
            socialImageHeight: { type: Number, default: null, min: 1 },
            socialImageMimeType: { type: String, trim: true, default: '' },
            facebookUrl: { type: String, trim: true, default: '' },
            searchEngineVisibility: { type: Boolean, default: true },
            googleSiteVerification: { type: String, trim: true, maxlength: 200, default: '' },
            language: { type: String, enum: ['en', 'bn', 'en-BD', 'bn-BD'], default: 'en-BD' },
            spellingPreference: { type: String, enum: ['british', 'american'], default: 'british' },
            primaryCategory: { type: String, trim: true, maxlength: 80, default: '' },
            aiSuggestion: { type: mongoose.Schema.Types.Mixed, default: () => ({}) },
            autoUpdate: { type: Boolean, default: false }
        },
        customPages: { type: [customPageSchema], default: undefined },
        savedSections: { type: [savedSectionSchema], default: undefined },
        homepageSections: {
            type: [homepageSectionSchema],
            default: function () {
                if (this?.$isNew !== false) return JSON.parse(JSON.stringify(FALLBACK_THEME.homepageSections));
                return [
                    {
                        id: 'featured-products',
                        type: 'FeaturedProducts',
                        title: 'Featured products',
                        sortOrder: 0,
                        isEnabled: true,
                        settings: { source: { type: 'manual', productIds: [] }, productIds: [] }
                    }
                ];
            }
        },
        allProducts: {
            title: {
                type: String,
                default: function () {
                    // New shops inherit the contract; existing sparse themes keep their title.
                    return this?.$isNew === false ? 'Shop products' : FALLBACK_THEME.allProducts.title;
                }
            },
            subtitle: {
                type: String,
                default: function () {
                    return this?.$isNew === false ? '' : FALLBACK_THEME.allProducts.subtitle;
                }
            },
            isEnabled: { type: Boolean, default: true },
            desktopColumns: { type: Number, default: 3, min: 2, max: 5 },
            tabletColumns: { type: Number, default: 2, min: 1, max: 4 },
            mobileColumns: { type: Number, default: 2, min: 1, max: 2 },
            spacing: {
                type: String,
                enum: ['Compact', 'Comfortable', 'Spacious', 'Editorial'],
                default: 'Comfortable'
            }
        },
        migrations: {
            bannerSectionsV1: { type: Boolean, default: false }
        },
        navigation: {
            type: [linkSchema],
            default: [
                { label: 'Shop', url: '/', sortOrder: 0 },
                { label: 'Policies', url: '/policies', sortOrder: 1 },
                { label: 'Track Order', url: '/track', sortOrder: 2 }
            ]
        },
        footer: {
            text: { type: String, default: '' },
            contactLabel: { type: String, trim: true, default: 'Contact store' },
            contactEmail: { type: String, trim: true, default: '' },
            facebookUrl: { type: String, trim: true, default: '' },
            instagramUrl: { type: String, trim: true, default: '' },
            twitterUrl: { type: String, trim: true, default: '' },
            youtubeUrl: { type: String, trim: true, default: '' },
            tiktokUrl: { type: String, trim: true, default: '' },
            links: { type: [linkSchema], default: [] }
        },
        policies: {
            refund: { type: String, default: '' },
            shipping: { type: String, default: '' },
            privacy: { type: String, default: '' },
            terms: { type: String, default: '' }
        }
    },
    themeRevision: { type: Number, default: 0, min: 0 },
    // Points to the latest private publication job. No schedule data enters a public theme.
    storeBuilderScheduleId: { type: mongoose.Schema.Types.ObjectId, ref: 'Job', select: false },
    lastPublishedAt: { type: Date, default: null },
    lastPublishedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    featureFlags: {
        basicStoreBranding: { type: Boolean, default: true },
        storeBuilder: { type: Boolean, default: true },
        homepageSeo: { type: Boolean, default: true },
        coupons: { type: Boolean, default: true },
        analytics: { type: Boolean, default: true },
        dashboardTopProducts: { type: Boolean, default: true },
        lowStockAlerts: { type: Boolean, default: true },
        customDomain: { type: Boolean, default: false },
        staffAccounts: { type: Boolean, default: true },
        bulkProductTools: { type: Boolean, default: true },
        growthCenter: { type: Boolean, default: true },
        aiAdGenerator: { type: Boolean, default: true },
        customerSection: { type: Boolean, default: true },
        emailCampaigns: { type: Boolean, default: true },
        trustSystem: { type: Boolean, default: true },
        notifications: { type: Boolean, default: true },
        privacyRequests: { type: Boolean, default: true },
        activityLogs: { type: Boolean, default: true },
        scheduledProductPublishing: { type: Boolean, default: true },
        scheduledSales: { type: Boolean, default: true }
    },
    badgeStatus: {
        type: String,
        enum: ['none', 'active', 'revoked'],
        default: 'none',
        index: true
    },
    badgeType: {
        type: String,
        enum: ['trusted_seller', 'verified_seller', ''],
        default: ''
    },
    badgeApprovedAt: Date,
    badgeExpiresAt: Date,
    badgeRevokedAt: Date,
    badgeRevokedReason: {
        type: String,
        trim: true,
        default: ''
    },
    badgePlanInactive: { type: Boolean, default: false },
    badgePlanInactiveAt: Date,
    // âœ¨ NEW: Storewide Discount Feature
    storewideDiscount: {
        type: Number,
        default: 0, // 0 means no sale is active
        min: [0, 'Discount cannot be negative'],
        max: [100, 'Discount cannot exceed 100%']
    },
    couriers: {
        pathao: {
            enabled: { type: Boolean, default: false },
            storeId: { type: Number, default: null },
            storeName: { type: String, trim: true, default: '' },
            status: {
                type: String,
                enum: ['NotConfigured', 'Configured', 'Active', 'Disabled'],
                default: 'NotConfigured'
            },
            lastSyncedAt: Date,
            configuredAt: Date,
            pendingStore: {
                type: new mongoose.Schema({
                    name: { type: String, trim: true, required: true },
                    address: { type: String, trim: true, required: true },
                    requestedAt: { type: Date, default: Date.now }
                }, { _id: false }),
                default: null
            }
        },
        redx: {
            enabled: { type: Boolean, default: false },
            tokenEncrypted: { type: String, default: '', select: false },
            tokenLast4: { type: String, trim: true, default: '' },
            pickupStoreId: { type: String, trim: true, default: '' },
            pickupStoreName: { type: String, trim: true, default: '' },
            pickupAddress: { type: String, trim: true, default: '' },
            pickupAreaName: { type: String, trim: true, default: '' },
            pickupAreaId: { type: String, trim: true, default: '' },
            status: {
                type: String,
                enum: ['NotConfigured', 'Configured', 'Active', 'Disabled'],
                default: 'NotConfigured'
            },
            lastVerifiedAt: Date,
            configuredAt: Date
        },
        defaultCourier: {
            type: String,
            enum: ['pathao', 'redx', null],
            default: null
        }
    },
    // ðŸšš Existing Pathao Courier Integration (kept for backward compatibility)
    pathaoStoreId: {
        type: Number,
        default: null // Null means the vendor hasn't set up their Pathao shipping location yet
    },
    pathaoCredentials: {
        client_id: { type: String, default: null, select: false },
        client_secret: { type: String, default: null, select: false },
        username: { type: String, default: null, select: false },
        password: { type: String, default: null, select: false },
        isLive: { type: Boolean, default: false, select: false } // True for Hermes (Live), False for Sandbox
    }
}, { timestamps: true });

shopSchema.index({ 'customDomain.domain': 1 }, {
    unique: true,
    collation: { locale: 'en', strength: 2 },
    partialFilterExpression: { 'customDomain.domain': { $type: 'string', $gt: '' } }
});
shopSchema.index({ 'verification.status': 1, 'verification.deadline': 1 });
shopSchema.index({ approvalStatus: 1, isActive: 1 });
shopSchema.index({ searchNameNormalized: 1, approvalStatus: 1, isActive: 1 });
shopSchema.index({ searchAliasesNormalized: 1, approvalStatus: 1, isActive: 1 });

shopSchema.pre('validate', function normalizeStoreSearchIdentity() {
    const normalized = normalizeSearchAliases({ aliases: this.searchAliases || [], officialName: this.shopName });
    this.searchAliases = normalized.aliases;
    this.searchAliasesNormalized = normalized.normalized;
    this.searchNameNormalized = normalizeSearchText(this.shopName);
});

shopSchema.pre('findOneAndUpdate', async function normalizeStoreSearchIdentityUpdate() {
    const update = this.getUpdate() || {};
    const aliases = update?.$set?.searchAliases ?? update?.searchAliases;
    if (aliases === undefined) return;

    let officialName = update?.$set?.shopName || update?.shopName;
    if (!officialName) {
        let currentQuery = this.model.findOne(this.getQuery()).select('shopName').lean();
        const session = this.getOptions()?.session;
        if (session) currentQuery = currentQuery.session(session);
        officialName = (await currentQuery)?.shopName;
    }

    // A stale optimistic-concurrency filter will be handled by the update
    // caller. There is no document identity to validate in that case.
    if (!officialName) return;

    const normalized = normalizeSearchAliases({ aliases, officialName });
    if (normalized.errors.length) {
        const validationError = new mongoose.Error.ValidationError();
        validationError.addError('searchAliases', new mongoose.Error.ValidatorError({
            path: 'searchAliases',
            value: aliases,
            message: normalized.errors[0].message
        }));
        throw validationError;
    }

    this.set('searchAliases', normalized.aliases);
    this.set('searchAliasesNormalized', normalized.normalized);
    this.set('searchNameNormalized', normalizeSearchText(officialName));
});

module.exports = mongoose.model('Shop', shopSchema);
