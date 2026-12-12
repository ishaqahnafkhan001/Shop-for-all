// Neither identifier authorizes a status lookup. The server verifies the
// signed-in customer or the separate HttpOnly guest recovery cookie.
const storageKey = subdomain => `shopforall_checkout_${subdomain}`;
const identifier = value => typeof value === "string" && /^[a-zA-Z0-9_-]{1,128}$/.test(value);

export function checkoutCartKey(items) {
    return JSON.stringify(items.map(item => [
        item._id, item.variantId || item.selectedVariant?._id || "", item.quantity,
    ]).sort());
}

export function rememberAttempt(subdomain, { idempotencyKey, checkoutSessionId, cartKey }) {
    try {
        // Never persist the order payload, contact details, or phone proof.
        sessionStorage.setItem(storageKey(subdomain), JSON.stringify({ idempotencyKey, checkoutSessionId, cartKey }));
        return true;
    } catch {
        return false;
    }
}

export function restoreAttempt(subdomain) {
    try {
        const saved = JSON.parse(sessionStorage.getItem(storageKey(subdomain)));
        if (identifier(saved?.idempotencyKey) && identifier(saved.checkoutSessionId) && typeof saved.cartKey === "string") {
            return { idempotencyKey: saved.idempotencyKey, checkoutSessionId: saved.checkoutSessionId, cartKey: saved.cartKey };
        }
    } catch {
        // Storage may be disabled or contain an unreadable marker.
    }
    return null;
}

export function bestEffort(action) {
    try {
        Promise.resolve(action()).catch(() => {});
    } catch {
        // Optional browser effects cannot change a confirmed order's outcome.
    }
}

export function forgetAttempt(subdomain) {
    bestEffort(() => sessionStorage.removeItem(storageKey(subdomain)));
}

export function createAttempt({ url, payload, cartKey, customerId }) {
    return {
        idempotencyKey: payload.idempotencyKey,
        checkoutSessionId: payload.checkoutSessionId,
        cartKey,
        // Retain the exact original body only for a user-initiated retry on
        // this page. Rebuilding it could silently change prices or consent.
        original: { url, body: JSON.stringify(payload), customerId },
    };
}

export function canRetry(attempt, customerId, cartKey) {
    return attempt?.state === "retryable" && Boolean(attempt.original)
        && attempt.original.customerId === customerId && attempt.cartKey === cartKey;
}

const reviewMessages = {
    INVALID_CHECKOUT: "Review your checkout details before ordering.",
    CHECKOUT_LIMIT: "Reduce the number of items or quantities in your cart.",
    INVALID_OTP: "Verify your phone number again before ordering.",
    PHONE_OTP_REQUIRED: "Verify your phone number before ordering.",
    INVALID_PROMOTION: "Check or remove the coupon before ordering.",
    COLLECTION_HOLD: "Review your order total and cash on delivery details.",
    CHECKOUT_CONTACT_INVALID: "Enter a valid checkout email address.",
    CHECKOUT_CONTACT_MISMATCH: "Use the verified phone number for delivery.",
    SHIPPING_REVIEW_REQUIRED: "Review the updated delivery charge before ordering.",
};

export function checkoutOutcome(response, checkingStatus) {
    const { status, data } = response || {};
    if ((status === 200 || status === 201) && data?.success !== false && identifier(data?.orderId)) {
        return { state: "confirmed", orderId: data.orderId, replay: checkingStatus || data.idempotent === true };
    }
    if (status === 401) return { state: "signIn" };
    if (status === 403 || data?.code === "CHECKOUT_AUTH_EXPIRED") return { state: "expired" };
    if (status === 409 && data?.code === "CHECKOUT_KEY_CONFLICT") return { state: "conflict" };
    if ((status === 409 && data?.code === "CHECKOUT_IN_PROGRESS")
        || (status === 503 && data?.code === "CHECKOUT_RETRYABLE")) return { state: "retryable" };

    // A missing receipt or failed status lookup cannot prove non-commit.
    if (!checkingStatus) {
        if (status === 409 && data?.code === "INSUFFICIENT_STOCK") return { state: "stock" };
        if (status === 400 && Object.hasOwn(reviewMessages, data?.code)) {
            return { state: "review", message: reviewMessages[data.code], refreshQuote: data.code === "SHIPPING_REVIEW_REQUIRED" };
        }
    }
    return { state: "pending" };
}

export async function requestCheckout(api, subdomain, attempt, checkingStatus) {
    const { idempotencyKey, checkoutSessionId, original } = attempt;
    let response;
    try {
        response = checkingStatus
            ? await api.post(`/storefront/${subdomain}/checkout/status`, { idempotencyKey, checkoutSessionId }, { timeout: 15000 })
            : await api.post(original.url, JSON.parse(original.body), { timeout: 30000 });
    } catch (error) {
        response = error?.response;
    }
    return checkoutOutcome(response, checkingStatus);
}
