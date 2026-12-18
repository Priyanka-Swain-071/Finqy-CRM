const crypto = require('node:crypto');
const express = require('express');
const rateLimit = require('express-rate-limit');
const { query, queryOne, execute, withTransaction } = require('../db');
const {
  ACCESS_COOKIE_NAME,
  REFRESH_COOKIE_NAME,
  parseCookies,
  hashToken,
  validatePasswordStrength,
  hashPassword,
  verifyPassword,
  signToken,
  verifyAccessToken,
  createRefreshToken,
  rotateRefreshToken,
  revokeRefreshToken,
  revokeAllUserRefreshTokens,
  setAuthCookies,
  clearAuthCookies,
  loadAuthenticatedUser,
  requireAuth,
} = require('../middleware/auth');
const { asyncHandler } = require('../middleware/asyncHandler');
const { getDownlineUserIds } = require('../services/hierarchy');

const router = express.Router();

const LOGIN_RATE_LIMIT_WINDOW_MS = Math.max(
  1000,
  Number(process.env.LOGIN_RATE_LIMIT_WINDOW_MS || 15 * 60 * 1000)
);
const LOGIN_RATE_LIMIT_MAX = Math.max(1, Number(process.env.LOGIN_RATE_LIMIT_MAX || 10));
const RESET_RATE_LIMIT_MAX = Math.max(1, Number(process.env.RESET_RATE_LIMIT_MAX || 10));

const loginRateLimiter = rateLimit({
  windowMs: LOGIN_RATE_LIMIT_WINDOW_MS,
  limit: LOGIN_RATE_LIMIT_MAX,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: 'Too many failed login attempts from this IP. Please try again after 15 minutes.',
  },
});

const passwordResetRateLimiter = rateLimit({
  windowMs: LOGIN_RATE_LIMIT_WINDOW_MS,
  limit: RESET_RATE_LIMIT_MAX,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: 'Too many password reset requests from this IP. Please try again after 15 minutes.',
  },
});

router.post(
  '/login',
  loginRateLimiter,
  asyncHandler(async (req, res) => {
    const { email, password } = req.body || {};
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required.' });
    }

    const userRow = await queryOne(
      'SELECT id, password_hash, is_active FROM users WHERE LOWER(email) = LOWER(?)',
      [String(email).trim()]
    );

    if (!userRow || !verifyPassword(String(password), userRow.password_hash)) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    if (userRow.is_active === 0) {
      return res.status(403).json({
        error:
          'Your portal ID is currently inactive. Ask your reporting manager to raise an HR activation request.',
      });
    }

    const existingCookies = parseCookies(req.headers.cookie);
    if (existingCookies[REFRESH_COOKIE_NAME]) {
      await revokeRefreshToken(existingCookies[REFRESH_COOKIE_NAME]);
    }

    const user = await loadAuthenticatedUser(userRow.id);
    const accessToken = signToken(user);
    const refreshToken = await createRefreshToken(user.id);
    setAuthCookies(req, res, accessToken, refreshToken);
    return res.json({ user });
  })
);

router.post(
  '/refresh',
  asyncHandler(async (req, res) => {
    const cookies = parseCookies(req.headers.cookie);
    const rawRefresh = cookies[REFRESH_COOKIE_NAME];
    if (!rawRefresh) {
      clearAuthCookies(req, res);
      return res.status(401).json({ error: 'Refresh token missing. Please log in again.' });
    }

    const rotated = await rotateRefreshToken(rawRefresh);
    if (!rotated) {
      clearAuthCookies(req, res);
      return res.status(401).json({ error: 'Refresh token is invalid, expired, or revoked.' });
    }

    const user = await loadAuthenticatedUser(rotated.userId);
    if (!user || !user.isActive) {
      await revokeAllUserRefreshTokens(rotated.userId);
      clearAuthCookies(req, res);
      return res.status(401).json({ error: 'User account is inactive or no longer exists.' });
    }

    const accessToken = signToken(user);
    setAuthCookies(req, res, accessToken, rotated.refreshToken);
    return res.json({ user });
  })
);

router.post(
  '/logout',
  asyncHandler(async (req, res) => {
    const cookies = parseCookies(req.headers.cookie);
    if (cookies[REFRESH_COOKIE_NAME]) {
      await revokeRefreshToken(cookies[REFRESH_COOKIE_NAME]);
    }
    clearAuthCookies(req, res);
    return res.json({ message: 'Logged out successfully.' });
  })
);

router.post(
  '/logout-all',
  requireAuth,
  asyncHandler(async (req, res) => {
    await revokeAllUserRefreshTokens(req.user.id);
    clearAuthCookies(req, res);
    return res.json({ message: 'All sessions have been revoked.' });
  })
);

router.post(
  '/change-password',
  requireAuth,
  asyncHandler(async (req, res) => {
    const { currentPassword, newPassword } = req.body || {};
    if (!currentPassword || !newPassword) {
      return res.status(400).json({ error: 'Current password and new password are required.' });
    }

    const userRow = await queryOne('SELECT id, password_hash FROM users WHERE id = ?', [req.user.id]);
    if (!userRow || !verifyPassword(String(currentPassword), userRow.password_hash)) {
      return res.status(400).json({ error: 'Current password is incorrect.' });
    }

    if (String(currentPassword) === String(newPassword)) {
      return res.status(400).json({ error: 'New password must be different from your current password.' });
    }

    const strength = validatePasswordStrength(newPassword);
    if (!strength.valid) {
      return res.status(400).json({ error: strength.error });
    }

    const nextHash = hashPassword(String(newPassword));
    await execute('UPDATE users SET password_hash = ?, updated_at = NOW() WHERE id = ?', [
      nextHash,
      req.user.id,
    ]);

    // Revoke all other sessions and issue fresh cookies for the current session
    await revokeAllUserRefreshTokens(req.user.id);
    const accessToken = signToken(req.user);
    const refreshToken = await createRefreshToken(req.user.id);
    setAuthCookies(req, res, accessToken, refreshToken);

    return res.json({ message: 'Password changed successfully. Other sessions have been signed out.' });
  })
);

router.post(
  '/forgot-password',
  passwordResetRateLimiter,
  asyncHandler(async (req, res) => {
    const email = String(req.body?.email || '').trim();
    if (!email) {
      return res.status(400).json({ error: 'Email address is required.' });
    }

    const genericMessage =
      'If an active account matches that email, a password reset token has been generated (valid for 15 minutes).';

    const userRow = await queryOne(
      'SELECT id, email, is_active FROM users WHERE LOWER(email) = LOWER(?)',
      [email]
    );

    if (!userRow || userRow.is_active === 0) {
      return res.json({ message: genericMessage });
    }

    const rawToken = crypto.randomBytes(16).toString('hex');
    const tokenHash = hashToken(rawToken);

    await withTransaction(async (conn) => {
      await execute(
        'UPDATE password_reset_tokens SET used_at = NOW() WHERE user_id = ? AND used_at IS NULL',
        [userRow.id],
        conn
      );
      await execute(
        `INSERT INTO password_reset_tokens (user_id, token_hash, expires_at)
         VALUES (?, ?, DATE_ADD(NOW(), INTERVAL 15 MINUTE))`,
        [userRow.id, tokenHash],
        conn
      );
    });

    const payload = { message: genericMessage };
    if (process.env.NODE_ENV !== 'production') {
      payload.devResetToken = rawToken;
    }
    return res.json(payload);
  })
);

router.post(
  '/reset-password',
  passwordResetRateLimiter,
  asyncHandler(async (req, res) => {
    const email = String(req.body?.email || '').trim();
    const token = String(req.body?.token || '').trim();
    const newPassword = String(req.body?.newPassword || '');

    if (!email || !token || !newPassword) {
      return res.status(400).json({ error: 'Email, reset token, and new password are required.' });
    }

    const strength = validatePasswordStrength(newPassword);
    if (!strength.valid) {
      return res.status(400).json({ error: strength.error });
    }

    const tokenHash = hashToken(token);
    const resetRow = await queryOne(
      `SELECT t.id AS token_id, t.user_id, u.is_active
       FROM password_reset_tokens t
       JOIN users u ON u.id = t.user_id
       WHERE LOWER(u.email) = LOWER(?)
         AND t.token_hash = ?
         AND t.used_at IS NULL
         AND t.expires_at > NOW()`,
      [email, tokenHash]
    );

    if (!resetRow || resetRow.is_active === 0) {
      return res.status(400).json({ error: 'Reset token is invalid or has expired.' });
    }

    const nextHash = hashPassword(newPassword);
    await withTransaction(async (conn) => {
      await execute('UPDATE password_reset_tokens SET used_at = NOW() WHERE id = ?', [resetRow.token_id], conn);
      await execute('UPDATE users SET password_hash = ?, updated_at = NOW() WHERE id = ?', [
        nextHash,
        resetRow.user_id,
      ], conn);
      await execute('UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = ? AND revoked_at IS NULL', [
        resetRow.user_id,
      ], conn);
    });

    return res.json({ message: 'Password reset successfully. You can now sign in with your new password.' });
  })
);

router.get(
  '/session',
  asyncHandler(async (req, res) => {
    const cookies = parseCookies(req.headers.cookie);
    let user = null;

    const accessPayload = verifyAccessToken(cookies[ACCESS_COOKIE_NAME]);
    if (accessPayload?.sub) {
      const loaded = await loadAuthenticatedUser(accessPayload.sub);
      if (loaded?.isActive) {
        user = loaded;
      }
    }

    if (!user && cookies[REFRESH_COOKIE_NAME]) {
      const rotated = await rotateRefreshToken(cookies[REFRESH_COOKIE_NAME]);
      if (rotated) {
        const loaded = await loadAuthenticatedUser(rotated.userId);
        if (loaded?.isActive) {
          const accessToken = signToken(loaded);
          setAuthCookies(req, res, accessToken, rotated.refreshToken);
          user = loaded;
        } else {
          await revokeAllUserRefreshTokens(rotated.userId);
          clearAuthCookies(req, res);
        }
      } else {
        clearAuthCookies(req, res);
      }
    }

    if (!user) {
      return res.json({ authenticated: false, user: null, unreadNotifications: 0 });
    }

    const unreadRow = await queryOne(
      'SELECT COUNT(*) AS count FROM notifications WHERE user_id = ? AND is_read = 0',
      [user.id]
    );

    return res.json({
      authenticated: true,
      user,
      unreadNotifications: unreadRow ? Number(unreadRow.count) : 0,
    });
  })
);

router.get(
  '/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    const unreadRow = await queryOne(
      'SELECT COUNT(*) AS count FROM notifications WHERE user_id = ? AND is_read = 0',
      [req.user.id]
    );

    res.json({
      user: req.user,
      unreadNotifications: unreadRow ? Number(unreadRow.count) : 0,
    });
  })
);

router.get(
  '/demo-accounts',
  requireAuth,
  asyncHandler(async (req, res) => {
    const isFullAccess =
      Boolean(req.user.isAdmin) ||
      Boolean(req.user.isHr) ||
      String(req.user.roleName || '').trim().toUpperCase() === 'BH';

    const isSalesManager = req.user.team === 'Sales' && Number(req.user.roleLevel || 0) > 1;
    if (!isFullAccess && !isSalesManager) {
      return res.status(403).json({
        error: 'Switch Persona is only available to Admin, HR, and Sales managers with reporting teams.',
      });
    }

    const rows = await query(
      `SELECT u.id, u.name, u.email, u.is_active,
              r.name AS role_name, r.team, r.is_admin, r.is_hr,
              c.name AS city_name, l.name AS location_name
       FROM users u
       JOIN roles r ON r.id = u.role_id
       LEFT JOIN cities c ON c.id = u.city_id
       LEFT JOIN locations l ON l.id = u.location_id
       ORDER BY r.is_admin DESC, r.is_hr DESC, r.team ASC, r.level DESC, u.id ASC`
    );

    let scopedRows = rows;
    if (!isFullAccess) {
      const allowedIds = await getDownlineUserIds(req.user.id, true);
      scopedRows = rows.filter((r) => allowedIds.has(r.id));
    }

    res.json({
      defaultPassword: 'Password@123',
      accounts: scopedRows.map((r) => ({
        id: r.id,
        name: r.name,
        email: r.email,
        isActive: Boolean(r.is_active),
        roleName: r.role_name,
        team: r.team,
        isAdmin: Boolean(r.is_admin),
        isHr: Boolean(r.is_hr),
        cityName: r.city_name,
        locationName: r.location_name,
      })),
    });
  })
);

module.exports = router;
