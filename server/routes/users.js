const express = require('express');
const { getDb } = require('../db');
const { hashPassword, requireAuth, requireAdmin } = require('../middleware/auth');

const router = express.Router();

function formatUserRow(r) {
  return {
    id: r.id,
    name: r.name,
    email: r.email,
    phone: r.phone,
    roleId: r.role_id,
    roleName: r.role_name,
    team: r.role_team,
    roleLevel: r.role_level,
    reportsToRoleId: r.reports_to_role_id,
    reportingToId: r.reporting_to_id,
    reportingToName: r.reporting_to_name,
    cityId: r.city_id,
    cityName: r.city_name,
    stateName: r.state_name,
    locationId: r.location_id,
    locationName: r.location_name,
    derivedLocationName: r.city_location_name || r.location_name || null,
    isActive: Boolean(r.is_active),
    isAdmin: Boolean(r.is_admin),
    isHr: Boolean(r.is_hr),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

const USER_SELECT_SQL = `
  SELECT u.*, r.name AS role_name, r.team AS role_team, r.level AS role_level,
         r.is_admin, r.is_hr, r.reports_to_role_id,
         m.name AS reporting_to_name,
         c.name AS city_name, s.name AS state_name,
         cl.name AS city_location_name,
         l.name AS location_name
  FROM users u
  JOIN roles r ON r.id = u.role_id
  LEFT JOIN users m ON m.id = u.reporting_to_id
  LEFT JOIN cities c ON c.id = u.city_id
  LEFT JOIN states s ON s.id = c.state_id
  LEFT JOIN locations cl ON cl.id = c.location_id
  LEFT JOIN locations l ON l.id = u.location_id
`;

function validateAndNormalizeUserPayload(db, body, existingUserId = null) {
  const name = String(body.name || '').trim();
  const email = String(body.email || '').trim().toLowerCase();
  const phone = String(body.phone || '').trim();
  const password = body.password !== undefined ? String(body.password) : '';
  const roleId = Number(body.roleId);
  const reportingToId = body.reportingToId ? Number(body.reportingToId) : null;
  const rawCityId = body.cityId ? Number(body.cityId) : null;
  const rawLocationId = body.locationId ? Number(body.locationId) : null;
  const isActive = body.isActive === undefined ? true : Boolean(body.isActive);

  if (!name) return { status: 400, error: 'Name is required.' };
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { status: 400, error: 'A valid email address is required.' };
  }
  if (!phone || phone.length < 7) {
    return { status: 400, error: 'A valid phone number (at least 7 digits) is required.' };
  }
  if (!existingUserId && password.length < 6) {
    return { status: 400, error: 'Password is required and must be at least 6 characters.' };
  }
  if (existingUserId && password && password.length < 6) {
    return { status: 400, error: 'New password must be at least 6 characters.' };
  }
  if (!roleId) {
    return { status: 400, error: 'Role is required.' };
  }

  // Unique email & phone checks
  const dupEmail = db
    .prepare('SELECT id FROM users WHERE LOWER(email) = LOWER(?) AND (? IS NULL OR id != ?)')
    .get(email, existingUserId, existingUserId);
  if (dupEmail) {
    return { status: 409, error: `A user with email "${email}" already exists.` };
  }

  const dupPhone = db
    .prepare('SELECT id FROM users WHERE phone = ? AND (? IS NULL OR id != ?)')
    .get(phone, existingUserId, existingUserId);
  if (dupPhone) {
    return { status: 409, error: `A user with phone "${phone}" already exists.` };
  }

  const role = db.prepare('SELECT * FROM roles WHERE id = ?').get(roleId);
  if (!role) {
    return { status: 400, error: 'Selected role does not exist.' };
  }
  if (!role.is_active) {
    return { status: 400, error: `Role "${role.name}" is inactive and cannot be assigned.` };
  }

  // Team -> City vs Location enforcement
  let cityId = null;
  let locationId = null;

  if (role.team === 'Sales') {
    if (!rawCityId) {
      return { status: 400, error: `Role "${role.name}" belongs to Sales team and must be mapped to a City.` };
    }
    const city = db.prepare('SELECT id, is_active FROM cities WHERE id = ?').get(rawCityId);
    if (!city) return { status: 400, error: 'Selected city does not exist.' };
    if (!city.is_active) return { status: 400, error: 'Selected city is inactive.' };
    cityId = rawCityId;
    locationId = null;
  } else if (role.team === 'Operation') {
    if (!rawLocationId) {
      return { status: 400, error: `Role "${role.name}" belongs to Operation team and must be mapped to a Location.` };
    }
    const loc = db.prepare('SELECT id, is_active FROM locations WHERE id = ?').get(rawLocationId);
    if (!loc) return { status: 400, error: 'Selected location does not exist.' };
    if (!loc.is_active) return { status: 400, error: 'Selected location is inactive.' };
    locationId = rawLocationId;
    cityId = null;
  }

  // Reporting-to parent role rule
  if (reportingToId && existingUserId && reportingToId === existingUserId) {
    return { status: 400, error: 'A user cannot report to themselves.' };
  }

  if (role.reports_to_role_id) {
    if (!reportingToId) {
      const parentRole = db.prepare('SELECT name FROM roles WHERE id = ?').get(role.reports_to_role_id);
      return {
        status: 400,
        error: `Reporting to is required and must hold the parent role "${parentRole ? parentRole.name : 'Parent'}".`,
      };
    }
    const manager = db
      .prepare('SELECT u.id, u.name, u.role_id, r.name AS role_name FROM users u JOIN roles r ON r.id = u.role_id WHERE u.id = ?')
      .get(reportingToId);
    if (!manager) {
      return { status: 400, error: 'Selected reporting manager does not exist.' };
    }
    if (manager.role_id !== role.reports_to_role_id) {
      const expectedRole = db.prepare('SELECT name FROM roles WHERE id = ?').get(role.reports_to_role_id);
      return {
        status: 400,
        error: `Invalid reporting manager: "${manager.name}" holds role "${manager.role_name}", expected parent role "${expectedRole ? expectedRole.name : 'Parent'}".`,
      };
    }
  } else if (reportingToId) {
    return {
      status: 400,
      error: `Role "${role.name}" has no parent role in hierarchy, so Reporting to must be empty.`,
    };
  }

  return {
    data: {
      name,
      email,
      phone,
      password,
      roleId,
      reportingToId: role.reports_to_role_id ? reportingToId : null,
      cityId,
      locationId,
      isActive: isActive ? 1 : 0,
    },
  };
}

router.use(requireAuth, requireAdmin);

router.get('/', (req, res) => {
  const db = getDb();
  const {
    search = '',
    team = '',
    roleId = '',
    cityId = '',
    locationId = '',
    status = '',
    page = '1',
    pageSize = '10',
  } = req.query;

  const conditions = [];
  const params = [];

  if (String(search).trim()) {
    const q = `%${String(search).trim()}%`;
    conditions.push('(u.name LIKE ? OR u.email LIKE ? OR u.phone LIKE ?)');
    params.push(q, q, q);
  }
  if (team) {
    conditions.push('r.team = ?');
    params.push(team);
  }
  if (roleId) {
    conditions.push('u.role_id = ?');
    params.push(Number(roleId));
  }
  if (cityId) {
    conditions.push('u.city_id = ?');
    params.push(Number(cityId));
  }
  if (locationId) {
    conditions.push('(u.location_id = ? OR c.location_id = ?)');
    params.push(Number(locationId), Number(locationId));
  }
  if (status === 'active') {
    conditions.push('u.is_active = 1');
  } else if (status === 'inactive') {
    conditions.push('u.is_active = 0');
  }

  const whereSql = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const totalRow = db
    .prepare(
      `SELECT COUNT(*) AS total
       FROM users u
       JOIN roles r ON r.id = u.role_id
       LEFT JOIN cities c ON c.id = u.city_id
       ${whereSql}`
    )
    .get(...params);

  const pageNum = Math.max(1, Number(page) || 1);
  const limit = Math.min(100, Math.max(1, Number(pageSize) || 10));
  const offset = (pageNum - 1) * limit;

  const rows = db
    .prepare(`${USER_SELECT_SQL} ${whereSql} ORDER BY u.id DESC LIMIT ? OFFSET ?`)
    .all(...params, limit, offset);

  res.json({
    items: rows.map(formatUserRow),
    total: totalRow.total,
    page: pageNum,
    pageSize: limit,
    totalPages: Math.max(1, Math.ceil(totalRow.total / limit)),
  });
});

// Helper endpoint for Reporting To dropdowns (returns users holding a given roleId)
router.get('/by-role/:roleId', (req, res) => {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT u.id, u.name, u.email, u.is_active, r.name AS role_name
       FROM users u
       JOIN roles r ON r.id = u.role_id
       WHERE u.role_id = ?
       ORDER BY u.is_active DESC, u.name ASC`
    )
    .all(Number(req.params.roleId));

  res.json({
    items: rows.map((r) => ({
      id: r.id,
      name: r.name,
      email: r.email,
      isActive: Boolean(r.is_active),
      roleName: r.role_name,
    })),
  });
});

router.get('/:id', (req, res) => {
  const db = getDb();
  const row = db.prepare(`${USER_SELECT_SQL} WHERE u.id = ?`).get(Number(req.params.id));
  if (!row) {
    return res.status(404).json({ error: 'User not found.' });
  }
  res.json({ user: formatUserRow(row) });
});

router.post('/', (req, res) => {
  const db = getDb();
  const validation = validateAndNormalizeUserPayload(db, req.body || {});
  if (validation.error) {
    return res.status(validation.status).json({ error: validation.error });
  }

  const d = validation.data;
  const result = db
    .prepare(
      `INSERT INTO users
       (name, email, phone, password_hash, role_id, reporting_to_id, city_id, location_id, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      d.name,
      d.email,
      d.phone,
      hashPassword(d.password),
      d.roleId,
      d.reportingToId,
      d.cityId,
      d.locationId,
      d.isActive
    );

  const created = db
    .prepare(`${USER_SELECT_SQL} WHERE u.id = ?`)
    .get(Number(result.lastInsertRowid));
  res.status(201).json({
    message: `User "${created.name}" created successfully.`,
    user: formatUserRow(created),
  });
});

router.put('/:id', (req, res) => {
  const db = getDb();
  const userId = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
  if (!existing) {
    return res.status(404).json({ error: 'User not found.' });
  }

  const validation = validateAndNormalizeUserPayload(db, req.body || {}, userId);
  if (validation.error) {
    return res.status(validation.status).json({ error: validation.error });
  }

  const d = validation.data;
  const nextHash = d.password ? hashPassword(d.password) : existing.password_hash;

  db.prepare(
    `UPDATE users
     SET name = ?, email = ?, phone = ?, password_hash = ?, role_id = ?,
         reporting_to_id = ?, city_id = ?, location_id = ?, is_active = ?,
         updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    d.name,
    d.email,
    d.phone,
    nextHash,
    d.roleId,
    d.reportingToId,
    d.cityId,
    d.locationId,
    d.isActive,
    userId
  );

  const updated = db.prepare(`${USER_SELECT_SQL} WHERE u.id = ?`).get(userId);
  res.json({
    message: `User "${updated.name}" updated successfully.`,
    user: formatUserRow(updated),
  });
});

router.patch('/:id/status', (req, res) => {
  const db = getDb();
  const userId = Number(req.params.id);
  const existing = db.prepare('SELECT id, name, is_active FROM users WHERE id = ?').get(userId);
  if (!existing) {
    return res.status(404).json({ error: 'User not found.' });
  }

  if (req.user.id === userId && req.body?.isActive === false) {
    return res.status(400).json({ error: 'You cannot deactivate your own active admin session.' });
  }

  const nextActive = req.body?.isActive ? 1 : 0;
  db.prepare("UPDATE users SET is_active = ?, updated_at = datetime('now') WHERE id = ?").run(
    nextActive,
    userId
  );

  const updated = db.prepare(`${USER_SELECT_SQL} WHERE u.id = ?`).get(userId);
  res.json({
    message: `User "${updated.name}" has been ${nextActive ? 'activated' : 'deactivated'}.`,
    user: formatUserRow(updated),
  });
});

module.exports = router;

