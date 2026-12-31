import assert from 'node:assert/strict';
import { randomUUID, scryptSync } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import Database from 'better-sqlite3';
import { createPortableApp } from './portable-app.ts';
import { LocalSqliteDatabase } from './sqlite-database.ts';

function createPortableDatabase() {
  const sqlite = new Database(':memory:');
  sqlite.pragma('foreign_keys = ON');
  for (const migration of [
    'migrations/0001_runtime_smoke.sql',
    'migrations/0002_organization.sql',
    'migrations/0003_authentication.sql',
    'migrations/0004_initial_admin_bootstrap.sql',
    'migrations/0005_inventory_core.sql',
    'migrations/0006_ticket_core.sql',
    'migrations/0020_ticket_employee_info.sql',
    'migrations/0008_workspace_isolation.sql',
    'migrations/0009_laptop_rental_contracts.sql',
    'migrations/0010_backfill_laptop_rental_contracts.sql'
  ]) {
    sqlite.exec(readFileSync(migration, 'utf8'));
  }
  return sqlite;
}

function insertAdmin(sqlite) {
  const username = 'contracts-admin';
  const password = 'Portable-test-password-1';
  const salt = '0123456789abcdef0123456789abcdef';
  const passwordHash = `${salt}:${scryptSync(password, salt, 64).toString('hex')}`;
  const now = new Date().toISOString();
  sqlite.prepare(`
    INSERT INTO admin_accounts
      (id, username, role, status, password_hash, created_at, updated_at)
    VALUES (?, ?, 'super_admin', 'ACTIVE', ?, ?, ?)
  `).run(randomUUID(), username, passwordHash, now, now);
  return { username, password };
}

async function login(app, username, password) {
  const response = await app.request('/api/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username, password })
  });
  assert.equal(response.status, 200);
  return { authorization: `Bearer ${(await response.json()).token}` };
}

async function requestJson(app, path, headers, method = 'GET', body) {
  const response = await app.request(path, {
    method,
    headers: {
      ...headers,
      ...(body === undefined ? {} : { 'content-type': 'application/json' })
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  });
  return { response, body: await response.json() };
}

function insertRentedLaptop(sqlite, id, serialNumber) {
  const now = new Date().toISOString();
  sqlite.prepare(`
    INSERT INTO laptops
      (id, serial_number, model, ownership_type, purchase_date, monthly_rental_cost,
       rental_price_override, rental_end_date, created_at, updated_at)
    VALUES (?, ?, 'Latitude', 'RENTED', '2024-01-01', 100, 0, '2024-12-31', ?, ?)
  `).run(id, serialNumber, now, now);
}

test('portable laptop rental contract routes load and maintain contract terms', async () => {
  const sqlite = createPortableDatabase();
  const credentials = insertAdmin(sqlite);
  const app = createPortableApp(() => new LocalSqliteDatabase(sqlite));

  try {
    const auth = await login(app, credentials.username, credentials.password);
    const empty = await requestJson(app, '/api/laptop-rental-contracts', auth);
    assert.equal(empty.response.status, 200);
    assert.deepEqual(empty.body, []);

    insertRentedLaptop(sqlite, 'rented-laptop-1', 'RENTED-001');
    insertRentedLaptop(sqlite, 'rented-laptop-2', 'RENTED-002');

    const created = await requestJson(app, '/api/laptop-rental-contracts', auth, 'POST', {
      contractNo: 'CONTRACT-001',
      monthlyRentalCost: 100,
      rentalStartDate: '2024-01-01',
      rentalEndDate: '2024-12-31',
      laptopIds: ['rented-laptop-1'],
      modelRates: [{ model: 'Latitude', monthlyRentalCost: 150 }],
      laptopPriceOverrides: []
    });
    assert.equal(created.response.status, 201);
    assert.equal(created.body.contractNo, 'CONTRACT-001');
    assert.equal(created.body.laptops[0].id, 'rented-laptop-1');
    assert.equal(created.body.laptops[0].monthlyRentalCost, 150);
    assert.equal(created.body.hasInconsistentLaptopTerms, false);

    const updated = await requestJson(
      app,
      `/api/laptop-rental-contracts/${created.body.id}`,
      auth,
      'PUT',
      {
        monthlyRentalCost: 200,
        rentalStartDate: '2024-02-01',
        rentalEndDate: '2025-01-31',
        modelRates: [{ model: 'Latitude', monthlyRentalCost: 175 }],
        laptopPriceOverrides: [],
        addLaptopIds: ['rented-laptop-2'],
        removeLaptopIds: ['rented-laptop-1']
      }
    );
    assert.equal(updated.response.status, 200);
    assert.equal(updated.body.monthlyRentalCost, 200);
    assert.deepEqual(updated.body.laptops.map(laptop => laptop.id), ['rented-laptop-2']);
    assert.equal(updated.body.laptops[0].monthlyRentalCost, 175);
    assert.equal(updated.body.hasInconsistentLaptopTerms, false);

    const detachedLaptop = sqlite.prepare(
      'SELECT rental_contract_id AS contractId, contract_no AS contractNo FROM laptops WHERE id = ?'
    ).get('rented-laptop-1');
    assert.equal(detachedLaptop.contractId, null);
    assert.equal(detachedLaptop.contractNo, '');

    const duplicate = await requestJson(app, '/api/laptop-rental-contracts', auth, 'POST', {
      contractNo: 'CONTRACT-001',
      monthlyRentalCost: 100,
      rentalStartDate: '2024-01-01',
      rentalEndDate: '2024-12-31',
      laptopIds: ['rented-laptop-1']
    });
    assert.equal(duplicate.response.status, 409);

    const invalidTerms = await requestJson(
      app,
      `/api/laptop-rental-contracts/${created.body.id}`,
      auth,
      'PUT',
      {
        monthlyRentalCost: 0,
        rentalStartDate: '2025-02-01',
        rentalEndDate: '2025-01-31',
        modelRates: [],
        laptopPriceOverrides: [],
        addLaptopIds: [],
        removeLaptopIds: []
      }
    );
    assert.equal(invalidTerms.response.status, 400);
  } finally {
    sqlite.close();
  }
});

test('portable migration imports existing rented laptops into contract records', () => {
  const sqlite = new Database(':memory:');
  sqlite.pragma('foreign_keys = ON');
  try {
    for (const migration of [
      'migrations/0001_runtime_smoke.sql',
      'migrations/0002_organization.sql',
      'migrations/0003_authentication.sql',
      'migrations/0004_initial_admin_bootstrap.sql',
      'migrations/0005_inventory_core.sql',
      'migrations/0006_ticket_core.sql',
    'migrations/0020_ticket_employee_info.sql',
      'migrations/0008_workspace_isolation.sql'
    ]) {
      sqlite.exec(readFileSync(migration, 'utf8'));
    }
    const now = new Date().toISOString();
    sqlite.prepare(`
      INSERT INTO laptops
        (id, serial_number, contract_no, model, ownership_type, purchase_date,
         monthly_rental_cost, rental_price_override, rental_end_date, created_at, updated_at)
      VALUES ('legacy-rented-laptop', 'LEGACY-RENTED-001', 'LEGACY-CONTRACT',
              'Latitude', 'RENTED', '2024-01-01', 90, 0, '2024-12-31', ?, ?)
    `).run(now, now);
    sqlite.exec(readFileSync('migrations/0009_laptop_rental_contracts.sql', 'utf8'));
    sqlite.exec(readFileSync('migrations/0010_backfill_laptop_rental_contracts.sql', 'utf8'));

    const contract = sqlite.prepare(`
      SELECT id, contract_no AS contractNo
      FROM laptop_rental_contracts
      WHERE contract_no = 'LEGACY-CONTRACT'
    `).get();
    const laptop = sqlite.prepare(`
      SELECT rental_contract_id AS contractId, contract_no AS contractNo
      FROM laptops WHERE id = 'legacy-rented-laptop'
    `).get();
    assert.ok(contract.id);
    assert.equal(laptop.contractId, contract.id);
    assert.equal(laptop.contractNo, 'LEGACY-CONTRACT');
  } finally {
    sqlite.close();
  }
});
