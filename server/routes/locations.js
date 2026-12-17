const express = require('express');
const { getDb } = require('../db');
const { requireAuth, requireAdmin } = require('../middleware/auth');

const router = express.Router();

router.use(requireAuth);

// ==================== STATES ====================

router.get('/states', (req, res) => {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT s.*, COUNT(c.id) AS city_count
       FROM states s
       LEFT JOIN cities c ON c.state_id = s.id
       GROUP BY s.id
       ORDER BY s.name ASC`
    )
    .all();

  res.json({
    items: rows.map((r) => ({
      id: r.id,
      name: r.name,
      code: r.code,
      isActive: Boolean(r.is_active),
      cityCount: r.city_count,
      createdAt: r.created_at,
    })),
  });
});

router.post('/states', requireAdmin, (req, res) => {
  const db = getDb();
  const name = String(req.body?.name || '').trim();
  const code = String(req.body?.code || '').trim().toUpperCase() || null;

  if (!name) return res.status(400).json({ error: 'State name is required.' });

  const dup = db.prepare('SELECT id FROM states WHERE LOWER(name) = LOWER(?)').get(name);
  if (dup) return res.status(409).json({ error: `State "${name}" already exists.` });

  const resInsert = db
    .prepare('INSERT INTO states (name, code, is_active) VALUES (?, ?, 1)')
    .run(name, code);
  const created = db.prepare('SELECT * FROM states WHERE id = ?').get(Number(resInsert.lastInsertRowid));

  res.status(201).json({
    message: `State "${created.name}" created.`,
    state: {
      id: created.id,
      name: created.name,
      code: created.code,
      isActive: Boolean(created.is_active),
      cityCount: 0,
    },
  });
});

router.put('/states/:id', requireAdmin, (req, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM states WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'State not found.' });

  const name = String(req.body?.name || '').trim();
  const code = String(req.body?.code || '').trim().toUpperCase() || null;
  if (!name) return res.status(400).json({ error: 'State name is required.' });

  const dup = db
    .prepare('SELECT id FROM states WHERE LOWER(name) = LOWER(?) AND id != ?')
    .get(name, id);
  if (dup) return res.status(409).json({ error: `State "${name}" already exists.` });

  db.prepare("UPDATE states SET name = ?, code = ?, updated_at = datetime('now') WHERE id = ?").run(
    name,
    code,
    id
  );
  res.json({ message: `State "${name}" updated.` });
});

router.patch('/states/:id/status', requireAdmin, (req, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM states WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'State not found.' });

  const nextActive = req.body?.isActive ? 1 : 0;
  if (!nextActive) {
    const blockingCities = db
      .prepare('SELECT id, name FROM cities WHERE state_id = ? AND is_active = 1')
      .all(id);
    if (blockingCities.length > 0) {
      return res.status(409).json({
        error: `Cannot deactivate state "${existing.name}" because ${blockingCities.length} active city/cities belong to it.`,
        blockingItems: blockingCities,
      });
    }
  }

  db.prepare("UPDATE states SET is_active = ?, updated_at = datetime('now') WHERE id = ?").run(
    nextActive,
    id
  );
  res.json({
    message: `State "${existing.name}" ${nextActive ? 'activated' : 'deactivated'}.`,
  });
});

// ==================== LOCATIONS (HUBS) ====================

router.get('/hubs', (req, res) => {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT l.*,
              (SELECT COUNT(*) FROM cities c WHERE c.location_id = l.id) AS city_count,
              (SELECT COUNT(*) FROM users u WHERE u.location_id = l.id) AS user_count
       FROM locations l
       ORDER BY l.name ASC`
    )
    .all();

  const citiesStmt = db.prepare(
    'SELECT id, name FROM cities WHERE location_id = ? ORDER BY name ASC'
  );

  res.json({
    items: rows.map((r) => ({
      id: r.id,
      name: r.name,
      description: r.description,
      isActive: Boolean(r.is_active),
      cityCount: r.city_count,
      userCount: r.user_count,
      cities: citiesStmt.all(r.id),
      createdAt: r.created_at,
    })),
  });
});

router.post('/hubs', requireAdmin, (req, res) => {
  const db = getDb();
  const name = String(req.body?.name || '').trim();
  const description = String(req.body?.description || '').trim() || null;

  if (!name) return res.status(400).json({ error: 'Location name is required.' });
  const dup = db.prepare('SELECT id FROM locations WHERE LOWER(name) = LOWER(?)').get(name);
  if (dup) return res.status(409).json({ error: `Location "${name}" already exists.` });

  const resInsert = db
    .prepare('INSERT INTO locations (name, description, is_active) VALUES (?, ?, 1)')
    .run(name, description);

  res.status(201).json({
    message: `Location "${name}" created.`,
    location: { id: Number(resInsert.lastInsertRowid), name, description, isActive: true },
  });
});

router.put('/hubs/:id', requireAdmin, (req, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM locations WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Location not found.' });

  const name = String(req.body?.name || '').trim();
  const description = String(req.body?.description || '').trim() || null;
  if (!name) return res.status(400).json({ error: 'Location name is required.' });

  const dup = db
    .prepare('SELECT id FROM locations WHERE LOWER(name) = LOWER(?) AND id != ?')
    .get(name, id);
  if (dup) return res.status(409).json({ error: `Location "${name}" already exists.` });

  db.prepare(
    "UPDATE locations SET name = ?, description = ?, updated_at = datetime('now') WHERE id = ?"
  ).run(name, description, id);

  res.json({ message: `Location "${name}" updated.` });
});

router.patch('/hubs/:id/status', requireAdmin, (req, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM locations WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Location not found.' });

  const nextActive = req.body?.isActive ? 1 : 0;
  if (!nextActive) {
    // Block deactivating location while operation users are mapped to it
    const blockingUsers = db
      .prepare(
        `SELECT u.id, u.name, u.email, u.is_active, r.name AS role_name
         FROM users u
         JOIN roles r ON r.id = u.role_id
         WHERE u.location_id = ?
         ORDER BY u.name ASC`
      )
      .all(id);

    if (blockingUsers.length > 0) {
      return res.status(409).json({
        error: `Cannot deactivate location "${existing.name}" because ${blockingUsers.length} user(s) are mapped to it.`,
        blockingUsers: blockingUsers.map((u) => ({
          id: u.id,
          name: u.name,
          email: u.email,
          roleName: u.role_name,
          isActive: Boolean(u.is_active),
        })),
      });
    }
  }

  db.prepare("UPDATE locations SET is_active = ?, updated_at = datetime('now') WHERE id = ?").run(
    nextActive,
    id
  );
  res.json({
    message: `Location "${existing.name}" ${nextActive ? 'activated' : 'deactivated'}.`,
  });
});

// ==================== CITIES ====================

router.get('/cities', (req, res) => {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT c.*, s.name AS state_name, l.name AS location_name,
              (SELECT COUNT(*) FROM users u WHERE u.city_id = c.id) AS user_count
       FROM cities c
       JOIN states s ON s.id = c.state_id
       JOIN locations l ON l.id = c.location_id
       ORDER BY s.name ASC, c.name ASC`
    )
    .all();

  res.json({
    items: rows.map((r) => ({
      id: r.id,
      name: r.name,
      stateId: r.state_id,
      stateName: r.state_name,
      locationId: r.location_id,
      locationName: r.location_name,
      isActive: Boolean(r.is_active),
      userCount: r.user_count,
      createdAt: r.created_at,
    })),
  });
});

router.post('/cities', requireAdmin, (req, res) => {
  const db = getDb();
  const name = String(req.body?.name || '').trim();
  const stateId = Number(req.body?.stateId);
  const locationId = Number(req.body?.locationId);

  if (!name) return res.status(400).json({ error: 'City name is required.' });
  if (!stateId) return res.status(400).json({ error: 'State is required.' });
  if (!locationId) {
    return res.status(400).json({ error: 'Location is mandatory for every city.' });
  }

  const state = db.prepare('SELECT id, name FROM states WHERE id = ?').get(stateId);
  if (!state) return res.status(400).json({ error: 'Selected state does not exist.' });

  const loc = db.prepare('SELECT id, name FROM locations WHERE id = ?').get(locationId);
  if (!loc) return res.status(400).json({ error: 'Selected location does not exist.' });

  const dup = db
    .prepare('SELECT id FROM cities WHERE state_id = ? AND LOWER(name) = LOWER(?)')
    .get(stateId, name);
  if (dup) {
    return res
      .status(409)
      .json({ error: `City "${name}" already exists in state "${state.name}".` });
  }

  const resInsert = db
    .prepare('INSERT INTO cities (name, state_id, location_id, is_active) VALUES (?, ?, ?, 1)')
    .run(name, stateId, locationId);

  res.status(201).json({
    message: `City "${name}" created under ${state.name} (${loc.name}).`,
    city: {
      id: Number(resInsert.lastInsertRowid),
      name,
      stateId,
      stateName: state.name,
      locationId,
      locationName: loc.name,
      isActive: true,
    },
  });
});

router.put('/cities/:id', requireAdmin, (req, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM cities WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'City not found.' });

  const name = String(req.body?.name || '').trim();
  const stateId = Number(req.body?.stateId);
  const locationId = Number(req.body?.locationId);

  if (!name) return res.status(400).json({ error: 'City name is required.' });
  if (!stateId) return res.status(400).json({ error: 'State is required.' });
  if (!locationId) return res.status(400).json({ error: 'Location is mandatory for every city.' });

  const state = db.prepare('SELECT id, name FROM states WHERE id = ?').get(stateId);
  if (!state) return res.status(400).json({ error: 'Selected state does not exist.' });

  const loc = db.prepare('SELECT id FROM locations WHERE id = ?').get(locationId);
  if (!loc) return res.status(400).json({ error: 'Selected location does not exist.' });

  const dup = db
    .prepare('SELECT id FROM cities WHERE state_id = ? AND LOWER(name) = LOWER(?) AND id != ?')
    .get(stateId, name, id);
  if (dup) {
    return res
      .status(409)
      .json({ error: `City "${name}" already exists in state "${state.name}".` });
  }

  db.prepare(
    "UPDATE cities SET name = ?, state_id = ?, location_id = ?, updated_at = datetime('now') WHERE id = ?"
  ).run(name, stateId, locationId, id);

  res.json({ message: `City "${name}" updated.` });
});

router.patch('/cities/:id/status', requireAdmin, (req, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM cities WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'City not found.' });

  const nextActive = req.body?.isActive ? 1 : 0;
  if (!nextActive) {
    const blockingUsers = db
      .prepare(
        `SELECT u.id, u.name, u.email, u.is_active, r.name AS role_name
         FROM users u
         JOIN roles r ON r.id = u.role_id
         WHERE u.city_id = ?
         ORDER BY u.name ASC`
      )
      .all(id);

    if (blockingUsers.length > 0) {
      return res.status(409).json({
        error: `Cannot deactivate city "${existing.name}" because ${blockingUsers.length} user(s) are mapped to it.`,
        blockingUsers: blockingUsers.map((u) => ({
          id: u.id,
          name: u.name,
          email: u.email,
          roleName: u.role_name,
          isActive: Boolean(u.is_active),
        })),
      });
    }
  }

  db.prepare("UPDATE cities SET is_active = ?, updated_at = datetime('now') WHERE id = ?").run(
    nextActive,
    id
  );
  res.json({
    message: `City "${existing.name}" ${nextActive ? 'activated' : 'deactivated'}.`,
  });
});

module.exports = router;

