"use client";

import {getStorefrontPresentationVariant} from '@scaleup/storefront-theme';
import React, { useEffect, useMemo, useRef, useState } from "react";

import { toast } from "react-hot-toast";

import CheckoutReview from './components/CheckoutReview';
import API from "@/api/api";
import { useAuth } from "@/context/AuthContext";
import { useCart } from "@/context/CartContext";
import { useStorefrontTheme } from "@/components/storefront/StorefrontThemeProvider";
import { trackStorefrontEvent } from "@/utils/analyticsTracker";
import { recentSectionClick } from "@/utils/sectionAttribution";

import {
    CheckoutDetailsColumn,
    CheckoutMarketingConsent,
    CheckoutEmptyCartState,
    CheckoutMobileStickyBar,
    CheckoutOrderSummary,
    CheckoutOtpModal,
    CheckoutPageShell,
    CheckoutSuccessState,
} from "./components/CheckoutSections";
import { getCartItemPrice, getCartSubtotal, refreshCartItemPrice } from "@scaleup/storefront-renderer/product-data";
import { useCheckoutCartProducts } from "./hooks/useCheckoutCartProducts";
import { useCheckoutCoupon } from "./hooks/useCheckoutCoupon";
import { useCheckoutFormState } from "./hooks/useCheckoutFormState";
import { useCheckoutPhoneOtp } from "./hooks/useCheckoutPhoneOtp";
import { useCheckoutTotals } from "./hooks/useCheckoutTotals";

import { useDeliveryQuote } from "./hooks/useDeliveryQuote";
import { CheckoutRecovery } from "./components/CheckoutRecovery";
import { OrderLookup } from "./components/OrderLookup";
import {
    bestEffort, canRetry, checkoutCartKey, createAttempt, forgetAttempt, rememberAttempt,
    recoverOrder, requestCheckout, restoreAttempt,
} from "./checkoutRecovery.mjs";

const newCheckoutKey = () =>
    `checkout-${globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`}`;

const maskCheckoutPhone = (value = "") => {
    const digits = String(value).replace(/\D/g, "");
    const local = digits.startsWith("880") ? `0${digits.slice(3)}` : digits;
    if (local.length < 7) return value;
    return `${local.slice(0, 3)}****${local.slice(-4)}`;
};

export default function CheckoutPage({ params }) {
    const { subdomain } = React.use(params);
    const {
        cartItems: storedCartItems,
        clearCart,
        updateQuantity,
        removeFromCart,
    } = useCart();
    const { user, loading: authLoading } = useAuth();
    const { theme } = useStorefrontTheme();
    const presentationVariant = getStorefrontPresentationVariant(theme);

    const checkoutTrackedRef = useRef("");
    const otpActionRef = useRef(false);
    const placingOrderRef = useRef(false);
    const latestCheckout = useRef(null);
    const customerId = user?.role === "Customer" ? (user._id || user.id) : null;
    const policies = useMemo(() => theme.policies || {}, [theme.policies]);
    const visiblePolicies = useMemo(() => (
        [
            ["refund", "Refund policy"],
            ["shipping", "Shipping policy"],
            ["privacy", "Privacy policy"],
            ["terms", "Terms of service"],
        ].filter(([key]) => Boolean(policies[key]?.trim()))
    ), [policies]);
    const checkoutBranding = useMemo(() => theme.checkoutBranding || {}, [theme.checkoutBranding]);

    const [loading, setLoading] = useState(false);
    const [receipt, setReceipt] = useState(null);
    const [recovery, setRecovery] = useState(null);
    const [lookup, setLookup] = useState(null);
    const [attemptNumber, setAttemptNumber] = useState(0);
    const [policyAccepted, setPolicyAccepted] = useState(false);
    const [marketingEmailOptIn, setMarketingEmailOptIn] = useState(false);
    const [otpModalOpen, setOtpModalOpen] = useState(false);
    const [otpModalState, setOtpModalState] = useState("idle_confirm_send");
    const [otpModalError, setOtpModalError] = useState("");

    const { formData, handleInputChange } = useCheckoutFormState();
    const availability = useCheckoutCartProducts({ cartItems: storedCartItems, subdomain });
    const productsDetails = availability.products;
    const [review, setReview] = useState(null);
    const [quoteError, setQuoteError] = useState("");
    const cartItems = useMemo(() => storedCartItems.map((item, i) => {
        const refreshed = refreshCartItemPrice(item, productsDetails[item._id]);
        if (!item.selection) return refreshed;
        const checked = availability.checked?.[i];
        // A custom line price includes any service fee. Never substitute the
        // undecorated product price before the server check has completed.
        return checked ? { ...refreshed, ...checked } : item;
    }), [storedCartItems, productsDetails, availability.checked]);
    const changedPrice = cartItems.some((item, i) =>
        item.selection && getCartItemPrice(item) !== getCartItemPrice(storedCartItems[i]));
    const cartKey = useMemo(() => checkoutCartKey(storedCartItems), [storedCartItems]);
    const pending = recovery?.subdomain === subdomain ? recovery : null;
    useEffect(() => {
        latestCheckout.current = { subdomain, customerId, cartKey };
        return () => { latestCheckout.current = null; };
    }, [subdomain, customerId, cartKey]);

    useEffect(() => {
        let cancelled = false;
        const saved = restoreAttempt(subdomain);
        if (saved) queueMicrotask(() => {
            if (!cancelled) setRecovery({ ...saved, subdomain, state: "pending", saved: true });
        });
        return () => { cancelled = true; };
    }, [subdomain]);
    const cartTotal = getCartSubtotal(cartItems);
    const {
        promotionCode,
        setPromotionCode,
        clearPromotionEstimate,
        promotionPreview,
        promotionMessage,
        handleApplyPromotion,
    } = useCheckoutCoupon({
        cartItems,
        customerEmail: formData.email,
        subdomain,
        subtotal: cartTotal,
    });
    const delivery = useDeliveryQuote({ subdomain, district: formData.city });
    const {
        shippingCost,
        subtotal,
        promotionDiscount,
        finalShippingCost,
        totalAmount,
    } = useCheckoutTotals({
        cartTotal,
        quote: delivery.quote,
        promotionPreview,
    });

    useEffect(() => {
        if (cartItems.length === 0) return;

        const checkoutKey = `${subdomain}:${cartKey}`;

        if (checkoutTrackedRef.current === checkoutKey) return;
        checkoutTrackedRef.current = checkoutKey;

        cartItems.forEach((item) => {
            const unitPrice = getCartItemPrice(item);
            bestEffort(() => trackStorefrontEvent({
                subdomain,
                eventType: "begin_checkout",
                customer_id: customerId,
                product_id: item._id,
                variant_id: item.variantId || item.selectedVariant?._id,
                value: unitPrice * item.quantity,
                metadata: {
                    productTitle: item.title,
                    quantity: item.quantity,
                },
            }));
        });
    }, [cartItems, cartKey, customerId, subdomain]);

    const resolveCartVariantId = item => item.variantId || item.selectedVariant?._id;

    const buildCheckoutItems = () => cartItems.map((item) => {
        const selectedVariantId = resolveCartVariantId(item);

        if (!selectedVariantId) {
            throw new Error(`No variant found for ${item.title}`);
        }

        return {
            productId: item._id,
            variantId: selectedVariantId,
            quantity: item.quantity,
            ...(item.selection ? { selection: item.selection } : {}),
        };
    });

    const checkoutResetKey = [attemptNumber, customerId, formData.phone, formData.city, cartKey].join("::");

    const phoneOtp = useCheckoutPhoneOtp({ subdomain, resetKey: checkoutResetKey, phone: formData.phone });

    const reviewKey = JSON.stringify([subdomain, customerId, cartKey, formData, marketingEmailOptIn,
        promotionCode, policyAccepted, delivery.quote?.token, phoneOtp.checkoutSessionId]);
    const sendPhoneOtp = () => {
        try {
            return phoneOtp.sendOtp({
                phone: formData.phone,
                items: buildCheckoutItems(),
            });
        } catch (error) {
            toast.error(error.message || "Complete your cart before phone verification");
            return null;
        }
    };

    const verifyPhoneOtp = () => {
        try {
            return phoneOtp.verifyOtp({
                phone: formData.phone,
                items: buildCheckoutItems(),
            });
        } catch (error) {
            toast.error(error.message || "Complete your cart before phone verification");
            return null;
        }
    };

    const validateCheckoutIntent = () => {
        if (authLoading || pending || (receipt?.subdomain === subdomain && receipt.customerId === customerId)) return false;
        if (cartItems.length === 0) {
            toast.error("Your cart is empty");
            return false;
        }

        if (availability.pending || availability.error) {
            toast.error(availability.error || 'Checking current prices and availability.');
            return false;
        }
        if (cartTotal === null || (delivery.quote && totalAmount === null)) {
            toast.error("Review the prices in your cart before placing this order.");
            return false;
        }

        if (!policyAccepted) {
            toast.error("Please accept the store policies before placing your order");
            return false;
        }

        if (!delivery.quote || delivery.quote.validUntil <= Date.now() || delivery.error) {
            toast.error("Select your delivery district and review the delivery charge before ordering.");
            return false;
        }

        return true;
    };

    useEffect(() => {
        queueMicrotask(() => {
            setOtpModalState("idle_confirm_send");
            setOtpModalError("");
            setOtpModalOpen(false);
        });
    }, [checkoutResetKey]);

    const resetAttempt = () => {
        forgetAttempt(subdomain);
        setRecovery(null);
        setAttemptNumber(number => number + 1);
    };

    const findOrder = async () => {
        if (authLoading || placingOrderRef.current || otpActionRef.current) return;
        placingOrderRef.current = true;
        setLoading(true);
        const attempt = pending && {
            idempotencyKey: pending.idempotencyKey,
            checkoutSessionId: pending.checkoutSessionId,
        };
        try {
            const initial = await recoverOrder(API, subdomain, { attempt });
            const latest = latestCheckout.current;
            if (latest?.subdomain === subdomain && latest.customerId === customerId) {
                setLookup({ subdomain, customerId, initial, attempt });
            }
        } finally {
            placingOrderRef.current = false;
            setLoading(false);
        }
    };

    const runCheckout = async (attempt, checkingStatus) => {
        if (placingOrderRef.current || authLoading || attempt.subdomain !== subdomain) return;
        placingOrderRef.current = true;
        setLoading(true);
        setOtpModalError("");
        if (otpModalOpen) setOtpModalState("placing_order");

        try {
            const result = await requestCheckout(API, subdomain, attempt, checkingStatus, recentSectionClick(subdomain));
            const latest = latestCheckout.current;
            if (latest?.subdomain !== subdomain) return;
            setOtpModalOpen(false);
            if (latest.customerId !== customerId) {
                setRecovery({ ...attempt, state: "signIn", original: null });
                return;
            }

            if (result.state === "changed" && !checkingStatus && attempt.original && latest.cartKey === attempt.cartKey) {
                forgetAttempt(subdomain);
                setRecovery(null);
                clearPromotionEstimate();
                setReview({ quote: result.quote, key: reviewKey, changed: true,
                    payload: JSON.parse(attempt.original.body), url: attempt.original.url });
                return;
            }
            if (result.state === "stock" || result.state === "review") {
                setReview(null);
                clearPromotionEstimate();
                availability.refresh();
                resetAttempt();
                if (result.refreshQuote) delivery.refresh();
                toast.error(result.state === "stock"
                    ? "There isn’t enough stock. Review your cart quantities before ordering."
                    : result.message);
                return;
            }
            if (result.state !== "confirmed") {
                setRecovery({ ...attempt, state: result.state });
                return;
            }

            // Record success first. Cleanup and telemetry are independent of
            // the API outcome and cannot send the customer down a retry path.
            setReceipt({ subdomain, customerId, orderId: result.orderId,
                items: latest.cartKey === attempt.cartKey ? cartItems.filter(item => item.selection) : [] });
            setRecovery(null);
            forgetAttempt(subdomain);
            if (latest.cartKey === attempt.cartKey) {
                bestEffort(() => sessionStorage.removeItem("shopforall_pending_promo"));
                bestEffort(clearCart);
            }
            bestEffort(() => toast.success("Order confirmed"));
        } finally {
            placingOrderRef.current = false;
            setLoading(false);
        }
    };

    const executePlaceOrder = async ({ verificationToken, issuedKey } = {}) => {
        const getCheckoutIdempotencyKey = () => issuedKey || phoneOtp.idempotencyKey || newCheckoutKey();
        if (placingOrderRef.current || !validateCheckoutIntent()) return;
        const phoneVerificationToken = verificationToken || phoneOtp.phoneVerificationToken;
        if (!phoneVerificationToken) {
            setOtpModalOpen(true);
            setOtpModalState("idle_confirm_send");
            return;
        }

        setLoading(true);
        setQuoteError('');
        placingOrderRef.current = true;
        try {
            const secureItems = buildCheckoutItems();
            const authenticated = user?.role === "Customer";
            const payload = {
                shipping: {
                    zone: delivery.quote.zone,
                    quoteToken: delivery.quote.token,
                    address: {
                        fullName: formData.fullName,
                        phone: formData.phone,
                        addressLine: formData.address,
                        city: formData.city,
                    },
                },
                promotionCode: promotionCode.trim(),
                source: "storefront",
                consent: {
                    checkoutPolicyAccepted: true,
                    marketingEmailOptIn,
                    version: "checkout_policy_v1",
                },
                checkoutSessionId: phoneOtp.checkoutSessionId,
                phoneVerificationToken,
                idempotencyKey: getCheckoutIdempotencyKey(),
                ...(authenticated ? {
                    items: secureItems,
                    payment: { method: "COD" },
                } : {
                    subdomain,
                    customer: { fullName: formData.fullName, email: formData.email, phone: formData.phone },
                    items: cartItems.map((item, index) => ({
                        product: item._id,
                        variantId: secureItems[index].variantId,
                        quantity: item.quantity,
                        ...(item.selection ? { selection: item.selection } : {}),
                        price: getCartItemPrice(item),
                    })),
                    shippingCost,
                    totalAmount,
                }),
            };
            const url = authenticated ? `/storefront/${subdomain}/orders` : "/public/orders";
            const { data } = await API.post('/storefront/' + subdomain + '/checkout/quote' + (authenticated ? '/account' : ''),
                payload, { timeout: 12000 });
            if (!data?.quote?.token || !Number.isSafeInteger(data.quote.totalPaisa)) throw new Error();
            setReview({ key: reviewKey, quote: data.quote, url, payload,
                changed: changedPrice || data.quote.totalPaisa !== Math.round(totalAmount * 100) });
        } catch (error) {
            const code = error.response?.data?.code;
            const affected = cartItems[error.response?.data?.index];
            if (code === 'SHIPPING_REVIEW_REQUIRED') delivery.refresh();
            if (code === 'INVALID_OTP' || code === 'PHONE_OTP_REQUIRED') resetAttempt();
            if (code === 'INVALID_PROMOTION') clearPromotionEstimate();
            setReview(null);
            availability.refresh();
            const reason = error.response?.data?.error || "Could not refresh prices. Review the cart and try again.";
            setQuoteError(affected?.title ? affected.title + ' — ' + reason : reason);
        } finally {
            placingOrderRef.current = false;
            setOtpModalOpen(false);
            setLoading(false);
        }
    };

    const confirmReview = async () => {
        if (placingOrderRef.current || !review || review.key !== reviewKey || !validateCheckoutIntent()) return;
        if (Date.now() >= review.quote.expiresAt) return executePlaceOrder();
        const payload = { ...review.payload, checkoutQuote: review.quote.token };
        const attempt = createAttempt({ url: review.url, payload, cartKey, customerId });
        // Record the operation before the POST. A reload may interrupt only its acknowledgement.
        const saved = rememberAttempt(subdomain, attempt);
        setReview(null);
        await runCheckout({ ...attempt, subdomain, saved }, false);
    };

    const handlePlaceOrder = async (event) => {
        event.preventDefault();

        if (placingOrderRef.current || otpActionRef.current || !validateCheckoutIntent()) return;

        if (!phoneOtp.verified) {
            setOtpModalOpen(true);
            setOtpModalState(phoneOtp.codeSent ? "otp_input" : "idle_confirm_send");
            setOtpModalError("");
            return;
        }

        await executePlaceOrder();
    };

    const handleOtpModalSendCode = async () => {
        if (otpActionRef.current || placingOrderRef.current || phoneOtp.cooldownSeconds > 0 || !validateCheckoutIntent()) return;
        otpActionRef.current = true;
        const hadCode = phoneOtp.codeSent;
        if (!hadCode) setOtpModalState("sending");
        setOtpModalError("");
        try {
            const result = await sendPhoneOtp();
            setOtpModalState(result || hadCode ? "otp_input" : "idle_confirm_send");
        } finally {
            otpActionRef.current = false;
        }
    };

    const handleOtpModalVerify = async () => {
        if (otpActionRef.current || placingOrderRef.current || !validateCheckoutIntent()) return;
        otpActionRef.current = true;
        setOtpModalState("verifying");
        setOtpModalError("");
        try {
            const result = await verifyPhoneOtp();
            const token = result?.phoneVerificationToken;
            if (!token) {
                setOtpModalState("otp_input");
                return;
            }
            await executePlaceOrder({ verificationToken: token, issuedKey: result.idempotencyKey });
        } finally {
            otpActionRef.current = false;
        }
    };

    if (receipt?.subdomain === subdomain && receipt.customerId === customerId) {
        return <CheckoutSuccessState orderId={receipt.orderId} items={receipt.items} />;
    }

    if (lookup?.subdomain === subdomain && lookup.customerId === customerId) {
        return (
            <OrderLookup
                subdomain={subdomain}
                initial={lookup.initial}
                attempt={lookup.attempt}
                onBack={() => setLookup(null)}
                onResolved={() => {
                    // Only an exact terminal result can retire a local marker.
                    // Discovery never clears the cart or creates a purchase.
                    if (lookup.attempt && lookup.attempt.idempotencyKey === pending?.idempotencyKey
                        && lookup.attempt.checkoutSessionId === pending.checkoutSessionId) resetAttempt();
                    setLookup(null);
                }}
            />
        );
    }

    if (pending) {
        const retry = canRetry(pending, customerId, cartKey) && phoneOtp.verified;
        return (
            <CheckoutRecovery
                state={pending.state}
                saved={pending.saved}
                loading={loading || authLoading}
                onCheck={() => runCheckout(pending, true)}
                onRetry={retry ? () => runCheckout(pending, false) : null}
                onRecover={findOrder}
                onReset={pending.state === "notPlaced" ? resetAttempt : null}
            />
        );
    }

    const recoveryLink = (
        <div className="px-4 text-center text-sm text-slate-700 sm:py-3">
            <span className="hidden sm:inline">Waiting for an order confirmation? </span>
            <button type="button" className="min-h-11 font-semibold underline sm:min-h-0" disabled={loading || authLoading} onClick={findOrder}>
                Find a recent order
            </button>
        </div>
    );
    if (review && review.key === reviewKey && !availability.error && !availability.pending) {
        return <CheckoutReview key={review.quote.token} agreement={review} busy={loading}
            onBack={() => setReview(null)} onRefresh={() => executePlaceOrder()} onConfirm={confirmReview} />;
    }
    if (cartItems.length === 0) return <>{recoveryLink}<CheckoutEmptyCartState /></>;

    return (
        <>
            {recoveryLink}
            {changedPrice && <p role="alert" className="mx-auto max-w-3xl bg-amber-50 p-3 text-center text-amber-950">
                A selection price changed. Review the new breakdown before ordering.
            </p>}
            {(availability.pending || availability.error || quoteError || loading) && (
                <div className="mx-auto max-w-3xl rounded-lg bg-amber-50 px-4 py-3 text-center text-sm text-slate-900" role="status">
                    {availability.pending || loading ? 'Checking prices and availability…' : availability.error || quoteError}
                    {availability.error && <button type="button" className="ml-3 font-bold underline" onClick={availability.refresh}>Retry</button>}
                </div>
            )}
            <CheckoutPageShell presentationVariant={presentationVariant} cartItems={cartItems}
                checkoutBranding={checkoutBranding}
                onSubmit={handlePlaceOrder}
                mobileStickyBar={(
                    <CheckoutMobileStickyBar
                        loading={loading}
                        deliveryReady={Boolean(delivery.quote) && !delivery.error && !availability.error && !availability.pending}
                        phoneVerified={phoneOtp.verified}
                        policyAccepted={policyAccepted}
                        totalAmount={totalAmount}
                    />
                )}
            >
                <CheckoutDetailsColumn
                    presentationVariant={presentationVariant}
                    formData={formData}
                    delivery={delivery}
                    onInputChange={handleInputChange}
                />

                <CheckoutMarketingConsent checked={marketingEmailOptIn} onChange={setMarketingEmailOptIn} />
                <CheckoutOrderSummary
                    presentationVariant={presentationVariant}
                    cartItems={cartItems}
                    checkoutBranding={checkoutBranding}
                    finalShippingCost={finalShippingCost}
                    loading={loading}
                        deliveryReady={Boolean(delivery.quote) && !delivery.error && !availability.error && !availability.pending}
                    onApplyPromotion={handleApplyPromotion}
                    policies={policies}
                    policyAccepted={policyAccepted}
                    productsDetails={productsDetails}
                    promotionCode={promotionCode}
                    promotionDiscount={promotionDiscount}
                    promotionMessage={promotionMessage}
                    phoneVerified={phoneOtp.verified}
                    removeFromCart={removeFromCart}
                    setPolicyAccepted={setPolicyAccepted}
                    setPromotionCode={setPromotionCode}
                    subtotal={subtotal}
                    totalAmount={totalAmount}
                    updateQuantity={updateQuantity}
                    visiblePolicies={visiblePolicies}
                />
            </CheckoutPageShell>
            <CheckoutOtpModal
                    presentationVariant={presentationVariant}
                error={otpModalError || phoneOtp.error}
                message={phoneOtp.message}
                cooldownSeconds={phoneOtp.cooldownSeconds}
                expired={phoneOtp.expired}
                onResendCode={handleOtpModalSendCode}
                maskedPhone={phoneOtp.maskedPhone || maskCheckoutPhone(formData.phone)}
                onCancel={() => {
                    if (!loading && !phoneOtp.sending && !phoneOtp.verifying) setOtpModalOpen(false);
                }}
                onSendCode={handleOtpModalSendCode}
                onVerifyCode={handleOtpModalVerify}
                open={otpModalOpen}
                otp={phoneOtp.otp}
                sending={phoneOtp.sending}
                setOtp={phoneOtp.setOtp}
                state={otpModalState}
                verifying={phoneOtp.verifying}
            />
        </>
    );
}
