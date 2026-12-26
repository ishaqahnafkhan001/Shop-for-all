'use strict';

// Keep the offline release check and the actual admin sender in sync without
// loading a mail transport. EMAIL_USER is only a fallback for other mail types.
const getAdminSender = () => process.env.ADMIN_EMAIL_USER || process.env.RESEND_FROM;
const mailbox = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
const registrationAlertRecipientConfigured = () =>
    mailbox.test(process.env.SUPER_ADMIN_EMAIL || process.env.PLATFORM_OWNER_EMAIL || '');

// A malformed rotation key also disables verification. The release check and
// the settings screen must agree with the webhook receiver about both keys.
function resendWebhookKeys(secret) {
    const current = secret ?? process.env.RESEND_WEBHOOK_SECRET;
    const previous = secret ? null : process.env.RESEND_WEBHOOK_PREVIOUS_SECRET;
    const configured = previous ? [current, previous] : [current];
    const decoded = configured.map(value => {
        if (typeof value !== 'string' || !/^whsec_[A-Za-z0-9+/]{22,172}={0,2}$/.test(value)) return null;
        const key = Buffer.from(value.slice(6), 'base64');
        return key.length >= 16 && key.toString('base64').replace(/=+$/, '') === value.slice(6).replace(/=+$/, '') ? key : null;
    });
    return decoded.some(key => !key) ? null : decoded;
}

function adminEmailConfiguration() {
    const provider = String(process.env.EMAIL_PROVIDER || 'smtp').toLowerCase();
    if (provider !== 'smtp' && provider !== 'resend') {
        return { provider: 'invalid', issues: ['EMAIL_PROVIDER must be resend or smtp'] };
    }
    const issues = [];
    const credentials = provider === 'resend' ? ['RESEND_API_KEY'] : ['ADMIN_EMAIL_USER', 'ADMIN_EMAIL_PASS'];
    for (const key of credentials) {
        if (!process.env[key]?.trim()) issues.push(`${key} is missing`);
    }
    const sender = getAdminSender();
    if (!sender && provider === 'resend') {
        issues.push('Admin email requires ADMIN_EMAIL_USER or RESEND_FROM');
    } else if (sender && !mailbox.test(sender)) {
        issues.push('Admin email sender address is invalid');
    }
    return { provider, issues };
}

module.exports = { adminEmailConfiguration, getAdminSender, registrationAlertRecipientConfigured, resendWebhookKeys };
