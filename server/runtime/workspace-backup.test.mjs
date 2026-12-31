import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import Database from 'better-sqlite3';
import { createPortableApp } from './portable-app.ts';
import { AuthenticationService } from './authentication-service.ts';
import { LocalSqliteDatabase } from './sqlite-database.ts';
import {
  WORKSPACE_BACKUP_FORMAT,
  runScheduledWorkspaceBackups
} from './workspace-backup-repository.ts';

function createFullDatabase() {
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
    'migrations/0007_external_api_setting.sql',
    'migrations/0008_workspace_isolation.sql',
    'migrations/0009_laptop_rental_contracts.sql',
    'migrations/0011_portable_resources.sql',
    'migrations/0012_free_plan_indexes.sql',
    'migrations/0013_ticket_audit_pagination.sql',
    'migrations/0014_workspace_backups.sql',
    'migrations/0015_relax_user_nationality.sql',
    'migrations/0016_mailing_seatmap_chat_audit.sql',
    'migrations/0017_workspace_scoped_system_settings.sql',
    'migrations/0018_asset_history_and_assignments.sql',
    'migrations/0019_admin_account_permissions.sql'
  ]) {
    sqlite.transaction(() => {
      sqlite.exec(readFileSync(migration, 'utf8'));
    })();
  }
  return sqlite;
}

async function ssoHeaders(sqlite, email, workspaceId, workspaceRole = 'owner') {
  const auth = new AuthenticationService(new LocalSqliteDatabase(sqlite));
  const result = await auth.loginPortalUser({ email, name: email, workspaceId, workspaceRole });
  assert.equal('error' in result, false);
  return { authorization: `Bearer ${result.token}` };
}

async function requestJson(app, path, headers, method = 'GET', body, env = {}) {
  const response = await app.request(path, {
    method,
    headers: {
      ...headers,
      ...(body === undefined ? {} : { 'content-type': 'application/json' })
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  }, env);
  return { response, body: await response.json() };
}

test('workspace JSON backup and restore preserve tenant data, enforce retention cap, verify checksum, and isolate workspaces', async () => {
  const sqlite = createFullDatabase();
  const app = createPortableApp(() => new LocalSqliteDatabase(sqlite));
  const env = { CREDENTIALS_ENCRYPTION_KEY: 'backup-test-encryption-key-secret' };
  try {
    const ws1Owner = await ssoHeaders(sqlite, 'owner1@cybersma.site', 'ws-backup-1', 'owner');
    const ws1Admin = await ssoHeaders(sqlite, 'admin1@cybersma.site', 'ws-backup-1', 'admin');
    const ws1Operator = await ssoHeaders(sqlite, 'operator1@cybersma.site', 'ws-backup-1', 'operator');
    const ws2Owner = await ssoHeaders(sqlite, 'owner2@cybersma.site', 'ws-backup-2', 'owner');

    // Only super_admin (workspace owner/admin) can access backups; operator maps to IT Asset admin (403)
    assert.equal((await requestJson(app, '/api/backups/files', ws1Operator)).response.status, 403);
    assert.equal((await requestJson(app, '/api/backups/now', ws1Operator, 'POST')).response.status, 403);
    assert.equal((await requestJson(app, '/api/backups/files', ws1Admin)).response.status, 200);

    // Seed workspace 1 data (company, site, department, user, laptop, credential, ticket)
    const company1 = await requestJson(app, '/api/companies', ws1Owner, 'POST', {
      code: 'BK1',
      name: 'Backup Corp 1',
      shortName: 'BK1'
    }, env);
    assert.equal(company1.response.status, 201);
    const site1 = await requestJson(app, '/api/sites', ws1Owner, 'POST', {
      companyId: company1.body.id,
      code: 'S1',
      name: 'Site 1'
    }, env);
    assert.equal(site1.response.status, 201);
    const dept1 = await requestJson(app, '/api/departments', ws1Owner, 'POST', {
      companyId: company1.body.id,
      siteId: site1.body.id,
      code: 'IT1',
      name: 'IT Dept'
    }, env);
    assert.equal(dept1.response.status, 201);
    const user1 = await requestJson(app, '/api/users', ws1Owner, 'POST', {
      employeeId: 'BK-EMP-1',
      fullName: 'Nguyen Backup',
      companyId: company1.body.id,
      siteId: site1.body.id,
      department: dept1.body.name
    }, env);
    assert.equal(user1.response.status, 201);
    const laptop1 = await requestJson(app, '/api/laptops', ws1Owner, 'POST', {
      serialNumber: 'BK-LAP-001',
      companyId: company1.body.id,
      status: 'IN_USE',
      assignedUserId: user1.body.id
    }, env);
    assert.equal(laptop1.response.status, 201);
    const cred1 = await requestJson(app, '/api/credentials', ws1Owner, 'POST', {
      title: 'Router Core',
      category: 'NETWORK',
      username: 'root',
      password: 'SuperSecretVaultPassword!',
      companyId: company1.body.id
    }, env);
    assert.equal(cred1.response.status, 201);

    // Seed workspace 2 data (must NEVER be touched by workspace 1 backup/restore!)
    const ws2Laptop = await requestJson(app, '/api/laptops', ws2Owner, 'POST', {
      serialNumber: 'WS2-UNTOUCHED-001',
      status: 'IN_STOCK'
    }, env);
    assert.equal(ws2Laptop.response.status, 201);

    // Create 4 backups -> retention cap keeps only the 3 newest snapshots
    let lastBackupName = '';
    for (let i = 0; i < 4; i += 1) {
      const created = await requestJson(app, '/api/backups/now', ws1Owner, 'POST', undefined, env);
      assert.equal(created.response.status, 201);
      lastBackupName = created.body.name;
    }

    const files = await requestJson(app, '/api/backups/files', ws1Owner, 'GET', undefined, env);
    assert.equal(files.response.status, 200);
    assert.equal(files.body.length, 3);

    // Workspace 2 cannot download or restore workspace 1's backup
    const crossDownload = await app.request(`/api/backups/files/${encodeURIComponent(lastBackupName)}`, {
      headers: ws2Owner
    }, env);
    assert.equal(crossDownload.status, 404);

    // Download workspace 1 backup JSON and verify Vault password is NOT plaintext
    const download = await app.request(`/api/backups/files/${encodeURIComponent(lastBackupName)}`, {
      headers: ws1Owner
    }, env);
    assert.equal(download.status, 200);
    const rawBackup = await download.text();
    assert.equal(rawBackup.includes('SuperSecretVaultPassword!'), false);
    const parsed = JSON.parse(rawBackup);
    assert.equal(parsed.format, WORKSPACE_BACKUP_FORMAT);
    assert.equal(parsed.tables.laptops.length, 1);

    // Mutate workspace 1: delete laptop and add a different one
    assert.equal((await requestJson(app, `/api/laptops/${laptop1.body.id}`, ws1Owner, 'DELETE', undefined, env)).response.status, 200);
    assert.equal((await requestJson(app, '/api/laptops', ws1Owner, 'POST', {
      serialNumber: 'TEMP-LAP-999',
      companyId: company1.body.id,
      status: 'IN_STOCK'
    }, env)).response.status, 201);

    // Tampered checksum upload must be rejected (HTTP 400)
    const tampered = JSON.stringify({ ...parsed, tables: { ...parsed.tables, laptops: [] } });
    const tamperedRes = await app.request('/api/backups/restore-upload?filename=tampered.json', {
      method: 'POST',
      headers: { ...ws1Owner, 'content-type': 'application/octet-stream' },
      body: tampered
    }, env);
    assert.equal(tamperedRes.status, 400);

    // Restore valid snapshot via stored backup name
    const restored = await requestJson(app, `/api/backups/restore/${encodeURIComponent(lastBackupName)}`, ws1Owner, 'POST', undefined, env);
    assert.equal(restored.response.status, 200);
    assert.equal(restored.body.success, true);

    // Verify workspace 1 data is restored to exact snapshot state
    const ws1LaptopsAfter = await requestJson(app, '/api/laptops', ws1Owner, 'GET', undefined, env);
    assert.deepEqual(ws1LaptopsAfter.body.map(item => item.serialNumber), ['BK-LAP-001']);

    // Verify encrypted Vault credential is still decryptable after restore
    const credAfter = await requestJson(app, `/api/credentials/${cred1.body.id}`, ws1Owner, 'GET', undefined, env);
    assert.equal(credAfter.response.status, 200);
    assert.equal(credAfter.body.password, 'SuperSecretVaultPassword!');

    // Verify workspace 2 was completely untouched
    const ws2LaptopsAfter = await requestJson(app, '/api/laptops', ws2Owner, 'GET', undefined, env);
    assert.deepEqual(ws2LaptopsAfter.body.map(item => item.serialNumber), ['WS2-UNTOUCHED-001']);

    // Verify upload restore also works cleanly
    const uploadRestore = await app.request('/api/backups/restore-upload?filename=downloaded.json', {
      method: 'POST',
      headers: { ...ws1Owner, 'content-type': 'application/octet-stream' },
      body: rawBackup
    }, env);
    assert.equal(uploadRestore.status, 200);

    // Audit log recorded backups + restores
    const audit = await requestJson(app, '/api/backups/audit', ws1Owner, 'GET', undefined, env);
    assert.equal(audit.response.status, 200);
    assert.ok(audit.body.some(entry => entry.status === 'RESTORED'));
    assert.ok(audit.body.some(entry => entry.status === 'SUCCESS'));
  } finally {
    sqlite.close();
  }
});

test('runScheduledWorkspaceBackups skips empty workspaces, enforces batch cap, and skips recent backups', async () => {
  const sqlite = createFullDatabase();
  const db = new LocalSqliteDatabase(sqlite);
  try {
    const now = new Date().toISOString();
    // 4 active workspaces with companies (ws-empty has none)
    for (const wsId of ['ws-a', 'ws-b', 'ws-c', 'ws-d']) {
      sqlite.prepare(
        `INSERT INTO companies (id, workspace_id, code, name, short_name, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 'ACTIVE', ?, ?)`
      ).run(`comp-${wsId}`, wsId, wsId.toUpperCase(), `Company ${wsId}`, wsId, now, now);
    }
    sqlite.prepare(
      `INSERT INTO admin_accounts (id, workspace_id, username, role, status, password_hash, created_at, updated_at)
       VALUES ('adm-empty', 'ws-empty', 'empty@test', 'super_admin', 'ACTIVE', 'x', ?, ?)`
    ).run(now, now);

    // First batch backs up at most 3 workspaces (ws-a, ws-b, ws-c)
    const run1 = await runScheduledWorkspaceBackups(db, {}, { maxWorkspaces: 3 });
    assert.equal(run1.attempted, 3);
    assert.deepEqual(run1.succeeded, ['ws-a', 'ws-b', 'ws-c']);
    assert.deepEqual(run1.failed, []);

    // Second batch within 23h skips ws-a/ws-b/ws-c and picks only ws-d (not ws-empty)
    const run2 = await runScheduledWorkspaceBackups(db, {}, { maxWorkspaces: 3 });
    assert.equal(run2.attempted, 1);
    assert.deepEqual(run2.succeeded, ['ws-d']);
    assert.deepEqual(run2.failed, []);

    // Third batch within 23h does zero work
    const run3 = await runScheduledWorkspaceBackups(db, {}, { maxWorkspaces: 3 });
    assert.equal(run3.attempted, 0);
    assert.deepEqual(run3.succeeded, []);
  } finally {
    sqlite.close();
  }
});

test('portal snapshot, destroy, restore, and scoped lifecycle isolate workspaces cleanly', async () => {
  const sqlite = createFullDatabase();
  const db = new LocalSqliteDatabase(sqlite);
  try {
    const now = new Date().toISOString();
    const serviceToken = 'portal-test-token-123';
    const env = {
      AUTH_MODE: 'sso',
      PORTAL_SERVICE_TOKEN: serviceToken,
      PLATFORM_SSO_SERVICE_TOKEN: serviceToken
    };
    const app = createPortableApp(() => db, env);
    const portalHeaders = {
      'Content-Type': 'application/json',
      'X-Portal-Service-Token': serviceToken
    };

    for (const wsId of ['ws-alpha', 'ws-beta']) {
      sqlite.prepare(
        `INSERT INTO companies (id, workspace_id, code, name, short_name, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 'ACTIVE', ?, ?)`
      ).run(`comp-${wsId}`, wsId, wsId.toUpperCase(), `Company ${wsId}`, wsId, now, now);
      sqlite.prepare(
        `INSERT INTO admin_accounts (id, workspace_id, username, role, status, password_hash, created_at, updated_at)
         VALUES (?, ?, ?, 'super_admin', 'ACTIVE', 'x', ?, ?)`
      ).run(`adm-${wsId}`, wsId, `${wsId}@test`, now, now);
    }

    // Create bearer sessions for alpha and beta to test scoped lifecycle pause.
    const alphaToken = 'a'.repeat(96);
    const betaToken = 'b'.repeat(96);
    const expires = new Date(Date.now() + 3600_000).toISOString();
    sqlite.prepare(
      'INSERT INTO auth_sessions (id, token, account_id, created_at, expires_at) VALUES (?, ?, ?, ?, ?)'
    ).run('sess-alpha', alphaToken, 'adm-ws-alpha', now, expires);
    sqlite.prepare(
      'INSERT INTO auth_sessions (id, token, account_id, created_at, expires_at) VALUES (?, ?, ?, ?, ?)'
    ).run('sess-beta', betaToken, 'adm-ws-beta', now, expires);

    // 1. Pausing ws-alpha blocks ws-alpha only, not ws-beta.
    const pauseRes = await app.request('/api/integrations/portal/lifecycle', {
      method: 'POST',
      headers: portalHeaders,
      body: JSON.stringify({ action: 'pause', workspaceId: 'ws-alpha' })
    }, env);
    assert.equal(pauseRes.status, 200);
    const alphaCheck = await app.request('/api/companies', {
      headers: { Authorization: `Bearer ${alphaToken}` }
    }, env);
    assert.equal(alphaCheck.status, 503);
    const betaCheck = await app.request('/api/companies', {
      headers: { Authorization: `Bearer ${betaToken}` }
    }, env);
    assert.equal(betaCheck.status, 200);

    // 2. Snapshot ws-alpha exports its data cleanly.
    const snapRes = await app.request('/api/integrations/portal/snapshot', {
      method: 'POST',
      headers: portalHeaders,
      body: JSON.stringify({ workspaceId: 'ws-alpha' })
    }, env);
    assert.equal(snapRes.status, 200);
    const snapBody = await snapRes.json();
    assert.equal(snapBody.hasData, true);
    assert.equal(snapBody.counts.companies, 1);

    // 3. Reject destroy for 'legacy'.
    const legacyDestroy = await app.request('/api/integrations/portal/destroy', {
      method: 'POST',
      headers: portalHeaders,
      body: JSON.stringify({ workspaceId: 'legacy' })
    }, env);
    assert.equal(legacyDestroy.status, 400);

    // 4. Destroy ws-alpha wipes ws-alpha and keeps ws-beta intact.
    const destroyRes = await app.request('/api/integrations/portal/destroy', {
      method: 'POST',
      headers: portalHeaders,
      body: JSON.stringify({ workspaceId: 'ws-alpha' })
    }, env);
    assert.equal(destroyRes.status, 200);
    const destroyBody = await destroyRes.json();
    assert.equal(destroyBody.deleted, true);
    assert.equal(
      sqlite.prepare('SELECT COUNT(*) AS count FROM companies WHERE workspace_id = ?').get('ws-alpha').count,
      0
    );
    assert.equal(
      sqlite.prepare('SELECT COUNT(*) AS count FROM admin_accounts WHERE workspace_id = ?').get('ws-alpha').count,
      0
    );
    assert.equal(
      sqlite.prepare('SELECT COUNT(*) AS count FROM companies WHERE workspace_id = ?').get('ws-beta').count,
      1
    );

    // 5. Restore ws-alpha brings back its company data cleanly.
    const restoreRes = await app.request('/api/integrations/portal/restore', {
      method: 'POST',
      headers: portalHeaders,
      body: JSON.stringify({ workspaceId: 'ws-alpha', snapshot: snapBody.snapshot })
    }, env);
    assert.equal(restoreRes.status, 200);
    assert.equal(
      sqlite.prepare('SELECT COUNT(*) AS count FROM companies WHERE workspace_id = ?').get('ws-alpha').count,
      1
    );

    // 6. BYOC_WORKSPACE_ID strictly rejects mismatched workspace on snapshot/restore and allows matching.
    const byocEnv = { ...env, BYOC_WORKSPACE_ID: 'ws-alpha' };
    const mismatchSnap = await app.request('/api/integrations/portal/snapshot', {
      method: 'POST',
      headers: portalHeaders,
      body: JSON.stringify({ workspaceId: 'ws-beta' })
    }, byocEnv);
    assert.equal(mismatchSnap.status, 403);
    const mismatchRestore = await app.request('/api/integrations/portal/restore', {
      method: 'POST',
      headers: portalHeaders,
      body: JSON.stringify({ workspaceId: 'ws-beta', snapshot: snapBody.snapshot })
    }, byocEnv);
    assert.equal(mismatchRestore.status, 403);
    const matchSnap = await app.request('/api/integrations/portal/snapshot', {
      method: 'POST',
      headers: portalHeaders,
      body: JSON.stringify({ workspaceId: 'ws-alpha' })
    }, byocEnv);
    assert.equal(matchSnap.status, 200);
  } finally {
    sqlite.close();
  }
});
