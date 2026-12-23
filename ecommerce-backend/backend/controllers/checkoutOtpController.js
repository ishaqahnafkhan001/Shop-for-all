const Shop = require('../models/Shop');
const { logAudit } = require('../services/auditLogService');
const { validateCheckoutConfiguration } = require('../services/identity/apiConfiguration');
const {
    CheckoutOtpError,
    sendCheckoutPhoneOtp,
    verifyCheckoutPhoneOtp
} = require('../services/checkout/checkoutOtpService');

const handleCheckoutOtpError = (req, res, err) => {
    if (!(err instanceof CheckoutOtpError)) {
        return res.status(500).json({
            success: false, code: 'CHECKOUT_OTP_UNAVAILABLE',
            error: 'Phone verification is temporarily unavailable.', requestId: req.id
        });
    }
    return res.status(err.statusCode).json({
        success: false,
        requestId: req.id,
        code: err.code,
        error: err.message,
        ...(Number.isFinite(err.retryAfterSeconds) && err.retryAfterSeconds > 0
            ? { retryAfterSeconds: err.retryAfterSeconds } : {})
    });
};

// Check before spending an SMS or consuming the customer's code. A temporary
// outage must leave the original challenge usable after configuration recovery.
function requireCheckoutConfiguration() {
    try {
        validateCheckoutConfiguration();
    } catch {
        throw new CheckoutOtpError('Phone verification is temporarily unavailable.', 'CHECKOUT_OTP_UNAVAILABLE', 503);
    }
}

exports.sendCheckoutOtp = async (req, res) => {
    try {
        requireCheckoutConfiguration();
        const shop = await Shop.findById(req.tenantId).select('_id shopName').lean();
        if (!shop) {
            return res.status(404).json({ success: false, code: 'STORE_NOT_FOUND', error: 'Shop not found', requestId: req.id });
        }

        const result = await sendCheckoutPhoneOtp({
            shop,
            phone: req.body.phone,
            checkoutSessionId: req.body.checkoutSessionId,
            items: req.body.items
        });

        await logAudit({
            req,
            shop_id: shop._id,
            action: 'checkout.phone_otp_sent',
            entityType: 'Checkout',
            entityId: shop._id,
            entityLabel: result.maskedPhone,
            severity: 'info'
        });

        return res.status(200).json({
            success: true,
            message: 'Verification code sent',
            maskedPhone: result.maskedPhone,
            expiresAt: result.expiresAt,
            resendAvailableAt: result.resendAvailableAt
        });
    } catch (err) {
        return handleCheckoutOtpError(req, res, err);
    }
};

exports.verifyCheckoutOtp = async (req, res) => {
    try {
        requireCheckoutConfiguration();
        const result = await verifyCheckoutPhoneOtp({
            shopId: req.tenantId,
            phone: req.body.phone,
            checkoutSessionId: req.body.checkoutSessionId,
            items: req.body.items,
            otp: req.body.otp
        });

        await logAudit({
            req,
            shop_id: req.tenantId,
            action: 'checkout.phone_verified',
            entityType: 'Checkout',
            entityId: req.tenantId,
            entityLabel: result.maskedPhone,
            severity: 'info'
        });

        require('../services/checkout/checkoutExecution').issueRecoveryCookie(req, res, result.verificationToken, result.expiresAt);
        return res.status(200).json({
            success: true,
            message: 'Phone verified',
            maskedPhone: result.maskedPhone,
            idempotencyKey: require('../services/checkout/checkoutClosure').issue(req, res),
            phoneVerificationToken: result.verificationToken,
            expiresAt: result.expiresAt
        });
    } catch (err) {
        return handleCheckoutOtpError(req, res, err);
    }
};
