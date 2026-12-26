const SENSITIVE_KEYS = [
    'password',
    'pass',
    'token',
    'otp',
    'authorization',
    'cookie',
    'cookies',
    'nidnumber',
    'apikey',
    'api_key',
    'secret',
    'proof',
    'selection',
    'recipient',
    'giftmessage',
    'artwork',
    'design',
    'layers',
    'previews',
    'assetid',
    'sealed',
    'verification',
    'idempotency',
    'fingerprint',
    'session',
    'signature',
    'credential',
    'recovery',
    'phone',
    'email',
    'address',
    'fullname',
    'keyvalue',
    'params',
    'url',
    'path',
    'query',
    'headers',
    'body',
    'stack',
    'rawresponse',
    'email_pass',
    'admin_email_pass',
    'order_mail_pass'
];

const isSensitiveKey = (key = '') => {
    const normalized = String(key).toLowerCase().replace(/[^a-z0-9_]/g, '');
    return SENSITIVE_KEYS.some(sensitive => normalized.includes(sensitive));
};

const redact = (value, depth = 0) => {
    if (depth > 6) return '[MaxDepth]';
    if (!value || typeof value !== 'object') return value;
    if (value instanceof Error) return formatError(value);
    if (value instanceof Date) return value.toISOString();
    if (Array.isArray(value)) return value.map(item => redact(item, depth + 1));

    return Object.entries(value).reduce((acc, [key, item]) => {
        const privateText = key === 'message' && (value.kind === 'boxly' || Object.hasOwn(value, 'recipient'));
        acc[key] = privateText || isSensitiveKey(key) ? '[REDACTED]' : redact(item, depth + 1);
        return acc;
    }, {});
};

const formatError = (error) => {
    // Driver/provider messages, stacks, causes and keyValue can contain
    // credentials, raw query details and personal data in any environment.
    return {
        name: ['MongoServerError', 'MongoNetworkError', 'CastError', 'ValidationError', 'SyntaxError']
            .includes(error.name) ? error.name : 'Error',
        code: Number.isSafeInteger(error.code) ? error.code : undefined
    };
};

const write = (level, message, meta = {}) => {
    const payload = redact({
        level,
        message,
        timestamp: new Date().toISOString(),
        ...meta,
        ...(meta.error ? { error: formatError(meta.error) } : {})
    });

    const line = JSON.stringify(payload);
    if (level === 'error') console.error(line);
    else if (level === 'warn') console.warn(line);
    else console.log(line);
};

module.exports = {
    info: (message, meta) => write('info', message, meta),
    warn: (message, meta) => write('warn', message, meta),
    error: (message, meta) => write('error', message, meta),
    redact
};
