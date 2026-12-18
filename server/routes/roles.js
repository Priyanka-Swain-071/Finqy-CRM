const express = require('express');
const { query, queryOne, execute, withTransaction } = require('../db');
const { requireAuth, requirePermission } = require('../middleware/auth');
const { asyncHandler } = require('../middleware/asyncHandler');
const { recomputeRoleLevels, wouldCreateRoleCycle } = require('../services/hierarchy');
const {
  PERMISSION_CATALOG,
  parsePermissions,
  validateAndNormalizePermissions,
  getDefaultPermissionsForRole,
} = require('../services/permissions');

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
    isSingleUser: Boolean(r.is_single_user),
    isActive: Boolean(r.is_active),
    permissions: parsePermissions(r.permissions),
    userCount: Number(r.user_count || 0),
    createdAt: r.created_at,
  };
}

async function getAllRolesFormatted(conn = null) {
  const rows = await query(
    `SELECT r.*, pr.name AS reports_to_role_name,
            (SELECT COUNT(*) FROM users u WHERE u.role_id = r.id) AS user_count
     FROM roles r
     LEFT JOIN roles pr ON pr.id = r.reports_to_role_id
     ORDER BY r.team ASC, r.level DESC, r.name ASC`,
    [],
    conn
  );
  return rows.map(formatRoleRow);
}

async function findBrokenUsersForRoleParentChange(targetRoleId, newParentRoleId, conn = null) {
  const users = await query(
    `SELECT u.id, u.name, u.email, u.reporting_to_id, m.name AS reporting_to_name, m.role_id AS manager_role_id
     FROM users u
     LEFT JOIN users m ON m.id = u.reporting_to_id
     WHERE u.role_id = ?`,
    [targetRoleId],
    conn
  );

  if (users.length === 0) return { affectedUsers: [], candidateManagers: [] };

  const affectedUsers = users.filter((u) => {
    if (!newParentRoleId) return u.reporting_to_id !== null;
    return u.manager_role_id !== newParentRoleId;
  });

  if (affectedUsers.length === 0) return { affectedUsers: [], candidateManagers: [] };

  const candidateManagers = newParentRoleId
    ? await query(
      `SELECT u.id, u.name, u.email, r.name AS role_name
         FROM users u
         JOIN roles r ON r.id = u.role_id
         WHERE u.role_id = ? AND u.is_active = 1
         ORDER BY u.name ASC`,
      [newParentRoleId],
      conn
    )
    : [];

  return { affectedUsers, candidateManagers };
}

async function applyManagerReassignments(affectedUsers, newParentRoleId, reassignments = {}, conn = null) {
  for (const user of affectedUsers) {
    if (!newParentRoleId) {
      await execute('UPDATE users SET reporting_to_id = NULL, updated_at = NOW() WHERE id = ?', [user.id], conn);
      continue;
    }

    const assignedManagerId = Number(reassignments[user.id] || reassignments[String(user.id)]);
    if (!assignedManagerId) {
      return {
        error: `Reassignment missing for user "${user.name}". Select a manager holding the new parent role.`,
      };
    }

    const mgr = await queryOne('SELECT id, role_id, is_active FROM users WHERE id = ?', [assignedManagerId], conn);
    if (!mgr || mgr.role_id !== newParentRoleId) {
      return {
        error: `Invalid manager reassignment for "${user.name}". Manager must hold the new parent role.`,
      };
    }
    if (!mgr.is_active) {
      return {
        error: `Invalid manager reassignment for "${user.name}". Selected manager is inactive.`,
      };
    }
    if (mgr.id === user.id) {
      return { error: `User "${user.name}" cannot report to themselves.` };
    }
    await execute('UPDATE users SET reporting_to_id = ?, updated_at = NOW() WHERE id = ?', [mgr.id, user.id], conn);
  }
  return { ok: true };
}

router.use(requireAuth);

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const items = await getAllRolesFormatted();
    res.json({ items, permissionCatalog: PERMISSION_CATALOG });
  })
);

router.get(
  '/permission-catalog',
  asyncHandler(async (req, res) => {
    res.json({ catalog: PERMISSION_CATALOG });
  })
);

router.get(
  '/tree',
  asyncHandler(async (req, res) => {
    const roles = await getAllRolesFormatted();
    const byId = new Map(roles.map((r) => [r.id, { ...r, children: [] }]));
    const roots = [];

    for (const node of byId.values()) {
      if (node.reportsToRoleId && byId.has(node.reportsToRoleId)) {
        byId.get(node.reportsToRoleId).children.push(node);
      } else {
        roots.push(node);
      }
    }

    res.json({ roots, flat: roles, permissionCatalog: PERMISSION_CATALOG });
  })
);

router.post(
  '/',
  requirePermission('Roles', 'Create'),
  asyncHandler(async (req, res) => {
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

    let nextPermissions;
    if (req.body?.permissions !== undefined) {
      const permCheck = validateAndNormalizePermissions(req.body.permissions);
      if (permCheck.error) return res.status(400).json({ error: permCheck.error });
      nextPermissions = permCheck.permissions;
    } else {
      nextPermissions = getDefaultPermissionsForRole({ team, isAdmin, isHr });
    }

    const dup = await queryOne('SELECT id FROM roles WHERE LOWER(name) = LOWER(?)', [name]);
    if (dup) return res.status(409).json({ error: `Role "${name}" already exists.` });

    if (reportsToRoleId) {
      const parent = await queryOne('SELECT id FROM roles WHERE id = ?', [reportsToRoleId]);
      if (!parent) return res.status(400).json({ error: 'Selected parent role does not exist.' });
    }

    const txResult = await withTransaction(async (conn) => {
      const insertRes = await execute(
        `INSERT INTO roles (name, team, reports_to_role_id, level, is_admin, is_hr, is_active, permissions)
         VALUES (?, ?, ?, 1, ?, ?, 1, ?)`,
        [name, team, reportsToRoleId, isAdmin, isHr, JSON.stringify(nextPermissions)],
        conn
      );
      const newRoleId = insertRes.insertId;

      for (const childRoleId of reparentChildRoleIds) {
        if (childRoleId === newRoleId || childRoleId === reportsToRoleId) continue;
        const childRoleMeta = await queryOne(
          'SELECT id, name, team FROM roles WHERE id = ?',
          [childRoleId],
          conn
        );
        if (!childRoleMeta) continue;
        if (childRoleMeta.team !== team) {
          const teamErr = new Error(
            `Cannot move "${childRoleMeta.name}" (${childRoleMeta.team}) under a ${team} role. Select roles from the same department.`
          );
          teamErr.statusCode = 400;
          teamErr.payload = { error: teamErr.message };
          throw teamErr;
        }
        if (await wouldCreateRoleCycle(childRoleId, newRoleId, conn)) {
          const cycleErr = new Error(
            'Circular reporting hierarchy detected. Cannot move an ancestor role under its own subordinate.'
          );
          cycleErr.statusCode = 400;
          cycleErr.payload = { error: cycleErr.message };
          throw cycleErr;
        }

        const { affectedUsers, candidateManagers } = await findBrokenUsersForRoleParentChange(
          childRoleId,
          newRoleId,
          conn
        );

        if (affectedUsers.length > 0) {
          const applied = await applyManagerReassignments(affectedUsers, newRoleId, reassignments, conn);
          if (applied.error) {
            const childRole = await queryOne('SELECT id, name FROM roles WHERE id = ?', [childRoleId], conn);
            const conflictErr = new Error(
              `Moving "${childRole?.name}" under "${name}" affects ${affectedUsers.length} user(s) whose Reporting To must be updated.`
            );
            conflictErr.statusCode = 409;
            conflictErr.payload = {
              code: 'REASSIGNMENT_REQUIRED',
              error: conflictErr.message,
              affectedRole: childRole,
              affectedUsers,
              candidateManagers,
            };
            throw conflictErr;
          }
        }

        await execute(
          'UPDATE roles SET reports_to_role_id = ?, updated_at = NOW() WHERE id = ?',
          [newRoleId, childRoleId],
          conn
        );
      }

      await recomputeRoleLevels(conn);
      const roles = await getAllRolesFormatted(conn);
      return { newRoleId, roles };
    }).catch((err) => {
      if (err.statusCode === 409 || err.statusCode === 400) {
        return { errorStatus: err.statusCode, conflict: err.payload };
      }
      throw err;
    });

    if (txResult.conflict) {
      return res.status(txResult.errorStatus || 409).json(txResult.conflict);
    }

    const created = txResult.roles.find((r) => r.id === txResult.newRoleId);
    res.status(201).json({
      message: `Role "${name}" created (Level ${created.level}). Hierarchy levels updated automatically.`,
      role: created,
      roles: txResult.roles,
    });
  })
);

router.put(
  '/:id',
  requirePermission('Roles', 'Update'),
  asyncHandler(async (req, res) => {
    const roleId = Number(req.params.id);
    const existing = await queryOne('SELECT * FROM roles WHERE id = ?', [roleId]);
    if (!existing) return res.status(404).json({ error: 'Role not found.' });

    const name = String(req.body?.name || '').trim();
    const team = String(req.body?.team || '').trim();
    const reportsToRoleId = req.body?.reportsToRoleId ? Number(req.body.reportsToRoleId) : null;
    const isAdmin = req.body?.isAdmin === undefined ? existing.is_admin : req.body.isAdmin ? 1 : 0;
    const isHr = req.body?.isHr === undefined ? existing.is_hr : req.body.isHr ? 1 : 0;
    const reparentChildRoleIds = Array.isArray(req.body?.reparentChildRoleIds)
      ? req.body.reparentChildRoleIds.map(Number).filter(Boolean)
      : [];
    const reassignments = req.body?.reassignments || {};

    if (!name) return res.status(400).json({ error: 'Role name is required.' });
    if (!['Sales', 'Operation', 'System'].includes(team)) {
      return res.status(400).json({ error: 'Team must be Sales, Operation, or System.' });
    }

    let nextPermissions = parsePermissions(existing.permissions);
    if (req.body?.permissions !== undefined) {
      const permCheck = validateAndNormalizePermissions(req.body.permissions);
      if (permCheck.error) return res.status(400).json({ error: permCheck.error });
      nextPermissions = permCheck.permissions;
    }

    const dup = await queryOne('SELECT id FROM roles WHERE LOWER(name) = LOWER(?) AND id != ?', [name, roleId]);
    if (dup) return res.status(409).json({ error: `Role "${name}" already exists.` });

    if (reportsToRoleId) {
      const parent = await queryOne('SELECT id FROM roles WHERE id = ?', [reportsToRoleId]);
      if (!parent) return res.status(400).json({ error: 'Selected parent role does not exist.' });
      if (await wouldCreateRoleCycle(roleId, reportsToRoleId)) {
        return res.status(400).json({
          error: 'Circular reporting hierarchy detected. A role cannot report to itself or its descendant.',
        });
      }
    }

    if (existing.team !== team) {
      const countRow = await queryOne('SELECT COUNT(*) AS cnt FROM users WHERE role_id = ?', [roleId]);
      if (Number(countRow.cnt) > 0) {
        return res.status(409).json({
          error: `Cannot change team of "${existing.name}" while ${countRow.cnt} user(s) hold this role.`,
        });
      }
    }

    const txResult = await withTransaction(async (conn) => {
      if (existing.reports_to_role_id !== reportsToRoleId) {
        const { affectedUsers, candidateManagers } = await findBrokenUsersForRoleParentChange(
          roleId,
          reportsToRoleId,
          conn
        );

        if (affectedUsers.length > 0) {
          if (reportsToRoleId && candidateManagers.length === 0) {
            const parentRole = await queryOne('SELECT name FROM roles WHERE id = ?', [reportsToRoleId], conn);
            const conflictErr = new Error(
              `Cannot change parent role of "${existing.name}" to "${parentRole?.name}": ${affectedUsers.length} user(s) hold "${existing.name}", and there are no active users holding "${parentRole?.name}" to reassign them to.`
            );
            conflictErr.statusCode = 409;
            conflictErr.payload = {
              code: 'NO_PARENT_MANAGERS',
              error: conflictErr.message,
              affectedUsers,
            };
            throw conflictErr;
          }

          const applied = await applyManagerReassignments(
            affectedUsers,
            reportsToRoleId,
            reassignments,
            conn
          );
          if (applied.error) {
            const conflictErr = new Error(
              `Changing "${existing.name}"'s parent role affects ${affectedUsers.length} user(s). Reassign their Reporting To manager to preserve valid reporting lines.`
            );
            conflictErr.statusCode = 409;
            conflictErr.payload = {
              code: 'REASSIGNMENT_REQUIRED',
              error: conflictErr.message,
              affectedUsers,
              candidateManagers,
            };
            throw conflictErr;
          }
        }
      }

      await execute(
        `UPDATE roles
         SET name = ?, team = ?, reports_to_role_id = ?, is_admin = ?, is_hr = ?, permissions = ?, updated_at = NOW()
         WHERE id = ?`,
        [name, team, reportsToRoleId, isAdmin, isHr, JSON.stringify(nextPermissions), roleId],
        conn
      );

      for (const childRoleId of reparentChildRoleIds) {
        if (childRoleId === roleId || childRoleId === reportsToRoleId) continue;
        const childRoleMeta = await queryOne(
          'SELECT id, name, team, reports_to_role_id FROM roles WHERE id = ?',
          [childRoleId],
          conn
        );
        if (!childRoleMeta) continue;
        if (childRoleMeta.team !== team && childRoleMeta.reports_to_role_id !== roleId) {
          const teamErr = new Error(
            `Cannot move "${childRoleMeta.name}" (${childRoleMeta.team}) under a ${team} role. Select roles from the same department.`
          );
          teamErr.statusCode = 400;
          teamErr.payload = { error: teamErr.message };
          throw teamErr;
        }
        if (await wouldCreateRoleCycle(childRoleId, roleId, conn)) {
          const cycleErr = new Error(
            'Circular reporting hierarchy detected. Cannot move an ancestor role under its own subordinate.'
          );
          cycleErr.statusCode = 400;
          cycleErr.payload = { error: cycleErr.message };
          throw cycleErr;
        }

        const { affectedUsers, candidateManagers } = await findBrokenUsersForRoleParentChange(
          childRoleId,
          roleId,
          conn
        );

        if (affectedUsers.length > 0) {
          if (candidateManagers.length === 0) {
            const childRole = await queryOne('SELECT id, name FROM roles WHERE id = ?', [childRoleId], conn);
            const conflictErr = new Error(
              `Cannot move "${childRole?.name}" under "${name}": ${affectedUsers.length} user(s) hold "${childRole?.name}", and there are no active users holding "${name}" to reassign them to.`
            );
            conflictErr.statusCode = 409;
            conflictErr.payload = {
              code: 'NO_PARENT_MANAGERS',
              error: conflictErr.message,
              affectedRole: childRole,
              affectedUsers,
            };
            throw conflictErr;
          }

          const applied = await applyManagerReassignments(affectedUsers, roleId, reassignments, conn);
          if (applied.error) {
            const childRole = await queryOne('SELECT id, name FROM roles WHERE id = ?', [childRoleId], conn);
            const conflictErr = new Error(
              `Moving "${childRole?.name}" under "${name}" affects ${affectedUsers.length} user(s) whose Reporting To must be updated.`
            );
            conflictErr.statusCode = 409;
            conflictErr.payload = {
              code: 'REASSIGNMENT_REQUIRED',
              error: conflictErr.message,
              affectedRole: childRole,
              affectedUsers,
              candidateManagers,
            };
            throw conflictErr;
          }
        }

        await execute(
          'UPDATE roles SET reports_to_role_id = ?, updated_at = NOW() WHERE id = ?',
          [roleId, childRoleId],
          conn
        );
      }

      await recomputeRoleLevels(conn);
      const roles = await getAllRolesFormatted(conn);
      return { roles };
    }).catch((err) => {
      if (err.statusCode === 409 || err.statusCode === 400) {
        return { errorStatus: err.statusCode, conflict: err.payload };
      }
      throw err;
    });

    if (txResult.conflict) {
      return res.status(txResult.errorStatus || 409).json(txResult.conflict);
    }

    const updated = txResult.roles.find((r) => r.id === roleId);
    res.json({
      message: `Role "${name}" updated. Hierarchy levels recalculated.`,
      role: updated,
      roles: txResult.roles,
    });
  })
);

router.post(
  '/:id/swap-with-parent',
  requirePermission('Roles', 'Update'),
  asyncHandler(async (req, res) => {
    const roleId = Number(req.params.id);
    const reassignments = req.body?.reassignments || {};

    const role = await queryOne('SELECT * FROM roles WHERE id = ?', [roleId]);
    if (!role) return res.status(404).json({ error: 'Role not found.' });
    if (!role.reports_to_role_id) {
      return res.status(400).json({
        error: `Role "${role.name}" is already a top-level role and has no parent to move above.`,
      });
    }

    const parent = await queryOne('SELECT * FROM roles WHERE id = ?', [role.reports_to_role_id]);
    if (!parent) {
      return res.status(404).json({ error: 'Parent role not found.' });
    }

    const grandParentId = parent.reports_to_role_id || null;
    const grandParent = grandParentId
      ? await queryOne('SELECT id, name FROM roles WHERE id = ?', [grandParentId])
      : null;

    const txResult = await withTransaction(async (conn) => {
      const roleCheck = await findBrokenUsersForRoleParentChange(role.id, grandParentId, conn);
      const parentCheck = await findBrokenUsersForRoleParentChange(parent.id, role.id, conn);

      if (grandParentId && roleCheck.affectedUsers.length > 0 && roleCheck.candidateManagers.length === 0) {
        const err = new Error(
          `Cannot move "${role.name}" above "${parent.name}": ${roleCheck.affectedUsers.length} user(s) hold "${role.name}", and there are no active users holding "${grandParent?.name}" to reassign them to.`
        );
        err.statusCode = 409;
        err.payload = {
          code: 'NO_PARENT_MANAGERS',
          error: err.message,
          affectedUsers: roleCheck.affectedUsers,
        };
        throw err;
      }

      if (parentCheck.affectedUsers.length > 0 && parentCheck.candidateManagers.length === 0) {
        const err = new Error(
          `Cannot move "${role.name}" above "${parent.name}": ${parentCheck.affectedUsers.length} user(s) hold "${parent.name}", and there are no active users holding "${role.name}" to reassign them to.`
        );
        err.statusCode = 409;
        err.payload = {
          code: 'NO_PARENT_MANAGERS',
          error: err.message,
          affectedUsers: parentCheck.affectedUsers,
        };
        throw err;
      }

      const groups = [];
      if (grandParentId && roleCheck.affectedUsers.length > 0) {
        groups.push({
          roleId: role.id,
          roleName: role.name,
          newParentRoleId: grandParentId,
          newParentRoleName: grandParent?.name || 'None (Top)',
          affectedUsers: roleCheck.affectedUsers,
          candidateManagers: roleCheck.candidateManagers,
        });
      }
      if (parentCheck.affectedUsers.length > 0) {
        groups.push({
          roleId: parent.id,
          roleName: parent.name,
          newParentRoleId: role.id,
          newParentRoleName: role.name,
          affectedUsers: parentCheck.affectedUsers,
          candidateManagers: parentCheck.candidateManagers,
        });
      }

      const allMissing = groups.some((g) =>
        g.affectedUsers.some((u) => !Number(reassignments[u.id] || reassignments[String(u.id)]))
      );

      if (groups.length > 0 && allMissing) {
        const totalAffected = groups.reduce((sum, g) => sum + g.affectedUsers.length, 0);
        const err = new Error(
          `Moving "${role.name}" above "${parent.name}" affects ${totalAffected} user(s). Reassign their Reporting To managers to preserve valid reporting lines.`
        );
        err.statusCode = 409;
        err.payload = {
          code: 'REASSIGNMENT_REQUIRED',
          error: err.message,
          groups,
          affectedUsers: groups.flatMap((g) => g.affectedUsers),
          candidateManagers: groups.length === 1 ? groups[0].candidateManagers : [],
        };
        throw err;
      }

      if (roleCheck.affectedUsers.length > 0) {
        const appliedRole = await applyManagerReassignments(
          roleCheck.affectedUsers,
          grandParentId,
          reassignments,
          conn
        );
        if (appliedRole.error) {
          const err = new Error(appliedRole.error);
          err.statusCode = 409;
          err.payload = {
            code: 'REASSIGNMENT_REQUIRED',
            error: appliedRole.error,
            groups,
            affectedUsers: groups.flatMap((g) => g.affectedUsers),
            candidateManagers: groups.length === 1 ? groups[0].candidateManagers : [],
          };
          throw err;
        }
      }

      if (parentCheck.affectedUsers.length > 0) {
        const appliedParent = await applyManagerReassignments(
          parentCheck.affectedUsers,
          role.id,
          reassignments,
          conn
        );
        if (appliedParent.error) {
          const err = new Error(appliedParent.error);
          err.statusCode = 409;
          err.payload = {
            code: 'REASSIGNMENT_REQUIRED',
            error: appliedParent.error,
            groups,
            affectedUsers: groups.flatMap((g) => g.affectedUsers),
            candidateManagers: groups.length === 1 ? groups[0].candidateManagers : [],
          };
          throw err;
        }
      }

      await execute('UPDATE roles SET reports_to_role_id = ?, updated_at = NOW() WHERE id = ?', [
        grandParentId,
        role.id,
      ], conn);
      await execute('UPDATE roles SET reports_to_role_id = ?, updated_at = NOW() WHERE id = ?', [
        role.id,
        parent.id,
      ], conn);

      await recomputeRoleLevels(conn);
      const roles = await getAllRolesFormatted(conn);
      return { roles };
    }).catch((err) => {
      if (err.statusCode === 409 || err.statusCode === 400) {
        return { errorStatus: err.statusCode, conflict: err.payload };
      }
      throw err;
    });

    if (txResult.conflict) {
      return res.status(txResult.errorStatus || 409).json(txResult.conflict);
    }

    const updated = txResult.roles.find((r) => r.id === roleId);
    res.json({
      message: `Moved "${role.name}" above "${parent.name}". Hierarchy levels recalculated.`,
      role: updated,
      roles: txResult.roles,
    });
  })
);

router.patch(
  '/:id/permissions',
  requirePermission('Roles', 'Update'),
  asyncHandler(async (req, res) => {
    const roleId = Number(req.params.id);
    const existing = await queryOne('SELECT * FROM roles WHERE id = ?', [roleId]);
    if (!existing) return res.status(404).json({ error: 'Role not found.' });

    const permCheck = validateAndNormalizePermissions(req.body?.permissions);
    if (permCheck.error) {
      return res.status(400).json({ error: permCheck.error });
    }

    await execute('UPDATE roles SET permissions = ?, updated_at = NOW() WHERE id = ?', [
      JSON.stringify(permCheck.permissions),
      roleId,
    ]);

    const roles = await getAllRolesFormatted();
    const updated = roles.find((r) => r.id === roleId);
    res.json({
      message: `Permissions updated for role "${existing.name}".`,
      role: updated,
      roles,
    });
  })
);

router.patch(
  '/:id/status',
  requirePermission('Roles', 'Update'),
  asyncHandler(async (req, res) => {
    const roleId = Number(req.params.id);
    const existing = await queryOne('SELECT * FROM roles WHERE id = ?', [roleId]);
    if (!existing) return res.status(404).json({ error: 'Role not found.' });

    const nextActive = req.body?.isActive ? 1 : 0;
    if (!nextActive) {
      const mappedUsers = await query(
        'SELECT id, name, email FROM users WHERE role_id = ? AND is_active = 1',
        [roleId]
      );
      if (mappedUsers.length > 0) {
        return res.status(409).json({
          error: `Cannot deactivate role "${existing.name}" while ${mappedUsers.length} active user(s) hold it.`,
          blockingUsers: mappedUsers,
        });
      }
      const childRoles = await query(
        'SELECT id, name FROM roles WHERE reports_to_role_id = ? AND is_active = 1',
        [roleId]
      );
      if (childRoles.length > 0) {
        return res.status(409).json({
          error: `Cannot deactivate role "${existing.name}" while active child role(s) report to it.`,
          blockingRoles: childRoles,
        });
      }
    }

    await execute('UPDATE roles SET is_active = ?, updated_at = NOW() WHERE id = ?', [nextActive, roleId]);
    res.json({
      message: `Role "${existing.name}" ${nextActive ? 'activated' : 'deactivated'}.`,
    });
  })
);

module.exports = router;
