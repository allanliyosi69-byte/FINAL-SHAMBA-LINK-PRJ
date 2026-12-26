
const authorizeRoles = (...allowedRoles) => {
    return (req, res, next) => {

        // Check whether user is authenticated
        if (!req.user) {
            return res.status(401).json({
                message: 'Please log in first.'
            });
        }

        // Check whether user's role is allowed
        if (!allowedRoles.includes(req.user.role)) {
            return res.status(403).json({
                message: 'Access denied. You do not have permission.'
            });
        }

        // Allow authorized user to continue
        next();
    };
};

module.exports = authorizeRoles;
