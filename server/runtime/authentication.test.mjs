import assert from 'node:assert/strict';
import { randomUUID, scryptSync } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import Database from 'better-sqlite3';
import { createPortableApp } from './portable-app.ts';
import { AuthenticationService } from './authentication-service.ts';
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

function createLegacyPasswordHash(password) {
  const salt = '0123456789abcdef0123456789abcdef';
  return `${salt}:${scryptSync(password, salt, 64).toString('hex')}`;
}

function insertAccount(sqlite, { username, role, password, mustChangePassword = false }) {
  const now = new Date().toISOString();
  sqlite.prepare(`
    INSERT INTO admin_accounts
      (id, username, role, status, password_hash, must_change_password, created_at, updated_at)
    VALUES (?, ?, ?, 'ACTIVE', ?, ?, ?, ?)
  `).run(
    randomUUID(),
    username,
    role,
    createLegacyPasswordHash(password),
    mustChangePassword ? 1 : 0,
    now,
    now
  );
}

test('portable authentication accepts existing scrypt hashes and protects organization routes', async () => {
  const sqlite = createPortableDatabase();
  insertAccount(sqlite, {
    username: 'operator',
    role: 'user',
    password: 'Legacy-password-1'
  });
  const app = createPortableApp(() => new LocalSqliteDatabase(sqlite));

  try {
    const unauthenticated = await app.request('/api/companies');
    assert.equal(unauthenticated.status, 401);

    const login = await app.request('/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username: 'OPERATOR', password: 'Legacy-password-1' })
    });
    assert.equal(login.status, 200);
    const session = await login.json();
    assert.equal(session.account.username, 'operator');
    assert.equal(session.account.role, 'user');
    assert.equal(session.account.passwordHash, undefined);
    assert.match(session.token, /^[0-9a-f]{96}$/);

    const headers = { authorization: `Bearer ${session.token}` };
    const currentAccount = await app.request('/api/auth/me', { headers });
    assert.equal(currentAccount.status, 200);
    assert.equal((await currentAccount.json()).username, 'operator');

    const companies = await app.request('/api/companies', { headers });
    assert.equal(companies.status, 200);
    assert.deepEqual(await companies.json(), []);

    const forbiddenWrite = await app.request('/api/companies', {
      method: 'POST',
      headers: { ...headers, 'content-type': 'application/json' },
      body: JSON.stringify({ code: 'ACME', name: 'Acme', shortName: 'Acme' })
    });
    assert.equal(forbiddenWrite.status, 403);

    const changedPassword = await app.request('/api/auth/change-password', {
      method: 'POST',
      headers: { ...headers, 'content-type': 'application/json' },
      body: JSON.stringify({
        currentPassword: 'Legacy-password-1',
        newPassword: 'Portable-password-2'
      })
    });
    assert.equal(changedPassword.status, 200);

    const logout = await app.request('/api/auth/logout', { method: 'POST', headers });
    assert.equal(logout.status, 200);
    const expiredSession = await app.request('/api/auth/me', { headers });
    assert.equal(expiredSession.status, 401);

    const newLogin = await app.request('/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username: 'operator', password: 'Portable-password-2' })
    });
    assert.equal(newLogin.status, 200);
  } finally {
    sqlite.close();
  }
});

test('portable super admins can manage organizations while admins cannot', async () => {
  const sqlite = createPortableDatabase();
  insertAccount(sqlite, {
    username: 'admin',
    role: 'admin',
    password: 'Admin-password-1'
  });
  insertAccount(sqlite, {
    username: 'superadmin',
    role: 'super_admin',
    password: 'Initial-password-1',
    mustChangePassword: true
  });
  const app = createPortableApp(() => new LocalSqliteDatabase(sqlite));

  try {
    const adminLogin = await app.request('/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username: 'admin', password: 'Admin-password-1' })
    });
    const adminSession = await adminLogin.json();
    const adminWrite = await app.request('/api/companies', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${adminSession.token}`,
        'content-type': 'application/json'
      },
      body: JSON.stringify({ code: 'ACME', name: 'Acme', shortName: 'Acme' })
    });
    assert.equal(adminWrite.status, 403);

    const superAdminLogin = await app.request('/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username: 'superadmin', password: 'Initial-password-1' })
    });
    const superAdminSession = await superAdminLogin.json();
    assert.equal(superAdminSession.account.mustChangePassword, true);

    const superAdminHeaders = {
      authorization: `Bearer ${superAdminSession.token}`,
      'content-type': 'application/json'
    };
    const accountsResponse = await app.request('/api/admin-accounts', {
      headers: superAdminHeaders
    });
    assert.equal(accountsResponse.status, 200);
    assert.equal((await accountsResponse.json()).length, 2);

    const createdAccountResponse = await app.request('/api/admin-accounts', {
      method: 'POST',
      headers: superAdminHeaders,
      body: JSON.stringify({
        username: 'new-operator',
        fullName: 'New Operator',
        role: 'admin',
        password: 'New-operator-password'
      })
    });
    assert.equal(createdAccountResponse.status, 201);
    const createdAccount = await createdAccountResponse.json();
    assert.equal(createdAccount.username, 'new-operator');
    assert.equal(createdAccount.passwordHash, undefined);
    const duplicateAccountResponse = await app.request('/api/admin-accounts', {
      method: 'POST',
      headers: superAdminHeaders,
      body: JSON.stringify({ username: 'new-operator' })
    });
    assert.equal(duplicateAccountResponse.status, 409);

    const updatedAccountResponse = await app.request(`/api/admin-accounts/${createdAccount.id}`, {
      method: 'PUT',
      headers: superAdminHeaders,
      body: JSON.stringify({ fullName: 'Updated Operator' })
    });
    assert.equal(updatedAccountResponse.status, 200);
    assert.equal((await updatedAccountResponse.json()).fullName, 'Updated Operator');

    const resetPasswordResponse = await app.request(
      `/api/admin-accounts/${createdAccount.id}/reset-password`,
      {
        method: 'POST',
        headers: superAdminHeaders,
        body: JSON.stringify({ newPassword: 'Reset-operator-password' })
      }
    );
    assert.equal(resetPasswordResponse.status, 200);
    assert.deepEqual(await resetPasswordResponse.json(), { success: true });

    const deleteAccountResponse = await app.request(`/api/admin-accounts/${createdAccount.id}`, {
      method: 'DELETE',
      headers: superAdminHeaders
    });
    assert.equal(deleteAccountResponse.status, 200);

    const settingsResponse = await app.request('/api/settings', {
      headers: superAdminHeaders
    });
    assert.equal(settingsResponse.status, 200);
    assert.equal((await settingsResponse.json()).length, 2);

    const updatedSettingsResponse = await app.request('/api/settings', {
      method: 'PUT',
      headers: superAdminHeaders,
      body: JSON.stringify({
        settings: [{ settingKey: 'session_timeout_minutes', settingValue: '45' }]
      })
    });
    assert.equal(updatedSettingsResponse.status, 200);
    const updatedSettings = await updatedSettingsResponse.json();
    assert.equal(updatedSettings.find(setting => setting.settingKey === 'session_timeout_minutes').settingValue, '45');

    const invalidBackupSetting = await app.request('/api/settings', {
      method: 'PUT',
      headers: superAdminHeaders,
      body: JSON.stringify({
        settings: [{ settingKey: 'backup_frequency', settingValue: 'monthly' }]
      })
    });
    assert.equal(invalidBackupSetting.status, 400);

    const externalApiStatus = await app.request('/api/external-api/status', {
      headers: superAdminHeaders
    });
    assert.equal(externalApiStatus.status, 200);
    assert.deepEqual(await externalApiStatus.json(), { enabled: false, keyConfigured: false });
    const enableExternalApi = await app.request('/api/external-api/enabled', {
      method: 'PUT',
      headers: superAdminHeaders,
      body: JSON.stringify({ enabled: true })
    });
    assert.equal(enableExternalApi.status, 400);

    const forbiddenAccountList = await app.request('/api/admin-accounts', {
      headers: { authorization: `Bearer ${adminSession.token}` }
    });
    assert.equal(forbiddenAccountList.status, 403);
    const forbiddenSettings = await app.request('/api/settings', {
      headers: { authorization: `Bearer ${adminSession.token}` }
    });
    assert.equal(forbiddenSettings.status, 403);

    const companyResponse = await app.request('/api/companies', {
      method: 'POST',
      headers: superAdminHeaders,
      body: JSON.stringify({ code: 'ACME', name: 'Acme', shortName: 'Acme' })
    });
    assert.equal(companyResponse.status, 201);
    const company = await companyResponse.json();
    const duplicateCompany = await app.request('/api/companies', {
      method: 'POST',
      headers: superAdminHeaders,
      body: JSON.stringify({ code: 'ACME', name: 'Another Acme', shortName: 'Acme 2' })
    });
    assert.equal(duplicateCompany.status, 409);

    const siteResponse = await app.request('/api/sites', {
      method: 'POST',
      headers: superAdminHeaders,
      body: JSON.stringify({ companyId: company.id, code: 'HQ', name: 'Head Office' })
    });
    assert.equal(siteResponse.status, 201);
    const site = await siteResponse.json();

    const departmentResponse = await app.request('/api/departments', {
      method: 'POST',
      headers: superAdminHeaders,
      body: JSON.stringify({
        companyId: company.id,
        siteId: site.id,
        code: 'IT',
        name: 'Information Technology'
      })
    });
    assert.equal(departmentResponse.status, 201);
    const department = await departmentResponse.json();
    assert.equal(department.siteId, site.id);

    const companyInUse = await app.request(`/api/companies/${company.id}`, {
      method: 'DELETE',
      headers: { authorization: `Bearer ${superAdminSession.token}` }
    });
    assert.equal(companyInUse.status, 409);
    assert.equal((await companyInUse.json()).errorCode, 'COMPANY_IN_USE');

    const siteDelete = await app.request(`/api/sites/${site.id}`, {
      method: 'DELETE',
      headers: { authorization: `Bearer ${superAdminSession.token}` }
    });
    assert.equal(siteDelete.status, 200);

    const departmentDelete = await app.request(`/api/departments/${department.id}`, {
      method: 'DELETE',
      headers: { authorization: `Bearer ${superAdminSession.token}` }
    });
    assert.equal(departmentDelete.status, 200);

    const companyDelete = await app.request(`/api/companies/${company.id}`, {
      method: 'DELETE',
      headers: { authorization: `Bearer ${superAdminSession.token}` }
    });
    assert.equal(companyDelete.status, 200);

    const changedPassword = await app.request('/api/auth/change-password', {
      method: 'POST',
      headers: superAdminHeaders,
      body: JSON.stringify({
        currentPassword: '',
        newPassword: 'New-initial-password-2'
      })
    });
    assert.equal(changedPassword.status, 200);
  } finally {
    sqlite.close();
  }
});

test('portable runtime bootstraps exactly one forced-password-change super admin', async () => {
  const sqlite = createPortableDatabase();
  const database = new LocalSqliteDatabase(sqlite);
  const appWithoutSecret = createPortableApp(() => database);

  try {
    const unavailableLogin = await appWithoutSecret.request('/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username: 'superadmin', password: 'Temporary-password-1' })
    });
    assert.equal(unavailableLogin.status, 401);
    assert.equal(sqlite.prepare('SELECT COUNT(*) AS count FROM admin_accounts').get().count, 0);

    const appWithSecret = createPortableApp(() => database, {
      PORTABLE_INITIAL_ADMIN_USERNAME: 'superadmin',
      PORTABLE_INITIAL_ADMIN_PASSWORD: 'Temporary-password-1'
    });
    const firstLogin = await appWithSecret.request('/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username: 'superadmin', password: 'Temporary-password-1' })
    });
    assert.equal(firstLogin.status, 200);
    const session = await firstLogin.json();
    assert.equal(session.account.role, 'super_admin');
    assert.equal(session.account.mustChangePassword, true);
    assert.equal(
      sqlite.prepare("SELECT value FROM app_meta WHERE key = 'initial_admin_bootstrap'").get().value,
      'complete'
    );

    sqlite.prepare('DELETE FROM admin_accounts').run();
    const afterAccountDeletion = await appWithSecret.request('/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username: 'superadmin', password: 'Temporary-password-1' })
    });
    assert.equal(afterAccountDeletion.status, 401);
    assert.equal(sqlite.prepare('SELECT COUNT(*) AS count FROM admin_accounts').get().count, 0);
  } finally {
    sqlite.close();
  }
});

test('portable portal SSO provisions new workspace members, syncs role downgrades, and isolates workspaces', async () => {
  const sqlite = createPortableDatabase();
  const database = new LocalSqliteDatabase(sqlite);
  const auth = new AuthenticationService(database);
  try {
    const ownerLogin = await auth.loginPortalUser({
      email: 'member@cybersma.site',
      name: 'Workspace Owner',
      workspaceId: 'ws-alpha',
      workspaceRole: 'owner'
    });
    assert.equal('error' in ownerLogin, false);
    assert.equal(ownerLogin.account.role, 'super_admin');
    assert.equal(ownerLogin.account.workspaceId, 'ws-alpha');

    // Downgrading owner -> viewer on Portal updates role in IT Asset
    const downgraded = await auth.loginPortalUser({
      email: 'member@cybersma.site',
      name: 'Workspace Owner',
      workspaceId: 'ws-alpha',
      workspaceRole: 'viewer'
    });
    assert.equal('error' in downgraded, false);
    assert.equal(downgraded.account.id, ownerLogin.account.id);
    assert.equal(downgraded.account.role, 'user');

    // Promoting viewer -> operator maps to admin
    const promotedOperator = await auth.loginPortalUser({
      email: 'member@cybersma.site',
      name: 'Workspace Owner',
      workspaceId: 'ws-alpha',
      workspaceRole: 'operator'
    });
    assert.equal('error' in promotedOperator, false);
    assert.equal(promotedOperator.account.role, 'admin');

    // Promoting operator -> admin maps to super_admin
    const promotedAdmin = await auth.loginPortalUser({
      email: 'member@cybersma.site',
      name: 'Workspace Owner',
      workspaceId: 'ws-alpha',
      workspaceRole: 'admin'
    });
    assert.equal('error' in promotedAdmin, false);
    assert.equal(promotedAdmin.account.role, 'super_admin');

    // Same email in another workspace gets its own isolated account
    const otherWorkspace = await auth.loginPortalUser({
      email: 'member@cybersma.site',
      name: 'Workspace Owner',
      workspaceId: 'ws-beta',
      workspaceRole: 'viewer'
    });
    assert.equal('error' in otherWorkspace, false);
    assert.notEqual(otherWorkspace.account.id, ownerLogin.account.id);
    assert.equal(otherWorkspace.account.workspaceId, 'ws-beta');
    assert.equal(otherWorkspace.account.role, 'user');
  } finally {
    sqlite.close();
  }
});
