const express = require('express');
const { getDb } = require('../db');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

router.use(requireAuth);

router.get('/', (req, res) => {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT id, title, message, type, related_request_id, is_read, created_at
       FROM notifications
       WHERE user_id = ?
       ORDER BY id DESC
       LIMIT 30`
    )
    .all(req.user.id);

  const unreadCount = rows.filter((r) => r.is_read === 0).length;

  res.json({
    unreadCount,
    items: rows.map((r) => ({
      id: r.id,
      title: r.title,
      message: r.message,
      type: r.type,
      relatedRequestId: r.related_request_id,
      isRead: Boolean(r.is_read),
      createdAt: r.created_at,
    })),
  });
});

router.patch('/read-all', (req, res) => {
  const db = getDb();
  db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0').run(
    req.user.id
  );
  res.json({ message: 'All notifications marked as read.' });
});

router.patch('/:id/read', (req, res) => {
  const db = getDb();
  db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?').run(
    Number(req.params.id),
    req.user.id
  );
  res.json({ message: 'Notification marked as read.' });
});

module.exports = router;

