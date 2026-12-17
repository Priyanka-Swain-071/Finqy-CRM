const { queryOne, execute, withTransaction, closePool } = require('./db');
const { runMigrations } = require('./migrate');
const { hashPassword } = require('./middleware/auth');
const { recomputeRoleLevels } = require('./services/hierarchy');
const { getDefaultPermissionsForRole } = require('./services/permissions');

async function seedDatabase() {
  await runMigrations();

  const countRow = await queryOne('SELECT COUNT(*) AS cnt FROM roles');
  if (countRow && countRow.cnt > 0) {
    return { seeded: false, message: 'Database already contains data.' };
  }

  await withTransaction(async (conn) => {
    // 1. Seed States
    const mhId = (await execute('INSERT INTO states (name, code, is_active) VALUES (?, ?, 1)', ['Maharashtra', 'MH'], conn)).insertId;
    const kaId = (await execute('INSERT INTO states (name, code, is_active) VALUES (?, ?, 1)', ['Karnataka', 'KA'], conn)).insertId;
    const gjId = (await execute('INSERT INTO states (name, code, is_active) VALUES (?, ?, 1)', ['Gujarat', 'GJ'], conn)).insertId;
    const tnId = (await execute('INSERT INTO states (name, code, is_active) VALUES (?, ?, 1)', ['Tamil Nadu', 'TN'], conn)).insertId;
    const dlId = (await execute('INSERT INTO states (name, code, is_active) VALUES (?, ?, 1)', ['Delhi NCR', 'DL'], conn)).insertId;

    // 2. Seed Locations
    const loc1Id = (
      await execute(
        'INSERT INTO locations (name, description, is_active) VALUES (?, ?, 1)',
        ['Location 1 - West Hub', 'Covers Maharashtra and Gujarat cities'],
        conn
      )
    ).insertId;
    const loc2Id = (
      await execute(
        'INSERT INTO locations (name, description, is_active) VALUES (?, ?, 1)',
        ['Location 2 - South Hub', 'Covers Karnataka and Tamil Nadu cities'],
        conn
      )
    ).insertId;
    const loc3Id = (
      await execute(
        'INSERT INTO locations (name, description, is_active) VALUES (?, ?, 1)',
        ['Location 3 - North Hub', 'Covers Delhi NCR region'],
        conn
      )
    ).insertId;

    // 3. Seed Cities (each linked to state and location)
    const mumbaiId = (await execute('INSERT INTO cities (name, state_id, location_id, is_active) VALUES (?, ?, ?, 1)', ['Mumbai', mhId, loc1Id], conn)).insertId;
    const puneId = (await execute('INSERT INTO cities (name, state_id, location_id, is_active) VALUES (?, ?, ?, 1)', ['Pune', mhId, loc1Id], conn)).insertId;
    await execute('INSERT INTO cities (name, state_id, location_id, is_active) VALUES (?, ?, ?, 1)', ['Thane', mhId, loc1Id], conn);
    await execute('INSERT INTO cities (name, state_id, location_id, is_active) VALUES (?, ?, ?, 1)', ['Ahmedabad', gjId, loc1Id], conn);
    const bengaluruId = (await execute('INSERT INTO cities (name, state_id, location_id, is_active) VALUES (?, ?, ?, 1)', ['Bengaluru', kaId, loc2Id], conn)).insertId;
    await execute('INSERT INTO cities (name, state_id, location_id, is_active) VALUES (?, ?, ?, 1)', ['Mysuru', kaId, loc2Id], conn);
    const chennaiId = (await execute('INSERT INTO cities (name, state_id, location_id, is_active) VALUES (?, ?, ?, 1)', ['Chennai', tnId, loc2Id], conn)).insertId;
    await execute('INSERT INTO cities (name, state_id, location_id, is_active) VALUES (?, ?, ?, 1)', ['New Delhi', dlId, loc3Id], conn);

    // 4. Seed Roles (with JSON module-action permissions)
    const adminPerms = JSON.stringify(getDefaultPermissionsForRole({ team: 'System', isAdmin: 1, isHr: 0 }));
    const hrPerms = JSON.stringify(getDefaultPermissionsForRole({ team: 'System', isAdmin: 0, isHr: 1 }));
    const salesPerms = JSON.stringify(getDefaultPermissionsForRole({ team: 'Sales', isAdmin: 0, isHr: 0 }));
    const opsPerms = JSON.stringify(getDefaultPermissionsForRole({ team: 'Operation', isAdmin: 0, isHr: 0 }));

    const roleSql = `INSERT INTO roles (name, team, reports_to_role_id, level, is_admin, is_hr, is_single_user, is_active, permissions) VALUES (?, ?, ?, 1, ?, ?, ?, 1, ?)`;
    const adminRoleId = (await execute(roleSql, ['Admin', 'System', null, 1, 0, 0, adminPerms], conn)).insertId;
    const hrRoleId = (await execute(roleSql, ['HR', 'System', null, 0, 1, 0, hrPerms], conn)).insertId;

    const bhRoleId = (await execute(roleSql, ['BH', 'Sales', null, 0, 0, 1, salesPerms], conn)).insertId;
    const zhRoleId = (await execute(roleSql, ['ZH', 'Sales', bhRoleId, 0, 0, 0, salesPerms], conn)).insertId;
    const rhRoleId = (await execute(roleSql, ['RH', 'Sales', zhRoleId, 0, 0, 0, salesPerms], conn)).insertId;
    const amRoleId = (await execute(roleSql, ['AM', 'Sales', rhRoleId, 0, 0, 0, salesPerms], conn)).insertId;
    const tmRoleId = (await execute(roleSql, ['TM', 'Sales', amRoleId, 0, 0, 0, salesPerms], conn)).insertId;

    const pddRoleId = (await execute(roleSql, ['PDD', 'Operation', bhRoleId, 0, 0, 0, opsPerms], conn)).insertId;
    const rtoRoleId = (await execute(roleSql, ['RTO', 'Operation', pddRoleId, 0, 0, 0, opsPerms], conn)).insertId;
    const checkerRoleId = (await execute(roleSql, ['Checker', 'Operation', bhRoleId, 0, 0, 0, opsPerms], conn)).insertId;
    const deputyCheckerRoleId = (await execute(roleSql, ['Deputy Checker', 'Operation', checkerRoleId, 0, 0, 0, opsPerms], conn)).insertId;
    const financeRoleId = (await execute(roleSql, ['Finance', 'Operation', bhRoleId, 0, 0, 0, opsPerms], conn)).insertId;

    await recomputeRoleLevels(conn);

    // 5. Seed Users
    const defaultHash = hashPassword('Password@123');
    const userSql = `INSERT INTO users (name, email, phone, password_hash, role_id, reporting_to_id, city_id, location_id, is_active) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`;

    await execute(userSql, ['Aarav Mehta', 'admin@company.com', '9800000001', defaultHash, adminRoleId, null, null, null, 1], conn);
    const hrId = (await execute(userSql, ['Nandini Rao', 'hr@company.com', '9800000002', defaultHash, hrRoleId, null, null, null, 1], conn)).insertId;

    const bhId = (await execute(userSql, ['Vikram Singhania', 'bh@company.com', '9800000003', defaultHash, bhRoleId, null, mumbaiId, null, 1], conn)).insertId;
    const zhId = (await execute(userSql, ['Ananya Deshmukh', 'zh@company.com', '9800000004', defaultHash, zhRoleId, bhId, mumbaiId, null, 1], conn)).insertId;
    const rh1Id = (await execute(userSql, ['Rajesh Sharma (RH1)', 'rh1@company.com', '9800000005', defaultHash, rhRoleId, zhId, mumbaiId, null, 1], conn)).insertId;
    const am1Id = (await execute(userSql, ['Priya Nair (AM1)', 'am1@company.com', '9800000006', defaultHash, amRoleId, rh1Id, mumbaiId, null, 1], conn)).insertId;
    const am2Id = (await execute(userSql, ['Karan Verma (AM2)', 'am2@company.com', '9800000007', defaultHash, amRoleId, rh1Id, bengaluruId, null, 1], conn)).insertId;
    const tm1Id = (await execute(userSql, ['Arjun Patel (TM1)', 'tm1@company.com', '9800000008', defaultHash, tmRoleId, am1Id, mumbaiId, null, 1], conn)).insertId;
    await execute(userSql, ['Sneha Kulkarni (TM2)', 'tm2@company.com', '9800000009', defaultHash, tmRoleId, am1Id, puneId, null, 0], conn);
    const tm3Id = (await execute(userSql, ['Rohan Joshi (TM3)', 'tm3@company.com', '9800000010', defaultHash, tmRoleId, am2Id, bengaluruId, null, 1], conn)).insertId;
    const tm4Id = (await execute(userSql, ['Meera Iyer (TM4)', 'tm4@company.com', '9800000011', defaultHash, tmRoleId, am2Id, chennaiId, null, 0], conn)).insertId;

    const pddWestId = (await execute(userSql, ['Suresh Nair (PDD West)', 'pdd.west@company.com', '9800000012', defaultHash, pddRoleId, bhId, null, loc1Id, 1], conn)).insertId;
    const rtoWestId = (await execute(userSql, ['Deepak Rao (RTO West)', 'rto.west@company.com', '9800000013', defaultHash, rtoRoleId, pddWestId, null, loc1Id, 1], conn)).insertId;
    await execute(userSql, ['Kavita Menon (RTO South)', 'rto.south@company.com', '9800000014', defaultHash, rtoRoleId, pddWestId, null, loc2Id, 1], conn);
    const checkerWestId = (await execute(userSql, ['Amitabh Roy (Checker)', 'checker.west@company.com', '9800000015', defaultHash, checkerRoleId, bhId, null, loc1Id, 1], conn)).insertId;
    await execute(userSql, ['Neha Kapoor (Deputy Checker)', 'dchecker.west@company.com', '9800000016', defaultHash, deputyCheckerRoleId, checkerWestId, null, loc1Id, 1], conn);
    await execute(userSql, ['Siddharth Bose (Finance South)', 'finance.south@company.com', '9800000017', defaultHash, financeRoleId, bhId, null, loc2Id, 1], conn);

    // 6. Seed Sample Leads (with punched city_id and B2B RTO -> Checker workflow status)
    const leadSql = `INSERT INTO leads (lead_code, customer_name, customer_phone, vehicle_number, product_name, amount, stage, ops_status, owner_user_id, city_id, created_by_user_id, rto_action_by_user_id, rto_action_at, rto_remark) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;
    await execute(leadSql, ['LD-1001', 'Ramesh Gupta', '9911001101', 'MH01AB1001', 'Commercial Fleet Loan', 1450000, 'RTO Verified', 'Pending Checker', tm1Id, mumbaiId, tm1Id, rtoWestId, new Date(), 'RTO & RC docs verified; forwarded to Checker'], conn);
    await execute(leadSql, ['LD-1002', 'Pooja Malhotra', '9911001102', 'MH02CD1002', 'Auto Refinance Prime', 680000, 'Docs Submitted', 'Pending RTO', tm1Id, mumbaiId, tm1Id, null, null, null], conn);
    await execute(leadSql, ['LD-1003', 'Karthik Subramanian', '9911001103', 'KA01EF1003', 'Heavy EV Credit Line', 2100000, 'Credit Review', 'Pending RTO', tm3Id, bengaluruId, tm3Id, null, null, null], conn);
    await execute(leadSql, ['LD-1004', 'Divya Krishnan', '9911001104', 'KA03GH1004', 'Two-Wheeler Dealer Fleet', 420000, 'New', 'Pending RTO', tm3Id, bengaluruId, tm3Id, null, null, null], conn);

    // 7. Seed One Sample Pending Portal Activation Request
    const reqId = (
      await execute(
        `INSERT INTO portal_activation_requests (target_user_id, raised_by_user_id, reason, status) VALUES (?, ?, ?, 'Pending')`,
        [tm4Id, am2Id, 'Onboarding documents and KYC verified; ready to access Chennai territory portal.'],
        conn
      )
    ).insertId;

    await execute(
      `INSERT INTO activation_request_audit_logs (request_id, action, acted_by_user_id, remark) VALUES (?, 'RAISED', ?, ?)`,
      [reqId, am2Id, 'Initial activation request raised by reporting manager.'],
      conn
    );

    await execute(
      `INSERT INTO notifications (user_id, title, message, type, related_request_id) VALUES (?, ?, ?, 'activation_raised', ?)`,
      [hrId, 'New Portal Activation Request', 'Karan Verma (AM2) requested portal ID activation for Meera Iyer (TM4).', reqId],
      conn
    );
  });

  return { seeded: true, message: 'Seeded MySQL states, locations, cities, roles, users, leads, and sample activation request.' };
}

if (require.main === module) {
  seedDatabase()
    .then(async (res) => {
      console.log(res.message);
      await closePool();
    })
    .catch(async (err) => {
      console.error('Seed failed:', err.message);
      await closePool();
      process.exit(1);
    });
}

module.exports = { seedDatabase };
