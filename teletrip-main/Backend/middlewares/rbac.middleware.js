const ROLE_PRESETS = {
  super_admin: {
    label: 'Super Admin',
    description: 'Full unrestricted access including team roles & system settings.',
    permissions: ['*'],
  },
  admin: {
    label: 'Admin',
    description: 'Full operational access across bookings, CMS, pricing & settings.',
    permissions: ['*'],
  },
  content_editor: {
    label: 'Content Editor',
    description: 'Manage Promotions, Static Pages, Media Library, Hero & Branding.',
    permissions: ['cms:read', 'cms:write', 'media:write', 'pages:write', 'settings:storefront'],
  },
  support_agent: {
    label: 'Support Agent',
    description: 'Manage customer bookings, support tickets & view user accounts.',
    permissions: ['bookings:read', 'bookings:write', 'support:read', 'support:write', 'users:read'],
  },
};

function getEffectivePermissions(user) {
  const role = user?.role || 'user';
  const preset = ROLE_PRESETS[role]?.permissions || [];
  const custom = Array.isArray(user?.permissions) ? user.permissions : [];
  return Array.from(new Set([...preset, ...custom]));
}

function hasPermission(user, permission) {
  const perms = getEffectivePermissions(user);
  return perms.includes('*') || perms.includes(permission);
}

function requirePermission(permission) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }
    if (hasPermission(req.user, permission)) {
      return next();
    }
    return res.status(403).json({
      success: false,
      message: `Permission denied: requires "${permission}"`,
      role: req.user.role,
    });
  };
}

module.exports = {
  ROLE_PRESETS,
  getEffectivePermissions,
  hasPermission,
  requirePermission,
};
