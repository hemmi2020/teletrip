const userModel = require('../models/user.model');
const jwt = require('jsonwebtoken');
const blacklistTokenModel = require('../models/blacklistToken.model');
const { getCachedRiskGuardSettingsSync } = require('../utils/riskGuard.util');

function checkMandatoryAdmin2FA(req, res, isAdminOnlyGuard = false) {
    if (!isAdminOnlyGuard || !req.user) return false;
    if (!['admin', 'super_admin'].includes(req.user.role)) return false;
    const riskSettings = getCachedRiskGuardSettingsSync();
    if (riskSettings?.requireAdmin2FA === true && !req.user.twoFactorEnabled) {
        res.status(403).json({
            success: false,
            code: 'ADMIN_2FA_REQUIRED',
            message: 'Two-Factor Authentication (2FA) is required for Admin accounts. Please enable 2FA in your Account Security settings.'
        });
        return true;
    }
    return false;
}

const authUser = async (req, res, next) => {
    try {
        if (!process.env.JWT_SECRET) {
            return res.status(500).json({ message: 'Authentication service is not configured' });
        }

        // Get token from cookie (adminToken or token) or Authorization header
        const token = (req.cookies?.adminToken) || (req.cookies?.token) || 
                      (req.headers.authorization?.startsWith('Bearer ') ?
                       req.headers.authorization.split(' ')[1] : null);

        if (!token) {
            return res.status(401).json({ message: 'No token provided' });
        }

        // Validate token format
        if (typeof token !== 'string' || token.split('.').length !== 3) {
            return res.status(401).json({ message: 'Invalid token format' });
        }

        // Check if token is blacklisted
        const isBlacklisted = await blacklistTokenModel.findOne({ token });
        if (isBlacklisted) {
            return res.status(401).json({ message: 'Token has been revoked' });
        }

        // Verify token and get user
        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        const user = await userModel.findById(decoded._id);

        if (!user) {
            return res.status(401).json({ message: 'User not found' });
        }

        if (user.isDeleted || (user.status && user.status !== 'active')) {
            return res.status(403).json({ message: 'Account is not active' });
        }

        if (typeof user.isPasswordChangedAfter === 'function' && user.isPasswordChangedAfter(decoded.iat)) {
            return res.status(401).json({ message: 'Token invalidated due to password change' });
        }

        const currentTv = user.tokenVersion || 0;
        if ((typeof decoded.tv === 'number' && decoded.tv !== currentTv) || (currentTv > 0 && decoded.tv === undefined)) {
            return res.status(401).json({ message: 'Session revoked. Please sign in again.' });
        }

        req.user = user;
        next();

    } catch (err) {
        console.error('Auth error:', err.message);

        if (err.name === 'JsonWebTokenError') {
            return res.status(401).json({ message: 'Invalid token' });
        } else if (err.name === 'TokenExpiredError') {
            return res.status(401).json({ message: 'Token expired' });
        }

        return res.status(401).json({ message: 'Authentication failed' });
    }
};

const requireRole = (roles) => {
    return (req, res, next) => {
        if (!req.user) {
            return res.status(401).json({ message: 'Access denied. Authentication required.' });
        }

        // Check if user has role field, if not assume 'user' role
        const userRole = req.user.role || 'user';
        
        if (!roles.includes(userRole)) {
            return res.status(403).json({ 
                message: 'Access denied. Insufficient permissions.',
                required: roles,
                current: userRole
            });
        }

        const isAdminOnly = roles.some(r => ['admin', 'super_admin'].includes(r)) && !roles.includes('user');
        if (checkMandatoryAdmin2FA(req, res, isAdminOnly)) return;

        next();
    };
};

// Add optional authentication (doesn't fail if no token)
const optionalAuth = async (req, res, next) => {
    try {
        if (!process.env.JWT_SECRET) {
            return next();
        }

        const token = (req.cookies?.token) || 
                      (req.headers.authorization?.startsWith('Bearer ') ?
                       req.headers.authorization.split(' ')[1] : null);

        if (token && typeof token === 'string' && token.split('.').length === 3) {
            // Check if token is blacklisted
            const isBlacklisted = await blacklistTokenModel.findOne({ token });
            if (!isBlacklisted) {
                // Verify token and get user
                const decoded = jwt.verify(token, process.env.JWT_SECRET);
                const user = await userModel.findById(decoded._id);
                
                if (
                    user &&
                    !user.isDeleted &&
                    (!user.status || user.status === 'active') &&
                    !(typeof user.isPasswordChangedAfter === 'function' && user.isPasswordChangedAfter(decoded.iat)) &&
                    !((typeof decoded.tv === 'number' && decoded.tv !== (user.tokenVersion || 0)) || ((user.tokenVersion || 0) > 0 && decoded.tv === undefined))
                ) {
                    req.user = user;
                }
            }
        }
    } catch (error) {
        // Ignore errors for optional auth
        console.log('Optional auth failed:', error.message);
    }
    
    next();
};
 
// Admin authentication middleware
const authenticateAdmin = async (req, res, next) => {
    try {
        if (!process.env.JWT_SECRET) {
            return res.status(500).json({ message: 'Authentication service is not configured' });
        }

        const token = req.cookies?.adminToken || req.cookies?.token || 
                      (req.headers.authorization?.startsWith('Bearer ') ?
                       req.headers.authorization.split(' ')[1] : null);

        if (!token) {
            return res.status(401).json({ message: 'No token provided' });
        }

        if (typeof token !== 'string' || token.split('.').length !== 3) {
            return res.status(401).json({ message: 'Invalid token format' });
        }

        const isBlacklisted = await blacklistTokenModel.findOne({ token });
        if (isBlacklisted) {
            return res.status(401).json({ message: 'Token has been revoked' });
        }

        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        const user = await userModel.findById(decoded._id);

        if (!user) {
            return res.status(401).json({ message: 'User not found' });
        }

        if (user.isDeleted || (user.status && user.status !== 'active')) {
            return res.status(403).json({ message: 'Account is not active' });
        }

        if (typeof user.isPasswordChangedAfter === 'function' && user.isPasswordChangedAfter(decoded.iat)) {
            return res.status(401).json({ message: 'Token invalidated due to password change' });
        }

        const currentTv = user.tokenVersion || 0;
        if ((typeof decoded.tv === 'number' && decoded.tv !== currentTv) || (currentTv > 0 && decoded.tv === undefined)) {
            return res.status(401).json({ message: 'Session revoked. Please sign in again.' });
        }

        const ALLOWED_ADMIN_ROLES = ['admin', 'super_admin', 'content_editor', 'support_agent'];
        if (!ALLOWED_ADMIN_ROLES.includes(user.role)) {
            return res.status(403).json({ message: 'Access denied. Admin team role required.' });
        }

        req.user = user;
        if (checkMandatoryAdmin2FA(req, res, true)) return;
        next();
    } catch (err) {
        console.error('Admin auth error:', err.message);
        if (err.name === 'JsonWebTokenError') {
            return res.status(401).json({ message: 'Invalid token' });
        } else if (err.name === 'TokenExpiredError') {
            return res.status(401).json({ message: 'Token expired' });
        }
        return res.status(401).json({ message: 'Authentication failed' });
    }
};

// Standardized middleware array for admin routes
const requireAdmin = [authUser, requireRole(['admin', 'super_admin', 'content_editor', 'support_agent'])];
// Strict middleware for destructive / user-account-mutating admin routes
const requireSuperOrAdmin = [authUser, requireRole(['admin', 'super_admin'])];

module.exports = { authUser, requireRole, optionalAuth, authenticateAdmin, requireAdmin, requireSuperOrAdmin };
