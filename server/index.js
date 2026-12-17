const express = require('express');
const cors = require('cors');
const path = require('node:path');
const fs = require('node:fs');
const { getDb } = require('./db');
const { runMigrations } = require('./migrate');
const { seedDatabase } = require('./seed');
const { requireAuth } = require('./middleware/auth');

const authRoutes = require('./routes/auth');
const usersRoutes = require('./routes/users');
const locationsRoutes = require('./routes/locations');
const rolesRoutes = require('./routes/roles');
const teamRoutes = require('./routes/team');
const leadsRoutes = require('./routes/leads');
const activationRequestsRoutes = require('./routes/activationRequests');
const notificationsRoutes = require('./routes/notifications');

function createApp() {
  const db = getDb();
  runMigrations(db);
  seedDatabase(db);

  const app = express();
  app.use(cors());
  app.use(express.json());

  app.get('/api', (req, res) => {
    res.json({
      status: 'ok',
      service: 'Admin Panel API',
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

  app.get('/api/health', (req, res) => {
    res.json({ status: 'ok', service: 'Admin Panel API', timestamp: new Date().toISOString() });
  });

  app.get('/api/dashboard/summary', requireAuth, (req, res) => {
    const stats = {
      totalUsers: db.prepare('SELECT COUNT(*) AS c FROM users').get().c,
      activeUsers: db.prepare('SELECT COUNT(*) AS c FROM users WHERE is_active = 1').get().c,
      inactiveUsers: db.prepare('SELECT COUNT(*) AS c FROM users WHERE is_active = 0').get().c,
      totalRoles: db.prepare('SELECT COUNT(*) AS c FROM roles WHERE is_active = 1').get().c,
      totalStates: db.prepare('SELECT COUNT(*) AS c FROM states WHERE is_active = 1').get().c,
      totalCities: db.prepare('SELECT COUNT(*) AS c FROM cities WHERE is_active = 1').get().c,
      totalLocations: db.prepare('SELECT COUNT(*) AS c FROM locations WHERE is_active = 1').get().c,
      pendingActivations: db
        .prepare("SELECT COUNT(*) AS c FROM portal_activation_requests WHERE status = 'Pending'")
        .get().c,
      totalLeads: db.prepare('SELECT COUNT(*) AS c FROM leads').get().c,
    };
    res.json({ stats });
  });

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
        service: 'Admin Panel Backend API',
        status: 'running',
        health: '/api/health',
        frontendDevUrl: 'http://localhost:4200',
        note: 'Run "npm run build" to also serve the Angular app directly on port 3000, or open http://localhost:4200 during development.',
      });
    });
  }

  // Global error handler
  app.use((err, req, res, next) => {
    void next;
    console.error('Unhandled API Error:', err);
    res.status(500).json({ error: err.message || 'Internal server error' });
  });

  return app;
}

if (require.main === module) {
  const PORT = Number(process.env.PORT || 3000);
  const app = createApp();
  app.listen(PORT, () => {
    console.log(`Admin Panel API running on http://localhost:${PORT}`);
  });
}

module.exports = { createApp };

