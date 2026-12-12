import LandingPageClient from "./LandingPageClient";
import {
    DEFAULT_TRIAL_DAYS,
    getFaqItems,
    LANDING_DESCRIPTION,
    LANDING_SITE_NAME,
    LANDING_SITE_URL,
    LANDING_TITLE,
    landingKeywords,
} from "./landingContent";

const ogImage = `${LANDING_SITE_URL}/scaleup-og.svg`;

export const metadata = {
    metadataBase: new URL(LANDING_SITE_URL),
    title: LANDING_TITLE,
    description: LANDING_DESCRIPTION,
    keywords: landingKeywords,
    alternates: {
        canonical: LANDING_SITE_URL,
    },
    openGraph: {
        type: "website",
        siteName: LANDING_SITE_NAME,
        title: LANDING_TITLE,
        description: LANDING_DESCRIPTION,
        url: LANDING_SITE_URL,
        locale: "en_US",
        images: [
            {
                url: ogImage,
                width: 1200,
                height: 630,
                alt: "Scaleup online store builder for Bangladesh sellers",
            },
        ],
    },
    twitter: {
        card: "summary_large_image",
        title: LANDING_TITLE,
        description: LANDING_DESCRIPTION,
        images: [ogImage],
    },
    icons: {
        icon: [{ url: "/scaleup-logo.svg", type: "image/svg+xml" }],
        shortcut: [{ url: "/scaleup-logo.svg", type: "image/svg+xml" }],
        apple: [{ url: "/scaleup-logo.svg", type: "image/svg+xml" }],
    },
    robots: {
        index: process.env.VERCEL_ENV === "preview" ? false : true,
        follow: process.env.VERCEL_ENV === "preview" ? false : true,
    },
};

export const revalidate = 300;

const organizationJsonLd = {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: LANDING_SITE_NAME,
    url: LANDING_SITE_URL,
    logo: `${LANDING_SITE_URL}/scaleup-logo.svg`,
    contactPoint: {
        "@type": "ContactPoint",
        email: "support@scaleup.codes",
        contactType: "customer support",
        areaServed: "BD",
        availableLanguage: ["en", "bn"],
    },
};

const websiteJsonLd = {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: LANDING_SITE_NAME,
    url: LANDING_SITE_URL,
    description: LANDING_DESCRIPTION,
};

const buildSoftwareApplicationJsonLd = (plans) => ({
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: LANDING_SITE_NAME,
    applicationCategory: "BusinessApplication",
    operatingSystem: "Web",
    url: LANDING_SITE_URL,
    description: LANDING_DESCRIPTION,
    offers: plans.length ? {
        "@type": "AggregateOffer",
        priceCurrency: "BDT",
        lowPrice: String(Math.min(...plans.map(plan => plan.monthlyPrice))),
        highPrice: String(Math.max(...plans.map(plan => plan.monthlyPrice))),
        offerCount: String(plans.length),
        offers: plans.map((plan) => ({
            "@type": "Offer",
            name: `${plan.name} plan`,
            price: String(plan.monthlyPrice),
            priceCurrency: "BDT",
            url: LANDING_SITE_URL,
        })),
    } : undefined,
});

const buildFaqJsonLd = (trialDays) => ({
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: getFaqItems(trialDays).map((item) => ({
        "@type": "Question",
        name: item.question,
        acceptedAnswer: {
            "@type": "Answer",
            text: item.answer,
        },
    })),
});

const fallbackPricing = { plans: [], trialDays: DEFAULT_TRIAL_DAYS };

const getPublicPricing = async () => {
    const baseUrl = (process.env.API_URL || process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api')
        .replace(/\/$/, '');
    try {
        const response = await fetch(`${baseUrl}/public/plans`, {
            cache: "no-store"
        });
        if (!response.ok) return fallbackPricing;
        const payload = await response.json();
        const trialDays = payload?.trialDays;
        return {
            plans: Array.isArray(payload?.data) ? payload.data : [],
            trialDays: Number.isInteger(trialDays) && trialDays > 0 ? trialDays : DEFAULT_TRIAL_DAYS
        };
    } catch {
        return fallbackPricing;
    }
};

export default async function PlatformLandingPage() {
    const { plans, trialDays } = await getPublicPricing();
    const jsonLd = [
        organizationJsonLd,
        websiteJsonLd,
        buildSoftwareApplicationJsonLd(plans),
        buildFaqJsonLd(trialDays),
    ];

    return (
        <>
            <script
                type="application/ld+json"
                dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
            />
            <LandingPageClient plans={plans} trialDays={trialDays} />
        </>
    );
}
