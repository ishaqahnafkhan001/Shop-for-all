const { permits } = require('../services/identity/access');
exports.authorize = (...roles) => {
    return (req, res, next) => {

        if (!req.user) {
            return res.status(401).json({
                error: "Unauthorized: Please login first"
            });
        }

        if (!permits(req, { roles })) {
            return res.status(403).json({
                error: `Role '${req.user.role}' not allowed`
            });
        }

        next();
    };
};