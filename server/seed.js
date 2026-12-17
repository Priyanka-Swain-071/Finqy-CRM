const { getDb } = require('./db');
const { runMigrations } = require('./migrate');
const { hashPassword } = require('./middleware/auth');
const { recomputeRoleLevels } = require('./services/hierarchy');

function seedDatabase(db = getDb()) {
  runMigrations(db);

  const existingRoleCount = db.prepare('SELECT COUNT(*) AS cnt FROM roles').get().cnt;
  if (existingRoleCount > 0) {
    return { seeded: false, message: 'Database already contains data.' };
  }

  db.exec('BEGIN');
  try {
    // 1. Seed States
    const insertState = db.prepare('INSERT INTO states (name, code, is_active) VALUES (?, ?, 1)');
    const mhId = Number(insertState.run('Maharashtra', 'MH').lastInsertRowid);
    const kaId = Number(insertState.run('Karnataka', 'KA').lastInsertRowid);
    const gjId = Number(insertState.run('Gujarat', 'GJ').lastInsertRowid);
    const tnId = Number(insertState.run('Tamil Nadu', 'TN').lastInsertRowid);
    const dlId = Number(insertState.run('Delhi NCR', 'DL').lastInsertRowid);

    // 2. Seed Locations
    const insertLocation = db.prepare(
      'INSERT INTO locations (name, description, is_active) VALUES (?, ?, 1)'
    );
    const loc1Id = Number(
      insertLocation.run('Location 1 - West Hub', 'Covers Maharashtra and Gujarat cities').lastInsertRowid
    );
    const loc2Id = Number(
      insertLocation.run('Location 2 - South Hub', 'Covers Karnataka and Tamil Nadu cities').lastInsertRowid
    );
    const loc3Id = Number(
      insertLocation.run('Location 3 - North Hub', 'Covers Delhi NCR region').lastInsertRowid
    );

    // 3. Seed Cities (each linked to state and mandatory location)
    const insertCity = db.prepare(
      'INSERT INTO cities (name, state_id, location_id, is_active) VALUES (?, ?, ?, 1)'
    );
    const mumbaiId = Number(insertCity.run('Mumbai', mhId, loc1Id).lastInsertRowid);
    const puneId = Number(insertCity.run('Pune', mhId, loc1Id).lastInsertRowid);
    const thaneId = Number(insertCity.run('Thane', mhId, loc1Id).lastInsertRowid);
    const ahmedabadId = Number(insertCity.run('Ahmedabad', gjId, loc1Id).lastInsertRowid);
    const bengaluruId = Number(insertCity.run('Bengaluru', kaId, loc2Id).lastInsertRowid);
    const mysuruId = Number(insertCity.run('Mysuru', kaId, loc2Id).lastInsertRowid);
    const chennaiId = Number(insertCity.run('Chennai', tnId, loc2Id).lastInsertRowid);
    const delhiId = Number(insertCity.run('New Delhi', dlId, loc3Id).lastInsertRowid);

    // 4. Seed Roles (System Admin, HR Verifier, and exact 10 hierarchy roles)
    const insertRole = db.prepare(
      `INSERT INTO roles (name, team, reports_to_role_id, level, is_admin, is_hr, is_active)
       VALUES (?, ?, ?, 1, ?, ?, 1)`
    );

    const adminRoleId = Number(insertRole.run('Admin', 'System', null, 1, 0).lastInsertRowid);
    const hrRoleId = Number(insertRole.run('HR', 'System', null, 0, 1).lastInsertRowid);

    // Sales hierarchy (top-down insertion)
    const bhRoleId = Number(insertRole.run('BH', 'Sales', null, 0, 0).lastInsertRowid);
    const zhRoleId = Number(insertRole.run('ZH', 'Sales', bhRoleId, 0, 0).lastInsertRowid);
    const rhRoleId = Number(insertRole.run('RH', 'Sales', zhRoleId, 0, 0).lastInsertRowid);
    const amRoleId = Number(insertRole.run('AM', 'Sales', rhRoleId, 0, 0).lastInsertRowid);
    const tmRoleId = Number(insertRole.run('TM', 'Sales', amRoleId, 0, 0).lastInsertRowid);

    // Operation hierarchy
    const pddRoleId = Number(insertRole.run('PDD', 'Operation', bhRoleId, 0, 0).lastInsertRowid);
    const rtoRoleId = Number(insertRole.run('RTO', 'Operation', pddRoleId, 0, 0).lastInsertRowid);
    const checkerRoleId = Number(
      insertRole.run('Checker', 'Operation', bhRoleId, 0, 0).lastInsertRowid
    );
    const deputyCheckerRoleId = Number(
      insertRole.run('Deputy Checker', 'Operation', checkerRoleId, 0, 0).lastInsertRowid
    );
    const financeRoleId = Number(
      insertRole.run('Finance', 'Operation', bhRoleId, 0, 0).lastInsertRowid
    );

    // Compute exact dynamic levels from tree
    recomputeRoleLevels(db);

    // 5. Seed Users (default password: Password@123)
    const defaultHash = hashPassword('Password@123');
    const insertUser = db.prepare(
      `INSERT INTO users
       (name, email, phone, password_hash, role_id, reporting_to_id, city_id, location_id, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    const adminId = Number(
      insertUser.run('Aarav Mehta', 'admin@company.com', '9800000001', defaultHash, adminRoleId, null, null, null, 1).lastInsertRowid
    );
    const hrId = Number(
      insertUser.run('Nandini Rao', 'hr@company.com', '9800000002', defaultHash, hrRoleId, null, null, null, 1).lastInsertRowid
    );

    // Sales hierarchy users
    const bhId = Number(
      insertUser.run('Vikram Singhania', 'bh@company.com', '9800000003', defaultHash, bhRoleId, null, mumbaiId, null, 1).lastInsertRowid
    );
    const zhId = Number(
      insertUser.run('Ananya Deshmukh', 'zh@company.com', '9800000004', defaultHash, zhRoleId, bhId, mumbaiId, null, 1).lastInsertRowid
    );
    const rh1Id = Number(
      insertUser.run('Rajesh Sharma (RH1)', 'rh1@company.com', '9800000005', defaultHash, rhRoleId, zhId, mumbaiId, null, 1).lastInsertRowid
    );
    const am1Id = Number(
      insertUser.run('Priya Nair (AM1)', 'am1@company.com', '9800000006', defaultHash, amRoleId, rh1Id, mumbaiId, null, 1).lastInsertRowid
    );
    const am2Id = Number(
      insertUser.run('Karan Verma (AM2)', 'am2@company.com', '9800000007', defaultHash, amRoleId, rh1Id, bengaluruId, null, 1).lastInsertRowid
    );
    const tm1Id = Number(
      insertUser.run('Arjun Patel (TM1)', 'tm1@company.com', '9800000008', defaultHash, tmRoleId, am1Id, mumbaiId, null, 1).lastInsertRowid
    );
    const tm2Id = Number(
      insertUser.run('Sneha Kulkarni (TM2)', 'tm2@company.com', '9800000009', defaultHash, tmRoleId, am1Id, puneId, null, 0).lastInsertRowid
    );
    const tm3Id = Number(
      insertUser.run('Rohan Joshi (TM3)', 'tm3@company.com', '9800000010', defaultHash, tmRoleId, am2Id, bengaluruId, null, 1).lastInsertRowid
    );
    const tm4Id = Number(
      insertUser.run('Meera Iyer (TM4)', 'tm4@company.com', '9800000011', defaultHash, tmRoleId, am2Id, chennaiId, null, 0).lastInsertRowid
    );

    // Operation hierarchy users
    const pddWestId = Number(
      insertUser.run('Suresh Nair (PDD West)', 'pdd.west@company.com', '9800000012', defaultHash, pddRoleId, bhId, null, loc1Id, 1).lastInsertRowid
    );
    const rtoWestId = Number(
      insertUser.run('Deepak Rao (RTO West)', 'rto.west@company.com', '9800000013', defaultHash, rtoRoleId, pddWestId, null, loc1Id, 1).lastInsertRowid
    );
    const rtoSouthId = Number(
      insertUser.run('Kavita Menon (RTO South)', 'rto.south@company.com', '9800000014', defaultHash, rtoRoleId, pddWestId, null, loc2Id, 1).lastInsertRowid
    );
    const checkerWestId = Number(
      insertUser.run('Amitabh Roy (Checker)', 'checker.west@company.com', '9800000015', defaultHash, checkerRoleId, bhId, null, loc1Id, 1).lastInsertRowid
    );
    insertUser.run('Neha Kapoor (Deputy Checker)', 'dchecker.west@company.com', '9800000016', defaultHash, deputyCheckerRoleId, checkerWestId, null, loc1Id, 1);
    insertUser.run('Siddharth Bose (Finance South)', 'finance.south@company.com', '9800000017', defaultHash, financeRoleId, bhId, null, loc2Id, 1);

    // Unused references suppression
    void [thaneId, ahmedabadId, mysuruId, delhiId, adminId, rtoWestId, rtoSouthId];

    // 6. Seed Sample Leads for Lead Visibility verification
    const insertLead = db.prepare(
      `INSERT INTO leads (lead_code, customer_name, customer_phone, product_name, amount, stage, owner_user_id)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    );
    insertLead.run('LD-1001', 'Ramesh Gupta', '9911001101', 'Commercial Fleet Loan', 1450000, 'Verification', tm1Id);
    insertLead.run('LD-1002', 'Pooja Malhotra', '9911001102', 'Auto Refinance Prime', 680000, 'Docs Submitted', tm1Id);
    insertLead.run('LD-1003', 'Karthik Subramanian', '9911001103', 'Heavy EV Credit Line', 2100000, 'Credit Review', tm3Id);
    insertLead.run('LD-1004', 'Divya Krishnan', '9911001104', 'Two-Wheeler Dealer Fleet', 420000, 'New', tm3Id);

    // 7. Seed One Sample Pending Portal Activation Request (for TM4 raised by AM2)
    const reqRes = db
      .prepare(
        `INSERT INTO portal_activation_requests
         (target_user_id, raised_by_user_id, reason, status)
         VALUES (?, ?, ?, 'Pending')`
      )
      .run(tm4Id, am2Id, 'Onboarding documents and KYC verified; ready to access Chennai territory portal.');

    const reqId = Number(reqRes.lastInsertRowid);
    db.prepare(
      `INSERT INTO activation_request_audit_logs
       (request_id, action, acted_by_user_id, remark)
       VALUES (?, 'RAISED', ?, ?)`
    ).run(reqId, am2Id, 'Initial activation request raised by reporting manager.');

    db.prepare(
      `INSERT INTO notifications (user_id, title, message, type, related_request_id)
       VALUES (?, ?, ?, 'activation_raised', ?)`
    ).run(
      hrId,
      'New Portal Activation Request',
      'Karan Verma (AM2) requested portal ID activation for Meera Iyer (TM4).',
      reqId
    );

    db.exec('COMMIT');
    return { seeded: true, message: 'Seeded states, locations, cities, roles, users, leads, and sample activation request.' };
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

if (require.main === module) {
  const result = seedDatabase();
  console.log(result.message);
}

module.exports = { seedDatabase };

