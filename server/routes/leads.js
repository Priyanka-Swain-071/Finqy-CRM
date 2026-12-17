const express = require('express');
const { query, queryOne, execute } = require('../db');
const { requireAuth, requirePermission } = require('../middleware/auth');
const { asyncHandler } = require('../middleware/asyncHandler');
const {
  lookupOperationUsersForSalesUser,
  getLeadWithContext,
  getVisibleLeadsForUser,
} = require('../services/leadVisibility');
const { getDownlineUserIds } = require('../services/hierarchy');

const router = express.Router();

function normalizeVehicleNumber(raw) {
  return String(raw || '')
    .replace(/[\s-]+/g, '')
    .trim()
    .toUpperCase();
}

router.use(requireAuth);

router.get(
  '/',
  requirePermission('Lead', 'View'),
  asyncHandler(async (req, res) => {
    const leads = await getVisibleLeadsForUser(req.user);

    const [salesRows, cityRows] = await Promise.all([
      query(
        `SELECT u.id, u.name, u.email, u.is_active, u.city_id,
                r.name AS role_name, r.level AS role_level,
                m.name AS reporting_to_name,
                c.name AS city_name, l.id AS location_id, l.name AS location_name
         FROM users u
         JOIN roles r ON r.id = u.role_id
         LEFT JOIN users m ON m.id = u.reporting_to_id
         LEFT JOIN cities c ON c.id = u.city_id
         LEFT JOIN locations l ON l.id = c.location_id
         WHERE r.team = 'Sales'
         ORDER BY r.level ASC, u.name ASC`
      ),
      query(
        `SELECT c.id, c.name, s.name AS state_name, l.id AS location_id, l.name AS location_name
         FROM cities c
         JOIN states s ON s.id = c.state_id
         JOIN locations l ON l.id = c.location_id
         WHERE c.is_active = 1
         ORDER BY c.name ASC`
      ),
    ]);

    const formatSalesUser = (s) => ({
      id: s.id,
      name: s.name,
      email: s.email,
      roleName: s.role_name,
      roleLevel: s.role_level,
      reportingToName: s.reporting_to_name,
      cityId: s.city_id,
      cityName: s.city_name,
      locationId: s.location_id,
      locationName: s.location_name,
      isActive: Boolean(s.is_active),
    });

    const salesUsers = salesRows.map(formatSalesUser);

    let assignableSalesUsers = [];
    if (req.user.isAdmin) {
      assignableSalesUsers = salesUsers.filter((s) => s.isActive);
    } else if (req.user.team === 'Sales') {
      const downline = await getDownlineUserIds(req.user.id, true);
      assignableSalesUsers = salesUsers.filter((s) => s.isActive && downline.has(s.id));
    }

    res.json({
      leads,
      salesUsers,
      assignableSalesUsers,
      cities: cityRows.map((c) => ({
        id: c.id,
        name: c.name,
        stateName: c.state_name,
        locationId: c.location_id,
        locationName: c.location_name,
      })),
    });
  })
);

router.get(
  '/visibility-lookup/:salesUserId',
  requirePermission('Lead', 'View'),
  asyncHandler(async (req, res) => {
    if (!req.user.isAdmin) {
      return res.status(403).json({
        error: 'Forbidden: Lead visibility hierarchy explorer is available only to Admin.',
      });
    }
    const canExploreVisibility =
      req.user.isAdmin || (req.user.team === 'Sales' && !req.user.reportsToRoleId);
    if (!canExploreVisibility) {
      if (!req.user.isAdmin) {
        return res.status(403).json({
          error: 'Forbidden: Lead visibility hierarchy explorer is available only to Admin and top-level Sales head.',
          error: 'Forbidden: Lead visibility hierarchy explorer is available only to Admin.',
        });
      }
      const salesUserId = Number(req.params.salesUserId);
      const cityId = req.query.cityId ? Number(req.query.cityId) : null;
      const result = await lookupOperationUsersForSalesUser(salesUserId, cityId);
      if (!result.salesUser) {
        return res.status(404).json({ error: 'Sales user not found.' });
      }
      res.json(result);
    })
);

router.post(
  '/',
  requirePermission('Lead', 'Create'),
  asyncHandler(async (req, res) => {
    const customerName = String(req.body?.customerName || '').trim();
    const customerPhone = String(req.body?.customerPhone || '').trim();
    const vehicleNumber = normalizeVehicleNumber(req.body?.vehicleNumber);
    const productName = String(req.body?.productName || '').trim();
    const amount = Number(req.body?.amount || 0);
    const stage = String(req.body?.stage || 'New').trim();
    const ownerUserId = Number(req.body?.ownerUserId || req.user.id);
    const rawCityId = req.body?.cityId ? Number(req.body.cityId) : null;

    if (!customerName || !customerPhone || !vehicleNumber || !productName) {
      return res.status(400).json({
        error: 'Customer name, mobile number, vehicle number, and product are required.',
      });
    }
    if (!/^\d{10}$/.test(customerPhone)) {
      return res.status(400).json({
        error: 'Customer mobile number must contain digits only (10 digits).',
      });
    }
    if (!/^[A-Z0-9]{4,20}$/.test(vehicleNumber)) {
      return res.status(400).json({
        error: 'Vehicle number must be 4–20 alphanumeric characters (e.g. MH01AB1234).',
      });
    }

    const dupVehicle = await queryOne(
      'SELECT id, lead_code FROM leads WHERE UPPER(vehicle_number) = ?',
      [vehicleNumber]
    );
    if (dupVehicle) {
      return res.status(409).json({
        error: `Vehicle number "${vehicleNumber}" already exists on lead ${dupVehicle.lead_code}.`,
      });
    }

    const owner = await queryOne(
      'SELECT u.id, u.name, u.city_id, r.team FROM users u JOIN roles r ON r.id = u.role_id WHERE u.id = ?',
      [ownerUserId]
    );

    if (!owner || owner.team !== 'Sales') {
      return res.status(400).json({ error: 'Lead owner must be a Sales team user.' });
    }

    if (!req.user.isAdmin) {
      const downline = await getDownlineUserIds(req.user.id, true);
      if (!downline.has(ownerUserId)) {
        return res.status(403).json({
          error: 'You can only assign leads to yourself or sales users in your downline.',
        });
      }
    }

    const cityId = rawCityId || owner.city_id;
    if (!cityId) {
      return res.status(400).json({ error: 'Lead city is required.' });
    }

    const city = await queryOne(
      `SELECT c.id, c.name, c.is_active, l.name AS location_name
       FROM cities c
       JOIN locations l ON l.id = c.location_id
       WHERE c.id = ?`,
      [cityId]
    );
    if (!city) {
      return res.status(400).json({ error: 'Selected lead city does not exist.' });
    }
    if (!city.is_active) {
      return res.status(400).json({ error: `City "${city.name}" is inactive.` });
    }

    const code = `LD-${Math.floor(1000 + Math.random() * 9000)}`;
    const ins = await execute(
      `INSERT INTO leads
       (lead_code, customer_name, customer_phone, vehicle_number, product_name, amount, stage, ops_status, owner_user_id, city_id, created_by_user_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'Pending RTO', ?, ?, ?)`,
      [code, customerName, customerPhone, vehicleNumber, productName, amount, stage, ownerUserId, cityId, req.user.id]
    );

    const created = await getLeadWithContext(ins.insertId);

    res.status(201).json({
      message: `Lead ${code} punched for ${owner.name} in ${city.name} (${city.location_name}).`,
      leadId: ins.insertId,
      lead: created,
    });
  })
);

router.put(
  '/:id',
  requirePermission('Lead', 'Update'),
  asyncHandler(async (req, res) => {
    const leadId = Number(req.params.id);
    const lead = await getLeadWithContext(leadId);
    if (!lead) {
      return res.status(404).json({ error: 'Lead not found.' });
    }

    if (!req.user.isAdmin) {
      if (req.user.team === 'Sales') {
        const downline = await getDownlineUserIds(req.user.id, true);
        if (!downline.has(lead.owner_user_id)) {
          return res.status(403).json({ error: 'Forbidden: Lead is outside your reporting downline.' });
        }
      } else if (req.user.team === 'Operation') {
        if (!req.user.locationId || req.user.locationId !== lead.location_id) {
          return res.status(403).json({ error: 'Forbidden: Lead is outside your assigned location.' });
        }
      }
    }

    const customerName = String(req.body?.customerName ?? lead.customer_name).trim();
    const customerPhone = String(req.body?.customerPhone ?? lead.customer_phone).trim();
    const vehicleNumber =
      req.body?.vehicleNumber !== undefined
        ? normalizeVehicleNumber(req.body.vehicleNumber)
        : normalizeVehicleNumber(lead.vehicle_number);
    const productName = String(req.body?.productName ?? lead.product_name).trim();
    const amount = req.body?.amount !== undefined ? Number(req.body.amount) : Number(lead.amount);
    const stage = String(req.body?.stage ?? lead.stage).trim();
    const nextCityId = req.body?.cityId ? Number(req.body.cityId) : lead.city_id;

    if (!customerName || !customerPhone || !vehicleNumber || !productName) {
      return res.status(400).json({
        error: 'Customer name, mobile number, vehicle number, and product are required.',
      });
    }
    if (!/^\d{10}$/.test(customerPhone)) {
      return res.status(400).json({
        error: 'Customer mobile number must contain digits only (10 digits).',
      });
    }
    if (!/^[A-Z0-9]{4,20}$/.test(vehicleNumber)) {
      return res.status(400).json({
        error: 'Vehicle number must be 4–20 alphanumeric characters (e.g. MH01AB1234).',
      });
    }

    const dupVehicle = await queryOne(
      'SELECT id, lead_code FROM leads WHERE UPPER(vehicle_number) = ? AND id != ?',
      [vehicleNumber, leadId]
    );
    if (dupVehicle) {
      return res.status(409).json({
        error: `Vehicle number "${vehicleNumber}" already exists on lead ${dupVehicle.lead_code}.`,
      });
    }

    if (nextCityId) {
      const city = await queryOne('SELECT id, is_active FROM cities WHERE id = ?', [nextCityId]);
      if (!city) return res.status(400).json({ error: 'Selected lead city does not exist.' });
      if (!city.is_active) return res.status(400).json({ error: 'Selected lead city is inactive.' });
    }

    await execute(
      `UPDATE leads
       SET customer_name = ?, customer_phone = ?, vehicle_number = ?, product_name = ?, amount = ?, stage = ?, city_id = ?
       WHERE id = ?`,
      [customerName, customerPhone, vehicleNumber, productName, amount, stage, nextCityId, leadId]
    );

    const updated = await getLeadWithContext(leadId);
    res.json({
      message: `Lead ${lead.lead_code} updated.`,
      lead: updated,
    });
  })
);

router.delete(
  '/:id',
  requirePermission('Lead', 'Delete'),
  asyncHandler(async (req, res) => {
    const leadId = Number(req.params.id);
    const lead = await getLeadWithContext(leadId);
    if (!lead) {
      return res.status(404).json({ error: 'Lead not found.' });
    }

    if (!req.user.isAdmin) {
      if (req.user.team === 'Sales') {
        const downline = await getDownlineUserIds(req.user.id, true);
        if (!downline.has(lead.owner_user_id)) {
          return res.status(403).json({ error: 'Forbidden: Lead is outside your reporting downline.' });
        }
      } else if (req.user.team === 'Operation') {
        if (!req.user.locationId || req.user.locationId !== lead.location_id) {
          return res.status(403).json({ error: 'Forbidden: Lead is outside your assigned location.' });
        }
      }
    }

    await execute('DELETE FROM leads WHERE id = ?', [leadId]);
    res.json({ message: `Lead ${lead.lead_code} deleted.` });
  })
);

router.patch(
  '/:id/ops-action',
  requirePermission('Lead', 'Update'),
  asyncHandler(async (req, res) => {
    const leadId = Number(req.params.id);
    const action = String(req.body?.action || '').trim();
    const remark = String(req.body?.remark || '').trim() || null;

    if (!['rto_verify', 'checker_approve', 'reject'].includes(action)) {
      return res.status(400).json({ error: 'Invalid action. Use rto_verify, checker_approve, or reject.' });
    }

    const lead = await getLeadWithContext(leadId);
    if (!lead) {
      return res.status(404).json({ error: 'Lead not found.' });
    }

    if (!req.user.isAdmin) {
      if (req.user.team !== 'Operation') {
        return res.status(403).json({ error: 'Only Operation team users or Admin can act on Ops verification.' });
      }
      if (!req.user.locationId || req.user.locationId !== lead.location_id) {
        return res.status(403).json({
          error: `Forbidden: Lead belongs to "${lead.location_name || 'Unknown'}", which is outside your assigned location.`,
        });
      }
    }

    const isCheckerRole = String(req.user.roleName || '').toLowerCase().includes('checker');

    if (action === 'rto_verify') {
      if (lead.ops_status !== 'Pending RTO') {
        return res.status(400).json({
          error: `Lead ${lead.lead_code} is currently "${lead.ops_status}", not "Pending RTO".`,
        });
      }
      if (!req.user.isAdmin && isCheckerRole) {
        return res.status(403).json({
          error: 'RTO verification must be completed by an RTO/Operations executive before Checker.',
        });
      }

      await execute(
        `UPDATE leads
         SET ops_status = 'Pending Checker',
             stage = 'RTO Verified',
             rto_action_by_user_id = ?,
             rto_action_at = NOW(),
             rto_remark = ?
         WHERE id = ?`,
        [req.user.id, remark || 'Verified by RTO; forwarded to Checker', leadId]
      );

      const updated = await getLeadWithContext(leadId);
      return res.json({
        message: `Lead ${lead.lead_code} verified by RTO and forwarded to Checker.`,
        lead: updated,
      });
    }

    if (action === 'checker_approve') {
      if (lead.ops_status !== 'Pending Checker') {
        return res.status(400).json({
          error: `Lead ${lead.lead_code} must be RTO-verified ("Pending Checker") before Checker approval.`,
        });
      }
      if (!req.user.isAdmin && !isCheckerRole) {
        return res.status(403).json({
          error: 'Only a Checker / Deputy Checker role can perform final Checker approval.',
        });
      }

      await execute(
        `UPDATE leads
         SET ops_status = 'Checker Approved',
             stage = 'Checker Approved',
             checker_action_by_user_id = ?,
             checker_action_at = NOW(),
             checker_remark = ?
         WHERE id = ?`,
        [req.user.id, remark || 'Approved by Checker', leadId]
      );

      const updated = await getLeadWithContext(leadId);
      return res.json({
        message: `Lead ${lead.lead_code} approved by Checker.`,
        lead: updated,
      });
    }

    // action === 'reject'
    if (!remark) {
      return res.status(400).json({ error: 'A remark is required when rejecting a lead.' });
    }
    if (lead.ops_status === 'Checker Approved' || lead.ops_status === 'Rejected') {
      return res.status(400).json({ error: `Lead ${lead.lead_code} is already "${lead.ops_status}".` });
    }
    if (!req.user.isAdmin) {
      if (lead.ops_status === 'Pending RTO' && isCheckerRole) {
        return res.status(403).json({ error: 'Lead is awaiting RTO verification first.' });
      }
      if (lead.ops_status === 'Pending Checker' && !isCheckerRole) {
        return res.status(403).json({ error: 'Lead is already in Checker queue.' });
      }
    }

    if (lead.ops_status === 'Pending RTO') {
      await execute(
        `UPDATE leads
         SET ops_status = 'Rejected', stage = 'Rejected',
             rto_action_by_user_id = ?, rto_action_at = NOW(), rto_remark = ?
         WHERE id = ?`,
        [req.user.id, remark, leadId]
      );
    } else {
      await execute(
        `UPDATE leads
         SET ops_status = 'Rejected', stage = 'Rejected',
             checker_action_by_user_id = ?, checker_action_at = NOW(), checker_remark = ?
         WHERE id = ?`,
        [req.user.id, remark, leadId]
      );
    }

    const updated = await getLeadWithContext(leadId);
    return res.json({
      message: `Lead ${lead.lead_code} marked as Rejected.`,
      lead: updated,
    });
  })
);

module.exports = router;
