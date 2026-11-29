export const LANDING_SITE_URL = "https://www.scaleup.codes";
export const LANDING_SITE_NAME = "Scaleup";
export const LANDING_TITLE = "Scaleup | Launch Your Online Store Without Coding";
export const DEFAULT_TRIAL_DAYS = 45;
export const LANDING_DESCRIPTION =
    "Create a professional online store with Scaleup. Build your storefront, manage products, orders, customers, themes, SEO, and growth tools from one simple dashboard.";

export const landingKeywords = [
    "online store builder Bangladesh",
    "ecommerce website builder Bangladesh",
    "Shopify alternative Bangladesh",
    "no-code ecommerce platform",
    "online shop builder",
    "ecommerce SaaS for small business",
    "create online store",
    "storefront builder",
    "product order customer management",
    "Scaleup ecommerce",
];

export const navLinks = [
    { label: "Features", href: "#features" },
    { label: "Pricing", href: "#pricing" },
    { label: "FAQ", href: "#faq" },
];

export const platformModules = [
    {
        key: "brand",
        title: "Store Builder",
        text: "Customize your theme, homepage, and branding without writing code.",
    },
    {
        key: "catalog",
        title: "Catalog tools",
        text: "Organize products, variants, and stock from one catalog.",
    },
    {
        key: "orders",
        title: "Order operations",
        text: "Track orders and deliveries, manage returns, and handle cash on delivery.",
    },
    {
        key: "growth",
        title: "Growth Center",
        text: "See what shoppers browse, add to cart, and buy so you can plan your next promotion.",
    },
];

export const pricingPlans = [
    {
        name: "Beginner",
        slug: "beginner",
        price: "৳499",
        period: "/month",
        yearly: "৳4,990/year",
        audience: "Best for launching your first store",
        cta: "Start Beginner Trial",
        features: [
            "Up to 25 products",
            "Up to 3 images per product",
            "Unlimited orders and returns",
            "Fixed responsive storefront",
            "Pathao and RedX shipping tools",
            "Scaleup subdomain",
            "No AI, Store Builder, or analytics",
            "No staff accounts",
        ],
    },
    {
        name: "Starter",
        slug: "starter",
        price: "৳999",
        period: "/month",
        yearly: "৳9,990/year",
        audience: "Best for new sellers",
        cta: "Choose Starter",
        features: [
            "Up to 100 products",
            "10 AI products per week",
            "Up to 5 images per product",
            "1 staff account",
            "Limited Store Builder",
            "7-day activity logs",
            "Scaleup subdomain",
            "No Growth Center",
            "No customer management",
            "No trust system",
            "No scheduled sales or publishing",
        ],
    },
    {
        name: "Growth",
        slug: "growth",
        price: "৳1,999",
        period: "/month",
        yearly: "৳19,990/year",
        audience: "Best for growing businesses",
        cta: "Choose Growth",
        highlighted: true,
        badge: "Recommended",
        features: [
            "Up to 500 products",
            "50 AI products per week",
            "Up to 10 images per product",
            "3 staff accounts",
            "Full Store Builder",
            "Growth Center",
            "Custom domain support",
            "Customer management and trust system",
            "Notification Center",
            "Scheduled sales",
            "30-day activity logs",
            "No scheduled product publishing",
        ],
    },
    {
        name: "Pro",
        slug: "pro",
        price: "৳3,999",
        period: "/month",
        yearly: "৳39,990/year",
        audience: "Best for established brands",
        cta: "Choose Pro",
        features: [
            "Unlimited products",
            "Unlimited AI product creation",
            "Up to 15 images per product",
            "Up to 10 staff accounts",
            "Full Store Builder and Growth Center",
            "Custom domain and customer management",
            "Trust system and Notification Center",
            "Scheduled sales",
            "Scheduled product publishing",
            "45-day activity logs",
        ],
    },
];

export const getFaqItems = (trialDays) => [
    {
        question: "Do I need coding knowledge?",
        answer: "No. Scaleup is built for sellers who want a professional online store without hiring a developer for daily storefront, product, and order work.",
    },
    {
        question: "Is there a free trial?",
        answer: `Yes. Every new vendor starts with a ${trialDays}-day Beginner trial. You can choose a paid plan later when you need more capacity or tools.`,
    },
    {
        question: "Can I use my own domain?",
        answer: "Yes. You can start with a Scaleup subdomain and connect a custom domain when your brand is ready and your plan supports it.",
    },
    {
        question: "Can I manage products and orders?",
        answer: "Yes. Vendors can manage products, variants, customers, orders, coupons, shipping settings, returns, refunds, and store policies from the dashboard.",
    },
    {
        question: "Is the storefront mobile-ready?",
        answer: "Yes. Storefront pages are designed to work on phones, tablets, laptops, and desktop screens.",
    },
    {
        question: "What happens after I create my store?",
        answer: "After you verify by email or SMS, Scaleup creates your store and opens your vendor dashboard.",
    },
];

export const footerColumns = [
    {
        title: "Product",
        links: [
            { label: "Features", href: "#features" },
            { label: "Pricing", href: "#pricing" },
            { label: "FAQ", href: "#faq" },
        ],
    },
    {
        title: "Support",
        links: [
            { label: "Contact", href: "mailto:support@scaleup.codes" },
            { label: "Log in", href: "/login" },
        ],
    },
    {
        title: "Legal",
        links: [
            { label: "Privacy Policy", href: "/legal/privacy" },
            { label: "Terms & Conditions", href: "/legal/terms" },
            { label: "Refund Policy", href: "/legal/refund" },
            { label: "Shipping Policy", href: "/legal/shipping" },
        ],
    },
];

export const legalPages = {
    privacy: {
        title: "Privacy Policy",
        description: "How Scaleup handles platform, vendor, and customer information.",
        body: [
            "Scaleup collects the information needed to create vendor accounts, operate storefronts, process orders, support customers, and protect the platform.",
            "Vendor stores may collect customer names, phone numbers, email addresses, delivery addresses, order details, and support messages. Vendors are responsible for using customer information only for legitimate store operations.",
            "Scaleup uses operational logs, analytics events, and security controls to keep the platform reliable, prevent abuse, and improve seller tools.",
            "Sensitive documents, such as vendor verification documents, are handled through protected workflows and are not intended for public access.",
            "For privacy support, contact support@scaleup.codes.",
        ],
    },
    terms: {
        title: "Terms & Conditions",
        description: "Rules for using Scaleup as a vendor, staff member, or customer.",
        body: [
            "Scaleup provides software tools for vendors to create and manage online stores. Vendors are responsible for their products, pricing, customer communication, fulfillment, legal compliance, and refund decisions.",
            "Users must not misuse the platform, attempt unauthorized access, upload harmful content, or use Scaleup for illegal products or deceptive business practices.",
            "Scaleup may restrict access to stores that violate platform rules, fail verification, have billing issues, or create security or customer trust risks.",
            "Platform features, pricing, and limits may change as the product evolves. Active vendors will be notified when a material change affects their store operations.",
        ],
    },
    refund: {
        title: "Refund Policy",
        description: "How platform billing and store-level refunds are handled.",
        body: [
            "Scaleup subscription and platform billing refunds are reviewed case by case. Manual payments must be verified before subscription access is activated.",
            "Customer product refunds are managed by each vendor according to their own store policy and applicable local rules.",
            "If a vendor needs help with billing or payment verification, they can contact support@scaleup.codes with invoice and transaction details.",
        ],
    },
    shipping: {
        title: "Shipping Policy",
        description: "How shipping responsibilities work across the Scaleup platform.",
        body: [
            "Scaleup provides software tools for vendors to configure shipping settings and manage order status. Actual delivery, courier selection, delivery timing, and customer communication are handled by each vendor.",
            "Customers should review the shipping policy of the specific store they are buying from before placing an order.",
            "Vendors can use the dashboard to manage order progress, tracking details, cancellations, returns, and delivery-related communication.",
        ],
    },
};
