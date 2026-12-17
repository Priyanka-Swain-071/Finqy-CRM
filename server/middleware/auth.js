const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { queryOne } = require('../db');
const { parsePermissions, hasPermission } = require('../services/permissions');

const JWT_SECRET =
  process.env.JWT_SECRET ||
  (process.env.NODE_ENV === 'production'
    ? (() => {
        throw new Error('JWT_SECRET environment variable must be set in production.');
      })()
    : 'admin-panel-angular19-dev-secret-2026');
const JWT_EXPIRES_IN = '12h';

function hashPassword(plainPassword) {
  return bcrypt.hashSync(plainPassword, 10);
}

function verifyPassword(plainPassword, passwordHash) {
  return bcrypt.compareSync(plainPassword, passwordHash);
}

function signToken(user) {
  return jwt.sign({ sub: user.id }, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN });
}

async function loadAuthenticatedUser(userId) {
  const row = await queryOne(
    `SELECT u.id, u.name, u.email, u.phone, u.role_id, u.reporting_to_id,
            u.city_id, u.location_id, u.is_active,
            r.name AS role_name, r.team AS role_team, r.level AS role_level,
            r.is_admin, r.is_hr, r.reports_to_role_id, r.permissions AS role_permissions,
            c.name AS city_name, l.name AS location_name,
            m.name AS reporting_to_name
     FROM users u
     JOIN roles r ON r.id = u.role_id
     LEFT JOIN cities c ON c.id = u.city_id
     LEFT JOIN locations l ON l.id = u.location_id
     LEFT JOIN users m ON m.id = u.reporting_to_id
     WHERE u.id = ?`,
    [userId]
  );

  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    phone: row.phone,
    roleId: row.role_id,
    roleName: row.role_name,
    team: row.role_team,
    roleLevel: row.role_level,
    reportsToRoleId: row.reports_to_role_id,
    reportingToId: row.reporting_to_id,
    reportingToName: row.reporting_to_name,
    cityId: row.city_id,
    cityName: row.city_name,
    locationId: row.location_id,
    locationName: row.location_name,
    isActive: Boolean(row.is_active),
    isAdmin: Boolean(row.is_admin),
    isHr: Boolean(row.is_hr),
    permissions: parsePermissions(row.role_permissions),
  };
}

async function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : null;
  if (!token) {
    return res.status(401).json({ error: 'Authentication required. Please log in.' });
  }

  try {
    const payload = jwt.verify(token, JWT_SECRET);
    const user = await loadAuthenticatedUser(payload.sub);
    if (!user) {
      return res.status(401).json({ error: 'User account not found.' });
    }
    if (!user.isActive) {
      return res.status(403).json({
        error: 'Your portal ID is inactive. Contact your reporting manager for HR activation.',
      });
    }
    req.user = user;
    next();
  } catch (err) {
    if (err.name === 'JsonWebTokenError' || err.name === 'TokenExpiredError') {
      return res.status(401).json({ error: 'Invalid or expired session token.' });
    }
    next(err);
  }
}

function requireAdmin(req, res, next) {
  if (!req.user?.isAdmin) {
    return res.status(403).json({
      error: 'Forbidden: Only administrators can access this resource.',
    });
  }
  next();
}

function requireHr(req, res, next) {
  if (!req.user?.isHr) {
    return res.status(403).json({
      error: 'Forbidden: Only HR users can perform verification actions.',
    });
  }
  next();
}

function requirePermission(moduleName, actionName) {
  return (req, res, next) => {
    if (!hasPermission(req.user, moduleName, actionName)) {
      return res.status(403).json({
        error: `Forbidden: Your role "${req.user?.roleName || 'Unknown'}" does not have "${moduleName}:${actionName}" permission.`,
      });
    }
    next();
  };
}

module.exports = {
  hashPassword,
  verifyPassword,
  signToken,
  loadAuthenticatedUser,
  requireAuth,
  requireAdmin,
  requireHr,
  requirePermission,
};
