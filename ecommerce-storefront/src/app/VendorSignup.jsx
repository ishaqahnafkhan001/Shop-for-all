"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Check, Eye, EyeOff, LoaderCircle, Mail, MessageSquare } from "lucide-react";
import API from "../api/api";
import { platformDomain } from "../lib/deployment.mjs";
import styles from "./landing.module.css";

const STEPS = ["Store", "Account", "Verify"];
const STORE_FIELDS = ["shopName", "subdomain"];
const ACCOUNT_FIELDS = ["fullName", "email", "phone", "password"];
const RESERVED_SUBDOMAINS = new Set([
    "www", "admin", "api", "shop", "support", "help", "docs", "blog", "pricing", "login",
    "signup", "register", "auth", "checkout", "cart", "account", "assets", "static",
    "cdn", "scaleup", "scaleup-codes"
]);
const SUBDOMAIN_PATTERN = /^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/;
const BD_PHONE_PATTERN = /^(?:\+?88)?01[3-9]\d{8}$/;
const INITIAL_AVAILABILITY = { state: "idle", slug: "", message: "", suggestions: [] };

const getBaseDomain = () => {
    if (process.env.NODE_ENV === "production") return platformDomain();
    const configured = (process.env.NEXT_PUBLIC_BASE_DOMAIN || "").replace(/^https?:\/\//, "").replace(/\/$/, "");
    return configured || "localhost:3000";
};

const getAdminLoginUrl = (outcome) => {
    const local = process.env.NODE_ENV === "development";
    const adminUrl = process.env.NEXT_PUBLIC_ADMIN_PANEL_URL || process.env.NEXT_PUBLIC_ADMIN_URL ||
        (local ? "http://localhost:5173" : "");
    try {
        const url = new URL("/login", adminUrl);
        if (url.username || url.password) return "";
        const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
        if (loopback ? !local || !["http:", "https:"].includes(url.protocol) : url.protocol !== "https:") return "";
        url.searchParams.set("signup", outcome);
        return url.href;
    } catch {
        return "";
    }
};

const suggestStoreUrl = (name) => name.trim().toLowerCase().normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-$/, "");

const validateStoreUrl = (slug) => {
    if (slug.length < 3) return "Enter at least 3 characters for your store URL.";
    if (!SUBDOMAIN_PATTERN.test(slug) || slug.includes("--")) {
        return "Use English letters, numbers, and single hyphens. Start and end with a letter or number.";
    }
    if (RESERVED_SUBDOMAINS.has(slug)) return "This URL is reserved. Choose another name.";
    return "";
};

const normalizeDigits = (value) => value.replace(/[০-৯]/g, (digit) => String(digit.charCodeAt(0) - "০".charCodeAt(0)));

const getFormErrors = (fields) => ({
    shopName: fields.shopName.trim().length < 3 ? "Enter a shop name with at least 3 characters." : "",
    subdomain: validateStoreUrl(fields.subdomain.trim()),
    fullName: fields.fullName.trim().length < 2 ? "Enter your full name." : "",
    email: !/^\S+@\S+\.\S+$/.test(fields.email.trim()) ? "Enter a valid email address." : "",
    phone: !BD_PHONE_PATTERN.test(normalizeDigits(fields.phone).trim().replace(/[\s-]/g, ""))
        ? "Enter a Bangladesh mobile number, such as 01712345678." : "",
    password: fields.password.length < 8 ? "Use at least 8 characters." : "",
    otp: !/^\d{6}$/.test(fields.otp) ? "Enter the 6-digit verification code." : ""
});

function Field({ name, label, error, hint, status, trailing, onFieldChange, onFieldBlur, ...input }) {
    const id = `vendor-signup-${name}`;
    return (
        <div className={styles.field}>
            <label htmlFor={id}>{label}</label>
            <div className={styles.inputWrap}>
                <input
                    {...input}
                    id={id}
                    name={name}
                    onChange={(event) => onFieldChange(name, event.target.value)}
                    onBlur={() => onFieldBlur(name)}
                    aria-invalid={error ? true : undefined}
                    aria-describedby={error || hint ? `${id}-message` : undefined}
                    className={trailing ? styles.inputWithAction : undefined}
                />
                {trailing}
            </div>
            {(error || hint) && (
                <p
                    id={`${id}-message`}
                    className={error ? styles.fieldError : status === "available" ? styles.fieldSuccess : styles.fieldHint}
                    aria-live={status ? "polite" : undefined}
                >
                    {error || hint}
                </p>
            )}
        </div>
    );
}

export default function VendorSignup({ selectedPlanSlug, selectedPlanId }) {
    const [fields, setFields] = useState({
        shopName: "", subdomain: "", fullName: "", email: "", phone: "", password: "", otp: ""
    });
    const [step, setStep] = useState(0);
    const [touched, setTouched] = useState({});
    const [availability, setAvailability] = useState(INITIAL_AVAILABILITY);
    const [channel, setChannel] = useState("email");
    const [pending, setPending] = useState("");
    const [error, setError] = useState("");
    const [notice, setNotice] = useState("");
    const [signupOutcome, setSignupOutcome] = useState("");
    const [showPassword, setShowPassword] = useState(false);
    const [sentCode, setSentCode] = useState(null);
    const [resendIn, setResendIn] = useState(0);

    const request = useRef(null);
    const slugEdited = useRef(false);
    const form = useRef(null);
    const heading = useRef(null);
    const previousStep = useRef(step);
    const slug = fields.subdomain.trim();
    const baseDomain = getBaseDomain();
    const phone = normalizeDigits(fields.phone).trim().replace(/[\s-]/g, "");
    const email = fields.email.trim();
    const destination = channel === "email" ? email : phone;
    const hasSentCode = sentCode?.channel === channel && sentCode.destination === destination;
    const errors = getFormErrors(fields);
    const currentAvailability = availability.slug === slug ? availability : INITIAL_AVAILABILITY;

    const checkStoreUrl = useCallback((value) => {
        if (request.current?.slug === value) return request.current.promise;
        const check = { slug: value, promise: null };
        request.current = check;
        setAvailability({ ...INITIAL_AVAILABILITY, slug: value, state: "checking" });

        check.promise = API.get("/auth/check-subdomain", { params: { subdomain: value } })
            .then(({ data }) => ({
                slug: value,
                state: data.available ? "available" : "unavailable",
                message: data.available
                    ? `${value}.${baseDomain} is available.`
                    : "This URL is already taken. Try a different name.",
                suggestions: data.suggestions || []
            }))
            .catch((err) => ({
                ...INITIAL_AVAILABILITY,
                slug: value,
                state: "error",
                message: err.response?.data?.message || "Couldn’t check this URL. Continue to try again."
            }))
            .then((result) => {
                if (request.current !== check) return INITIAL_AVAILABILITY;
                request.current = null;
                setAvailability(result);
                return result;
            });
        return check.promise;
    }, [baseDomain]);

    useEffect(() => {
        if (step !== 0 || validateStoreUrl(slug)) return;
        const timer = window.setTimeout(() => checkStoreUrl(slug), 400);
        return () => window.clearTimeout(timer);
    }, [step, slug, checkStoreUrl]);

    useEffect(() => {
        if (previousStep.current === step) return;
        previousStep.current = step;
        heading.current?.focus();
    }, [step]);

    useEffect(() => {
        if (!sentCode) return;
        const resendAt = Date.now() + sentCode.cooldownSeconds * 1000;
        const timer = window.setInterval(() => {
            const remaining = Math.max(0, Math.ceil((resendAt - Date.now()) / 1000));
            setResendIn(remaining);
            if (remaining === 0) window.clearInterval(timer);
        }, 1000);
        return () => window.clearInterval(timer);
    }, [sentCode]);

    function changeField(name, value) {
        setError("");
        setNotice("");

        if (name === "subdomain") {
            slugEdited.current = true;
            if (slug !== value.trim()) {
                request.current = null;
                setAvailability(INITIAL_AVAILABILITY);
            }
        }
        const suggestion = name === "shopName" && !slugEdited.current ? suggestStoreUrl(value) : null;
        if (suggestion !== null && suggestion !== slug) {
            request.current = null;
            setAvailability(INITIAL_AVAILABILITY);
        }
        setFields((current) => ({
            ...current,
            [name]: value,
            ...(suggestion === null ? {} : { subdomain: suggestion })
        }));
    }

    function handleFieldChange(name, value) {
        if (name === "subdomain") value = value.toLowerCase();
        if (name === "otp") value = normalizeDigits(value).replace(/\D/g, "").slice(0, 6);
        changeField(name, value);
    }

    function markTouched(name) {
        setTouched((current) => ({ ...current, [name]: true }));
    }

    const fieldEvents = { onFieldChange: handleFieldChange, onFieldBlur: markTouched };
    const fieldProps = (name) => ({ name, value: fields[name], error: touched[name] ? errors[name] : "", required: true });

    function validateFields(names) {
        setTouched((current) => ({ ...current, ...Object.fromEntries(names.map((name) => [name, true])) }));
        const firstInvalid = names.find((name) => errors[name]);
        if (firstInvalid) form.current?.elements.namedItem(firstInvalid)?.focus();
        return !firstInvalid;
    }

    function goToStep(nextStep) {
        setError("");
        setNotice("");
        setStep(nextStep);
    }

    async function handleStore() {
        if (pending || !validateFields(STORE_FIELDS)) return;
        if (currentAvailability.state !== "available") {
            setPending("store");
            const result = await checkStoreUrl(slug);
            setPending("");
            if (result.state !== "available") return;
        }
        goToStep(1);
    }

    async function sendCode({ resend = false } = {}) {
        if (pending || !validateFields(ACCOUNT_FIELDS)) return;
        setError("");
        setNotice("");

        if (!resend && hasSentCode) {
            goToStep(2);
            return;
        }

        setPending(resend ? "resend" : "send");
        try {
            await API.post("/auth/send-otp", {
                purpose: "vendor_registration", channel, email, phone, selectedPlanSlug, selectedPlanId
            });
            setSentCode({ channel, destination, cooldownSeconds: 60 });
            setResendIn(60);
            setFields((current) => ({ ...current, otp: "" }));
            setTouched((current) => ({ ...current, otp: false }));
            setStep(2);
            if (resend) setNotice("A new code was sent.");
        } catch (err) {
            const data = err.response?.data;
            if (hasSentCode && Number(data?.retryAfterSeconds) > 0) {
                const delay = Number(data.retryAfterSeconds);
                setSentCode({ channel, destination, cooldownSeconds: delay });
                setResendIn(delay);
            }
            setError(data?.error || data?.message || "Couldn’t send a code. Try again.");
        } finally {
            setPending("");
        }
    }

    async function handleRegister() {
        if (pending || !validateFields(["otp"])) return;
        setPending("register");
        setError("");
        setNotice("");

        try {
            await API.post("/auth/register", {
                shopName: fields.shopName.trim(),
                fullName: fields.fullName.trim(),
                subdomain: slug,
                email,
                phone,
                password: fields.password,
                otp: fields.otp,
                otpChannel: channel,
                selectedPlanSlug,
                selectedPlanId
            });
        } catch (err) {
            const data = err.response?.data;
            if (data?.code === "REGISTRATION_OUTCOME_UNKNOWN" || !err.response || [502, 504].includes(err.response.status)) {
                setSignupOutcome("check");
                return;
            }
            if (data?.code === "SUBDOMAIN_TAKEN") {
                goToStep(0);
                setAvailability({ ...INITIAL_AVAILABILITY, slug, state: "unavailable", message: "This URL was just taken. Choose another." });
            }
            setError(data?.code === "PLAN_UNAVAILABLE"
                ? "That plan is unavailable. Refresh this page to see current plans."
                : data?.code === "REGISTRATION_UNAVAILABLE"
                    ? "Store registration is temporarily unavailable. Please try again later."
                    : data?.error || "Couldn’t create the store. Check your code or request a new one.");
            setPending("");
            return;
        }

        setSignupOutcome("created");
        const login = getAdminLoginUrl("created");
        if (login) window.location.replace(login);
    }

    function handleSubmit(event) {
        event.preventDefault();
        if (step === 0) return handleStore();
        if (step === 1) return sendCode();
        return handleRegister();
    }

    if (signupOutcome) {
        const login = getAdminLoginUrl(signupOutcome);
        return (
            <div className={styles.signupCard} role="status">
                <h3 className={styles.signupHeading}>{signupOutcome === "created" ? "Store created" : "Check your registration"}</h3>
                <p>{signupOutcome === "created"
                    ? "Sign in to the admin panel with your new merchant account."
                    : "We couldn’t confirm the result. Sign in to the admin panel before trying again. Contact support if you cannot access your shop."}</p>
                {login && <a className={`${styles.button} ${styles.buttonPrimary}`} href={login}>Sign in to admin</a>}
            </div>
        );
    }

    const signupHeading = ["Name your store", "Add your account details", "Enter your verification code"][step];
    const titles = ["Continue", hasSentCode ? "Enter verification code" : "Send verification code", "Create my store"];
    const pendingLabel = step === 0 ? "Checking URL…" : step === 1 ? "Sending code…" : "Creating your store…";

    return (
        <div className={styles.signupCard}>
            <ol className={styles.stepList} aria-label="Registration steps">
                {STEPS.map((label, index) => (
                    <li key={label} aria-current={index === step ? "step" : undefined} data-complete={index < step}>
                        <span>{index < step ? <Check size={13} aria-label="Completed" /> : index + 1}</span>
                        {label}
                    </li>
                ))}
            </ol>
            <h3 ref={heading} tabIndex={-1} className={styles.signupHeading}>{signupHeading}</h3>

            <form ref={form} noValidate onSubmit={handleSubmit}>
                <fieldset disabled={Boolean(pending)} className={styles.formFields} aria-label={signupHeading}>
                    {step === 0 && (
                        <>
                            <Field {...fieldEvents} {...fieldProps("shopName")} autoComplete="organization" maxLength={50} label="Store name" placeholder="e.g. Botanica" />
                            <Field
                                {...fieldEvents}
                                {...fieldProps("subdomain")}
                                label="Store URL"
                                placeholder="e.g. botanica"
                                autoCapitalize="none"
                                autoComplete="off"
                                spellCheck={false}
                                maxLength={40}
                                status={currentAvailability.state}
                                error={(touched.subdomain && errors.subdomain) || (currentAvailability.state === "unavailable" ? currentAvailability.message : "")}
                                hint={currentAvailability.state === "checking" ? "Checking availability…"
                                    : currentAvailability.message || `Your shop opens at ${slug && !errors.subdomain ? slug : "yourstore"}.${baseDomain}`}
                            />
                            {currentAvailability.suggestions.length > 0 && (
                                <div className={styles.suggestions}>
                                    <span>Try</span>
                                    {currentAvailability.suggestions.map((suggestion) => (
                                        <button key={suggestion} type="button" onClick={() => changeField("subdomain", suggestion)}>{suggestion}</button>
                                    ))}
                                </div>
                            )}
                        </>
                    )}

                    {step === 1 && (
                        <>
                            <div className={styles.fieldGrid}>
                                <Field {...fieldEvents} {...fieldProps("fullName")} autoComplete="name" label="Full name" placeholder="Your name" />
                                <Field {...fieldEvents} {...fieldProps("email")} autoComplete="email" type="email" label="Email address" placeholder="you@example.com" />
                                <Field {...fieldEvents} {...fieldProps("phone")} autoComplete="tel" type="tel" label="Mobile number" placeholder="01712345678" />
                                <Field
                                    {...fieldEvents} {...fieldProps("password")} autoComplete="new-password" type={showPassword ? "text" : "password"}
                                    label="Password" hint="At least 8 characters"
                                    trailing={
                                        <button type="button" className={styles.inputAction} onClick={() => setShowPassword(!showPassword)} aria-label={showPassword ? "Hide password" : "Show password"}>
                                            {showPassword ? <EyeOff size={19} /> : <Eye size={19} />}
                                        </button>
                                    }
                                />
                            </div>
                            <fieldset className={styles.channelPicker}>
                                <legend>Send my code by</legend>
                                <label><input type="radio" name="verificationChannel" value="email" checked={channel === "email"} onChange={() => { setChannel("email"); setError(""); }} /><Mail size={17} /> Email</label>
                                <label><input type="radio" name="verificationChannel" value="sms" checked={channel === "sms"} onChange={() => { setChannel("sms"); setError(""); }} /><MessageSquare size={17} /> SMS</label>
                            </fieldset>
                        </>
                    )}

                    {step === 2 && (
                        <>
                            <p className={styles.codeDestination}>We sent a code to <strong>{destination}</strong>.</p>
                            <Field {...fieldEvents} {...fieldProps("otp")} label="Verification code" autoComplete="one-time-code" inputMode="numeric" placeholder="6-digit code" />
                            <div className={styles.resend}>
                                <span>Didn’t get it?</span>
                                <button type="button" disabled={resendIn > 0} onClick={() => sendCode({ resend: true })}>
                                    {pending === "resend" ? "Sending…" : resendIn > 0 ? `Resend in ${resendIn}s` : "Resend code"}
                                </button>
                            </div>
                        </>
                    )}
                </fieldset>
                {error && <p className={styles.formError} role="alert">{error}</p>}
                {notice && <p className={styles.formNotice} role="status">{notice}</p>}
                <div className={styles.formActions}>
                    {step > 0 && (
                        <button type="button" className={styles.backButton} onClick={() => goToStep(step - 1)} disabled={Boolean(pending)}>
                            <ArrowLeft size={17} /> {step === 2 ? "Edit account details" : "Back"}
                        </button>
                    )}
                    <button type="submit" className={`${styles.button} ${styles.buttonPrimary}`} disabled={Boolean(pending)}>
                        {pending && pending !== "resend" ? pendingLabel : titles[step]}
                        {pending && pending !== "resend" ? <LoaderCircle size={18} className={styles.spinner} /> : <ArrowRight size={17} />}
                    </button>
                </div>
                {step === 2 && (
                    <p className={styles.legalNotice}>By creating a store, you agree to the <Link href="/legal/terms">Terms</Link> and <Link href="/legal/privacy">Privacy Policy</Link>.</p>
                )}
            </form>
        </div>
    );
}
