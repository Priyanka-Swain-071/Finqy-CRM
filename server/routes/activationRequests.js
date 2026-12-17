const express = require('express');
const { query, queryOne, execute, withTransaction } = require('../db');
const { requireAuth, requireHr, requirePermission } = require('../middleware/auth');
const { asyncHandler } = require('../middleware/asyncHandler');
const { getDownlineUserIds } = require('../services/hierarchy');

const router = express.Router();

const REQUEST_SELECT_SQL = `
  SELECT pr.*,
         tu.name AS target_user_name, tu.email AS target_user_email, tu.phone AS target_user_phone,
         tu.is_active AS target_user_is_active,
         tr.name AS target_role_name, tr.team AS target_team,
         tc.name AS target_city_name, tl.name AS target_location_name,
         ru.name AS raised_by_name, ru.email AS raised_by_email, rr.name AS raised_by_role_name,
         du.name AS decided_by_name, du.email AS decided_by_email
  FROM portal_activation_requests pr
  JOIN users tu ON tu.id = pr.target_user_id
  JOIN roles tr ON tr.id = tu.role_id
  LEFT JOIN cities tc ON tc.id = tu.city_id
  LEFT JOIN locations tl ON tl.id = tu.location_id
  JOIN users ru ON ru.id = pr.raised_by_user_id
  JOIN roles rr ON rr.id = ru.role_id
  LEFT JOIN users du ON du.id = pr.decided_by_user_id
`;

async function formatRequestRows(rows, conn = null) {
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);
  const placeholders = ids.map(() => '?').join(',');
  const allLogs = await query(
    `SELECT al.id, al.request_id, al.action, al.remark, al.acted_at,
            u.name AS actor_name, u.email AS actor_email, rl.name AS actor_role_name
     FROM activation_request_audit_logs al
     JOIN users u ON u.id = al.acted_by_user_id
     JOIN roles rl ON rl.id = u.role_id
     WHERE al.request_id IN (${placeholders})
     ORDER BY al.id ASC`,
    ids,
    conn
  );

  const logsByReq = new Map();
  for (const l of allLogs) {
    if (!logsByReq.has(l.request_id)) logsByReq.set(l.request_id, []);
    logsByReq.get(l.request_id).push({
      id: l.id,
      action: l.action,
      remark: l.remark,
      actedAt: l.acted_at,
      actorName: l.actor_name,
      actorEmail: l.actor_email,
      actorRoleName: l.actor_role_name,
    });
  }

  return rows.map((r) => ({
    id: r.id,
    targetUserId: r.target_user_id,
    targetUserName: r.target_user_name,
    targetUserEmail: r.target_user_email,
    targetUserPhone: r.target_user_phone,
    targetUserIsActive: Boolean(r.target_user_is_active),
    targetRoleName: r.target_role_name,
    targetTeam: r.target_team,
    targetMappedLabel: r.target_city_name || r.target_location_name || 'System',
    raisedByUserId: r.raised_by_user_id,
    raisedByName: r.raised_by_name,
    raisedByEmail: r.raised_by_email,
    raisedByRoleName: r.raised_by_role_name,
    reason: r.reason,
    status: r.status,
    decidedByUserId: r.decided_by_user_id,
    decidedByName: r.decided_by_name,
    decidedByEmail: r.decided_by_email,
    hrRemark: r.hr_remark,
    raisedAt: r.raised_at,
    decidedAt: r.decided_at,
    auditTrail: logsByReq.get(r.id) || [],
  }));
}

router.use(requireAuth);

router.get(
  '/eligible-users',
  requirePermission('ActivationRequests', 'View'),
  asyncHandler(async (req, res) => {
    const downlineIds = await getDownlineUserIds(req.user.id, false);
    if (downlineIds.size === 0) {
      return res.json({ items: [] });
    }

    const idList = Array.from(downlineIds);
    const placeholders = idList.map(() => '?').join(',');
    const rows = await query(
      `SELECT u.id, u.name, u.email, u.phone, u.is_active,
              r.name AS role_name, r.team,
              c.name AS city_name, l.name AS location_name,
              (SELECT COUNT(*) FROM portal_activation_requests pr
               WHERE pr.target_user_id = u.id AND pr.status = 'Pending') AS pending_count
       FROM users u
       JOIN roles r ON r.id = u.role_id
       LEFT JOIN cities c ON c.id = u.city_id
       LEFT JOIN locations l ON l.id = u.location_id
       WHERE u.id IN (${placeholders}) AND u.is_active = 0
       ORDER BY u.name ASC`,
      idList
    );

    res.json({
      items: rows.map((u) => ({
        id: u.id,
        name: u.name,
        email: u.email,
        phone: u.phone,
        roleName: u.role_name,
        team: u.team,
        mappedLabel: u.city_name || u.location_name || 'System',
        hasPendingRequest: Number(u.pending_count) > 0,
      })),
    });
  })
);

router.get(
  '/my-requests',
  requirePermission('ActivationRequests', 'View'),
  asyncHandler(async (req, res) => {
    const downlineIds = await getDownlineUserIds(req.user.id, true);
    const idList = Array.from(downlineIds);
    const placeholders = idList.map(() => '?').join(',');

    const rows = await query(
      `${REQUEST_SELECT_SQL}
       WHERE pr.raised_by_user_id = ? OR pr.target_user_id IN (${placeholders})
       ORDER BY pr.id DESC`,
      [req.user.id, ...idList]
    );

    res.json({ items: await formatRequestRows(rows) });
  })
);

router.post(
  '/',
  requirePermission('ActivationRequests', 'Create'),
  asyncHandler(async (req, res) => {
    const targetUserId = Number(req.body?.targetUserId);
    const reason = String(req.body?.reason || '').trim();

    if (!targetUserId) return res.status(400).json({ error: 'Target user is required.' });
    if (reason.length < 5) {
      return res.status(400).json({ error: 'Please provide a clear reason (at least 5 characters).' });
    }

    const targetUser = await queryOne('SELECT id, name, is_active FROM users WHERE id = ?', [targetUserId]);
    if (!targetUser) return res.status(404).json({ error: 'Target user not found.' });

    const downlineIds = await getDownlineUserIds(req.user.id, false);
    if (!downlineIds.has(targetUserId)) {
      return res.status(403).json({
        error: 'Forbidden: You can only raise activation requests for users in your reporting downline.',
      });
    }

    if (targetUser.is_active === 1) {
      return res.status(400).json({ error: `User "${targetUser.name}" is already active.` });
    }

    const existingPending = await queryOne(
      "SELECT id FROM portal_activation_requests WHERE target_user_id = ? AND status = 'Pending'",
      [targetUserId]
    );
    if (existingPending) {
      return res.status(409).json({
        error: `A pending activation request already exists for "${targetUser.name}".`,
      });
    }

    const formatted = await withTransaction(async (conn) => {
      const ins = await execute(
        `INSERT INTO portal_activation_requests
         (target_user_id, raised_by_user_id, reason, status)
         VALUES (?, ?, ?, 'Pending')`,
        [targetUserId, req.user.id, reason],
        conn
      );
      const requestId = ins.insertId;

      await execute(
        `INSERT INTO activation_request_audit_logs
         (request_id, action, acted_by_user_id, remark)
         VALUES (?, 'RAISED', ?, ?)`,
        [requestId, req.user.id, reason],
        conn
      );

      const hrUsers = await query(
        `SELECT u.id FROM users u
         JOIN roles r ON r.id = u.role_id
         WHERE r.is_hr = 1 AND u.is_active = 1`,
        [],
        conn
      );

      for (const hr of hrUsers) {
        await execute(
          `INSERT INTO notifications (user_id, title, message, type, related_request_id)
           VALUES (?, ?, ?, 'activation_raised', ?)`,
          [
            hr.id,
            'Portal Activation Request Raised',
            `${req.user.name} requested portal activation for ${targetUser.name}.`,
            requestId,
          ],
          conn
        );
      }

      const createdRow = await queryOne(`${REQUEST_SELECT_SQL} WHERE pr.id = ?`, [requestId], conn);
      const list = await formatRequestRows([createdRow], conn);
      return list[0];
    });

    res.status(201).json({
      message: `Activation request raised for "${targetUser.name}". HR has been notified.`,
      request: formatted,
    });
  })
);

router.get(
  '/hr-queue',
  requireHr,
  requirePermission('ActivationRequests', 'View'),
  asyncHandler(async (req, res) => {
    const { status = '', team = '', dateFrom = '', dateTo = '', search = '' } = req.query;

    const conditions = [];
    const params = [];

    if (status) {
      conditions.push('pr.status = ?');
      params.push(status);
    }
    if (team) {
      conditions.push('tr.team = ?');
      params.push(team);
    }
    if (dateFrom) {
      conditions.push('DATE(pr.raised_at) >= DATE(?)');
      params.push(dateFrom);
    }
    if (dateTo) {
      conditions.push('DATE(pr.raised_at) <= DATE(?)');
      params.push(dateTo);
    }
    if (String(search).trim()) {
      const q = `%${String(search).trim()}%`;
      conditions.push('(tu.name LIKE ? OR tu.email LIKE ? OR ru.name LIKE ?)');
      params.push(q, q, q);
    }

    const whereSql = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const rows = await query(`${REQUEST_SELECT_SQL} ${whereSql} ORDER BY pr.id DESC`, params);

    res.json({ items: await formatRequestRows(rows) });
  })
);

router.post(
  '/:id/decide',
  requireHr,
  requirePermission('ActivationRequests', 'Update'),
  asyncHandler(async (req, res) => {
    const requestId = Number(req.params.id);
    const decision = String(req.body?.decision || '').trim();
    const remark = String(req.body?.remark || '').trim();

    if (!['Approved', 'Rejected'].includes(decision)) {
      return res.status(400).json({ error: 'Decision must be either Approved or Rejected.' });
    }
    if (decision === 'Rejected' && !remark) {
      return res.status(400).json({ error: 'A remark is mandatory when rejecting a request.' });
    }

    const existing = await queryOne('SELECT * FROM portal_activation_requests WHERE id = ?', [requestId]);
    if (!existing) return res.status(404).json({ error: 'Activation request not found.' });
    if (existing.status !== 'Pending') {
      return res.status(409).json({
        error: `This request has already been ${existing.status.toLowerCase()} and cannot be modified.`,
      });
    }

    const targetUser = await queryOne('SELECT id, name FROM users WHERE id = ?', [existing.target_user_id]);

    const formatted = await withTransaction(async (conn) => {
      await execute(
        `UPDATE portal_activation_requests
         SET status = ?, decided_by_user_id = ?, hr_remark = ?, decided_at = NOW()
         WHERE id = ?`,
        [decision, req.user.id, remark || null, requestId],
        conn
      );

      if (decision === 'Approved') {
        await execute(
          'UPDATE users SET is_active = 1, updated_at = NOW() WHERE id = ?',
          [existing.target_user_id],
          conn
        );
      }

      const auditAction = decision === 'Approved' ? 'APPROVED' : 'REJECTED';
      await execute(
        `INSERT INTO activation_request_audit_logs
         (request_id, action, acted_by_user_id, remark)
         VALUES (?, ?, ?, ?)`,
        [requestId, auditAction, req.user.id, remark || 'Approved by HR'],
        conn
      );

      await execute(
        `INSERT INTO notifications (user_id, title, message, type, related_request_id)
         VALUES (?, ?, ?, ?, ?)`,
        [
          existing.raised_by_user_id,
          `Portal Activation ${decision}`,
          decision === 'Approved'
            ? `HR (${req.user.name}) approved portal activation for ${targetUser.name}. They can now log in.`
            : `HR (${req.user.name}) rejected portal activation for ${targetUser.name}. Remark: ${remark}`,
          decision === 'Approved' ? 'activation_approved' : 'activation_rejected',
          requestId,
        ],
        conn
      );

      const updatedRow = await queryOne(`${REQUEST_SELECT_SQL} WHERE pr.id = ?`, [requestId], conn);
      const list = await formatRequestRows([updatedRow], conn);
      return list[0];
    });

    res.json({
      message: `Request ${decision.toLowerCase()} for "${targetUser.name}".`,
      request: formatted,
    });
  })
);

module.exports = router;
