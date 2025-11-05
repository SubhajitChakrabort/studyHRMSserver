const jwt = require('jsonwebtoken');

module.exports = function(req, res, next) {
    // Get token from headers or query (support iframe GET queries)
    let token = req.header('x-auth-token') || req.query.token || req.query['x-auth-token'] || req.header('authorization');
    if (token && typeof token === 'string' && token.toLowerCase().startsWith('bearer ')) {
        token = token.slice(7);
    }

    // Check if no token
    if (!token) {
        return res.status(401).json({ success: false, message: 'No token, authorization denied' });
    }

    // Verify token
    try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET || 'CITMCA2026MINORPROJECT');
        
        // Check if user is admin
        if (decoded.user.role !== 'admin') {
            return res.status(403).json({ success: false, message: 'Not authorized' });
        }
        
        req.user = decoded.user;
        next();
    } catch (err) {
        res.status(401).json({ success: false, message: 'Token is not valid' });
    }
};
