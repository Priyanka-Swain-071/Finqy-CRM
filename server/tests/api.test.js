const test = require('node:test');
const assert = require('node:assert/strict');
const os = require('node:os');
const path = require('node:path');
const fs = require('node:fs');

const tmpDb = path.join(os.tmpdir(), `admin-panel-test-${Date.now()}.db`);
process.env.DB_PATH = tmpDb;

const { createApp } = require('../index');
const { getDb, closeDb } = require('../db');

let server;
let baseUrl;

async function api(method, urlPath, body = null, token = null) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${baseUrl}${urlPath}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

async function login(email, password = 'Password@123') {
  const res = await api('POST', '/api/auth/login', { email, password });
  assert.equal(res.status, 200, `Login failed for ${email}: ${JSON.stringify(res.data)}`);
  return res.data;
}

test.before(async () => {
  const app = createApp();
  await new Promise((resolve) => {
    server = app.listen(0, () => {
      const addr = server.address();
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

test.after(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  closeDb();
  if (fs.existsSync(tmpDb)) fs.unlinkSync(tmpDb);
  if (fs.existsSync(`${tmpDb}-wal`)) fs.unlinkSync(`${tmpDb}-wal`);
  if (fs.existsSync(`${tmpDb}-shm`)) fs.unlinkSync(`${tmpDb}-shm`);
});

test('1. Passwords are hashed and only admins can access user management', async () => {
  const db = getDb();
  const row = db.prepare('SELECT password_hash FROM users WHERE email = ?').get('admin@company.com');
  assert.ok(row.password_hash.startsWith('$2'), 'Password must be bcrypt hashed');

  const rh = await login('rh1@company.com');
  const denied = await api('GET', '/api/users', null, rh.token);
  assert.equal(denied.status, 403);

  const admin = await login('admin@company.com');
  const allowed = await api('GET', '/api/users', null, admin.token);
  assert.equal(allowed.status, 200);
  assert.ok(allowed.data.total >= 15);
});

test('2. Duplicate email or phone is rejected and Reporting To validates parent role', async () => {
  const admin = await login('admin@company.com');
  const rolesRes = await api('GET', '/api/roles', null, admin.token);
  const citiesRes = await api('GET', '/api/locations/cities', null, admin.token);
  const usersRes = await api('GET', '/api/users?pageSize=100', null, admin.token);

  const tmRole = rolesRes.data.items.find((r) => r.name === 'TM');
  const mumbai = citiesRes.data.items.find((c) => c.name === 'Mumbai');
  const am1 = usersRes.data.items.find((u) => u.email === 'am1@company.com');
  const rh1 = usersRes.data.items.find((u) => u.email === 'rh1@company.com');

  // Duplicate email
  const dupEmail = await api(
    'POST',
    '/api/users',
    {
      name: 'Test User',
      email: 'tm1@company.com',
      phone: '9899999901',
      password: 'Password@123',
      roleId: tmRole.id,
      reportingToId: am1.id,
      cityId: mumbai.id,
    },
    admin.token
  );
  assert.equal(dupEmail.status, 409);

  // Wrong reporting manager role (RH1 instead of AM)
  const wrongMgr = await api(
    'POST',
    '/api/users',
    {
      name: 'Test User',
      email: 'newtm@company.com',
      phone: '9899999902',
      password: 'Password@123',
      roleId: tmRole.id,
      reportingToId: rh1.id,
      cityId: mumbai.id,
    },
    admin.token
  );
  assert.equal(wrongMgr.status, 400);

  // Valid create
  const ok = await api(
    'POST',
    '/api/users',
    {
      name: 'Test TM Created',
      email: 'newtm@company.com',
      phone: '9899999902',
      password: 'Password@123',
      roleId: tmRole.id,
      reportingToId: am1.id,
      cityId: mumbai.id,
    },
    admin.token
  );
  assert.equal(ok.status, 201);
});

test('3. City requires location and blocks deactivation when users are mapped', async () => {
  const admin = await login('admin@company.com');
  const states = (await api('GET', '/api/locations/states', null, admin.token)).data.items;
  const mh = states.find((s) => s.name === 'Maharashtra');

  const noLoc = await api(
    'POST',
    '/api/locations/cities',
    { name: 'Nagpur', stateId: mh.id },
    admin.token
  );
  assert.equal(noLoc.status, 400);

  const cities = (await api('GET', '/api/locations/cities', null, admin.token)).data.items;
  const mumbai = cities.find((c) => c.name === 'Mumbai');
  const deactivateBlocked = await api(
    'PATCH',
    `/api/locations/cities/${mumbai.id}/status`,
    { isActive: false },
    admin.token
  );
  assert.equal(deactivateBlocked.status, 409);
  assert.ok(deactivateBlocked.data.blockingUsers.length > 0);
});

test('4. Insert RTO Zonal Head between RTO and PDD shifts levels and preserves reporting lines', async () => {
  const admin = await login('admin@company.com');
  const roles = (await api('GET', '/api/roles', null, admin.token)).data.items;
  const pdd = roles.find((r) => r.name === 'PDD');
  const rto = roles.find((r) => r.name === 'RTO');
  assert.equal(rto.level, 1);
  assert.equal(pdd.level, 2);

  // Attempt without reassignments first -> should return 409 REASSIGNMENT_REQUIRED because RTO users exist!
  const needsReassign = await api(
    'POST',
    '/api/roles',
    {
      name: 'RTO Zonal Head',
      team: 'Operation',
      reportsToRoleId: pdd.id,
      reparentChildRoleIds: [rto.id],
    },
    admin.token
  );
  assert.equal(needsReassign.status, 409);
  assert.equal(needsReassign.data.code, 'REASSIGNMENT_REQUIRED');
  assert.ok(needsReassign.data.affectedUsers.length > 0);

  // Create RTO Zonal Head first reporting to PDD, create a manager holding RTO Zonal Head, then move RTO under it with reassignments!
  const createZH = await api(
    'POST',
    '/api/roles',
    {
      name: 'RTO Zonal Head',
      team: 'Operation',
      reportsToRoleId: pdd.id,
    },
    admin.token
  );
  assert.equal(createZH.status, 201);
  const rtoZhRole = createZH.data.role;

  const users = (await api('GET', '/api/users?pageSize=100', null, admin.token)).data.items;
  const pddWest = users.find((u) => u.email === 'pdd.west@company.com');
  const hubs = (await api('GET', '/api/locations/hubs', null, admin.token)).data.items;
  const loc1 = hubs[0];

  const rtoZhUserRes = await api(
    'POST',
    '/api/users',
    {
      name: 'RTO Zonal Manager',
      email: 'rto.zh@company.com',
      phone: '9899999911',
      password: 'Password@123',
      roleId: rtoZhRole.id,
      reportingToId: pddWest.id,
      locationId: loc1.id,
    },
    admin.token
  );
  assert.equal(rtoZhUserRes.status, 201);

  const reassignments = {};
  for (const u of needsReassign.data.affectedUsers) {
    reassignments[u.id] = rtoZhUserRes.data.user.id;
  }

  const moveRto = await api(
    'PUT',
    `/api/roles/${rto.id}`,
    {
      name: 'RTO',
      team: 'Operation',
      reportsToRoleId: rtoZhRole.id,
      reassignments,
    },
    admin.token
  );
  assert.equal(moveRto.status, 200);

  const updatedRoles = moveRto.data.roles;
  assert.equal(updatedRoles.find((r) => r.name === 'RTO').level, 1);
  assert.equal(updatedRoles.find((r) => r.name === 'RTO Zonal Head').level, 2);
  assert.equal(updatedRoles.find((r) => r.name === 'PDD').level, 3);
});

test('5. Lead visibility: Location 1 sees TM1 leads, Location 2 does not', async () => {
  const opWest = await login('rto.west@company.com'); // Location 1 - West Hub
  const opSouth = await login('rto.south@company.com'); // Location 2 - South Hub

  const westLeads = (await api('GET', '/api/leads', null, opWest.token)).data.leads;
  const southLeads = (await api('GET', '/api/leads', null, opSouth.token)).data.leads;

  assert.ok(westLeads.some((l) => l.lead_code === 'LD-1001'));
  assert.ok(!southLeads.some((l) => l.lead_code === 'LD-1001'));
  assert.ok(southLeads.some((l) => l.lead_code === 'LD-1003'));
});

test('6. My Team downline scope is enforced on server even via direct user ID', async () => {
  const am1 = await login('am1@company.com');
  const usersRes = await api('GET', '/api/team/my-team', null, am1.token);
  assert.equal(usersRes.status, 200);
  const names = usersRes.data.flatList.map((u) => u.email);
  assert.ok(names.includes('tm1@company.com'));
  assert.ok(!names.includes('tm3@company.com'));

  // Attempt to directly open TM3 (under AM2) using AM1 token -> must return 403!
  const hr = await login('admin@company.com');
  const allUsers = (await api('GET', '/api/users?pageSize=100', null, hr.token)).data.items;
  const tm3 = allUsers.find((u) => u.email === 'tm3@company.com');

  const forbidden = await api('GET', `/api/team/users/${tm3.id}`, null, am1.token);
  assert.equal(forbidden.status, 403);
});

test('7. Portal ID activation workflow: manager raises, HR rejects/approves, audit trail kept', async () => {
  const am1 = await login('am1@company.com');
  const hr = await login('hr@company.com');

  const eligible = (await api('GET', '/api/activation-requests/eligible-users', null, am1.token))
    .data.items;
  const tm2 = eligible.find((u) => u.email === 'tm2@company.com');
  assert.ok(tm2, 'TM2 should be eligible inactive user in AM1 downline');

  // Cannot log in while inactive
  const inactiveLogin = await api('POST', '/api/auth/login', {
    email: 'tm2@company.com',
    password: 'Password@123',
  });
  assert.equal(inactiveLogin.status, 403);

  // Raise activation request
  const raised = await api(
    'POST',
    '/api/activation-requests',
    { targetUserId: tm2.id, reason: 'KYC verified for Pune territory' },
    am1.token
  );
  assert.equal(raised.status, 201);
  const reqId = raised.data.request.id;

  // Duplicate pending blocked
  const dup = await api(
    'POST',
    '/api/activation-requests',
    { targetUserId: tm2.id, reason: 'Duplicate check' },
    am1.token
  );
  assert.equal(dup.status, 409);

  // Non-HR cannot approve
  const nonHr = await api(
    'POST',
    `/api/activation-requests/${reqId}/decide`,
    { decision: 'Approved', remark: 'Trying' },
    am1.token
  );
  assert.equal(nonHr.status, 403);

  // Reject without remark blocked
  const noRemark = await api(
    'POST',
    `/api/activation-requests/${reqId}/decide`,
    { decision: 'Rejected', remark: '' },
    hr.token
  );
  assert.equal(noRemark.status, 400);

  // Approve by HR
  const approved = await api(
    'POST',
    `/api/activation-requests/${reqId}/decide`,
    { decision: 'Approved', remark: 'Verified all docs' },
    hr.token
  );
  assert.equal(approved.status, 200);
  assert.equal(approved.data.request.status, 'Approved');
  assert.equal(approved.data.request.auditTrail.length, 2);

  // Now TM2 can log in!
  const tm2Login = await login('tm2@company.com');
  assert.equal(tm2Login.user.email, 'tm2@company.com');
});
