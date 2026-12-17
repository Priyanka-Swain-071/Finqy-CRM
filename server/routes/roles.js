const express = require('express');
const { getDb } = require('../db');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const { recomputeRoleLevels, wouldCreateRoleCycle } = require('../services/hierarchy');

const router = express.Router();

function formatRoleRow(r) {
  return {
    id: r.id,
    name: r.name,
    team: r.team,
    reportsToRoleId: r.reports_to_role_id,
    reportsToRoleName: r.reports_to_role_name || null,
    level: r.level,
    isAdmin: Boolean(r.is_admin),
    isHr: Boolean(r.is_hr),
    isActive: Boolean(r.is_active),
    userCount: r.user_count || 0,
    createdAt: r.created_at,
  };
}

function getAllRolesFormatted(db) {
  const rows = db
    .prepare(
      `SELECT r.*, pr.name AS reports_to_role_name,
              (SELECT COUNT(*) FROM users u WHERE u.role_id = r.id) AS user_count
       FROM roles r
       LEFT JOIN roles pr ON pr.id = r.reports_to_role_id
       ORDER BY r.team ASC, r.level DESC, r.name ASC`
    )
    .all();
  return rows.map(formatRoleRow);
}

/**
 * Checks whether changing `targetRoleId`'s parent to `newParentRoleId`
 * leaves any users holding `targetRoleId` with an invalid reporting_to_id.
 */
function findBrokenUsersForRoleParentChange(db, targetRoleId, newParentRoleId) {
  const users = db
    .prepare(
      `SELECT u.id, u.name, u.email, u.reporting_to_id, m.name AS reporting_to_name, m.role_id AS manager_role_id
       FROM users u
       LEFT JOIN users m ON m.id = u.reporting_to_id
       WHERE u.role_id = ?`
    )
    .all(targetRoleId);

  if (users.length === 0) return { affectedUsers: [], candidateManagers: [] };

  const affectedUsers = users.filter((u) => {
    if (!newParentRoleId) {
      return u.reporting_to_id !== null;
    }
    return u.manager_role_id !== newParentRoleId;
  });

  if (affectedUsers.length === 0) return { affectedUsers: [], candidateManagers: [] };

  const candidateManagers = newParentRoleId
    ? db
        .prepare(
          `SELECT u.id, u.name, u.email, r.name AS role_name
           FROM users u
           JOIN roles r ON r.id = u.role_id
           WHERE u.role_id = ? AND u.is_active = 1
           ORDER BY u.name ASC`
        )
        .all(newParentRoleId)
    : [];

  return { affectedUsers, candidateManagers };
}

function applyManagerReassignments(db, affectedUsers, newParentRoleId, reassignments = {}) {
  const updateStmt = db.prepare(
    "UPDATE users SET reporting_to_id = ?, updated_at = datetime('now') WHERE id = ?"
  );

  for (const user of affectedUsers) {
    if (!newParentRoleId) {
      updateStmt.run(null, user.id);
      continue;
    }

    const assignedManagerId = Number(reassignments[user.id] || reassignments[String(user.id)]);
    if (!assignedManagerId) {
      return {
        error: `Reassignment missing for user "${user.name}". Select a manager holding the new parent role.`,
      };
    }

    const mgr = db
      .prepare('SELECT id, role_id FROM users WHERE id = ?')
      .get(assignedManagerId);
    if (!mgr || mgr.role_id !== newParentRoleId) {
      return {
        error: `Invalid manager reassignment for "${user.name}". Manager must hold the new parent role.`,
      };
    }
    if (mgr.id === user.id) {
      return { error: `User "${user.name}" cannot report to themselves.` };
    }
    updateStmt.run(mgr.id, user.id);
  }
  return { ok: true };
}

router.use(requireAuth);

router.get('/', (req, res) => {
  const db = getDb();
  const items = getAllRolesFormatted(db);
  res.json({ items });
});

router.get('/tree', (req, res) => {
  const db = getDb();
  const roles = getAllRolesFormatted(db);
  const byId = new Map(roles.map((r) => [r.id, { ...r, children: [] }]));
  const roots = [];

  for (const node of byId.values()) {
    if (node.reportsToRoleId && byId.has(node.reportsToRoleId)) {
      byId.get(node.reportsToRoleId).children.push(node);
    } else {
      roots.push(node);
    }
  }

  res.json({ roots, flat: roles });
});

router.post('/', requireAdmin, (req, res) => {
  const db = getDb();
  const name = String(req.body?.name || '').trim();
  const team = String(req.body?.team || '').trim();
  const reportsToRoleId = req.body?.reportsToRoleId ? Number(req.body.reportsToRoleId) : null;
  const isAdmin = req.body?.isAdmin ? 1 : 0;
  const isHr = req.body?.isHr ? 1 : 0;
  const reparentChildRoleIds = Array.isArray(req.body?.reparentChildRoleIds)
    ? req.body.reparentChildRoleIds.map(Number).filter(Boolean)
    : [];
  const reassignments = req.body?.reassignments || {};

  if (!name) return res.status(400).json({ error: 'Role name is required.' });
  if (!['Sales', 'Operation', 'System'].includes(team)) {
    return res.status(400).json({ error: 'Team must be Sales, Operation, or System.' });
  }

  const dup = db.prepare('SELECT id FROM roles WHERE LOWER(name) = LOWER(?)').get(name);
  if (dup) return res.status(409).json({ error: `Role "${name}" already exists.` });

  if (reportsToRoleId) {
    const parent = db.prepare('SELECT id FROM roles WHERE id = ?').get(reportsToRoleId);
    if (!parent) return res.status(400).json({ error: 'Selected parent role does not exist.' });
  }

  db.exec('BEGIN');
  try {
    const insertRes = db
      .prepare(
        `INSERT INTO roles (name, team, reports_to_role_id, level, is_admin, is_hr, is_active)
         VALUES (?, ?, ?, 1, ?, ?, 1)`
      )
      .run(name, team, reportsToRoleId, isAdmin, isHr);

    const newRoleId = Number(insertRes.lastInsertRowid);

    // Optional insertion between existing roles: move selected child roles to report to this new role
    for (const childRoleId of reparentChildRoleIds) {
      if (childRoleId === newRoleId || childRoleId === reportsToRoleId) continue;

      const { affectedUsers, candidateManagers } = findBrokenUsersForRoleParentChange(
        db,
        childRoleId,
        newRoleId
      );

      if (affectedUsers.length > 0) {
        const applied = applyManagerReassignments(db, affectedUsers, newRoleId, reassignments);
        if (applied.error) {
          db.exec('ROLLBACK');
          const childRole = db.prepare('SELECT id, name FROM roles WHERE id = ?').get(childRoleId);
          return res.status(409).json({
            code: 'REASSIGNMENT_REQUIRED',
            error: `Moving "${childRole?.name}" under "${name}" affects ${affectedUsers.length} user(s) whose Reporting To must be updated.`,
            affectedRole: childRole,
            affectedUsers,
            candidateManagers,
          });
        }
      }

      db.prepare("UPDATE roles SET reports_to_role_id = ?, updated_at = datetime('now') WHERE id = ?").run(
        newRoleId,
        childRoleId
      );
    }

    recomputeRoleLevels(db);
    db.exec('COMMIT');

    const roles = getAllRolesFormatted(db);
    const created = roles.find((r) => r.id === newRoleId);
    res.status(201).json({
      message: `Role "${name}" created (Level ${created.level}). Hierarchy levels updated automatically.`,
      role: created,
      roles,
    });
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
});

router.put('/:id', requireAdmin, (req, res) => {
  const db = getDb();
  const roleId = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM roles WHERE id = ?').get(roleId);
  if (!existing) return res.status(404).json({ error: 'Role not found.' });

  const name = String(req.body?.name || '').trim();
  const team = String(req.body?.team || '').trim();
  const reportsToRoleId = req.body?.reportsToRoleId ? Number(req.body.reportsToRoleId) : null;
  const isAdmin = req.body?.isAdmin ? 1 : 0;
  const isHr = req.body?.isHr ? 1 : 0;
  const reassignments = req.body?.reassignments || {};

  if (!name) return res.status(400).json({ error: 'Role name is required.' });
  if (!['Sales', 'Operation', 'System'].includes(team)) {
    return res.status(400).json({ error: 'Team must be Sales, Operation, or System.' });
  }

  const dup = db
    .prepare('SELECT id FROM roles WHERE LOWER(name) = LOWER(?) AND id != ?')
    .get(name, roleId);
  if (dup) return res.status(409).json({ error: `Role "${name}" already exists.` });

  if (reportsToRoleId) {
    const parent = db.prepare('SELECT id FROM roles WHERE id = ?').get(reportsToRoleId);
    if (!parent) return res.status(400).json({ error: 'Selected parent role does not exist.' });
    if (wouldCreateRoleCycle(db, roleId, reportsToRoleId)) {
      return res.status(400).json({
        error: 'Circular reporting hierarchy detected. A role cannot report to itself or its descendant.',
      });
    }
  }

  // Block changing team if users already hold this role
  if (existing.team !== team) {
    const count = db.prepare('SELECT COUNT(*) AS cnt FROM users WHERE role_id = ?').get(roleId).cnt;
    if (count > 0) {
      return res.status(409).json({
        error: `Cannot change team of "${existing.name}" while ${count} user(s) hold this role.`,
      });
    }
  }

  db.exec('BEGIN');
  try {
    // Rule: Changing a role's parent while users hold it must block or force reassignment of Reporting to
    if (existing.reports_to_role_id !== reportsToRoleId) {
      const { affectedUsers, candidateManagers } = findBrokenUsersForRoleParentChange(
        db,
        roleId,
        reportsToRoleId
      );

      if (affectedUsers.length > 0) {
        if (reportsToRoleId && candidateManagers.length === 0) {
          db.exec('ROLLBACK');
          const parentRole = db.prepare('SELECT name FROM roles WHERE id = ?').get(reportsToRoleId);
          return res.status(409).json({
            code: 'NO_PARENT_MANAGERS',
            error: `Cannot change parent role of "${existing.name}" to "${parentRole?.name}": ${affectedUsers.length} user(s) hold "${existing.name}", and there are no active users holding "${parentRole?.name}" to reassign them to.`,
            affectedUsers,
          });
        }

        const applied = applyManagerReassignments(
          db,
          affectedUsers,
          reportsToRoleId,
          reassignments
        );
        if (applied.error) {
          db.exec('ROLLBACK');
          return res.status(409).json({
            code: 'REASSIGNMENT_REQUIRED',
            error: `Changing "${existing.name}"'s parent role affects ${affectedUsers.length} user(s). Reassign their Reporting To manager to preserve valid reporting lines.`,
            affectedUsers,
            candidateManagers,
          });
        }
      }
    }

    db.prepare(
      `UPDATE roles
       SET name = ?, team = ?, reports_to_role_id = ?, is_admin = ?, is_hr = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(name, team, reportsToRoleId, isAdmin, isHr, roleId);

    recomputeRoleLevels(db);
    db.exec('COMMIT');

    const roles = getAllRolesFormatted(db);
    const updated = roles.find((r) => r.id === roleId);
    res.json({
      message: `Role "${name}" updated. Hierarchy levels recalculated.`,
      role: updated,
      roles,
    });
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
});

router.patch('/:id/status', requireAdmin, (req, res) => {
  const db = getDb();
  const roleId = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM roles WHERE id = ?').get(roleId);
  if (!existing) return res.status(404).json({ error: 'Role not found.' });

  const nextActive = req.body?.isActive ? 1 : 0;
  if (!nextActive) {
    const mappedUsers = db
      .prepare('SELECT id, name, email FROM users WHERE role_id = ? AND is_active = 1')
      .all(roleId);
    if (mappedUsers.length > 0) {
      return res.status(409).json({
        error: `Cannot deactivate role "${existing.name}" while ${mappedUsers.length} active user(s) hold it.`,
        blockingUsers: mappedUsers,
      });
    }
    const childRoles = db
      .prepare('SELECT id, name FROM roles WHERE reports_to_role_id = ? AND is_active = 1')
      .all(roleId);
    if (childRoles.length > 0) {
      return res.status(409).json({
        error: `Cannot deactivate role "${existing.name}" while active child role(s) report to it.`,
        blockingRoles: childRoles,
      });
    }
  }

  db.prepare("UPDATE roles SET is_active = ?, updated_at = datetime('now') WHERE id = ?").run(
    nextActive,
    roleId
  );
  res.json({
    message: `Role "${existing.name}" ${nextActive ? 'activated' : 'deactivated'}.`,
  });
});

module.exports = router;

