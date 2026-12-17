const express = require('express');
const { getDb } = require('../db');
const { verifyPassword, signToken, loadAuthenticatedUser, requireAuth } = require('../middleware/auth');

const router = express.Router();

router.post('/login', (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required.' });
  }

  const db = getDb();
  const userRow = db
    .prepare('SELECT id, password_hash, is_active FROM users WHERE LOWER(email) = LOWER(?)')
    .get(String(email).trim());

  if (!userRow || !verifyPassword(String(password), userRow.password_hash)) {
    return res.status(401).json({ error: 'Invalid email or password.' });
  }

  if (userRow.is_active === 0) {
    return res.status(403).json({
      error:
        'Your portal ID is currently inactive. Ask your reporting manager to raise an HR activation request.',
    });
  }

  const user = loadAuthenticatedUser(db, userRow.id);
  const token = signToken(user);
  return res.json({ token, user });
});

router.get('/me', requireAuth, (req, res) => {
  const db = getDb();
  const unreadRow = db
    .prepare('SELECT COUNT(*) AS count FROM notifications WHERE user_id = ? AND is_read = 0')
    .get(req.user.id);

  res.json({
    user: req.user,
    unreadNotifications: unreadRow ? unreadRow.count : 0,
  });
});

// Public demo directory (no passwords or secrets exposed) for quick persona switching during demo
router.get('/demo-accounts', (req, res) => {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT u.id, u.name, u.email, u.is_active,
              r.name AS role_name, r.team, r.is_admin, r.is_hr,
              c.name AS city_name, l.name AS location_name
       FROM users u
       JOIN roles r ON r.id = u.role_id
       LEFT JOIN cities c ON c.id = u.city_id
       LEFT JOIN locations l ON l.id = u.location_id
       ORDER BY r.is_admin DESC, r.is_hr DESC, r.team ASC, r.level DESC, u.id ASC`
    )
    .all();

  res.json({
    defaultPassword: 'Password@123',
    accounts: rows.map((r) => ({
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
});

module.exports = router;

