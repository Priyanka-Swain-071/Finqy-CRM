const express = require('express');
const { getDb } = require('../db');
const { requireAuth, requireHr } = require('../middleware/auth');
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

function formatRequestRow(db, r) {
  const logs = db
    .prepare(
      `SELECT al.id, al.action, al.remark, al.acted_at,
              u.name AS actor_name, u.email AS actor_email, rl.name AS actor_role_name
       FROM activation_request_audit_logs al
       JOIN users u ON u.id = al.acted_by_user_id
       JOIN roles rl ON rl.id = u.role_id
       WHERE al.request_id = ?
       ORDER BY al.id ASC`
    )
    .all(r.id);

  return {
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
    auditTrail: logs.map((l) => ({
      id: l.id,
      action: l.action,
      remark: l.remark,
      actedAt: l.acted_at,
      actorName: l.actor_name,
      actorEmail: l.actor_email,
      actorRoleName: l.actor_role_name,
    })),
  };
}

router.use(requireAuth);

// Inactive users in the current manager's strict downline eligible for activation request
router.get('/eligible-users', (req, res) => {
  const db = getDb();
  const downlineIds = getDownlineUserIds(db, req.user.id, false); // strictly subordinates
  if (downlineIds.size === 0) {
    return res.json({ items: [] });
  }

  const placeholders = Array.from(downlineIds).map(() => '?').join(',');
  const rows = db
    .prepare(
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
       ORDER BY u.name ASC`
    )
    .all(...downlineIds);

  res.json({
    items: rows.map((u) => ({
      id: u.id,
      name: u.name,
      email: u.email,
      phone: u.phone,
      roleName: u.role_name,
      team: u.team,
      mappedLabel: u.city_name || u.location_name || 'System',
      hasPendingRequest: u.pending_count > 0,
    })),
  });
});

// Manager's view of requests raised by them or for users in their downline
router.get('/my-requests', (req, res) => {
  const db = getDb();
  const downlineIds = getDownlineUserIds(db, req.user.id, true);
  const idList = Array.from(downlineIds);
  const placeholders = idList.map(() => '?').join(',');

  const rows = db
    .prepare(
      `${REQUEST_SELECT_SQL}
       WHERE pr.raised_by_user_id = ? OR pr.target_user_id IN (${placeholders})
       ORDER BY pr.id DESC`
    )
    .all(req.user.id, ...idList);

  res.json({ items: rows.map((r) => formatRequestRow(db, r)) });
});

// Manager raises a portal activation request for an inactive user in their downline
router.post('/', (req, res) => {
  const db = getDb();
  const targetUserId = Number(req.body?.targetUserId);
  const reason = String(req.body?.reason || '').trim();

  if (!targetUserId) {
    return res.status(400).json({ error: 'Target user is required.' });
  }
  if (reason.length < 5) {
    return res.status(400).json({ error: 'Please provide a clear reason (at least 5 characters).' });
  }

  const targetUser = db
    .prepare('SELECT id, name, is_active FROM users WHERE id = ?')
    .get(targetUserId);
  if (!targetUser) {
    return res.status(404).json({ error: 'Target user not found.' });
  }

  // Strictly enforce downline rule (must be subordinate, not self or outside downline)
  const downlineIds = getDownlineUserIds(db, req.user.id, false);
  if (!downlineIds.has(targetUserId)) {
    return res.status(403).json({
      error: 'Forbidden: You can only raise activation requests for users in your reporting downline.',
    });
  }

  if (targetUser.is_active === 1) {
    return res.status(400).json({ error: `User "${targetUser.name}" is already active.` });
  }

  // Block duplicate pending requests for the same user
  const existingPending = db
    .prepare(
      "SELECT id FROM portal_activation_requests WHERE target_user_id = ? AND status = 'Pending'"
    )
    .get(targetUserId);
  if (existingPending) {
    return res.status(409).json({
      error: `A pending activation request already exists for "${targetUser.name}".`,
    });
  }

  db.exec('BEGIN');
  try {
    const ins = db
      .prepare(
        `INSERT INTO portal_activation_requests
         (target_user_id, raised_by_user_id, reason, status)
         VALUES (?, ?, ?, 'Pending')`
      )
      .run(targetUserId, req.user.id, reason);

    const requestId = Number(ins.lastInsertRowid);

    db.prepare(
      `INSERT INTO activation_request_audit_logs
       (request_id, action, acted_by_user_id, remark)
       VALUES (?, 'RAISED', ?, ?)`
    ).run(requestId, req.user.id, reason);

    // Notify all active HR users
    const hrUsers = db
      .prepare(
        `SELECT u.id FROM users u
         JOIN roles r ON r.id = u.role_id
         WHERE r.is_hr = 1 AND u.is_active = 1`
      )
      .all();

    const notifyStmt = db.prepare(
      `INSERT INTO notifications (user_id, title, message, type, related_request_id)
       VALUES (?, ?, ?, 'activation_raised', ?)`
    );

    for (const hr of hrUsers) {
      notifyStmt.run(
        hr.id,
        'Portal Activation Request Raised',
        `${req.user.name} requested portal activation for ${targetUser.name}.`,
        requestId
      );
    }

    db.exec('COMMIT');

    const createdRow = db.prepare(`${REQUEST_SELECT_SQL} WHERE pr.id = ?`).get(requestId);
    res.status(201).json({
      message: `Activation request raised for "${targetUser.name}". HR has been notified.`,
      request: formatRequestRow(db, createdRow),
    });
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
});

// HR Queue with filters for status, team, dateFrom, dateTo
router.get('/hr-queue', requireHr, (req, res) => {
  const db = getDb();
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
    conditions.push('date(pr.raised_at) >= date(?)');
    params.push(dateFrom);
  }
  if (dateTo) {
    conditions.push('date(pr.raised_at) <= date(?)');
    params.push(dateTo);
  }
  if (String(search).trim()) {
    const q = `%${String(search).trim()}%`;
    conditions.push('(tu.name LIKE ? OR tu.email LIKE ? OR ru.name LIKE ?)');
    params.push(q, q, q);
  }

  const whereSql = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const rows = db
    .prepare(`${REQUEST_SELECT_SQL} ${whereSql} ORDER BY pr.id DESC`)
    .all(...params);

  res.json({ items: rows.map((r) => formatRequestRow(db, r)) });
});

// HR Approve or Reject (remark mandatory on reject)
router.post('/:id/decide', requireHr, (req, res) => {
  const db = getDb();
  const requestId = Number(req.params.id);
  const decision = String(req.body?.decision || '').trim();
  const remark = String(req.body?.remark || '').trim();

  if (!['Approved', 'Rejected'].includes(decision)) {
    return res.status(400).json({ error: 'Decision must be either Approved or Rejected.' });
  }
  if (decision === 'Rejected' && !remark) {
    return res.status(400).json({ error: 'A remark is mandatory when rejecting a request.' });
  }

  const existing = db
    .prepare('SELECT * FROM portal_activation_requests WHERE id = ?')
    .get(requestId);
  if (!existing) {
    return res.status(404).json({ error: 'Activation request not found.' });
  }
  if (existing.status !== 'Pending') {
    return res.status(409).json({
      error: `This request has already been ${existing.status.toLowerCase()} and cannot be modified.`,
    });
  }

  const targetUser = db
    .prepare('SELECT id, name FROM users WHERE id = ?')
    .get(existing.target_user_id);

  db.exec('BEGIN');
  try {
    db.prepare(
      `UPDATE portal_activation_requests
       SET status = ?, decided_by_user_id = ?, hr_remark = ?, decided_at = datetime('now')
       WHERE id = ?`
    ).run(decision, req.user.id, remark || null, requestId);

    if (decision === 'Approved') {
      db.prepare("UPDATE users SET is_active = 1, updated_at = datetime('now') WHERE id = ?").run(
        existing.target_user_id
      );
    }

    const auditAction = decision === 'Approved' ? 'APPROVED' : 'REJECTED';
    db.prepare(
      `INSERT INTO activation_request_audit_logs
       (request_id, action, acted_by_user_id, remark)
       VALUES (?, ?, ?, ?)`
    ).run(requestId, auditAction, req.user.id, remark || 'Approved by HR');

    // Notify raising manager
    db.prepare(
      `INSERT INTO notifications (user_id, title, message, type, related_request_id)
       VALUES (?, ?, ?, ?, ?)`
    ).run(
      existing.raised_by_user_id,
      `Portal Activation ${decision}`,
      decision === 'Approved'
        ? `HR (${req.user.name}) approved portal activation for ${targetUser.name}. They can now log in.`
        : `HR (${req.user.name}) rejected portal activation for ${targetUser.name}. Remark: ${remark}`,
      decision === 'Approved' ? 'activation_approved' : 'activation_rejected',
      requestId
    );

    db.exec('COMMIT');

    const updatedRow = db.prepare(`${REQUEST_SELECT_SQL} WHERE pr.id = ?`).get(requestId);
    res.json({
      message: `Request ${decision.toLowerCase()} for "${targetUser.name}".`,
      request: formatRequestRow(db, updatedRow),
    });
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
});

module.exports = router;

