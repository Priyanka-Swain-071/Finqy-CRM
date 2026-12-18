const express = require('express');
const { query, queryOne } = require('../db');
const {
  ACCESS_COOKIE_NAME,
  REFRESH_COOKIE_NAME,
  parseCookies,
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

router.post(
  '/login',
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
