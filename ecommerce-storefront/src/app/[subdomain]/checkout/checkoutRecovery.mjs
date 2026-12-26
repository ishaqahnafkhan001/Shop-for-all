// Neither identifier authorizes a status lookup. The server verifies the
// signed-in customer or the separate HttpOnly guest recovery cookie.
const storageKey = subdomain => `shopforall_checkout_${subdomain}`;
const identifier = value => typeof value === "string" && /^[a-zA-Z0-9_-]{1,128}$/.test(value);

export function checkoutCartKey(items) {
    return JSON.stringify(items.map(item => [
        item._id, item.variantId || item.selectedVariant?._id || "", item.quantity,
        // Replacing a personalized item changes retry identity even at the
        // same quantity. The recovery marker never contains artwork or text.
        ...(item.selection ? [item.selection.groupId, item.selection.role, item.selectionRevision] : []),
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
    if (!checkingStatus && ((status === 403 && data?.code === "SELECTION_RESTRICTED") ||
        (status === 409 && ["SELECTION_UNAVAILABLE", "BOX_CAPACITY", "BOX_LIMIT", "BOX_WINDOW", "FIT_INCOMPATIBLE", "DESIGN_EXPIRED", "DESIGN_REQUIRED"].includes(data?.code)))) {
        return { state: "review", message: data.error || "Review your selection before ordering." };
    }
    if (status === 403 || data?.code === "CHECKOUT_AUTH_EXPIRED") return { state: "expired" };
    if (status === 409 && data?.code === "CHECKOUT_KEY_CONFLICT") return { state: "conflict" };
    if (status === 409 && data?.code === "CHECKOUT_NOT_PLACED") return { state: "notPlaced" };
    if ((status === 409 && data?.code === "CHECKOUT_IN_PROGRESS")
        || (status === 503 && data?.code === "CHECKOUT_RETRYABLE")) return { state: "retryable" };

    // A missing receipt or failed status lookup cannot prove non-commit.
    if (!checkingStatus) {
        if (status === 409 && data?.code === 'PLAN_REVIEW_REQUIRED') {
            return { state: 'review', message: 'This store cannot accept orders until its plan is reviewed.' };
        }
        if (status === 409 && ['QUOTE_CHANGED', 'QUOTE_EXPIRED'].includes(data?.code) && data.quote?.token) {
            return { state: 'changed', quote: data.quote };
        }
        if (status === 409 && ['QUOTE_EXPIRED', 'PRODUCT_UNAVAILABLE', 'QUANTITY_CONFLICT', 'INVENTORY_REVIEW_REQUIRED'].includes(data?.code)) {
            return { state: 'review', message: data.error || 'Review the cart and prices before trying again.' };
        }
        if (status === 409 && data?.code === "INSUFFICIENT_STOCK") return { state: "stock" };
        if (status === 400 && Object.hasOwn(reviewMessages, data?.code)) {
            return { state: "review", message: reviewMessages[data.code], refreshQuote: data.code === "SHIPPING_REVIEW_REQUIRED" };
        }
    }
    return { state: "pending" };
}

export async function requestCheckout(api, subdomain, attempt, checkingStatus, clickToken) {
    const { idempotencyKey, checkoutSessionId, original } = attempt;
    let response;
    try {
        response = checkingStatus
            ? await api.post(`/storefront/${subdomain}/checkout/status`, { idempotencyKey, checkoutSessionId }, { timeout: 15000 })
            : await api.post(original.url, JSON.parse(original.body), {
                timeout: 30000,
                ...(clickToken ? { headers: { 'X-Section-Click': clickToken } } : {})
            });
    } catch (error) {
        response = error?.response;
    }
    return checkoutOutcome(response, checkingStatus);
}

// Discovery is always read-only with respect to checkout. A guest whose
// recovery cookie expired can prove the verified phone again. Even a known
// marker must never send the original purchase or proof to these endpoints.
export async function recoverOrder(api, subdomain, { attempt, action = "lookup", phone, requestId, otp } = {}) {
    let url = `/storefront/${subdomain}/checkout/recovery`;
    let body = {};
    if (attempt) {
        const { idempotencyKey, checkoutSessionId } = attempt;
        if (!identifier(idempotencyKey) || !identifier(checkoutSessionId)) return { state: "unavailable" };
        body = { idempotencyKey, checkoutSessionId };
    }
    if (action === "close" && attempt) body.closeIfUnstarted = true;
    if (action === "send") {
        url += "/send-otp";
        body = { phone };
    } else if (action === "verify") {
        url += "/verify-otp";
        body = { ...body, phone, requestId, otp };
    }
    let response;
    try {
        response = await api.post(url, body, { timeout: 15000 });
    } catch (error) {
        response = error?.response;
    }
    const { status, data } = response || {};
    if (status === 429) return { state: "limited" };
    if (status === 401 || status === 403) return { state: "denied" };
    if (action === "send") {
        return status === 200 && data?.success === true && identifier(data.requestId)
            ? { state: "codeSent", requestId: data.requestId }
            : { state: "unavailable" };
    }
    if (action === "verify" && status === 400 && data?.code === "INVALID_OTP") return { state: "invalid" };
    if (status === 202 && data?.code === "CHECKOUT_PENDING") return { state: "pending" };
    if (status === 409 && data?.code === "CHECKOUT_NOT_PLACED") return { state: "notPlaced" };
    if (status === 200 && data?.success === true && data.idempotent === true && identifier(data.orderId)
        && typeof data.createdAt === "string" && Number.isFinite(Date.parse(data.createdAt))
        && Number.isFinite(data.total) && data.total >= 0) {
        return { state: "confirmed", orderId: data.orderId, createdAt: data.createdAt, total: data.total };
    }
    return { state: "unavailable" };
}
