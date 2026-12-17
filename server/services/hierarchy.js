/**
 * Role & User Hierarchy Service
 * All hierarchy logic is purely data-driven from the `roles` and `users` tables.
 * Zero role names are hardcoded anywhere.
 */

function recomputeRoleLevels(db) {
  const roles = db.prepare('SELECT id, reports_to_role_id FROM roles').all();
  const childrenMap = new Map();

  for (const role of roles) {
    childrenMap.set(role.id, []);
  }
  for (const role of roles) {
    if (role.reports_to_role_id && childrenMap.has(role.reports_to_role_id)) {
      childrenMap.get(role.reports_to_role_id).push(role.id);
    }
  }

  const memo = new Map();
  const visiting = new Set();

  function computeLevel(roleId) {
    if (memo.has(roleId)) return memo.get(roleId);
    if (visiting.has(roleId)) return 1; // cycle guard
    visiting.add(roleId);

    const children = childrenMap.get(roleId) || [];
    let level = 1;
    if (children.length > 0) {
      let maxChildLevel = 0;
      for (const childId of children) {
        const childLevel = computeLevel(childId);
        if (childLevel > maxChildLevel) {
          maxChildLevel = childLevel;
        }
      }
      level = maxChildLevel + 1;
    }

    visiting.delete(roleId);
    memo.set(roleId, level);
    return level;
  }

  const updateStmt = db.prepare(
    "UPDATE roles SET level = ?, updated_at = datetime('now') WHERE id = ?"
  );

  for (const role of roles) {
    const newLevel = computeLevel(role.id);
    updateStmt.run(newLevel, role.id);
  }
}

function wouldCreateRoleCycle(db, roleId, candidateParentRoleId) {
  if (!candidateParentRoleId) return false;
  if (roleId === candidateParentRoleId) return true;

  const roles = db.prepare('SELECT id, reports_to_role_id FROM roles').all();
  const parentMap = new Map(roles.map((r) => [r.id, r.reports_to_role_id]));

  let current = candidateParentRoleId;
  const seen = new Set();
  while (current) {
    if (current === roleId) return true;
    if (seen.has(current)) break;
    seen.add(current);
    current = parentMap.get(current) || null;
  }
  return false;
}

function getDownlineUserIds(db, rootUserId, includeSelf = true) {
  const users = db.prepare('SELECT id, reporting_to_id FROM users').all();
  const directReportsMap = new Map();

  for (const user of users) {
    if (user.reporting_to_id) {
      if (!directReportsMap.has(user.reporting_to_id)) {
        directReportsMap.set(user.reporting_to_id, []);
      }
      directReportsMap.get(user.reporting_to_id).push(user.id);
    }
  }

  const visited = new Set();
  const result = new Set();
  const queue = [rootUserId];
  visited.add(rootUserId);
  if (includeSelf) {
    result.add(rootUserId);
  }

  while (queue.length > 0) {
    const currentId = queue.shift();
    const children = directReportsMap.get(currentId) || [];
    for (const childId of children) {
      if (!visited.has(childId)) {
        visited.add(childId);
        result.add(childId);
        queue.push(childId);
      }
    }
  }

  return result;
}

module.exports = {
  recomputeRoleLevels,
  wouldCreateRoleCycle,
  getDownlineUserIds,
};

