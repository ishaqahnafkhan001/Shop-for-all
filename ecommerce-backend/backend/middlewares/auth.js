const access = require('../services/identity/access');
const { resolve } = require('../services/identity/session');

const getTokenFromRequest = (req) => {
    if (req.cookies && req.cookies.token) return req.cookies.token;

    if (req.headers.authorization && req.headers.authorization.startsWith('Bearer')) {
        return req.headers.authorization.split(' ')[1];
    }

    return null;
};

const attachUserFromToken = async (req, token) => {
    const user = await resolve(token, req.tenantId);
    req.user = user;
    req.tenantId = user.shop_id || null;
    access.bind(req);
    if (!req.tenantId) {
        req.platformAuthTime = user.authTime;
        req.platformSessionVersion = user.sessionVersion;
    }
};

exports.protect = async (req, res, next) => {
    try {
        const token = getTokenFromRequest(req);

        // 3. Block if no token
        if (!token) {
            return res.status(401).json({ success: false, code: 'AUTH_REQUIRED', requestId: req.id, error: "Not authorized. Please login again." });
        }

        // 4. Verify & Decode
        await attachUserFromToken(req, token);
        let denied;
        try { denied = await access.restrict(req); }
        catch { return res.status(503).json({ code: 'AUTHORITY_UNAVAILABLE', error: 'Cannot verify current access.' }); }
        if (denied) return res.status(403).json({ success: false, code: denied, error: 'Store operation unavailable.' });
        next();

    } catch (err) {
        // Distinguish between expired tokens and completely invalid ones
        const message = err.name === 'TokenExpiredError'
            ? "Your session has expired. Please log in again."
            : "Invalid token. Please log in again.";

        return res.status(401).json({ success: false, code: 'SESSION_INVALID', requestId: req.id, error: message });
    }
};

exports.optionalAuth = async (req, res, next) => {
    try {
        const token = getTokenFromRequest(req);

        if (!token) return next();

        await attachUserFromToken(req, token);
        next();
    } catch (err) {
        req.user = null;
        next();
    }
};
