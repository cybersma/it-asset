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
    'migrations/0010_backfill_laptop_rental_contracts.sql',
    'migrations/0011_portable_resources.sql'
  ]) {
    sqlite.exec(readFileSync(migration, 'utf8'));
  }
  return sqlite;
}

function insertAccount(sqlite, username, role) {
  const password = 'Portable-test-password-1';
  const salt = '0123456789abcdef0123456789abcdef';
  const hash = `${salt}:${scryptSync(password, salt, 64).toString('hex')}`;
  const now = new Date().toISOString();
  sqlite.prepare(`
    INSERT INTO admin_accounts
      (id, username, role, status, password_hash, created_at, updated_at)
    VALUES (?, ?, ?, 'ACTIVE', ?, ?, ?)
  `).run(randomUUID(), username, role, hash, now, now);
  return password;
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

test('portable startup endpoints work for admins and keep credentials encrypted at rest', async () => {
  const sqlite = createPortableDatabase();
  const password = insertAccount(sqlite, 'resource-admin', 'admin');
  const key = 'portable-resource-test-encryption-key';
  const app = createPortableApp(() => new LocalSqliteDatabase(sqlite), {
    CREDENTIALS_ENCRYPTION_KEY: key
  });

  try {
    const auth = await login(app, 'resource-admin', password);
    for (const path of [
      '/api/laptop-rental-contracts',
      '/api/network-devices',
      '/api/licenses',
      '/api/vendors',
      '/api/credentials',
      '/api/archive',
      '/api/stats'
    ]) {
      const result = await requestJson(app, path, auth);
      assert.equal(result.response.status, 200, `${path} should load for admin`);
    }

    const created = await requestJson(app, '/api/credentials', auth, 'POST', {
      title: 'Router credentials',
      category: 'NETWORK',
      username: 'operator',
      password: 'dont-store-in-plaintext'
    });
    assert.equal(created.response.status, 201);
    assert.equal(created.body.password, 'dont-store-in-plaintext');
    const storedPassword = sqlite.prepare(
      'SELECT password FROM password_credentials WHERE id = ?'
    ).get(created.body.id).password;
    assert.notEqual(storedPassword, 'dont-store-in-plaintext');
    assert.match(storedPassword, /^v1:/);

    const loaded = await requestJson(app, `/api/credentials/${created.body.id}`, auth);
    assert.equal(loaded.response.status, 200);
    assert.equal(loaded.body.password, 'dont-store-in-plaintext');
  } finally {
    sqlite.close();
  }
});

test('portable credential creation fails clearly when encryption is not configured', async () => {
  const sqlite = createPortableDatabase();
  const password = insertAccount(sqlite, 'resource-no-key-admin', 'admin');
  const app = createPortableApp(() => new LocalSqliteDatabase(sqlite));

  try {
    const auth = await login(app, 'resource-no-key-admin', password);
    const result = await requestJson(app, '/api/credentials', auth, 'POST', {
      title: 'Router credentials',
      category: 'NETWORK',
      username: 'operator',
      password: 'dont-store-in-plaintext'
    });
    assert.equal(result.response.status, 503);
    assert.match(result.body.error, /CREDENTIALS_ENCRYPTION_KEY/);
  } finally {
    sqlite.close();
  }
});

test('portable network, license, vendor, and archive routes preserve their records', async () => {
  const sqlite = createPortableDatabase();
  const password = insertAccount(sqlite, 'resource-super-admin', 'super_admin');
  const app = createPortableApp(() => new LocalSqliteDatabase(sqlite));

  try {
    const auth = await login(app, 'resource-super-admin', password);
    const network = await requestJson(app, '/api/network-devices', auth, 'POST', {
      deviceCode: 'NW-001',
      deviceName: 'Core switch',
      deviceType: 'SWITCH',
      status: 'MAINTENANCE'
    });
    assert.equal(network.response.status, 201);

    const license = await requestJson(app, '/api/licenses', auth, 'POST', {
      softwareName: 'Desktop Suite'
    });
    assert.equal(license.response.status, 201);
    assert.equal(license.body.status, 'ACTIVE');

    const vendor = await requestJson(app, '/api/vendors', auth, 'POST', {
      vendorCode: 'VENDOR-001',
      name: 'Example Vendor',
      vendorType: 'SOFTWARE'
    });
    assert.equal(vendor.response.status, 201);

    const stats = await requestJson(app, '/api/stats', auth);
    assert.equal(stats.response.status, 200);
    assert.ok(stats.body.abnormalAssetAlerts.some(alert =>
      alert.id === network.body.id && alert.tab === 'network'
    ));

    const archived = await requestJson(
      app,
      `/api/archive/network_devices/${network.body.id}`,
      auth,
      'POST'
    );
    assert.equal(archived.response.status, 200);
    const archiveList = await requestJson(app, '/api/archive?sourceTable=network_devices', auth);
    assert.equal(archiveList.response.status, 200);
    assert.equal(archiveList.body[0].sourceRecordId, network.body.id);

    const restored = await requestJson(
      app,
      `/api/archive/${archived.body.archiveId}/restore`,
      auth,
      'POST'
    );
    assert.equal(restored.response.status, 200, JSON.stringify(restored.body));
    const loadedNetwork = await requestJson(app, `/api/network-devices/${network.body.id}`, auth);
    assert.equal(loadedNetwork.response.status, 200);
    assert.equal(loadedNetwork.body.deviceName, 'Core switch');
  } finally {
    sqlite.close();
  }
});
