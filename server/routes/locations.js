const express = require('express');
const { query, queryOne, execute } = require('../db');
const { requireAuth, requirePermission } = require('../middleware/auth');
const { asyncHandler } = require('../middleware/asyncHandler');

const router = express.Router();

router.use(requireAuth);

// ==================== STATES ====================

router.get(
  '/states',
  asyncHandler(async (req, res) => {
    const rows = await query(
      `SELECT s.*, COUNT(c.id) AS city_count
       FROM states s
       LEFT JOIN cities c ON c.state_id = s.id
       GROUP BY s.id
       ORDER BY s.name ASC`
    );

    res.json({
      items: rows.map((r) => ({
        id: r.id,
        name: r.name,
        code: r.code,
        isActive: Boolean(r.is_active),
        cityCount: Number(r.city_count),
        createdAt: r.created_at,
      })),
    });
  })
);

router.post(
  '/states',
  requirePermission('Locations', 'Create'),
  asyncHandler(async (req, res) => {
    const name = String(req.body?.name || '').trim();
    const code = String(req.body?.code || '').trim().toUpperCase() || null;

    if (!name) return res.status(400).json({ error: 'State name is required.' });

    const dup = await queryOne('SELECT id FROM states WHERE LOWER(name) = LOWER(?)', [name]);
    if (dup) return res.status(409).json({ error: `State "${name}" already exists.` });

    const resInsert = await execute('INSERT INTO states (name, code, is_active) VALUES (?, ?, 1)', [name, code]);
    const created = await queryOne('SELECT * FROM states WHERE id = ?', [resInsert.insertId]);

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
  })
);

router.put(
  '/states/:id',
  requirePermission('Locations', 'Update'),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const existing = await queryOne('SELECT * FROM states WHERE id = ?', [id]);
    if (!existing) return res.status(404).json({ error: 'State not found.' });

    const name = String(req.body?.name || '').trim();
    const code = String(req.body?.code || '').trim().toUpperCase() || null;
    if (!name) return res.status(400).json({ error: 'State name is required.' });

    const dup = await queryOne('SELECT id FROM states WHERE LOWER(name) = LOWER(?) AND id != ?', [name, id]);
    if (dup) return res.status(409).json({ error: `State "${name}" already exists.` });

    await execute('UPDATE states SET name = ?, code = ?, updated_at = NOW() WHERE id = ?', [name, code, id]);
    res.json({ message: `State "${name}" updated.` });
  })
);

router.patch(
  '/states/:id/status',
  requirePermission('Locations', 'Update'),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const existing = await queryOne('SELECT * FROM states WHERE id = ?', [id]);
    if (!existing) return res.status(404).json({ error: 'State not found.' });

    const nextActive = req.body?.isActive ? 1 : 0;
    if (!nextActive) {
      const blockingCities = await query('SELECT id, name FROM cities WHERE state_id = ? AND is_active = 1', [id]);
      if (blockingCities.length > 0) {
        return res.status(409).json({
          error: `Cannot deactivate state "${existing.name}" because ${blockingCities.length} active city/cities belong to it.`,
          blockingItems: blockingCities,
        });
      }
    }

    await execute('UPDATE states SET is_active = ?, updated_at = NOW() WHERE id = ?', [nextActive, id]);
    res.json({ message: `State "${existing.name}" ${nextActive ? 'activated' : 'deactivated'}.` });
  })
);

// ==================== LOCATIONS (HUBS) ====================

router.get(
  '/hubs',
  asyncHandler(async (req, res) => {
    const rows = await query(
      `SELECT l.*,
              (SELECT COUNT(*) FROM cities c WHERE c.location_id = l.id) AS city_count,
              (SELECT COUNT(*) FROM users u WHERE u.location_id = l.id) AS user_count
       FROM locations l
       ORDER BY l.name ASC`
    );

    const allCities = await query('SELECT id, name, location_id FROM cities ORDER BY name ASC');
    const citiesByLoc = new Map();
    for (const c of allCities) {
      if (!citiesByLoc.has(c.location_id)) citiesByLoc.set(c.location_id, []);
      citiesByLoc.get(c.location_id).push({ id: c.id, name: c.name });
    }

    res.json({
      items: rows.map((r) => ({
        id: r.id,
        name: r.name,
        description: r.description,
        isActive: Boolean(r.is_active),
        cityCount: Number(r.city_count),
        userCount: Number(r.user_count),
        cities: citiesByLoc.get(r.id) || [],
        createdAt: r.created_at,
      })),
    });
  })
);

router.post(
  '/hubs',
  requirePermission('Locations', 'Create'),
  asyncHandler(async (req, res) => {
    const name = String(req.body?.name || '').trim();
    const description = String(req.body?.description || '').trim() || null;

    if (!name) return res.status(400).json({ error: 'Location name is required.' });
    const dup = await queryOne('SELECT id FROM locations WHERE LOWER(name) = LOWER(?)', [name]);
    if (dup) return res.status(409).json({ error: `Location "${name}" already exists.` });

    const resInsert = await execute('INSERT INTO locations (name, description, is_active) VALUES (?, ?, 1)', [name, description]);
    res.status(201).json({
      message: `Location "${name}" created.`,
      location: { id: resInsert.insertId, name, description, isActive: true },
    });
  })
);

router.put(
  '/hubs/:id',
  requirePermission('Locations', 'Update'),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const existing = await queryOne('SELECT * FROM locations WHERE id = ?', [id]);
    if (!existing) return res.status(404).json({ error: 'Location not found.' });

    const name = String(req.body?.name || '').trim();
    const description = String(req.body?.description || '').trim() || null;
    if (!name) return res.status(400).json({ error: 'Location name is required.' });

    const dup = await queryOne('SELECT id FROM locations WHERE LOWER(name) = LOWER(?) AND id != ?', [name, id]);
    if (dup) return res.status(409).json({ error: `Location "${name}" already exists.` });

    await execute('UPDATE locations SET name = ?, description = ?, updated_at = NOW() WHERE id = ?', [name, description, id]);
    res.json({ message: `Location "${name}" updated.` });
  })
);

router.patch(
  '/hubs/:id/status',
  requirePermission('Locations', 'Update'),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const existing = await queryOne('SELECT * FROM locations WHERE id = ?', [id]);
    if (!existing) return res.status(404).json({ error: 'Location not found.' });

    const nextActive = req.body?.isActive ? 1 : 0;
    if (!nextActive) {
      const blockingUsers = await query(
        `SELECT u.id, u.name, u.email, u.is_active, r.name AS role_name
         FROM users u
         JOIN roles r ON r.id = u.role_id
         WHERE u.location_id = ?
         ORDER BY u.name ASC`,
        [id]
      );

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

    await execute('UPDATE locations SET is_active = ?, updated_at = NOW() WHERE id = ?', [nextActive, id]);
    res.json({ message: `Location "${existing.name}" ${nextActive ? 'activated' : 'deactivated'}.` });
  })
);

// ==================== CITIES ====================

router.get(
  '/cities',
  asyncHandler(async (req, res) => {
    const rows = await query(
      `SELECT c.*, s.name AS state_name, l.name AS location_name,
              (SELECT COUNT(*) FROM users u WHERE u.city_id = c.id) AS user_count
       FROM cities c
       JOIN states s ON s.id = c.state_id
       JOIN locations l ON l.id = c.location_id
       ORDER BY s.name ASC, c.name ASC`
    );

    res.json({
      items: rows.map((r) => ({
        id: r.id,
        name: r.name,
        stateId: r.state_id,
        stateName: r.state_name,
        locationId: r.location_id,
        locationName: r.location_name,
        isActive: Boolean(r.is_active),
        userCount: Number(r.user_count),
        createdAt: r.created_at,
      })),
    });
  })
);

router.post(
  '/cities',
  requirePermission('Locations', 'Create'),
  asyncHandler(async (req, res) => {
    const name = String(req.body?.name || '').trim();
    const stateId = Number(req.body?.stateId);
    const locationId = Number(req.body?.locationId);

    if (!name) return res.status(400).json({ error: 'City name is required.' });
    if (!stateId) return res.status(400).json({ error: 'State is required.' });
    if (!locationId) return res.status(400).json({ error: 'Location is mandatory for every city.' });

    const state = await queryOne('SELECT id, name FROM states WHERE id = ?', [stateId]);
    if (!state) return res.status(400).json({ error: 'Selected state does not exist.' });

    const loc = await queryOne('SELECT id, name FROM locations WHERE id = ?', [locationId]);
    if (!loc) return res.status(400).json({ error: 'Selected location does not exist.' });

    const dup = await queryOne('SELECT id FROM cities WHERE state_id = ? AND LOWER(name) = LOWER(?)', [stateId, name]);
    if (dup) return res.status(409).json({ error: `City "${name}" already exists in state "${state.name}".` });

    const resInsert = await execute(
      'INSERT INTO cities (name, state_id, location_id, is_active) VALUES (?, ?, ?, 1)',
      [name, stateId, locationId]
    );

    res.status(201).json({
      message: `City "${name}" created under ${state.name} (${loc.name}).`,
      city: {
        id: resInsert.insertId,
        name,
        stateId,
        stateName: state.name,
        locationId,
        locationName: loc.name,
        isActive: true,
      },
    });
  })
);

router.put(
  '/cities/:id',
  requirePermission('Locations', 'Update'),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const existing = await queryOne('SELECT * FROM cities WHERE id = ?', [id]);
    if (!existing) return res.status(404).json({ error: 'City not found.' });

    const name = String(req.body?.name || '').trim();
    const stateId = Number(req.body?.stateId);
    const locationId = Number(req.body?.locationId);

    if (!name) return res.status(400).json({ error: 'City name is required.' });
    if (!stateId) return res.status(400).json({ error: 'State is required.' });
    if (!locationId) return res.status(400).json({ error: 'Location is mandatory for every city.' });

    const state = await queryOne('SELECT id, name FROM states WHERE id = ?', [stateId]);
    if (!state) return res.status(400).json({ error: 'Selected state does not exist.' });

    const loc = await queryOne('SELECT id FROM locations WHERE id = ?', [locationId]);
    if (!loc) return res.status(400).json({ error: 'Selected location does not exist.' });

    const dup = await queryOne(
      'SELECT id FROM cities WHERE state_id = ? AND LOWER(name) = LOWER(?) AND id != ?',
      [stateId, name, id]
    );
    if (dup) return res.status(409).json({ error: `City "${name}" already exists in state "${state.name}".` });

    await execute(
      'UPDATE cities SET name = ?, state_id = ?, location_id = ?, updated_at = NOW() WHERE id = ?',
      [name, stateId, locationId, id]
    );

    res.json({ message: `City "${name}" updated.` });
  })
);

router.patch(
  '/cities/:id/status',
  requirePermission('Locations', 'Update'),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const existing = await queryOne('SELECT * FROM cities WHERE id = ?', [id]);
    if (!existing) return res.status(404).json({ error: 'City not found.' });

    const nextActive = req.body?.isActive ? 1 : 0;
    if (!nextActive) {
      const blockingUsers = await query(
        `SELECT u.id, u.name, u.email, u.is_active, r.name AS role_name
         FROM users u
         JOIN roles r ON r.id = u.role_id
         WHERE u.city_id = ?
         ORDER BY u.name ASC`,
        [id]
      );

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

    await execute('UPDATE cities SET is_active = ?, updated_at = NOW() WHERE id = ?', [nextActive, id]);
    res.json({ message: `City "${existing.name}" ${nextActive ? 'activated' : 'deactivated'}.` });
  })
);

module.exports = router;
