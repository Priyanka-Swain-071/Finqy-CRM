const test = require('node:test');
const assert = require('node:assert/strict');
const mysql = require('mysql2/promise');

const testDbName = `admin_panel_test_${Date.now()}`;
process.env.DB_NAME = testDbName;

const { createApp } = require('../index');
const { dbConfig, queryOne, closePool } = require('../db');

let server;
let baseUrl;

function extractCookieHeader(res) {
  const setCookies = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
  return setCookies.map((c) => c.split(';')[0]).filter(Boolean).join('; ');
}

async function api(method, urlPath, body = null, tokenOrCookie = null) {
  const headers = { 'Content-Type': 'application/json' };
  if (tokenOrCookie) {
    if (String(tokenOrCookie).includes('=')) {
      headers.Cookie = tokenOrCookie;
    } else {
      headers.Authorization = `Bearer ${tokenOrCookie}`;
    }
  }
  const res = await fetch(`${baseUrl}${urlPath}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  const setCookies = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
  return { status: res.status, data, setCookies, cookieHeader: extractCookieHeader(res) };
}

async function login(email, password = 'Password@123') {
  const res = await api('POST', '/api/auth/login', { email, password });
  assert.equal(res.status, 200, `Login failed for ${email}: ${JSON.stringify(res.data)}`);
  assert.ok(res.cookieHeader.includes('nexus_access_token='), 'Login must set access token cookie');
  return { ...res.data, token: res.cookieHeader, setCookies: res.setCookies };
}

test.before(async () => {
  const app = await createApp();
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
  await closePool();
  const conn = await mysql.createConnection({
    host: dbConfig.host,
    port: dbConfig.port,
    user: dbConfig.user,
    password: dbConfig.password,
    allowPublicKeyRetrieval: true,
  });
  try {
    await conn.query(`DROP DATABASE IF EXISTS \`${testDbName}\``);
  } finally {
    await conn.end();
  }
});

test('1. Passwords are hashed and only admins can access user management', async () => {
  const row = await queryOne('SELECT password_hash FROM users WHERE email = ?', ['admin@company.com']);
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

test('5. Lead visibility: Location 1 sees TM1 leads, Location 2 does not; explorer restricted to Admin only', async () => {
  const opWest = await login('rto.west@company.com');
  const opSouth = await login('rto.south@company.com');
  const admin = await login('admin@company.com');
  const bh = await login('bh@company.com');
  const hr = await login('hr@company.com');
  const rh1 = await login('rh1@company.com');

  const westLeads = (await api('GET', '/api/leads', null, opWest.token)).data.leads;
  const southLeads = (await api('GET', '/api/leads', null, opSouth.token)).data.leads;

  assert.ok(westLeads.some((l) => l.lead_code === 'LD-1001'));
  assert.ok(!southLeads.some((l) => l.lead_code === 'LD-1001'));
  assert.ok(southLeads.some((l) => l.lead_code === 'LD-1003'));

  const allUsers = (await api('GET', '/api/users?pageSize=100', null, admin.token)).data.items;
  const tm1 = allUsers.find((u) => u.email === 'tm1@company.com');

  const adminLookup = await api('GET', `/api/leads/visibility-lookup/${tm1.id}`, null, admin.token);
  assert.equal(adminLookup.status, 200);

  const bhLookup = await api('GET', `/api/leads/visibility-lookup/${tm1.id}`, null, bh.token);
  assert.equal(bhLookup.status, 403);
  const hrLookup = await api('GET', `/api/leads/visibility-lookup/${tm1.id}`, null, hr.token);
  assert.equal(hrLookup.status, 403);
  const rhLookup = await api('GET', `/api/leads/visibility-lookup/${tm1.id}`, null, rh1.token);
  assert.equal(rhLookup.status, 403);
});

test('6. My Team downline scope: leaf roles blocked, managers see only subordinate roles', async () => {
  const am1 = await login('am1@company.com');
  const usersRes = await api('GET', '/api/team/my-team', null, am1.token);
  assert.equal(usersRes.status, 200);
  const amNames = usersRes.data.flatList.map((u) => u.email);
  assert.ok(amNames.includes('tm1@company.com'));
  assert.ok(!amNames.includes('am1@company.com'));
  assert.ok(!amNames.includes('rh1@company.com'));
  assert.ok(!amNames.includes('zh@company.com'));
  assert.ok(!amNames.includes('tm3@company.com'));

  const admin = await login('admin@company.com');
  const allUsers = (await api('GET', '/api/users?pageSize=100', null, admin.token)).data.items;
  const tm3 = allUsers.find((u) => u.email === 'tm3@company.com');

  const forbidden = await api('GET', `/api/team/users/${tm3.id}`, null, am1.token);
  assert.equal(forbidden.status, 403);

  // RH1 sees only AM and TM below RH (no RH self, no ZH, no BH)
  const rh1 = await login('rh1@company.com');
  const rhTeam = await api('GET', '/api/team/my-team', null, rh1.token);
  assert.equal(rhTeam.status, 200);
  const rhEmails = rhTeam.data.flatList.map((u) => u.email);
  assert.ok(rhEmails.includes('am1@company.com'));
  assert.ok(rhEmails.includes('tm1@company.com'));
  assert.ok(!rhEmails.includes('rh1@company.com'));
  assert.ok(!rhEmails.includes('zh@company.com'));
  assert.ok(!rhEmails.includes('bh@company.com'));

  // RH1 can scope My Team to AM1 (downline manager) and get AM1's subordinate TMs
  const am1User = allUsers.find((u) => u.email === 'am1@company.com');
  const rhForAm1 = await api('GET', `/api/team/my-team?managerId=${am1User.id}`, null, rh1.token);
  assert.equal(rhForAm1.status, 200);
  assert.equal(rhForAm1.data.scopeRootUserId, am1User.id);
  assert.ok(rhForAm1.data.counts.total >= 2);
  assert.ok(!rhForAm1.data.flatList.some((u) => u.email === 'am1@company.com'));
  assert.ok(rhForAm1.data.counts.byRole.some((r) => r.roleName === 'TM' && r.total >= 2));

  // Lowest-level role (TM) has no team and is blocked from /api/team/my-team
  const tm3Login = await login('tm3@company.com');
  const tm3TeamBlocked = await api('GET', '/api/team/my-team', null, tm3Login.token);
  assert.equal(tm3TeamBlocked.status, 403);
  const tm3ScopeBlocked = await api('GET', `/api/team/my-team?managerId=${am1User.id}`, null, tm3Login.token);
  assert.equal(tm3ScopeBlocked.status, 403);
});

test('7. Portal ID activation workflow: manager raises, HR rejects/approves, audit trail kept', async () => {
  const am1 = await login('am1@company.com');
  const hr = await login('hr@company.com');

  const eligible = (await api('GET', '/api/activation-requests/eligible-users', null, am1.token))
    .data.items;
  const tm2 = eligible.find((u) => u.email === 'tm2@company.com');
  assert.ok(tm2, 'TM2 should be eligible inactive user in AM1 downline');

  const inactiveLogin = await api('POST', '/api/auth/login', {
    email: 'tm2@company.com',
    password: 'Password@123',
  });
  assert.equal(inactiveLogin.status, 403);

  const raised = await api(
    'POST',
    '/api/activation-requests',
    { targetUserId: tm2.id, reason: 'KYC verified for Pune territory' },
    am1.token
  );
  assert.equal(raised.status, 201);
  const reqId = raised.data.request.id;

  const dup = await api(
    'POST',
    '/api/activation-requests',
    { targetUserId: tm2.id, reason: 'Duplicate check' },
    am1.token
  );
  assert.equal(dup.status, 409);

  const nonHr = await api(
    'POST',
    `/api/activation-requests/${reqId}/decide`,
    { decision: 'Approved', remark: 'Trying' },
    am1.token
  );
  assert.equal(nonHr.status, 403);

  const noRemark = await api(
    'POST',
    `/api/activation-requests/${reqId}/decide`,
    { decision: 'Rejected', remark: '' },
    hr.token
  );
  assert.equal(noRemark.status, 400);

  const approved = await api(
    'POST',
    `/api/activation-requests/${reqId}/decide`,
    { decision: 'Approved', remark: 'Verified all docs' },
    hr.token
  );
  assert.equal(approved.status, 200);
  assert.equal(approved.data.request.status, 'Approved');
  assert.equal(approved.data.request.auditTrail.length, 2);

  const tm2Login = await login('tm2@company.com');
  assert.equal(tm2Login.user.email, 'tm2@company.com');
});

test('8. Role-based mapping: Sales requires city, Operation requires location (1 location -> multiple cities)', async () => {
  const admin = await login('admin@company.com');
  const roles = (await api('GET', '/api/roles', null, admin.token)).data.items;
  const hubs = (await api('GET', '/api/locations/hubs', null, admin.token)).data.items;
  const states = (await api('GET', '/api/locations/states', null, admin.token)).data.items;
  const users = (await api('GET', '/api/users?pageSize=100', null, admin.token)).data.items;

  const tmRole = roles.find((r) => r.name === 'TM');
  const rtoRole = roles.find((r) => r.name === 'RTO');
  const am1 = users.find((u) => u.email === 'am1@company.com');
  const pddWest = users.find((u) => u.email === 'pdd.west@company.com');
  const loc1 = hubs[0];
  const mh = states.find((s) => s.name === 'Maharashtra');

  // Create a Maharashtra Location with multiple cities (Nashik + Aurangabad)
  const mhLocRes = await api(
    'POST',
    '/api/locations/hubs',
    { name: 'Maharashtra Hub', description: 'Covers multiple Maharashtra cities' },
    admin.token
  );
  assert.equal(mhLocRes.status, 201);
  const mhLocId = mhLocRes.data.location.id;

  const c1 = await api('POST', '/api/locations/cities', { name: 'Nashik', stateId: mh.id, locationId: mhLocId }, admin.token);
  const c2 = await api('POST', '/api/locations/cities', { name: 'Aurangabad', stateId: mh.id, locationId: mhLocId }, admin.token);
  assert.equal(c1.status, 201);
  assert.equal(c2.status, 201);

  const hubsAfter = (await api('GET', '/api/locations/hubs', null, admin.token)).data.items;
  const mhHub = hubsAfter.find((h) => h.id === mhLocId);
  assert.equal(mhHub.cities.length, 2);

  // Sales user without cityId must fail
  const salesNoCity = await api(
    'POST',
    '/api/users',
    {
      name: 'Sales Missing City',
      email: 'sales.nocity@company.com',
      phone: '9899999921',
      password: 'Password@123',
      roleId: tmRole.id,
      reportingToId: am1.id,
      locationId: loc1.id,
    },
    admin.token
  );
  assert.equal(salesNoCity.status, 400);

  // Operation user without locationId must fail
  const opsNoLoc = await api(
    'POST',
    '/api/users',
    {
      name: 'Ops Missing Location',
      email: 'ops.noloc@company.com',
      phone: '9899999922',
      password: 'Password@123',
      roleId: rtoRole.id,
      reportingToId: pddWest.id,
      cityId: c1.data.city.id,
    },
    admin.token
  );
  assert.equal(opsNoLoc.status, 400);
});

test('9. B2B Lead Punch: TM punches Mumbai lead -> AM & RH see it, Location RTO verifies -> subsequently Checker approves', async () => {
  const admin = await login('admin@company.com');
  const tm1 = await login('tm1@company.com');
  const am1 = await login('am1@company.com');
  const rh1 = await login('rh1@company.com');
  const am2 = await login('am2@company.com');
  const rtoWest = await login('rto.west@company.com');
  const rtoSouth = await login('rto.south@company.com');
  const checkerWest = await login('checker.west@company.com');

  const cities = (await api('GET', '/api/locations/cities', null, admin.token)).data.items;
  const mumbai = cities.find((c) => c.name === 'Mumbai');

  // TM1 punches a lead with Mumbai city
  const punched = await api(
    'POST',
    '/api/leads',
    {
      customerName: 'Cars24 Dealer Mumbai',
      customerPhone: '9820011223',
      vehicleNumber: 'MH01XY5501',
      productName: 'Used Swift VXI B2B Floorplan',
      amount: 550000,
      stage: 'New',
      ownerUserId: tm1.user.id,
      cityId: mumbai.id,
    },
    tm1.token
  );
  assert.equal(punched.status, 201);
  const leadId = punched.data.leadId;
  const leadCode = punched.data.lead.lead_code;
  assert.equal(punched.data.lead.city_id, mumbai.id);
  assert.equal(punched.data.lead.ops_status, 'Pending RTO');

  // Sales visibility: TM1, reporting AM1, and reporting RH1 see it; non-reporting AM2 does not
  const tmLeads = (await api('GET', '/api/leads', null, tm1.token)).data.leads;
  const am1Leads = (await api('GET', '/api/leads', null, am1.token)).data.leads;
  const rh1Leads = (await api('GET', '/api/leads', null, rh1.token)).data.leads;
  const am2Leads = (await api('GET', '/api/leads', null, am2.token)).data.leads;
  assert.ok(tmLeads.some((l) => l.lead_code === leadCode));
  assert.ok(am1Leads.some((l) => l.lead_code === leadCode));
  assert.ok(rh1Leads.some((l) => l.lead_code === leadCode));
  assert.ok(!am2Leads.some((l) => l.lead_code === leadCode));

  // Operations visibility: West RTO (Location 1) sees it, South RTO (Location 2) does not
  const westRtoLeads = (await api('GET', '/api/leads', null, rtoWest.token)).data.leads;
  const southRtoLeads = (await api('GET', '/api/leads', null, rtoSouth.token)).data.leads;
  assert.ok(westRtoLeads.some((l) => l.lead_code === leadCode));
  assert.ok(!southRtoLeads.some((l) => l.lead_code === leadCode));

  // Checker cannot skip RTO verification
  const prematureChecker = await api(
    'PATCH',
    `/api/leads/${leadId}/ops-action`,
    { action: 'checker_approve', remark: 'Trying before RTO' },
    checkerWest.token
  );
  assert.equal(prematureChecker.status, 400);

  // West RTO verifies and forwards to Checker
  const rtoVerify = await api(
    'PATCH',
    `/api/leads/${leadId}/ops-action`,
    { action: 'rto_verify', remark: 'RC & hypothecation verified' },
    rtoWest.token
  );
  assert.equal(rtoVerify.status, 200);
  assert.equal(rtoVerify.data.lead.ops_status, 'Pending Checker');

  // Other location cannot act
  const southAction = await api(
    'PATCH',
    `/api/leads/${leadId}/ops-action`,
    { action: 'checker_approve', remark: 'Cross-location' },
    rtoSouth.token
  );
  assert.equal(southAction.status, 403);

  // West Checker approves subsequently
  const checkerApprove = await api(
    'PATCH',
    `/api/leads/${leadId}/ops-action`,
    { action: 'checker_approve', remark: 'All docs & RTO verified' },
    checkerWest.token
  );
  assert.equal(checkerApprove.status, 200);
  assert.equal(checkerApprove.data.lead.ops_status, 'Checker Approved');
});

test('10. Role JSON permissions (module -> actions) can be assigned and are enforced on API routes', async () => {
  const admin = await login('admin@company.com');
  const rolesRes = await api('GET', '/api/roles', null, admin.token);
  assert.equal(rolesRes.status, 200);
  assert.ok(Array.isArray(rolesRes.data.permissionCatalog));
  assert.ok(rolesRes.data.permissionCatalog.some((m) => m.module === 'Lead'));

  const tmRole = rolesRes.data.items.find((r) => r.name === 'TM');
  assert.deepEqual(tmRole.permissions.Lead, ['Create', 'View']);

  // Reject invalid module or invalid action
  const badMod = await api(
    'PATCH',
    `/api/roles/${tmRole.id}/permissions`,
    { permissions: { UnknownModule: ['View'] } },
    admin.token
  );
  assert.equal(badMod.status, 400);

  const badAct = await api(
    'PATCH',
    `/api/roles/${tmRole.id}/permissions`,
    { permissions: { Lead: ['Publish'] } },
    admin.token
  );
  assert.equal(badAct.status, 400);

  // Create a custom role with explicit JSON permissions
  const customRoleRes = await api(
    'POST',
    '/api/roles',
    {
      name: 'Lead Auditor',
      team: 'Operation',
      permissions: { Lead: ['View', 'Update', 'Delete'], Team: ['View'] },
    },
    admin.token
  );
  assert.equal(customRoleRes.status, 201);
  assert.deepEqual(customRoleRes.data.role.permissions, {
    Lead: ['View', 'Update', 'Delete'],
    Team: ['View'],
  });

  // Initially TM1 has Lead:[Create,View] -> cannot DELETE lead or GET /api/users
  const tm1Before = await login('tm1@company.com');
  assert.deepEqual(tm1Before.user.permissions.Lead, ['Create', 'View']);
  const deniedUsers = await api('GET', '/api/users', null, tm1Before.token);
  assert.equal(deniedUsers.status, 403);

  // Remove Lead:Create from TM -> POST /api/leads returns 403
  const stripCreate = await api(
    'PATCH',
    `/api/roles/${tmRole.id}/permissions`,
    { permissions: { Lead: ['View'], Team: ['View'] } },
    admin.token
  );
  assert.equal(stripCreate.status, 200);

  const blockedCreate = await api(
    'POST',
    '/api/leads',
    { customerName: 'Blocked', customerPhone: '9800112233', productName: 'Loan', amount: 100000 },
    tm1Before.token
  );
  assert.equal(blockedCreate.status, 403);

  // Grant TM full Lead CRUD + Users:View
  const grantFull = await api(
    'PATCH',
    `/api/roles/${tmRole.id}/permissions`,
    {
      permissions: {
        Lead: ['Create', 'View', 'Update', 'Delete'],
        Users: ['View'],
        Team: ['View'],
      },
    },
    admin.token
  );
  assert.equal(grantFull.status, 200);
  assert.deepEqual(grantFull.data.role.permissions.Lead, ['Create', 'View', 'Update', 'Delete']);

  const allowedUsers = await api('GET', '/api/users', null, tm1Before.token);
  assert.equal(allowedUsers.status, 200);

  const createdLead = await api(
    'POST',
    '/api/leads',
    { customerName: 'Perm Test', customerPhone: '9800112244', vehicleNumber: 'MH02ZZ4401', productName: 'Auto Loan', amount: 250000 },
    tm1Before.token
  );
  assert.equal(createdLead.status, 201);

  const updatedLead = await api(
    'PUT',
    `/api/leads/${createdLead.data.leadId}`,
    { customerName: 'Perm Test Updated', customerPhone: '9800112244', productName: 'Auto Loan', amount: 300000 },
    tm1Before.token
  );
  assert.equal(updatedLead.status, 200);
  assert.equal(updatedLead.data.lead.customer_name, 'Perm Test Updated');

  const deletedLead = await api('DELETE', `/api/leads/${createdLead.data.leadId}`, null, tm1Before.token);
  assert.equal(deletedLead.status, 200);

  // Restore original TM permissions
  const restored = await api(
    'PATCH',
    `/api/roles/${tmRole.id}/permissions`,
    { permissions: { Lead: ['Create', 'View'], Team: ['View'], ActivationRequests: ['Create', 'View'] } },
    admin.token
  );
  assert.equal(restored.status, 200);
});

test('11. Reporting strictly follows hierarchy table, single BH enforced, duplicate mobile rejected, role edit preserves flags, and dashboard 30d charts', async () => {
  const admin = await login('admin@company.com');
  const roles = (await api('GET', '/api/roles', null, admin.token)).data.items;
  const hubs = (await api('GET', '/api/locations/hubs', null, admin.token)).data.items;
  const cities = (await api('GET', '/api/locations/cities', null, admin.token)).data.items;
  const bhRole = roles.find((r) => r.name === 'BH');
  const financeRole = roles.find((r) => r.name === 'Finance');
  const hrRole = roles.find((r) => r.name === 'HR');

  // Cannot create a duplicate BH user
  assert.equal(bhRole.isSingleUser, true);
  const dupBh = await api(
    'POST',
    '/api/users',
    {
      name: 'Second BH',
      email: 'bh2@company.com',
      phone: '9877777700',
      password: 'Password@123',
      roleId: bhRole.id,
      cityId: cities[0].id,
    },
    admin.token
  );
  assert.equal(dupBh.status, 409);

  // Reporting candidates for Finance must strictly be BH users (parent role per hierarchy table)
  const candidates = await api('GET', `/api/users/reporting-candidates/${financeRole.id}`, null, admin.token);
  assert.equal(candidates.status, 200);
  const bhMgr = candidates.data.items.find((u) => u.email === 'bh@company.com');
  assert.ok(bhMgr, 'BH user should appear as reporting candidate for Finance role');
  assert.ok(
    !candidates.data.items.some((u) => u.email === 'finance.south@company.com'),
    'Same-role Finance user should not appear as reporting manager for Finance'
  );

  // Reporting candidates for BH (top-level) must be empty
  const bhCandidates = await api('GET', `/api/users/reporting-candidates/${bhRole.id}`, null, admin.token);
  assert.equal(bhCandidates.status, 200);
  assert.equal(bhCandidates.data.items.length, 0);

  // Create another Finance user reporting to BH
  const createdFin = await api(
    'POST',
    '/api/users',
    {
      name: 'Priya Finance',
      email: 'finance.west@company.com',
      phone: '9877777701',
      password: 'Password@123',
      roleId: financeRole.id,
      reportingToId: bhMgr.id,
      locationId: hubs[0].id,
    },
    admin.token
  );
  assert.equal(createdFin.status, 201);

  // Letters/characters in mobile number must be rejected with 400
  const alphaMobile = await api(
    'POST',
    '/api/users',
    {
      name: 'Alpha Mobile',
      email: 'alpha.fin@company.com',
      phone: '98777abc01',
      password: 'Password@123',
      roleId: financeRole.id,
      reportingToId: bhMgr.id,
      locationId: hubs[0].id,
    },
    admin.token
  );
  assert.equal(alphaMobile.status, 400);

  // Duplicate mobile number must throw 409 error
  const dupMobile = await api(
    'POST',
    '/api/users',
    {
      name: 'Dup Mobile',
      email: 'unique.fin@company.com',
      phone: '9877777701',
      password: 'Password@123',
      roleId: financeRole.id,
      reportingToId: bhMgr.id,
      locationId: hubs[0].id,
    },
    admin.token
  );
  assert.equal(dupMobile.status, 409);

  // Updating HR role without isAdmin/isHr toggles must preserve is_hr = true
  const hrEdit = await api(
    'PUT',
    `/api/roles/${hrRole.id}`,
    { name: 'HR', team: 'System', reportsToRoleId: null },
    admin.token
  );
  assert.equal(hrEdit.status, 200);
  assert.equal(hrEdit.data.role.isHr, true);

  // Dashboard summary includes 30-day chart points and team breakdown
  const dash = await api('GET', '/api/dashboard/summary', null, admin.token);
  assert.equal(dash.status, 200);
  assert.equal(dash.data.charts.last30Days.length, 30);
  assert.ok(dash.data.charts.last30DaysSummary.newUsers30d >= 1);
  assert.ok(dash.data.charts.usersByTeam.length >= 3);
});

test('12. Role parent change blocks when no parent-role users exist, prevents cycles, and forces reassignment on reparent', async () => {
  const admin = await login('admin@company.com');
  const roles = (await api('GET', '/api/roles', null, admin.token)).data.items;
  const pdd = roles.find((r) => r.name === 'PDD');
  const bh = roles.find((r) => r.name === 'BH');
  const rto = roles.find((r) => r.name === 'RTO');

  // Cannot create a role reporting to PDD while reparenting BH (PDD's ancestor) -> cycle 400
  const cycleAttempt = await api(
    'POST',
    '/api/roles',
    { name: 'Cycle Test Role', team: 'Operation', reportsToRoleId: pdd.id, reparentChildRoleIds: [bh.id] },
    admin.token
  );
  assert.equal(cycleAttempt.status, 400);

  // Create an empty intermediate role under BH with 0 users
  const emptyRoleRes = await api(
    'POST',
    '/api/roles',
    { name: 'Ops Lead', team: 'Operation', reportsToRoleId: bh.id },
    admin.token
  );
  assert.equal(emptyRoleRes.status, 201);
  const opsLead = emptyRoleRes.data.role;

  // Trying to move PDD (which has users) under Ops Lead (0 users) is blocked with NO_PARENT_MANAGERS
  const blockedMove = await api(
    'PUT',
    `/api/roles/${pdd.id}`,
    { name: 'PDD', team: 'Operation', reportsToRoleId: opsLead.id },
    admin.token
  );
  assert.equal(blockedMove.status, 409);
  assert.equal(blockedMove.data.code, 'NO_PARENT_MANAGERS');

  // Trying to reparent RTO under Ops Lead via PUT /api/roles/:id (0 users) is also blocked with NO_PARENT_MANAGERS
  const blockedReparent = await api(
    'PUT',
    `/api/roles/${opsLead.id}`,
    { name: 'Ops Lead', team: 'Operation', reportsToRoleId: bh.id, reparentChildRoleIds: [rto.id] },
    admin.token
  );
  assert.equal(blockedReparent.status, 409);
  assert.equal(blockedReparent.data.code, 'NO_PARENT_MANAGERS');
});

test('13. Lead mobile number rejects characters and vehicle number must be unique', async () => {
  const tm1 = await login('tm1@company.com');

  // Non-digit characters in lead mobile number must fail with 400
  const badLeadPhone = await api(
    'POST',
    '/api/leads',
    {
      customerName: 'Bad Phone Lead',
      customerPhone: '98200abc11',
      vehicleNumber: 'MH01UN9001',
      productName: 'Used Baleno',
      amount: 450000,
      ownerUserId: tm1.user.id,
    },
    tm1.token
  );
  assert.equal(badLeadPhone.status, 400);

  // Create lead with unique vehicle number
  const created = await api(
    'POST',
    '/api/leads',
    {
      customerName: 'Valid Lead',
      customerPhone: '9820099001',
      vehicleNumber: 'MH-01-UN-9001',
      productName: 'Used Baleno',
      amount: 450000,
      ownerUserId: tm1.user.id,
    },
    tm1.token
  );
  assert.equal(created.status, 201);
  assert.equal(created.data.lead.vehicle_number, 'MH01UN9001');

  // Duplicate vehicle number (different casing/hyphens) must be rejected with 409
  const dupVehicle = await api(
    'POST',
    '/api/leads',
    {
      customerName: 'Duplicate Vehicle Lead',
      customerPhone: '9820099002',
      vehicleNumber: 'mh01un9001',
      productName: 'Used Baleno',
      amount: 460000,
      ownerUserId: tm1.user.id,
    },
    tm1.token
  );
  assert.equal(dupVehicle.status, 409);
});

test('14. Switch Persona scoping & Lead Visibility Operation role ordering', async () => {
  const unauth = await api('GET', '/api/auth/demo-accounts');
  assert.equal(unauth.status, 401);

  const admin = await login('admin@company.com');
  const hr = await login('hr@company.com');
  const bh = await login('bh@company.com');
  const rh1 = await login('rh1@company.com');

  const adminPersonas = await api('GET', '/api/auth/demo-accounts', null, admin.token);
  const hrPersonas = await api('GET', '/api/auth/demo-accounts', null, hr.token);
  const bhPersonas = await api('GET', '/api/auth/demo-accounts', null, bh.token);
  assert.equal(adminPersonas.status, 200);
  assert.equal(hrPersonas.status, 200);
  assert.equal(bhPersonas.status, 200);
  assert.ok(adminPersonas.data.accounts.length >= 15);
  assert.equal(hrPersonas.data.accounts.length, adminPersonas.data.accounts.length);
  assert.equal(bhPersonas.data.accounts.length, adminPersonas.data.accounts.length);

  const rhPersonas = await api('GET', '/api/auth/demo-accounts', null, rh1.token);
  assert.equal(rhPersonas.status, 200);
  const rhEmails = rhPersonas.data.accounts.map((a) => a.email);
  assert.ok(rhEmails.includes('rh1@company.com'));
  assert.ok(rhEmails.includes('am1@company.com'));
  assert.ok(rhEmails.includes('tm1@company.com'));
  assert.ok(!rhEmails.includes('admin@company.com'));
  assert.ok(!rhEmails.includes('hr@company.com'));
  assert.ok(!rhEmails.includes('bh@company.com'));
  assert.ok(!rhEmails.includes('zh@company.com'));

  // TM and Operational roles (e.g. PDD, RTO) are blocked from Switch Persona
  const tm1Login = await login('tm1@company.com');
  const pddWest = await login('pdd.west@company.com');
  const rtoWest = await login('rto.west@company.com');
  assert.equal((await api('GET', '/api/auth/demo-accounts', null, tm1Login.token)).status, 403);
  assert.equal((await api('GET', '/api/auth/demo-accounts', null, pddWest.token)).status, 403);
  assert.equal((await api('GET', '/api/auth/demo-accounts', null, rtoWest.token)).status, 403);

  // Verify Lead Visibility operation list order: RTO -> PDD -> Deputy Checker -> Checker -> Finance
  const tm1 = adminPersonas.data.accounts.find((a) => a.email === 'tm1@company.com');
  const lookup = await api('GET', `/api/leads/visibility-lookup/${tm1.id}`, null, admin.token);
  assert.equal(lookup.status, 200);
  const allOps = [...lookup.data.visibleOperationUsers, ...lookup.data.hiddenOperationUsers];
  const idxOf = (roleName) => allOps.findIndex((u) => u.role_name === roleName);
  assert.ok(idxOf('RTO') < idxOf('PDD'));
  assert.ok(idxOf('PDD') < idxOf('Deputy Checker'));
  assert.ok(idxOf('Deputy Checker') < idxOf('Checker'));
  assert.ok(idxOf('Checker') < idxOf('Finance'));
});

test('15. Dashboard summary is scoped: TM sees only own leads, RH sees downline users/cities/leads, Admin sees org-wide', async () => {
  const admin = await login('admin@company.com');
  const rh1 = await login('rh1@company.com');
  const tm1 = await login('tm1@company.com');

  const adminDash = await api('GET', '/api/dashboard/summary', null, admin.token);
  const rhDash = await api('GET', '/api/dashboard/summary', null, rh1.token);
  const tmDash = await api('GET', '/api/dashboard/summary', null, tm1.token);

  assert.equal(adminDash.status, 200);
  assert.equal(rhDash.status, 200);
  assert.equal(tmDash.status, 200);

  // TM1 has no downline users and only sees their own visible leads
  assert.equal(tmDash.data.stats.totalUsers, 0);
  assert.equal(tmDash.data.stats.totalCities, 0);
  assert.ok(tmDash.data.stats.totalLeads > 0);
  assert.ok(tmDash.data.stats.totalLeads < adminDash.data.stats.totalLeads);

  // RH1 sees downline users and covered cities, strictly fewer than org-wide Admin
  assert.ok(rhDash.data.stats.totalUsers > 0);
  assert.ok(rhDash.data.stats.totalUsers < adminDash.data.stats.totalUsers);
  assert.ok(rhDash.data.stats.totalCities > 0);
  assert.ok(rhDash.data.stats.totalCities < adminDash.data.stats.totalCities);
});

test('16. Auth uses HttpOnly SameSite=Strict cookies with refresh rotation and server-side logout revocation', async () => {
  // Unauthenticated /api/auth/session returns 200 without 401 console noise
  const anonSession = await api('GET', '/api/auth/session');
  assert.equal(anonSession.status, 200);
  assert.equal(anonSession.data.authenticated, false);
  assert.equal(anonSession.data.user, null);

  const loginRes = await api('POST', '/api/auth/login', {
    email: 'admin@company.com',
    password: 'Password@123',
  });
  assert.equal(loginRes.status, 200);
  assert.equal(loginRes.data.token, undefined, 'Raw JWT must not be exposed in login JSON response');

  const accessCookie = loginRes.setCookies.find((c) => c.startsWith('nexus_access_token='));
  const refreshCookie = loginRes.setCookies.find((c) => c.startsWith('nexus_refresh_token='));
  assert.ok(accessCookie, 'Access cookie should be set');
  assert.ok(refreshCookie, 'Refresh cookie should be set');
  assert.match(accessCookie, /HttpOnly/i);
  assert.match(accessCookie, /SameSite=Strict/i);
  assert.match(refreshCookie, /HttpOnly/i);
  assert.match(refreshCookie, /SameSite=Strict/i);

  // Authenticated request works with HttpOnly access cookie
  const meRes = await api('GET', '/api/auth/me', null, loginRes.cookieHeader);
  assert.equal(meRes.status, 200);
  assert.equal(meRes.data.user.email, 'admin@company.com');

  // Refresh rotates the refresh token and issues new cookies
  const refreshRes = await api('POST', '/api/auth/refresh', {}, loginRes.cookieHeader);
  assert.equal(refreshRes.status, 200);
  assert.ok(refreshRes.cookieHeader.includes('nexus_access_token='));
  assert.ok(refreshRes.cookieHeader.includes('nexus_refresh_token='));
  assert.notEqual(refreshRes.cookieHeader, loginRes.cookieHeader, 'Refresh token must rotate');

  // Replaying the old (rotated) refresh token is rejected
  const replayRes = await api('POST', '/api/auth/refresh', {}, loginRes.cookieHeader);
  assert.equal(replayRes.status, 401);

  // Logout revokes the active refresh token server-side and clears cookies
  const logoutRes = await api('POST', '/api/auth/logout', {}, refreshRes.cookieHeader);
  assert.equal(logoutRes.status, 200);
  assert.ok(logoutRes.setCookies.some((c) => c.startsWith('nexus_access_token=;')));
  assert.ok(logoutRes.setCookies.some((c) => c.startsWith('nexus_refresh_token=;')));

  // Revoked refresh token can no longer mint new access tokens
  const postLogoutRefresh = await api('POST', '/api/auth/refresh', {}, refreshRes.cookieHeader);
  assert.equal(postLogoutRefresh.status, 401);
});

test('17. Swap role with parent moves TM above AM in one atomic step with grouped manager reassignments', async () => {
  const admin = await login('admin@company.com');
  const rolesRes = await api('GET', '/api/roles', null, admin.token);
  const rh = rolesRes.data.items.find((r) => r.name === 'RH');
  const am = rolesRes.data.items.find((r) => r.name === 'AM');
  const tm = rolesRes.data.items.find((r) => r.name === 'TM');
  const bh = rolesRes.data.items.find((r) => r.name === 'BH');
  assert.ok(rh && am && tm && bh);

  // Top-level role cannot move above parent
  const topErr = await api('POST', `/api/roles/${bh.id}/swap-with-parent`, {}, admin.token);
  assert.equal(topErr.status, 400);

  // Calling swap without reassignments returns 409 REASSIGNMENT_REQUIRED with 2 groups (TM -> RH, AM -> TM)
  const conflict = await api('POST', `/api/roles/${tm.id}/swap-with-parent`, {}, admin.token);
  assert.equal(conflict.status, 409);
  assert.equal(conflict.data.code, 'REASSIGNMENT_REQUIRED');
  assert.equal(conflict.data.groups.length, 2);

  const tmGroup = conflict.data.groups.find((g) => g.roleName === 'TM');
  const amGroup = conflict.data.groups.find((g) => g.roleName === 'AM');
  assert.ok(tmGroup && amGroup);
  assert.equal(tmGroup.newParentRoleName, 'RH');
  assert.equal(amGroup.newParentRoleName, 'TM');

  const reassignments = {};
  for (const u of tmGroup.affectedUsers) {
    reassignments[u.id] = tmGroup.candidateManagers[0].id;
  }
  for (const u of amGroup.affectedUsers) {
    reassignments[u.id] = amGroup.candidateManagers[0].id;
  }

  // Apply swap atomically
  const swapped = await api('POST', `/api/roles/${tm.id}/swap-with-parent`, { reassignments }, admin.token);
  assert.equal(swapped.status, 200, JSON.stringify(swapped.data));

  const tmAfter = swapped.data.roles.find((r) => r.id === tm.id);
  const amAfter = swapped.data.roles.find((r) => r.id === am.id);
  assert.equal(tmAfter.reportsToRoleId, rh.id);
  assert.equal(amAfter.reportsToRoleId, tm.id);
  assert.ok(tmAfter.level > amAfter.level, 'TM level should now be higher than AM level');
});

test('18. Change Password and Forgot/Reset Password enforce password strength and revoke prior sessions', async () => {
  const sessionA = await login('tm1@company.com', 'Password@123');
  const sessionB = await login('tm1@company.com', 'Password@123');

  // Wrong current password rejected
  const wrongCur = await api(
    'POST',
    '/api/auth/change-password',
    { currentPassword: 'Wrong@123', newPassword: 'StrongNew@123' },
    sessionA.token
  );
  assert.equal(wrongCur.status, 400);

  // Weak new password rejected
  const weakPwd = await api(
    'POST',
    '/api/auth/change-password',
    { currentPassword: 'Password@123', newPassword: 'weak' },
    sessionA.token
  );
  assert.equal(weakPwd.status, 400);

  // Valid change-password succeeds and revokes sessionB refresh token
  const changed = await api(
    'POST',
    '/api/auth/change-password',
    { currentPassword: 'Password@123', newPassword: 'StrongNew@123' },
    sessionA.token
  );
  assert.equal(changed.status, 200);

  const sessionBRefresh = await api('POST', '/api/auth/refresh', {}, sessionB.token);
  assert.equal(sessionBRefresh.status, 401, 'Other sessions must be revoked after password change');

  // Old password no longer works, new password works
  const oldLogin = await api('POST', '/api/auth/login', { email: 'tm1@company.com', password: 'Password@123' });
  assert.equal(oldLogin.status, 401);
  const newLogin = await login('tm1@company.com', 'StrongNew@123');
  assert.equal(newLogin.user.email, 'tm1@company.com');

  // Forgot password anti-enumeration for unknown email
  const unknownForgot = await api('POST', '/api/auth/forgot-password', { email: 'nobody@company.com' });
  assert.equal(unknownForgot.status, 200);
  assert.equal(unknownForgot.data.devResetToken, undefined);

  // Forgot password generates reset token for active user
  const forgotRes = await api('POST', '/api/auth/forgot-password', { email: 'tm1@company.com' });
  assert.equal(forgotRes.status, 200);
  assert.ok(forgotRes.data.devResetToken, 'Dev reset token should be returned in non-production');

  // Weak password rejected on reset
  const weakReset = await api('POST', '/api/auth/reset-password', {
    email: 'tm1@company.com',
    token: forgotRes.data.devResetToken,
    newPassword: 'password123',
  });
  assert.equal(weakReset.status, 400);

  // Valid reset succeeds and restores Password@123
  const resetOk = await api('POST', '/api/auth/reset-password', {
    email: 'tm1@company.com',
    token: forgotRes.data.devResetToken,
    newPassword: 'Password@123',
  });
  assert.equal(resetOk.status, 200);

  // Reset token cannot be replayed
  const replayReset = await api('POST', '/api/auth/reset-password', {
    email: 'tm1@company.com',
    token: forgotRes.data.devResetToken,
    newPassword: 'AnotherStrong@123',
  });
  assert.equal(replayReset.status, 400);

  // Restored password works
  const restored = await login('tm1@company.com', 'Password@123');
  assert.equal(restored.user.email, 'tm1@company.com');
});

test('19. Login rate limiter blocks brute-force password attempts with 429 after 10 failures', async () => {
  // Note: Test 18 already made 1 failed login attempt from 127.0.0.1, so send up to 11 failed attempts
  // and verify we hit 429 once the 10-attempt budget is exhausted.
  let got429 = null;
  let failed401Count = 0;

  for (let i = 0; i < 12; i++) {
    const res = await api('POST', '/api/auth/login', {
      email: 'admin@company.com',
      password: `WrongPass@${i}`,
    });
    if (res.status === 401) {
      failed401Count++;
    } else if (res.status === 429) {
      got429 = res;
      break;
    }
  }

  assert.ok(failed401Count > 0, 'Initial wrong passwords should return 401 before limit');
  assert.ok(got429, 'Expected 429 Too Many Requests after exceeding 10 failed login attempts');
  assert.match(got429.data.error, /Too many failed login attempts/i);
});
