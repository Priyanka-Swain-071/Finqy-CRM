const express = require('express');
const cors = require('cors');
const path = require('node:path');
const fs = require('node:fs');
const { query, queryOne } = require('./db');
const { runMigrations } = require('./migrate');
const { seedDatabase } = require('./seed');
const { requireAuth } = require('./middleware/auth');
const { asyncHandler } = require('./middleware/asyncHandler');

const authRoutes = require('./routes/auth');
const usersRoutes = require('./routes/users');
const locationsRoutes = require('./routes/locations');
const rolesRoutes = require('./routes/roles');
const teamRoutes = require('./routes/team');
const leadsRoutes = require('./routes/leads');
const activationRequestsRoutes = require('./routes/activationRequests');
const notificationsRoutes = require('./routes/notifications');

async function createApp() {
  await runMigrations();
  await seedDatabase();

  const app = express();
  const allowedOrigins = (process.env.CLIENT_ORIGIN || 'http://localhost:4200')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  app.use(
    cors({
      origin: allowedOrigins.length === 1 ? allowedOrigins[0] : allowedOrigins,
    })
  );
  app.use(express.json({ limit: '1mb' }));

  app.get('/api', (req, res) => {
    res.json({
      status: 'ok',
      service: 'Admin Panel API (MySQL)',
      health: '/api/health',
      endpoints: [
        '/api/auth/login',
        '/api/users',
        '/api/locations/states',
        '/api/locations/cities',
        '/api/locations/hubs',
        '/api/roles',
        '/api/team/my-team',
        '/api/leads',
        '/api/activation-requests/my-requests',
        '/api/activation-requests/hr-queue',
      ],
    });
  });

  app.get(
    '/api/health',
    asyncHandler(async (req, res) => {
      await queryOne('SELECT 1 AS ok');
      res.json({
        status: 'ok',
        service: 'Admin Panel API',
        database: 'MySQL 8',
        timestamp: new Date().toISOString(),
      });
    })
  );

  app.get(
    '/api/dashboard/summary',
    requireAuth,
    asyncHandler(async (req, res) => {
      const [
        totalUsers,
        activeUsers,
        inactiveUsers,
        totalRoles,
        totalStates,
        totalCities,
        totalLocations,
        pendingActivations,
        totalLeads,
        todayRow,
        users30Rows,
        leads30Rows,
        usersByTeamRows,
        leadsByOpsRows,
      ] = await Promise.all([
        queryOne('SELECT COUNT(*) AS c FROM users'),
        queryOne('SELECT COUNT(*) AS c FROM users WHERE is_active = 1'),
        queryOne('SELECT COUNT(*) AS c FROM users WHERE is_active = 0'),
        queryOne('SELECT COUNT(*) AS c FROM roles WHERE is_active = 1'),
        queryOne('SELECT COUNT(*) AS c FROM states WHERE is_active = 1'),
        queryOne('SELECT COUNT(*) AS c FROM cities WHERE is_active = 1'),
        queryOne('SELECT COUNT(*) AS c FROM locations WHERE is_active = 1'),
        queryOne("SELECT COUNT(*) AS c FROM portal_activation_requests WHERE status = 'Pending'"),
        queryOne('SELECT COUNT(*) AS c FROM leads'),
        queryOne("SELECT DATE_FORMAT(CURDATE(), '%Y-%m-%d') AS today"),
        query(
          `SELECT DATE_FORMAT(created_at, '%Y-%m-%d') AS day,
                  COUNT(*) AS total_cnt,
                  SUM(CASE WHEN is_active = 1 THEN 1 ELSE 0 END) AS active_cnt
           FROM users
           WHERE created_at >= DATE_SUB(CURDATE(), INTERVAL 29 DAY)
           GROUP BY DATE_FORMAT(created_at, '%Y-%m-%d')
           ORDER BY day ASC`
        ),
        query(
          `SELECT DATE_FORMAT(created_at, '%Y-%m-%d') AS day,
                  COUNT(*) AS total_cnt
           FROM leads
           WHERE created_at >= DATE_SUB(CURDATE(), INTERVAL 29 DAY)
           GROUP BY DATE_FORMAT(created_at, '%Y-%m-%d')
           ORDER BY day ASC`
        ),
        query(
          `SELECT r.team,
                  COUNT(*) AS total,
                  SUM(CASE WHEN u.is_active = 1 THEN 1 ELSE 0 END) AS active_cnt
           FROM users u
           JOIN roles r ON r.id = u.role_id
           GROUP BY r.team
           ORDER BY total DESC`
        ),
        query(
          `SELECT ops_status AS status, COUNT(*) AS count
           FROM leads
           GROUP BY ops_status`
        ),
      ]);

      const usersDayMap = new Map(
        users30Rows.map((r) => [
          r.day,
          { total: Number(r.total_cnt), active: Number(r.active_cnt) },
        ])
      );
      const leadsDayMap = new Map(leads30Rows.map((r) => [r.day, Number(r.total_cnt)]));

      const [yr, mo, dy] = String(todayRow.today).split('-').map(Number);
      const anchorUtc = Date.UTC(yr, mo - 1, dy);
      const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

      const last30Days = [];
      let newUsers30d = 0;
      let activeUsers30d = 0;
      let newLeads30d = 0;

      for (let i = 29; i >= 0; i--) {
        const dt = new Date(anchorUtc - i * 86400000);
        const y = dt.getUTCFullYear();
        const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
        const d = String(dt.getUTCDate()).padStart(2, '0');
        const iso = `${y}-${m}-${d}`;
        const label = `${months[dt.getUTCMonth()]} ${dt.getUTCDate()}`;
        const uStats = usersDayMap.get(iso) || { total: 0, active: 0 };
        const lCount = leadsDayMap.get(iso) || 0;
        newUsers30d += uStats.total;
        activeUsers30d += uStats.active;
        newLeads30d += lCount;
        last30Days.push({
          date: iso,
          label,
          newUsers: uStats.total,
          activeUsers: uStats.active,
          newLeads: lCount,
        });
      }

      res.json({
        stats: {
          totalUsers: Number(totalUsers.c),
          activeUsers: Number(activeUsers.c),
          inactiveUsers: Number(inactiveUsers.c),
          totalRoles: Number(totalRoles.c),
          totalStates: Number(totalStates.c),
          totalCities: Number(totalCities.c),
          totalLocations: Number(totalLocations.c),
          pendingActivations: Number(pendingActivations.c),
          totalLeads: Number(totalLeads.c),
        },
        charts: {
          last30Days,
          last30DaysSummary: {
            newUsers30d,
            activeUsers30d,
            newLeads30d,
          },
          usersByTeam: usersByTeamRows.map((r) => ({
            team: r.team,
            total: Number(r.total),
            active: Number(r.active_cnt),
            inactive: Number(r.total) - Number(r.active_cnt),
          })),
          leadsByOpsStatus: leadsByOpsRows.map((r) => ({
            status: r.status,
            count: Number(r.count),
          })),
        },
      });
    })
  );

  app.use('/api/auth', authRoutes);
  app.use('/api/users', usersRoutes);
  app.use('/api/locations', locationsRoutes);
  app.use('/api/roles', rolesRoutes);
  app.use('/api/team', teamRoutes);
  app.use('/api/leads', leadsRoutes);
  app.use('/api/activation-requests', activationRequestsRoutes);
  app.use('/api/notifications', notificationsRoutes);

  app.use('/api', (req, res) => {
    res.status(404).json({ error: `API endpoint not found: ${req.method} ${req.originalUrl}` });
  });

  const distBrowserDir = path.join(__dirname, '..', 'dist', 'admin-panel', 'browser');
  const distIndex = path.join(distBrowserDir, 'index.html');
  if (fs.existsSync(distIndex)) {
    app.use(express.static(distBrowserDir));
    app.get('*', (req, res) => {
      res.sendFile(distIndex);
    });
  } else {
    app.get('/', (req, res) => {
      res.json({
        service: 'Admin Panel Backend API (MySQL)',
        status: 'running',
        health: '/api/health',
        frontendDevUrl: 'http://localhost:4200',
      });
    });
  }

  app.use((err, req, res, next) => {
    void next;
    console.error('Unhandled API Error:', err);
    const message =
      process.env.NODE_ENV === 'production' ? 'Internal server error' : err.message || 'Internal server error';
    res.status(500).json({ error: message });
  });

  return app;
}

if (require.main === module) {
  const PORT = Number(process.env.PORT || 3000);
  createApp()
    .then((app) => {
      app.listen(PORT, () => {
        console.log(`Admin Panel API (MySQL) running on http://localhost:${PORT}`);
      });
    })
    .catch((err) => {
      console.error('Failed to start server:', err.message);
      process.exit(1);
    });
}

module.exports = { createApp };
