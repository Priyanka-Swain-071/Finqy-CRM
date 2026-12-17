const { query, queryOne } = require('../db');
const { getDownlineUserIds } = require('./hierarchy');

/**
 * Reusable Lead Visibility Lookup Service (MySQL 8.0 async)
 * Implements: Sales user -> City -> Location -> Operation users mapped to that location.
 */
async function lookupOperationUsersForSalesUser(salesUserId) {
  const salesUser = await queryOne(
    `SELECT u.id, u.name, u.email, u.is_active,
            r.id AS role_id, r.name AS role_name, r.team AS role_team,
            c.id AS city_id, c.name AS city_name,
            s.id AS state_id, s.name AS state_name,
            l.id AS location_id, l.name AS location_name
     FROM users u
     JOIN roles r ON r.id = u.role_id
     LEFT JOIN cities c ON c.id = u.city_id
     LEFT JOIN states s ON s.id = c.state_id
     LEFT JOIN locations l ON l.id = c.location_id
     WHERE u.id = ?`,
    [salesUserId]
  );

  if (!salesUser) {
    return {
      salesUser: null,
      city: null,
      location: null,
      visibleOperationUsers: [],
      hiddenOperationUsers: [],
    };
  }

  if (!salesUser.city_id || !salesUser.location_id) {
    return {
      salesUser,
      city: null,
      location: null,
      visibleOperationUsers: [],
      hiddenOperationUsers: [],
    };
  }

  const allOperationUsers = await query(
    `SELECT u.id, u.name, u.email, u.phone, u.is_active, u.location_id,
            r.id AS role_id, r.name AS role_name, r.team AS role_team,
            l.name AS location_name
     FROM users u
     JOIN roles r ON r.id = u.role_id
     LEFT JOIN locations l ON l.id = u.location_id
     WHERE r.team = 'Operation'
     ORDER BY u.name ASC`
  );

  const visibleOperationUsers = [];
  const hiddenOperationUsers = [];

  for (const opUser of allOperationUsers) {
    if (opUser.location_id === salesUser.location_id && opUser.is_active === 1) {
      visibleOperationUsers.push(opUser);
    } else {
      hiddenOperationUsers.push({
        ...opUser,
        reason:
          opUser.is_active === 0
            ? 'User is inactive'
            : `Mapped to ${opUser.location_name || 'no location'} instead of ${salesUser.location_name}`,
      });
    }
  }

  return {
    salesUser: {
      id: salesUser.id,
      name: salesUser.name,
      email: salesUser.email,
      roleName: salesUser.role_name,
      team: salesUser.role_team,
      isActive: Boolean(salesUser.is_active),
    },
    city: {
      id: salesUser.city_id,
      name: salesUser.city_name,
      stateId: salesUser.state_id,
      stateName: salesUser.state_name,
    },
    location: {
      id: salesUser.location_id,
      name: salesUser.location_name,
    },
    visibleOperationUsers,
    hiddenOperationUsers,
  };
}

async function getVisibleLeadsForUser(viewer) {
  const allLeads = await query(
    `SELECT ld.id, ld.lead_code, ld.customer_name, ld.customer_phone, ld.product_name,
            ld.amount, ld.stage, ld.owner_user_id, ld.created_at,
            u.name AS owner_name, u.email AS owner_email, u.city_id,
            r.name AS owner_role_name, r.team AS owner_team,
            c.name AS city_name, s.name AS state_name,
            l.id AS location_id, l.name AS location_name
     FROM leads ld
     JOIN users u ON u.id = ld.owner_user_id
     JOIN roles r ON r.id = u.role_id
     LEFT JOIN cities c ON c.id = u.city_id
     LEFT JOIN states s ON s.id = c.state_id
     LEFT JOIN locations l ON l.id = c.location_id
     ORDER BY ld.id DESC`
  );

  if (viewer.isAdmin || viewer.isHr) {
    return allLeads.map((lead) => ({
      ...lead,
      amount: Number(lead.amount),
      visibilityReason: viewer.isAdmin ? 'Admin access (all leads)' : 'HR visibility',
    }));
  }

  if (viewer.team === 'Operation') {
    return allLeads
      .filter((lead) => viewer.locationId && lead.location_id === viewer.locationId)
      .map((lead) => ({
        ...lead,
        amount: Number(lead.amount),
        visibilityReason: `City "${lead.city_name}" → Location "${lead.location_name}" matches your mapped location`,
      }));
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
            ? 'Owned by you'
            : `Owned by ${lead.owner_name} in your downline`,
      }));
  }

  return [];
}

module.exports = {
  lookupOperationUsersForSalesUser,
  getVisibleLeadsForUser,
};
