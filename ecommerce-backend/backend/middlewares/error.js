const logger = require('../services/logger');

const classify = (err, res) => {
    if (err.type === 'entity.parse.failed') return [400, 'INVALID_JSON', 'Invalid JSON request.'];
    if (err.type === 'entity.too.large' || err.code === 'LIMIT_FILE_SIZE') {
        return [413, 'REQUEST_TOO_LARGE', 'The request is too large.'];
    }
    if (err.name === 'CastError' && err.kind === 'ObjectId') return [404, 'NOT_FOUND', 'Resource not found.'];
    if (err.code === 11000) return [400, 'DUPLICATE_VALUE', 'This value is already in use.'];
    if (err.name === 'ValidationError' || err.name === 'MulterError') {
        return [400, 'INVALID_REQUEST', 'Please check the supplied fields.'];
    }
    const status = err.statusCode ?? err.status ?? res.statusCode;
    if (status === 409) return [409, 'CONFLICT', 'The request conflicts with the current state.'];
    if (Number.isInteger(status) && status >= 400 && status < 500) {
        return [status, 'REQUEST_REJECTED', 'The request could not be accepted.'];
    }
    return [500, 'INTERNAL_ERROR', 'Internal server error.'];
};

exports.errorHandler = (err, req, res, next) => {
    const [status, code, error] = classify(err, res);
    logger.error('unhandled_error', {
        requestId: req.id,
        method: req.method,
        route: typeof req.route?.path === 'string' ? req.route.path : '[unmatched]',
        status, code, error: err
    });
    // No second response is possible and passing a driver error into the
    // framework's fallback handler would print the original stack.
    if (res.headersSent) return res.destroy();
    return res.status(status).json({ success: false, code, error, requestId: req.id });
};
