const express = require('express');
const { getDb } = require('../db');
const { requireAuth } = require('../middleware/auth');
const {
  lookupOperationUsersForSalesUser,
  getVisibleLeadsForUser,
} = require('../services/leadVisibility');
const { getDownlineUserIds } = require('../services/hierarchy');

const router = express.Router();

router.use(requireAuth);

router.get('/', (req, res) => {
  const db = getDb();
  const leads = getVisibleLeadsForUser(db, req.user);

  // Also return all sales users for the Lead Visibility Lookup Explorer
  const salesUsers = db
    .prepare(
      `SELECT u.id, u.name, u.email, u.is_active, r.name AS role_name,
              c.name AS city_name, l.name AS location_name
       FROM users u
       JOIN roles r ON r.id = u.role_id
       LEFT JOIN cities c ON c.id = u.city_id
       LEFT JOIN locations l ON l.id = c.location_id
       WHERE r.team = 'Sales'
       ORDER BY r.level ASC, u.name ASC`
    )
    .all();

  res.json({
    leads,
    salesUsers: salesUsers.map((s) => ({
      id: s.id,
      name: s.name,
      email: s.email,
      roleName: s.role_name,
      cityName: s.city_name,
      locationName: s.location_name,
      isActive: Boolean(s.is_active),
    })),
  });
});

// Reusable lookup endpoint: Sales user -> City -> Location -> Operation users
router.get('/visibility-lookup/:salesUserId', (req, res) => {
  const db = getDb();
  const salesUserId = Number(req.params.salesUserId);
  const result = lookupOperationUsersForSalesUser(db, salesUserId);
  if (!result.salesUser) {
    return res.status(404).json({ error: 'Sales user not found.' });
  }
  res.json(result);
});

router.post('/', (req, res) => {
  const db = getDb();
  const customerName = String(req.body?.customerName || '').trim();
  const customerPhone = String(req.body?.customerPhone || '').trim();
  const productName = String(req.body?.productName || '').trim();
  const amount = Number(req.body?.amount || 0);
  const stage = String(req.body?.stage || 'New').trim();
  const ownerUserId = Number(req.body?.ownerUserId || req.user.id);

  if (!customerName || !customerPhone || !productName) {
    return res.status(400).json({ error: 'Customer name, phone, and product are required.' });
  }

  const owner = db
    .prepare(
      'SELECT u.id, u.name, r.team FROM users u JOIN roles r ON r.id = u.role_id WHERE u.id = ?'
    )
    .get(ownerUserId);

  if (!owner || owner.team !== 'Sales') {
    return res.status(400).json({ error: 'Lead owner must be a Sales team user.' });
  }

  if (!req.user.isAdmin) {
    const downline = getDownlineUserIds(db, req.user.id, true);
    if (!downline.has(ownerUserId)) {
      return res.status(403).json({
        error: 'You can only assign leads to yourself or sales users in your downline.',
      });
    }
  }

  const code = `LD-${Math.floor(1000 + Math.random() * 9000)}`;
  const ins = db
    .prepare(
      `INSERT INTO leads (lead_code, customer_name, customer_phone, product_name, amount, stage, owner_user_id)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .run(code, customerName, customerPhone, productName, amount, stage, ownerUserId);

  res.status(201).json({
    message: `Demo lead ${code} created for ${owner.name}.`,
    leadId: Number(ins.lastInsertRowid),
  });
});

module.exports = router;

