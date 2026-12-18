const express = require('express');
const { query, queryOne } = require('../db');
const { verifyPassword, signToken, loadAuthenticatedUser, requireAuth } = require('../middleware/auth');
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

    const user = await loadAuthenticatedUser(userRow.id);
    const token = signToken(user);
    return res.json({ token, user });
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
