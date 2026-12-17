const ALL_ACTIONS = ['Create', 'View', 'Update', 'Delete'];

const PERMISSION_CATALOG = [
  {
    module: 'Lead',
    label: 'Lead',
    description: 'B2B lead punch, lead visibility, RTO/Checker updates, and deletion',
    actions: ['Create', 'View', 'Update', 'Delete'],
  },
  {
    module: 'Users',
    label: 'Users',
    description: 'User directory, creation, profile edits, and status updates',
    actions: ['Create', 'View', 'Update', 'Delete'],
  },
  {
    module: 'Locations',
    label: 'Locations',
    description: 'States, Cities, and Location hubs master management',
    actions: ['Create', 'View', 'Update', 'Delete'],
  },
  {
    module: 'Roles',
    label: 'Roles',
    description: 'Role hierarchy, permission assignment, and status management',
    actions: ['Create', 'View', 'Update', 'Delete'],
  },
  {
    module: 'Team',
    label: 'Team',
    description: 'My Team reporting downline tree and member detail view',
    actions: ['View'],
  },
  {
    module: 'ActivationRequests',
    label: 'Activation Requests',
    description: 'Raise portal ID activation requests and HR verification queue',
    actions: ['Create', 'View', 'Update'],
  },
];

const MODULE_MAP = new Map(PERMISSION_CATALOG.map((m) => [m.module.toLowerCase(), m]));

function parsePermissions(raw) {
  if (!raw) return {};
  let obj = raw;
  if (typeof raw === 'string') {
    try {
      obj = JSON.parse(raw);
    } catch {
      return {};
    }
  }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return {};

  const normalized = {};
  for (const [key, val] of Object.entries(obj)) {
    const def = MODULE_MAP.get(String(key).toLowerCase());
    if (!def || !Array.isArray(val)) continue;
    const allowedSet = new Set(def.actions);
    const chosen = new Set();
    for (const act of val) {
      const match = def.actions.find((a) => a.toLowerCase() === String(act).toLowerCase());
      if (match && allowedSet.has(match)) {
        chosen.add(match);
      }
    }
    const ordered = ALL_ACTIONS.filter((a) => chosen.has(a));
    if (ordered.length > 0) {
      normalized[def.module] = ordered;
    }
  }
  return normalized;
}

function validateAndNormalizePermissions(raw) {
  if (raw === undefined || raw === null) {
    return { permissions: {} };
  }

  let obj = raw;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return { permissions: {} };
    try {
      obj = JSON.parse(trimmed);
    } catch {
      return { error: 'Permissions must be valid JSON.' };
    }
  }

  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    return { error: 'Permissions must be a JSON object mapping module names to action arrays.' };
  }

  const normalized = {};
  for (const [rawModule, rawActions] of Object.entries(obj)) {
    const def = MODULE_MAP.get(String(rawModule).trim().toLowerCase());
    if (!def) {
      return {
        error: `Unknown permission module "${rawModule}". Allowed modules: ${PERMISSION_CATALOG.map((m) => m.module).join(', ')}.`,
      };
    }

    if (!Array.isArray(rawActions)) {
      return {
        error: `Actions for module "${def.module}" must be an array (e.g. ["Create", "View"]).`,
      };
    }

    const chosen = new Set();
    for (const rawAct of rawActions) {
      const match = def.actions.find((a) => a.toLowerCase() === String(rawAct).trim().toLowerCase());
      if (!match) {
        return {
          error: `Invalid action "${rawAct}" for module "${def.module}". Allowed actions: ${def.actions.join(', ')}.`,
        };
      }
      chosen.add(match);
    }

    const ordered = ALL_ACTIONS.filter((a) => chosen.has(a));
    if (ordered.length > 0) {
      normalized[def.module] = ordered;
    }
  }

  return { permissions: normalized };
}

function getDefaultPermissionsForRole({ team, isAdmin, isHr }) {
  if (isAdmin) {
    const full = {};
    for (const item of PERMISSION_CATALOG) {
      full[item.module] = [...item.actions];
    }
    return full;
  }
  if (isHr) {
    return {
      Lead: ['View'],
      Team: ['View'],
      ActivationRequests: ['View', 'Update'],
    };
  }
  if (team === 'Sales') {
    return {
      Lead: ['Create', 'View'],
      Team: ['View'],
      ActivationRequests: ['Create', 'View'],
    };
  }
  if (team === 'Operation') {
    return {
      Lead: ['View', 'Update'],
      Team: ['View'],
      ActivationRequests: ['View'],
    };
  }
  return {
    Team: ['View'],
  };
}

function hasPermission(user, moduleName, actionName) {
  if (!user) return false;
  if (user.isAdmin) return true;
  const actions = user.permissions?.[moduleName];
  return Array.isArray(actions) && actions.includes(actionName);
}

module.exports = {
  ALL_ACTIONS,
  PERMISSION_CATALOG,
  parsePermissions,
  validateAndNormalizePermissions,
  getDefaultPermissionsForRole,
  hasPermission,
};

