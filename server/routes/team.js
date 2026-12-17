const express = require('express');
const { getDb } = require('../db');
const { requireAuth } = require('../middleware/auth');
const { getDownlineUserIds } = require('../services/hierarchy');

const router = express.Router();

function loadScopedUsers(db, viewer) {
  const allRows = db
    .prepare(
      `SELECT u.id, u.name, u.email, u.phone, u.role_id, u.reporting_to_id,
              u.city_id, u.location_id, u.is_active, u.created_at,
              r.name AS role_name, r.team AS role_team, r.level AS role_level,
              m.name AS reporting_to_name,
              c.name AS city_name,
              COALESCE(l.name, cl.name) AS resolved_location_name,
              COALESCE(u.location_id, c.location_id) AS resolved_location_id
       FROM users u
       JOIN roles r ON r.id = u.role_id
       LEFT JOIN users m ON m.id = u.reporting_to_id
       LEFT JOIN cities c ON c.id = u.city_id
       LEFT JOIN locations cl ON cl.id = c.location_id
       LEFT JOIN locations l ON l.id = u.location_id
       ORDER BY r.level DESC, u.name ASC`
    )
    .all();

  let allowedSet = null;
  if (!viewer.isAdmin) {
    allowedSet = getDownlineUserIds(db, viewer.id, true);
  }

  const scopedRows = allowedSet ? allRows.filter((r) => allowedSet.has(r.id)) : allRows;

  return {
    allowedSet,
    users: scopedRows.map((r) => ({
      id: r.id,
      name: r.name,
      email: r.email,
      phone: r.phone,
      roleId: r.role_id,
      roleName: r.role_name,
      team: r.role_team,
      roleLevel: r.role_level,
      reportingToId: r.reporting_to_id,
      reportingToName: r.reporting_to_name,
      cityId: r.city_id,
      cityName: r.city_name,
      locationId: r.location_id,
      locationName: r.location_name,
      resolvedLocationId: r.resolved_location_id,
      resolvedLocationName: r.resolved_location_name,
      mappedLabel:
        r.role_team === 'Sales'
          ? r.city_name
            ? `${r.city_name} (${r.resolved_location_name || 'No Hub'})`
            : 'Unassigned City'
          : r.role_team === 'Operation'
          ? r.location_name || 'Unassigned Location'
          : 'System Wide',
      isActive: Boolean(r.is_active),
      createdAt: r.created_at,
    })),
  };
}

function buildTree(users, rootUserId, isAdmin) {
  const nodeMap = new Map(users.map((u) => [u.id, { ...u, children: [] }]));
  const roots = [];

  for (const node of nodeMap.values()) {
    if (node.id === rootUserId && !isAdmin) {
      roots.push(node);
      continue;
    }
    if (node.reportingToId && nodeMap.has(node.reportingToId)) {
      nodeMap.get(node.reportingToId).children.push(node);
    } else {
      roots.push(node);
    }
  }

  if (!isAdmin && nodeMap.has(rootUserId)) {
    return [nodeMap.get(rootUserId)];
  }
  return roots;
}

router.use(requireAuth);

router.get('/my-team', (req, res) => {
  const db = getDb();
  const { roleId = '', cityId = '', locationId = '', status = '', search = '', managerId = '' } =
    req.query;

  const { allowedSet, users: fullScopeUsers } = loadScopedUsers(db, req.user);

  // Optional sub-manager filter (still strictly enforced within allowedSet!)
  let workingUsers = fullScopeUsers;
  let selectedRootId = req.user.id;

  if (managerId) {
    const targetMgrId = Number(managerId);
    if (!req.user.isAdmin && !allowedSet.has(targetMgrId)) {
      return res.status(403).json({
        error: 'Forbidden: Selected manager is outside your reporting downline.',
      });
    }
    const subDownline = getDownlineUserIds(db, targetMgrId, true);
    workingUsers = fullScopeUsers.filter((u) => subDownline.has(u.id));
    selectedRootId = targetMgrId;
  }

  // Headcount counts across workingUsers (before table filters, or reflecting manager scope)
  const roleCountMap = new Map();
  let activeCount = 0;
  let inactiveCount = 0;

  for (const u of workingUsers) {
    if (u.isActive) activeCount++;
    else inactiveCount++;

    if (!roleCountMap.has(u.roleId)) {
      roleCountMap.set(u.roleId, {
        roleId: u.roleId,
        roleName: u.roleName,
        team: u.team,
        level: u.roleLevel,
        total: 0,
        active: 0,
        inactive: 0,
      });
    }
    const entry = roleCountMap.get(u.roleId);
    entry.total++;
    if (u.isActive) entry.active++;
    else entry.inactive++;
  }

  // Apply UI filters to flatList (and mark matching nodes in tree)
  const filteredFlat = workingUsers.filter((u) => {
    if (roleId && u.roleId !== Number(roleId)) return false;
    if (cityId && u.cityId !== Number(cityId)) return false;
    if (locationId && u.resolvedLocationId !== Number(locationId)) return false;
    if (status === 'active' && !u.isActive) return false;
    if (status === 'inactive' && u.isActive) return false;
    if (String(search).trim()) {
      const q = String(search).trim().toLowerCase();
      if (
        !u.name.toLowerCase().includes(q) &&
        !u.email.toLowerCase().includes(q) &&
        !u.phone.toLowerCase().includes(q)
      ) {
        return false;
      }
    }
    return true;
  });

  const matchingIds = new Set(filteredFlat.map((u) => u.id));
  const treeUsers = workingUsers.map((u) => ({
    ...u,
    matchesFilter: matchingIds.has(u.id),
  }));

  const tree = buildTree(treeUsers, selectedRootId, req.user.isAdmin && !managerId);

  res.json({
    scopeRootUserId: selectedRootId,
    isAdminScope: req.user.isAdmin && !managerId,
    tree,
    flatList: filteredFlat,
    counts: {
      total: workingUsers.length,
      active: activeCount,
      inactive: inactiveCount,
      byRole: Array.from(roleCountMap.values()).sort((a, b) => b.level - a.level),
    },
  });
});

// Enforces server-side downline check even if user manually changes ID in URL!
router.get('/users/:id', (req, res) => {
  const db = getDb();
  const targetId = Number(req.params.id);

  if (!req.user.isAdmin) {
    const downlineIds = getDownlineUserIds(db, req.user.id, true);
    if (!downlineIds.has(targetId)) {
      return res.status(403).json({
        error: 'Access denied: This user is outside your reporting downline.',
      });
    }
  }

  const { users } = loadScopedUsers(db, req.user);
  const target = users.find((u) => u.id === targetId);
  if (!target) {
    return res.status(404).json({ error: 'User not found within your team scope.' });
  }

  const directReports = users.filter((u) => u.reportingToId === targetId);
  const subDownline = getDownlineUserIds(db, targetId, false);

  res.json({
    user: target,
    directReports,
    totalSubordinates: subDownline.size,
  });
});

module.exports = router;

