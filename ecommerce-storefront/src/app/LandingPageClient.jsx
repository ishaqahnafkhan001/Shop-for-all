"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import {
    ArrowDown, ArrowRight, ArrowUpRight, BarChart3, Check, ChevronDown, Globe2,
    LockKeyhole, Package, Palette, ShoppingBag, Smartphone, Truck
} from "lucide-react";
import VendorSignup from "./VendorSignup";
import {
    DEFAULT_TRIAL_DAYS, footerColumns, getFaqItems, navLinks, platformModules
} from "./landingContent";
import styles from "./landing.module.css";

const featureIcons = { brand: Palette, catalog: Package, orders: Truck, growth: BarChart3 };

const getPlanSlug = (plan) => String(plan?.slug || plan?.name || "beginner")
    .trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "beginner";

const getIncludedPlanFeatures = (plan) => (Array.isArray(plan?.features) ? plan.features : [])
    .map((feature) => String(feature || "").trim())
    .filter((feature) => feature && !/^no\b/i.test(feature));

function Brand() {
    return (
        <a className={styles.brand} href="#top" aria-label="Scaleup home">
            <Image src="/scaleup-logo.svg" width={33} height={33} alt="" unoptimized />
            <span>Scaleup</span>
        </a>
    );
}

function StorePreview() {
    return (
        <figure id="store-preview" className={styles.preview}>
            <figcaption className={styles.previewLabel}>
                <span /> Example storefront
            </figcaption>
            <div className={styles.browser}>
                <div className={styles.browserTop}>
                    <div aria-hidden="true" className={styles.browserDots}><i /><i /><i /></div>
                    <span><LockKeyhole size={12} /> botanica.scaleup.codes</span>
                    <Smartphone size={15} aria-hidden="true" />
                </div>
                <div className={styles.shopTop}>
                    <strong>botanica.</strong>
                    <span><ShoppingBag size={16} aria-hidden="true" /> <span>Bag</span></span>
                </div>
                <div className={styles.shopScene}>
                    <div className={styles.shopCopy}>
                        <p>Botanical skincare</p>
                        <div>Everyday<br />rituals.</div>
                    </div>
                    <Image
                        src="/landing-store-preview.webp"
                        alt="Amber skincare bottles on a sunlit limestone shelf"
                        width={1120}
                        height={840}
                        sizes="(max-width: 720px) 58vw, (max-width: 1000px) 38vw, 340px"
                        preload
                    />
                </div>
                <div className={styles.shopProduct}>
                    <span>Daily Ritual Set</span>
                    <strong>৳1,290</strong>
                </div>
            </div>
        </figure>
    );
}

function PlanCard({ plan, onChoose }) {
    const slug = getPlanSlug(plan);
    const features = getIncludedPlanFeatures(plan);
    const highlight = plan.highlighted || slug === "growth";

    return (
        <article className={`${styles.planCard} ${highlight ? styles.planFeatured : ""}`}>
            <div className={styles.planHeader}>
                <h3>{plan.name}</h3>
                {highlight && <span>{plan.badge || "Recommended"}</span>}
            </div>
            <p className={styles.planAudience}>{plan.audience}</p>
            <p className={styles.planPrice}><strong>{plan.price}</strong><span>{plan.period || "/month"}</span></p>
            {plan.yearly && <p className={styles.planYearly}>{plan.yearly}</p>}
            <button
                type="button"
                className={`${styles.button} ${highlight ? styles.buttonPrimary : styles.buttonOutline}`}
                onClick={() => onChoose(slug)}
            >
                {slug === "beginner" ? "Start free trial" : `Choose ${plan.name}`} <ArrowRight size={16} />
            </button>
            <ul className={styles.planFeatures}>
                {features.slice(0, 4).map((feature) => <li key={feature}><Check size={15} /> {feature}</li>)}
            </ul>
            {features.length > 4 && (
                <details className={styles.planDetails}>
                    <summary>More plan features <ChevronDown size={15} /></summary>
                    <ul className={styles.planFeatures}>
                        {features.slice(4).map((feature) => <li key={feature}><Check size={15} /> {feature}</li>)}
                    </ul>
                </details>
            )}
        </article>
    );
}

export default function LandingPageClient({ plans = [], trialDays = DEFAULT_TRIAL_DAYS }) {
    const [selectedPlanSlug, setSelectedPlanSlug] = useState("beginner");
    const pricingPlans = plans;
    const canRegister = plans.some(plan => getPlanSlug(plan) === "beginner");
    const selectedPlan = pricingPlans.find((plan) => getPlanSlug(plan) === selectedPlanSlug) || pricingPlans[0];

    const selectPlan = (planSlug) => {
        setSelectedPlanSlug(planSlug);
        const signup = document.getElementById("registration");
        signup?.focus({ preventScroll: true });
        signup?.scrollIntoView({ block: "start" });
    };

    return (
        <div id="top" className={styles.landing}>
            <a className={styles.skipLink} href="#main-content">Skip to content</a>
            <header className={styles.header}>
                <div className={`${styles.container} ${styles.headerInner}`}>
                    <Brand />
                    <nav className={styles.nav} aria-label="Main navigation">
                        {navLinks.map(({ label, href }) => <a key={href} href={href}>{label}</a>)}
                    </nav>
                    <div className={styles.headerActions}>
                        <Link className={styles.loginLink} href="/login">Log in</Link>
                        <a className={`${styles.button} ${styles.buttonDark}`} href="#registration">Create store <ArrowUpRight size={15} /></a>
                    </div>
                </div>
            </header>

            <main id="main-content" className={styles.container}>
                <section className={styles.hero} aria-labelledby="landing-title">
                    <div className={styles.heroCopy}>
                        <p className={styles.heroAudience}><Globe2 size={16} /> Built for Bangladesh online sellers</p>
                        <h1 id="landing-title">Launch your <em>online store.</em></h1>
                        <p className={styles.heroDescription}>Give customers a place to shop. Manage products, orders, and deliveries from one dashboard.</p>
                        <div className={styles.heroActions}>
                            <a className={`${styles.button} ${styles.buttonLime}`} href="#registration">Start {trialDays}-Day Free Trial <ArrowRight size={18} /></a>
                            <a className={styles.heroSecondary} href="#features">Explore features <ArrowDown size={17} /></a>
                        </div>
                        <p className={styles.heroNote}><Check size={15} /> No card required</p>
                    </div>
                    <StorePreview />
                </section>

                <div className={styles.benefits} aria-label="Store benefits">
                    <span><Palette size={18} /> No coding required</span>
                    <span><Smartphone size={18} /> Mobile-ready storefront</span>
                    <span><Truck size={18} /> Cash on delivery support</span>
                </div>

                <section id="registration" tabIndex={-1} className={styles.signupSection} aria-labelledby="registration-title">
                    <div id="how-it-works" className={styles.signupIntro}>
                        <h2 id="registration-title">Let’s set up your shop.</h2>
                        <p>After verification, you can add products and set up delivery in your admin dashboard.</p>
                        <div className={styles.trialNote}>
                            <span className={styles.trialIcon}><Check size={18} /></span>
                            <div>
                                <strong>{trialDays} days free on Beginner</strong>
                                <p>{!selectedPlan || selectedPlanSlug === "beginner" ? "No payment details needed to start." : `Your selected ${selectedPlan.name} plan starts after payment verification.`}</p>
                            </div>
                        </div>
                        <p className={styles.signupLogin}>Already have a store? <Link href="/login">Log in</Link></p>
                    </div>
                    {canRegister ? <VendorSignup selectedPlanSlug={selectedPlanSlug} selectedPlanId={selectedPlan?.id} />
                        : <p role="status">New store registration is currently unavailable. Please try again later.</p>}
                </section>

                <section id="features" className={styles.featuresSection} aria-labelledby="features-title">
                    <div className={styles.sectionHeading}>
                        <p className={styles.eyebrow}>Store tools</p>
                        <h2 id="features-title">Run your store in one place.</h2>
                    </div>
                    <div className={styles.featureGrid}>
                        {platformModules.map(({ key, title, text }) => {
                            const Icon = featureIcons[key];
                            return (
                                <article key={key} className={styles.featureCard}>
                                    <span className={styles.featureIcon}><Icon size={21} /></span>
                                    <h3>{title}</h3>
                                    <p>{text}</p>
                                </article>
                            );
                        })}
                    </div>
                </section>

                <section id="pricing" className={styles.pricingSection} aria-labelledby="pricing-title">
                    <div className={styles.sectionHeading}>
                        <p className={styles.eyebrow}>Pricing</p>
                        <h2 id="pricing-title">A plan for each stage of selling.</h2>
                        <p>Every plan starts with a {trialDays}-day Beginner trial. Pick a paid plan when you’re ready.</p>
                    </div>
                    <div className={styles.planGrid}>
                        {!pricingPlans.length && <p role="status">Plan prices are currently unavailable.</p>}
                        {pricingPlans.map((plan) => <PlanCard key={getPlanSlug(plan)} plan={plan} onChoose={selectPlan} />)}
                    </div>
                </section>

                <section id="faq" className={styles.faqSection} aria-labelledby="faq-title">
                    <div className={styles.sectionHeading}>
                        <h2 id="faq-title">Common questions</h2>
                        <a className={styles.supportLink} href="mailto:support@scaleup.codes">Contact support <ArrowUpRight size={15} /></a>
                    </div>
                    <div className={styles.faqList}>
                        {getFaqItems(trialDays).map(({ question, answer }) => (
                            <details key={question} className={styles.faqItem}>
                                <summary>{question} <ChevronDown size={18} /></summary>
                                <p>{answer}</p>
                            </details>
                        ))}
                    </div>
                </section>
            </main>

            <footer className={styles.footer}>
                <div className={`${styles.container} ${styles.footerInner}`}>
                    <div><Brand /><p>Online stores for Bangladesh.</p></div>
                    {footerColumns.map(({ title, links }) => (
                        <div className={styles.footerColumn} key={title}>
                            <h2>{title}</h2>
                            {links.map(({ label, href }) => href.startsWith("/")
                                ? <Link key={label} href={href}>{label}</Link>
                                : <a key={label} href={href}>{label}</a>
                            )}
                        </div>
                    ))}
                </div>
            </footer>
        </div>
    );
}
