const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const path = require('node:path');
const fs = require('node:fs');
const { query, queryOne } = require('./db');
const { runMigrations } = require('./migrate');
const { seedDatabase } = require('./seed');
const { requireAuth } = require('./middleware/auth');
const { asyncHandler } = require('./middleware/asyncHandler');
const { getDownlineUserIds } = require('./services/hierarchy');
const { getVisibleLeadsForUser } = require('./services/leadVisibility');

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
  if (process.env.TRUST_PROXY === 'true') {
    app.set('trust proxy', 1);
  }
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
          fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
          imgSrc: ["'self'", 'data:'],
          connectSrc: ["'self'"],
          frameAncestors: ["'none'"],
        },
      },
      frameguard: { action: 'deny' },
    })
  );
  const allowedOrigins = (process.env.CLIENT_ORIGIN || 'http://localhost:4200')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  app.use(
    cors({
      origin: allowedOrigins.length === 1 ? allowedOrigins[0] : allowedOrigins,
      credentials: true,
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
      const isOrgScope =
        Boolean(req.user.isAdmin) ||
        Boolean(req.user.isHr) ||
        String(req.user.roleName || '').trim().toUpperCase() === 'BH';

      const todayRow = await queryOne("SELECT DATE_FORMAT(CURDATE(), '%Y-%m-%d') AS today");
      const [yr, mo, dy] = String(todayRow.today).split('-').map(Number);
      const anchorUtc = Date.UTC(yr, mo - 1, dy);
      const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

      if (isOrgScope) {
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

        return res.json({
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
      }

      const [visibleLeads, downlineIds] = await Promise.all([
        getVisibleLeadsForUser(req.user),
        req.user.roleLevel > 1 ? getDownlineUserIds(req.user.id, false) : Promise.resolve(new Set()),
      ]);

      const scopedUserIds = Array.from(downlineIds);
      let scopedUsers = [];
      let pendingCount = 0;

      if (scopedUserIds.length > 0) {
        const placeholders = scopedUserIds.map(() => '?').join(',');
        const [uRows, pendRow] = await Promise.all([
          query(
            `SELECT u.id, u.is_active, u.city_id,
                    COALESCE(u.location_id, c.location_id) AS resolved_location_id,
                    c.state_id,
                    DATE_FORMAT(u.created_at, '%Y-%m-%d') AS created_day,
                    r.team
             FROM users u
             JOIN roles r ON r.id = u.role_id
             LEFT JOIN cities c ON c.id = u.city_id
             WHERE u.id IN (${placeholders})`,
            scopedUserIds
          ),
          queryOne(
            `SELECT COUNT(*) AS c
             FROM portal_activation_requests
             WHERE status = 'Pending' AND target_user_id IN (${placeholders})`,
            scopedUserIds
          ),
        ]);
        scopedUsers = uRows;
        pendingCount = pendRow ? Number(pendRow.c) : 0;
      }

      const activeUsersCount = scopedUsers.filter((u) => u.is_active === 1).length;
      const inactiveUsersCount = scopedUsers.length - activeUsersCount;
      const citySet = new Set(scopedUsers.map((u) => u.city_id).filter(Boolean));
      const locSet = new Set(scopedUsers.map((u) => u.resolved_location_id).filter(Boolean));
      const stateSet = new Set(scopedUsers.map((u) => u.state_id).filter(Boolean));

      const usersDayMap = new Map();
      const teamMap = new Map();
      for (const u of scopedUsers) {
        const prevDay = usersDayMap.get(u.created_day) || { total: 0, active: 0 };
        prevDay.total += 1;
        if (u.is_active === 1) prevDay.active += 1;
        usersDayMap.set(u.created_day, prevDay);

        const prevTeam = teamMap.get(u.team) || { team: u.team, total: 0, active: 0, inactive: 0 };
        prevTeam.total += 1;
        if (u.is_active === 1) prevTeam.active += 1;
        else prevTeam.inactive += 1;
        teamMap.set(u.team, prevTeam);
      }

      const leadsDayMap = new Map();
      const opsStatusMap = new Map();
      for (const ld of visibleLeads) {
        const day = String(ld.created_at || '').slice(0, 10);
        leadsDayMap.set(day, (leadsDayMap.get(day) || 0) + 1);
        opsStatusMap.set(ld.ops_status, (opsStatusMap.get(ld.ops_status) || 0) + 1);
      }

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

      return res.json({
        stats: {
          totalUsers: scopedUsers.length,
          activeUsers: activeUsersCount,
          inactiveUsers: inactiveUsersCount,
          totalRoles: 0,
          totalStates: stateSet.size,
          totalCities: citySet.size,
          totalLocations: locSet.size,
          pendingActivations: pendingCount,
          totalLeads: visibleLeads.length,
        },
        charts: {
          last30Days,
          last30DaysSummary: {
            newUsers30d,
            activeUsers30d,
            newLeads30d,
          },
          usersByTeam: Array.from(teamMap.values()),
          leadsByOpsStatus: Array.from(opsStatusMap.entries()).map(([status, count]) => ({
            status,
            count,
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
