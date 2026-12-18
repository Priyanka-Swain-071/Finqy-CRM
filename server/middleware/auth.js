const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { queryOne, execute } = require('../db');
const { parsePermissions, hasPermission } = require('../services/permissions');

const JWT_SECRET =
  process.env.JWT_SECRET ||
  (process.env.NODE_ENV === 'production'
    ? (() => {
      throw new Error('JWT_SECRET environment variable must be set in production.');
    })()
    : 'admin-panel-angular19-dev-secret-2026');
const ACCESS_TOKEN_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '15m';
const ACCESS_COOKIE_NAME = 'nexus_access_token';
const REFRESH_COOKIE_NAME = 'nexus_refresh_token';
const ACCESS_COOKIE_MAX_AGE_MS = 15 * 60 * 1000;
const REFRESH_TOKEN_TTL_DAYS = Math.max(1, Number(process.env.REFRESH_TOKEN_TTL_DAYS || 7));
const REFRESH_COOKIE_MAX_AGE_MS = REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000;

function parseCookies(cookieHeader) {
  const cookies = {};
  if (!cookieHeader || typeof cookieHeader !== 'string') return cookies;
  for (const part of cookieHeader.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx === -1) continue;
    const key = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1).trim();
    if (!key) continue;
    try {
      cookies[key] = decodeURIComponent(val);
    } catch {
      cookies[key] = val;
    }
  }
  return cookies;
}

function shouldUseSecureCookies(req) {
  if (process.env.COOKIE_SECURE !== undefined) {
    return process.env.COOKIE_SECURE === 'true';
  }
  return (
    process.env.NODE_ENV === 'production' ||
    Boolean(req?.secure) ||
    req?.headers?.['x-forwarded-proto'] === 'https'
  );
}

function setAuthCookies(req, res, accessToken, refreshToken) {
  const secure = shouldUseSecureCookies(req);
  res.cookie(ACCESS_COOKIE_NAME, accessToken, {
    httpOnly: true,
    secure,
    sameSite: 'strict',
    path: '/api',
    maxAge: ACCESS_COOKIE_MAX_AGE_MS,
  });
  if (refreshToken) {
    res.cookie(REFRESH_COOKIE_NAME, refreshToken, {
      httpOnly: true,
      secure,
      sameSite: 'strict',
      path: '/api/auth',
      maxAge: REFRESH_COOKIE_MAX_AGE_MS,
    });
  }
}

function clearAuthCookies(req, res) {
  const secure = shouldUseSecureCookies(req);
  res.clearCookie(ACCESS_COOKIE_NAME, {
    httpOnly: true,
    secure,
    sameSite: 'strict',
    path: '/api',
  });
  res.clearCookie(REFRESH_COOKIE_NAME, {
    httpOnly: true,
    secure,
    sameSite: 'strict',
    path: '/api/auth',
  });
}

function hashToken(rawToken) {
  return crypto.createHash('sha256').update(String(rawToken)).digest('hex');
}

async function createRefreshToken(userId) {
  const rawToken = crypto.randomBytes(48).toString('hex');
  const tokenHash = hashToken(rawToken);
  await execute(
    `INSERT INTO refresh_tokens (user_id, token_hash, expires_at)
     VALUES (?, ?, DATE_ADD(NOW(), INTERVAL ? DAY))`,
    [userId, tokenHash, REFRESH_TOKEN_TTL_DAYS]
  );
  return rawToken;
}

async function rotateRefreshToken(rawToken) {
  if (!rawToken) return null;
  const tokenHash = hashToken(rawToken);
  const existing = await queryOne(
    `SELECT id, user_id
     FROM refresh_tokens
     WHERE token_hash = ? AND revoked_at IS NULL AND expires_at > NOW()`,
    [tokenHash]
  );
  if (!existing) return null;

  await execute('UPDATE refresh_tokens SET revoked_at = NOW() WHERE id = ?', [existing.id]);
  const newRefreshToken = await createRefreshToken(existing.user_id);
  return { userId: existing.user_id, refreshToken: newRefreshToken };
}

async function revokeRefreshToken(rawToken) {
  if (!rawToken) return;
  const tokenHash = hashToken(rawToken);
  await execute('UPDATE refresh_tokens SET revoked_at = NOW() WHERE token_hash = ? AND revoked_at IS NULL', [
    tokenHash,
  ]);
}

async function revokeAllUserRefreshTokens(userId) {
  await execute('UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = ? AND revoked_at IS NULL', [userId]);
}

function validatePasswordStrength(password) {
  const pwd = String(password || '');
  if (pwd.length < 8) {
    return { valid: false, error: 'Password must be at least 8 characters long.' };
  }
  if (/\s/.test(pwd)) {
    return { valid: false, error: 'Password must not contain spaces.' };
  }
  if (!/[A-Z]/.test(pwd)) {
    return { valid: false, error: 'Password must include at least one uppercase letter.' };
  }
  if (!/[a-z]/.test(pwd)) {
    return { valid: false, error: 'Password must include at least one lowercase letter.' };
  }
  if (!/[0-9]/.test(pwd)) {
    return { valid: false, error: 'Password must include at least one number.' };
  }
  if (!/[^A-Za-z0-9]/.test(pwd)) {
    return { valid: false, error: 'Password must include at least one special character.' };
  }
  return { valid: true };
}

function hashPassword(plainPassword) {
  return bcrypt.hashSync(plainPassword, 10);
}

function verifyPassword(plainPassword, passwordHash) {
  return bcrypt.compareSync(plainPassword, passwordHash);
}

function signToken(user) {
  return jwt.sign({ sub: user.id }, JWT_SECRET, { expiresIn: ACCESS_TOKEN_EXPIRES_IN });
}

function verifyAccessToken(token) {
  if (!token) return null;
  try {
    return jwt.verify(token, JWT_SECRET);
  } catch {
    return null;
  }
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
  const cookies = parseCookies(req.headers.cookie);
  const header = req.headers.authorization || '';
  const bearerToken = header.startsWith('Bearer ') ? header.slice(7).trim() : null;
  const token = cookies[ACCESS_COOKIE_NAME] || bearerToken;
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
  ACCESS_COOKIE_NAME,
  REFRESH_COOKIE_NAME,
  parseCookies,
  setAuthCookies,
  clearAuthCookies,
  createRefreshToken,
  rotateRefreshToken,
  revokeRefreshToken,
  revokeAllUserRefreshTokens,
  hashToken,
  validatePasswordStrength,
  hashPassword,
  verifyPassword,
  signToken,
  verifyAccessToken,
  loadAuthenticatedUser,
  requireAuth,
  requireAdmin,
  requireHr,
  requirePermission,
};
