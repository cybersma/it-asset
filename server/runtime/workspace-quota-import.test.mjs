import assert from 'node:assert/strict';
import { randomUUID, scryptSync } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import Database from 'better-sqlite3';
import { createPortableApp } from './portable-app.ts';
import { AuthenticationService } from './authentication-service.ts';
import { LocalSqliteDatabase } from './sqlite-database.ts';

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
    'migrations/0019_admin_account_permissions.sql'
  ]) {
    sqlite.exec(readFileSync(migration, 'utf8'));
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

test('portable workspace quotas enforce Free Plan caps per workspace and report usage', async () => {
  const sqlite = createFullDatabase();
  const app = createPortableApp(() => new LocalSqliteDatabase(sqlite));
  const tightQuotaEnv = {
    QUOTA_MAX_ASSETS: '2',
    QUOTA_MAX_USERS: '1',
    QUOTA_MAX_LICENSES: '1',
    QUOTA_MAX_TICKETS: '1',
    QUOTA_MAX_IMPORT_ROWS: '2'
  };
  try {
    const ws1 = await ssoHeaders(sqlite, 'owner1@cybersma.site', 'ws-1', 'owner');
    const ws2 = await ssoHeaders(sqlite, 'owner2@cybersma.site', 'ws-2', 'owner');

    const company = await requestJson(app, '/api/companies', ws1, 'POST', {
      code: 'ACME',
      name: 'Acme Corp',
      shortName: 'ACME'
    }, tightQuotaEnv);
    assert.equal(company.response.status, 201);
    const site = await requestJson(app, '/api/sites', ws1, 'POST', {
      companyId: company.body.id,
      code: 'HCM',
      name: 'Ho Chi Minh'
    }, tightQuotaEnv);
    assert.equal(site.response.status, 201);
    const dept = await requestJson(app, '/api/departments', ws1, 'POST', {
      companyId: company.body.id,
      siteId: site.body.id,
      code: 'IT',
      name: 'IT Operations'
    }, tightQuotaEnv);
    assert.equal(dept.response.status, 201);

    // Assets quota (max 2)
    assert.equal((await requestJson(app, '/api/laptops', ws1, 'POST', {
      serialNumber: 'Q-LAP-1',
      companyId: company.body.id
    }, tightQuotaEnv)).response.status, 201);
    assert.equal((await requestJson(app, '/api/pcs', ws1, 'POST', {
      pcNumber: 'Q-PC-1',
      companyId: company.body.id
    }, tightQuotaEnv)).response.status, 201);

    const blockedAsset = await requestJson(app, '/api/laptops', ws1, 'POST', {
      serialNumber: 'Q-LAP-OVER',
      companyId: company.body.id
    }, tightQuotaEnv);
    assert.equal(blockedAsset.response.status, 403);
    assert.equal(blockedAsset.body.errorCode, 'WORKSPACE_QUOTA_EXCEEDED');
    assert.equal(blockedAsset.body.quota.resource, 'assets');

    // Separate workspace ws-2 still has its own independent quota
    assert.equal((await requestJson(app, '/api/laptops', ws2, 'POST', {
      serialNumber: 'WS2-LAP-1'
    }, tightQuotaEnv)).response.status, 201);

    // Users quota (max 1)
    assert.equal((await requestJson(app, '/api/users', ws1, 'POST', {
      employeeId: 'EMP001',
      fullName: 'Nguyen Van A',
      companyId: company.body.id,
      siteId: site.body.id,
      department: dept.body.name
    }, tightQuotaEnv)).response.status, 201);
    const blockedUser = await requestJson(app, '/api/users', ws1, 'POST', {
      employeeId: 'EMP002',
      fullName: 'Nguyen Van B',
      companyId: company.body.id,
      siteId: site.body.id,
      department: dept.body.name
    }, tightQuotaEnv);
    assert.equal(blockedUser.response.status, 403);
    assert.equal(blockedUser.body.quota.resource, 'users');

    // Tickets quota (max 1)
    assert.equal((await requestJson(app, '/api/tickets', ws1, 'POST', {
      title: 'First ticket'
    }, tightQuotaEnv)).response.status, 201);
    assert.equal((await requestJson(app, '/api/tickets', ws1, 'POST', {
      title: 'Second ticket'
    }, tightQuotaEnv)).response.status, 403);

    const quota = await requestJson(app, '/api/workspace/quota', ws1, 'GET', undefined, tightQuotaEnv);
    assert.equal(quota.response.status, 200);
    assert.deepEqual(quota.body.usage, { assets: 2, users: 1, licenses: 0, tickets: 1 });
    assert.deepEqual(quota.body.limits, {
      maxAssets: 2,
      maxUsers: 1,
      maxLicenses: 1,
      maxTickets: 1,
      maxImportRows: 2
    });
  } finally {
    sqlite.close();
  }
});

test('portable POST /api/import imports users and laptops with company/department resolution, row cap, and permissions', async () => {
  const sqlite = createFullDatabase();
  const app = createPortableApp(() => new LocalSqliteDatabase(sqlite));
  const env = { QUOTA_MAX_IMPORT_ROWS: '2', QUOTA_MAX_ASSETS: '2', QUOTA_MAX_USERS: '10' };
  try {
    const admin = await ssoHeaders(sqlite, 'import-admin@cybersma.site', 'ws-import', 'owner');
    const reader = await ssoHeaders(sqlite, 'import-reader@cybersma.site', 'ws-import', 'viewer');

    // Non-admin user cannot import
    const denied = await requestJson(app, '/api/import', reader, 'POST', {
      table: 'laptops',
      data: [{ serialNumber: 'DENIED-1' }]
    }, env);
    assert.equal(denied.response.status, 403);

    // Row cap > maxImportRows rejected with 400
    const tooMany = await requestJson(app, '/api/import', admin, 'POST', {
      table: 'laptops',
      data: [{ serialNumber: 'A' }, { serialNumber: 'B' }, { serialNumber: 'C' }]
    }, env);
    assert.equal(tooMany.response.status, 400);
    assert.equal(tooMany.body.errorCode, 'IMPORT_ROW_LIMIT_EXCEEDED');

    // Create organization hierarchy
    const company = await requestJson(app, '/api/companies', admin, 'POST', {
      code: 'CYB',
      name: 'CyberSMA',
      shortName: 'CYB'
    }, env);
    const site = await requestJson(app, '/api/sites', admin, 'POST', {
      companyId: company.body.id,
      code: 'HN',
      name: 'Hanoi'
    }, env);
    await requestJson(app, '/api/departments', admin, 'POST', {
      companyId: company.body.id,
      siteId: site.body.id,
      code: 'ENG',
      name: 'Engineering'
    }, env);

    // Import users by company code and department name
    const userImport = await requestJson(app, '/api/import', admin, 'POST', {
      table: 'users',
      data: [
        { employeeId: 'CYB001', fullName: 'Tran Van C', email: 'c@cybersma.site', phone: 988776655, companyId: 'CYB', department: 'Engineering', status: 'ACTIVE' }
      ]
    }, env);
    assert.equal(userImport.response.status, 200);
    assert.equal(userImport.body.success, true);
    assert.equal(userImport.body.count, 1);

    // Import laptops assigned to CYB001 + one in stock
    const laptopImport = await requestJson(app, '/api/import', admin, 'POST', {
      table: 'laptops',
      data: [
        { serialNumber: 'IMP-LAP-1', companyId: 'CYB', model: 'ThinkPad X1', status: 'IN_USE', assignedEmployeeId: 'CYB001' },
        { serialNumber: 'IMP-LAP-2', companyId: 'CYB', model: 'MacBook Pro', status: 'IN_STOCK' }
      ]
    }, env);
    assert.equal(laptopImport.response.status, 200);
    assert.equal(laptopImport.body.success, true);
    assert.equal(laptopImport.body.count, 2);

    const users = await requestJson(app, '/api/users', admin, 'GET', undefined, env);
    assert.equal(users.body.length, 1);
    assert.equal(users.body[0].phone, '988776655');
    const laptops = await requestJson(app, '/api/laptops', admin, 'GET', undefined, env);
    assert.equal(laptops.body.length, 2);
    const assigned = laptops.body.find(item => item.serialNumber === 'IMP-LAP-1');
    assert.equal(assigned.companyId, company.body.id);
    assert.equal(assigned.assignedUserId, users.body[0].id);

    // Importing beyond asset quota reports error cleanly without exceeding cap
    const overQuota = await requestJson(app, '/api/import', admin, 'POST', {
      table: 'laptops',
      data: [{ serialNumber: 'IMP-LAP-3', companyId: 'CYB', status: 'IN_STOCK' }]
    }, env);
    assert.equal(overQuota.response.status, 200);
    assert.equal(overQuota.body.success, false);
    assert.equal(overQuota.body.count, 0);
    assert.equal(overQuota.body.errors.length, 1);
  } finally {
    sqlite.close();
  }
});
