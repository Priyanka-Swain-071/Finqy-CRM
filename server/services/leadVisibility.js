const { query, queryOne } = require('../db');
const { getDownlineUserIds } = require('./hierarchy');

/**
 * Walk reporting_to_id upward from a user to return their Sales reporting managers (AM -> RH -> ZH -> BH).
 */
async function getSalesReportingUpline(userId) {
  const rows = await query(
    `SELECT u.id, u.name, u.email, u.reporting_to_id, u.is_active,
            r.name AS role_name, r.team AS role_team, r.level AS role_level,
            c.name AS city_name
     FROM users u
     JOIN roles r ON r.id = u.role_id
     LEFT JOIN cities c ON c.id = u.city_id`
  );

  const byId = new Map(rows.map((r) => [r.id, r]));
  const upline = [];
  const seen = new Set([userId]);
  let current = byId.get(userId)?.reporting_to_id || null;

  while (current && !seen.has(current)) {
    seen.add(current);
    const mgr = byId.get(current);
    if (!mgr) break;
    upline.push({
      id: mgr.id,
      name: mgr.name,
      email: mgr.email,
      roleName: mgr.role_name,
      team: mgr.role_team,
      cityName: mgr.city_name,
      isActive: Boolean(mgr.is_active),
    });
    current = mgr.reporting_to_id || null;
  }

  return upline;
}

/**
 * Reusable Lead Visibility Lookup Service (MySQL 8.0 async)
 * Implements:
 *   - Sales Hierarchy: Sales Owner (e.g. TM) -> Reporting Managers (AM -> RH -> ...)
 *   - Ops Routing: Lead City (or Sales User City) -> Location -> Operation Users (RTO -> Checker)
 */
async function lookupOperationUsersForSalesUser(salesUserId, cityIdOverride = null) {
  const salesUser = await queryOne(
    `SELECT u.id, u.name, u.email, u.is_active, u.city_id,
            r.id AS role_id, r.name AS role_name, r.team AS role_team,
            c.name AS user_city_name
     FROM users u
     JOIN roles r ON r.id = u.role_id
     LEFT JOIN cities c ON c.id = u.city_id
     WHERE u.id = ?`,
    [salesUserId]
  );

  if (!salesUser) {
    return {
      salesUser: null,
      salesReportingChain: [],
      city: null,
      location: null,
      visibleOperationUsers: [],
      hiddenOperationUsers: [],
    };
  }

  const targetCityId = cityIdOverride ? Number(cityIdOverride) : salesUser.city_id;
  const salesReportingChain = await getSalesReportingUpline(salesUser.id);

  const cityRow = targetCityId
    ? await queryOne(
        `SELECT c.id AS city_id, c.name AS city_name,
                s.id AS state_id, s.name AS state_name,
                l.id AS location_id, l.name AS location_name
         FROM cities c
         JOIN states s ON s.id = c.state_id
         JOIN locations l ON l.id = c.location_id
         WHERE c.id = ?`,
        [targetCityId]
      )
    : null;

  const formattedSalesUser = {
    id: salesUser.id,
    name: salesUser.name,
    email: salesUser.email,
    roleName: salesUser.role_name,
    team: salesUser.role_team,
    cityId: salesUser.city_id,
    cityName: salesUser.user_city_name,
    isActive: Boolean(salesUser.is_active),
  };

  if (!cityRow) {
    return {
      salesUser: formattedSalesUser,
      salesReportingChain,
      city: null,
      location: null,
      visibleOperationUsers: [],
      hiddenOperationUsers: [],
    };
  }

  const allOperationUsers = await query(
    `SELECT u.id, u.name, u.email, u.phone, u.is_active, u.location_id,
            r.id AS role_id, r.name AS role_name, r.team AS role_team, r.level AS role_level,
            l.name AS location_name
     FROM users u
     JOIN roles r ON r.id = u.role_id
     LEFT JOIN locations l ON l.id = u.location_id
     WHERE r.team = 'Operation'
     ORDER BY
       CASE LOWER(TRIM(r.name))
         WHEN 'rto' THEN 1
         WHEN 'pdd' THEN 2
         WHEN 'deputy checker' THEN 3
         WHEN 'checker' THEN 4
         WHEN 'finance' THEN 5
         ELSE 6
       END ASC,
       r.level ASC,
       u.name ASC`
  );

  const visibleOperationUsers = [];
  const hiddenOperationUsers = [];

  for (const opUser of allOperationUsers) {
    if (opUser.location_id === cityRow.location_id && opUser.is_active === 1) {
      visibleOperationUsers.push(opUser);
    } else {
      hiddenOperationUsers.push({
        ...opUser,
        reason:
          opUser.is_active === 0
            ? 'User is inactive'
            : `Mapped to ${opUser.location_name || 'no location'} instead of ${cityRow.location_name}`,
      });
    }
  }

  return {
    salesUser: formattedSalesUser,
    salesReportingChain,
    city: {
      id: cityRow.city_id,
      name: cityRow.city_name,
      stateId: cityRow.state_id,
      stateName: cityRow.state_name,
    },
    location: {
      id: cityRow.location_id,
      name: cityRow.location_name,
    },
    visibleOperationUsers,
    hiddenOperationUsers,
  };
}

const LEAD_SELECT_SQL = `
  SELECT ld.id, ld.lead_code, ld.customer_name, ld.customer_phone, ld.vehicle_number, ld.product_name,
         ld.amount, ld.stage, ld.ops_status, ld.owner_user_id,
         COALESCE(ld.city_id, u.city_id) AS city_id,
         ld.created_by_user_id, ld.created_at,
         ld.rto_action_by_user_id, ld.rto_action_at, ld.rto_remark,
         ld.checker_action_by_user_id, ld.checker_action_at, ld.checker_remark,
         u.name AS owner_name, u.email AS owner_email,
         r.name AS owner_role_name, r.team AS owner_team,
         creator.name AS created_by_name,
         rto_u.name AS rto_actor_name,
         chk_u.name AS checker_actor_name,
         c.name AS city_name, s.name AS state_name,
         l.id AS location_id, l.name AS location_name
  FROM leads ld
  JOIN users u ON u.id = ld.owner_user_id
  JOIN roles r ON r.id = u.role_id
  LEFT JOIN users creator ON creator.id = ld.created_by_user_id
  LEFT JOIN users rto_u ON rto_u.id = ld.rto_action_by_user_id
  LEFT JOIN users chk_u ON chk_u.id = ld.checker_action_by_user_id
  LEFT JOIN cities c ON c.id = COALESCE(ld.city_id, u.city_id)
  LEFT JOIN states s ON s.id = c.state_id
  LEFT JOIN locations l ON l.id = c.location_id
`;

async function getLeadWithContext(leadId) {
  return queryOne(`${LEAD_SELECT_SQL} WHERE ld.id = ?`, [leadId]);
}

async function getVisibleLeadsForUser(viewer) {
  const allLeads = await query(`${LEAD_SELECT_SQL} ORDER BY ld.id DESC`);

  if (viewer.isAdmin || viewer.isHr) {
    return allLeads.map((lead) => ({
      ...lead,
      amount: Number(lead.amount),
      visibilityReason: viewer.isAdmin
        ? `Admin access (all leads · ${lead.ops_status})`
        : `HR visibility (${lead.ops_status})`,
    }));
  }

  if (viewer.team === 'Operation') {
    const lookupCache = new Map();
    const visibleLeads = [];

    for (const lead of allLeads) {
      const cacheKey = `${lead.owner_user_id}:${lead.city_id || ''}`;
      let lk = lookupCache.get(cacheKey);
      if (!lk) {
        lk = await lookupOperationUsersForSalesUser(lead.owner_user_id, lead.city_id);
        lookupCache.set(cacheKey, lk);
      }

      if (lk.visibleOperationUsers.some((op) => op.id === viewer.id)) {
        visibleLeads.push({
          ...lead,
          amount: Number(lead.amount),
          visibilityReason: `City "${lk.city?.name}" → Location "${lk.location?.name}" matches your assigned location · ${lead.ops_status}`,
        });
      }
    }

    return visibleLeads;
  }

  if (viewer.team === 'Sales') {
    const downlineIds = await getDownlineUserIds(viewer.id, true);
    return allLeads
      .filter((lead) => downlineIds.has(lead.owner_user_id))
      .map((lead) => ({
        ...lead,
        amount: Number(lead.amount),
        visibilityReason:
          lead.owner_user_id === viewer.id
            ? `Punched/owned by you · City "${lead.city_name}"`
            : `Reporting downline: ${lead.owner_name} (${lead.owner_role_name}) · City "${lead.city_name}"`,
      }));
  }

  return [];
}

module.exports = {
  getSalesReportingUpline,
  lookupOperationUsersForSalesUser,
  getLeadWithContext,
  getVisibleLeadsForUser,
};
