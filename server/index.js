const express = require('express');
const cors = require('cors');
const path = require('node:path');
const fs = require('node:fs');
const { queryOne } = require('./db');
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
  app.use(cors());
  app.use(express.json());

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
      ]);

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
    res.status(500).json({ error: err.message || 'Internal server error' });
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
