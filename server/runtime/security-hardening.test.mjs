import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { LocalSqliteDatabase } from './sqlite-database.ts';
import { createPortableApp } from './portable-app.ts';

function createFullDatabase() {
  const sqlite = new Database(':memory:');
  sqlite.pragma('foreign_keys = ON');
  const migrationsDir = path.join(process.cwd(), 'migrations');
  const files = fs.readdirSync(migrationsDir).filter(file => file.endsWith('.sql')).sort();
  for (const file of files) {
    sqlite.transaction(() => {
      sqlite.exec(fs.readFileSync(path.join(migrationsDir, file), 'utf8'));
    })();
  }
  return new LocalSqliteDatabase(sqlite);
}

test('security headers, no-store on APIs, sanitized 500 onError, and rate limiting work', async () => {
  const database = createFullDatabase();
  const app = createPortableApp(() => database, {
    AUTH_MODE: 'local',
    STORAGE_MODE: 'sqlite',
    PORTABLE_INITIAL_ADMIN_USERNAME: 'admin',
    PORTABLE_INITIAL_ADMIN_PASSWORD: 'StrongPassword123!',
    RATE_LIMIT_LOGIN_PER_MIN: 2,
    RATE_LIMIT_BACKUP_PER_MIN: 2,
    RATE_LIMIT_IMPORT_PER_MIN: 2
  });

  // 1. Security headers + Cache-Control: no-store on /api/health
  const healthRes = await app.request('/api/health');
  assert.equal(healthRes.status, 200);
  assert.equal(healthRes.headers.get('X-Content-Type-Options'), 'nosniff');
  assert.equal(healthRes.headers.get('X-Frame-Options'), 'DENY');
  assert.equal(healthRes.headers.get('Referrer-Policy'), 'strict-origin-when-cross-origin');
  assert.match(healthRes.headers.get('Strict-Transport-Security') || '', /max-age=31536000/);
  assert.equal(healthRes.headers.get('Cache-Control'), 'no-store');

  // 2. Login rate limit (2 per min per IP)
  const login = (ip, password = 'wrong') => app.request('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'cf-connecting-ip': ip },
    body: JSON.stringify({ username: 'admin', password })
  });
  const firstLogin = await login('203.0.113.10', 'StrongPassword123!');
  assert.equal(firstLogin.status, 200);
  const { token } = await firstLogin.json();
  assert.equal((await login('203.0.113.10', 'bad')).status, 401);
  const thirdLogin = await login('203.0.113.10', 'bad');
  assert.equal(thirdLogin.status, 429);
  assert.ok(Number(thirdLogin.headers.get('Retry-After')) >= 1);
  assert.equal((await thirdLogin.json()).errorCode, 'RATE_LIMITED');

  // Different IP is not rate-limited
  assert.equal((await login('203.0.113.11', 'bad')).status, 401);

  // 3. Backup rate limit (2 per min per workspace)
  const triggerBackup = () => app.request('/api/backups/now', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` }
  });
  assert.equal((await triggerBackup()).status, 201);
  assert.equal((await triggerBackup()).status, 201);
  const limitedBackup = await triggerBackup();
  assert.equal(limitedBackup.status, 429);
  assert.equal((await limitedBackup.json()).errorCode, 'RATE_LIMITED');

  // 4. Global onError sanitizes unexpected database errors without leaking internals
  const brokenApp = createPortableApp(() => {
    throw new Error('SQLITE_CORRUPT: secret internal detail');
  }, { AUTH_MODE: 'local', STORAGE_MODE: 'sqlite' });
  const errRes = await brokenApp.request('/api/health');
  assert.equal(errRes.status, 500);
  assert.equal(errRes.headers.get('X-Content-Type-Options'), 'nosniff');
  assert.equal(errRes.headers.get('Cache-Control'), 'no-store');
  const errBody = await errRes.json();
  assert.doesNotMatch(errBody.error, /SQLITE_CORRUPT|secret internal detail/);
});

test('migration 0015_relax_user_nationality preserves existing users and laptop foreign keys', () => {
  const sqlite = new Database(':memory:');
  sqlite.pragma('foreign_keys = ON');
  const migrationsDir = path.join(process.cwd(), 'migrations');
  const files = fs.readdirSync(migrationsDir).filter(file => file.endsWith('.sql')).sort();
  const pre0015 = files.filter(file => file < '0015_');
  for (const file of pre0015) {
    sqlite.transaction(() => {
      sqlite.exec(fs.readFileSync(path.join(migrationsDir, file), 'utf8'));
    })();
  }

  const now = new Date().toISOString();
  sqlite.prepare(
    `INSERT INTO users (id, employee_id, full_name, nationality, status, workspace_id, created_at, updated_at)
     VALUES ('u1', 'EMP-1', 'Nguyen A', 'VN', 'ACTIVE', 'ws-1', ?, ?)`
  ).run(now, now);
  sqlite.prepare(
    `INSERT INTO laptops (id, serial_number, status, assigned_user_id, workspace_id, created_at, updated_at)
     VALUES ('l1', 'SN-1', 'IN_USE', 'u1', 'ws-1', ?, ?)`
  ).run(now, now);

  // Applying 0015 must succeed even while laptops references users(id)
  sqlite.transaction(() => {
    sqlite.exec(fs.readFileSync(path.join(migrationsDir, '0015_relax_user_nationality.sql'), 'utf8'));
  })();

  // Existing user & laptop FK intact
  const fkErrors = sqlite.pragma('foreign_key_check');
  assert.deepEqual(fkErrors, []);
  const migratedUser = sqlite.prepare('SELECT id, nationality, workspace_id FROM users WHERE id = ?').get('u1');
  assert.deepEqual(migratedUser, { id: 'u1', nationality: 'VN', workspace_id: 'ws-1' });

  // International nationality now succeeds
  sqlite.prepare(
    `INSERT INTO users (id, employee_id, full_name, nationality, status, workspace_id, created_at, updated_at)
     VALUES ('u2', 'EMP-2', 'Kenji Sato', 'JP', 'ACTIVE', 'ws-1', ?, ?)`
  ).run(now, now);
  const intlUser = sqlite.prepare('SELECT nationality FROM users WHERE id = ?').get('u2');
  assert.equal(intlUser.nationality, 'JP');
});

test('paused or stopped deployment blocks business APIs and login with 503 until resumed', async () => {
  const database = createFullDatabase();
  const app = createPortableApp(() => database, {
    AUTH_MODE: 'local',
    STORAGE_MODE: 'sqlite',
    PORTABLE_INITIAL_ADMIN_USERNAME: 'admin',
    PORTABLE_INITIAL_ADMIN_PASSWORD: 'StrongPassword123!'
  });
  const env = { PORTAL_SERVICE_TOKEN: 'portal-secret-token' };

  const loginRes = await app.request('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: 'StrongPassword123!' })
  }, env);
  assert.equal(loginRes.status, 200);
  const { token } = await loginRes.json();

  // Pause via Portal lifecycle endpoint
  const pauseRes = await app.request('/api/integrations/portal/lifecycle', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-portal-service-token': 'portal-secret-token' },
    body: JSON.stringify({ action: 'pause' })
  }, env);
  assert.equal(pauseRes.status, 200);

  // Business API & login return 503 DEPLOYMENT_INACTIVE
  const blockedUsers = await app.request('/api/users', {
    headers: { Authorization: `Bearer ${token}` }
  }, env);
  assert.equal(blockedUsers.status, 503);
  assert.equal((await blockedUsers.json()).errorCode, 'DEPLOYMENT_INACTIVE');

  const blockedLogin = await app.request('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: 'StrongPassword123!' })
  }, env);
  assert.equal(blockedLogin.status, 503);

  // Portal health still responds 200 with deploymentStatus: paused
  const portalHealth = await app.request('/api/integrations/portal/health', {
    headers: { 'x-portal-service-token': 'portal-secret-token' }
  }, env);
  assert.equal(portalHealth.status, 200);
  assert.equal((await portalHealth.json()).deploymentStatus, 'paused');

  // Resume restores access immediately
  const resumeRes = await app.request('/api/integrations/portal/lifecycle', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-portal-service-token': 'portal-secret-token' },
    body: JSON.stringify({ action: 'resume' })
  }, env);
  assert.equal(resumeRes.status, 200);

  const restoredUsers = await app.request('/api/users', {
    headers: { Authorization: `Bearer ${token}` }
  }, env);
  assert.equal(restoredUsers.status, 200);
});

test('SaaS SSO mode locks local admin account mutations while keeping read list available', async () => {
  const sqlite = new Database(':memory:');
  sqlite.pragma('foreign_keys = ON');
  const migrationsDir = path.join(process.cwd(), 'migrations');
  const files = fs.readdirSync(migrationsDir).filter(file => file.endsWith('.sql')).sort();
  for (const file of files) {
    sqlite.transaction(() => {
      sqlite.exec(fs.readFileSync(path.join(migrationsDir, file), 'utf8'));
    })();
  }
  const db = new LocalSqliteDatabase(sqlite);
  const { AuthenticationService } = await import('./authentication-service.ts');
  const auth = new AuthenticationService(db);
  const login = await auth.loginPortalUser({
    email: 'owner@saas.test',
    name: 'Workspace Owner',
    workspaceId: 'ws-sso-lock',
    workspaceRole: 'owner'
  });
  assert.ok('token' in login);

  const app = createPortableApp(() => db, { AUTH_MODE: 'sso', STORAGE_MODE: 'sqlite' });
  const headers = { Authorization: `Bearer ${login.token}`, 'Content-Type': 'application/json' };

  const listRes = await app.request('/api/admin-accounts', { headers });
  assert.equal(listRes.status, 200);

  const createRes = await app.request('/api/admin-accounts', {
    method: 'POST',
    headers,
    body: JSON.stringify({ username: 'rogue', fullName: 'Rogue', role: 'admin', password: 'Password123!' })
  });
  assert.equal(createRes.status, 403);
  assert.equal((await createRes.json()).errorCode, 'SSO_MANAGED_ACCOUNTS');

  const updateRes = await app.request(`/api/admin-accounts/${login.account.id}`, {
    method: 'PUT',
    headers,
    body: JSON.stringify({ fullName: 'Tampered' })
  });
  assert.equal(updateRes.status, 403);

  const deleteRes = await app.request(`/api/admin-accounts/${login.account.id}`, {
    method: 'DELETE',
    headers
  });
  assert.equal(deleteRes.status, 403);

  const resetRes = await app.request(`/api/admin-accounts/${login.account.id}/reset-password`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ newPassword: 'NewPassword123!' })
  });
  assert.equal(resetRes.status, 403);

  // Cannot downgrade or deactivate the last active super_admin
  const lastAdminRes = await app.request(`/api/admin-accounts/${login.account.id}/permissions`, {
    method: 'PUT',
    headers,
    body: JSON.stringify({ role: 'user' })
  });
  assert.equal(lastAdminRes.status, 400);

  // Invite a second member via SSO and configure fine-grained IT Asset permissions
  const compRes = await app.request('/api/companies', {
    method: 'POST',
    headers,
    body: JSON.stringify({ code: 'SUB1', name: 'Company One', shortName: 'C1' })
  });
  assert.equal(compRes.status, 201);
  const comp = await compRes.json();

  const memberLogin = await auth.loginPortalUser({
    email: 'member@saas.test',
    name: 'Workspace Member',
    workspaceId: 'ws-sso-lock',
    workspaceRole: 'admin'
  });
  assert.ok('token' in memberLogin);

  const permRes = await app.request(`/api/admin-accounts/${memberLogin.account.id}/permissions`, {
    method: 'PUT',
    headers,
    body: JSON.stringify({ role: 'admin', companyId: comp.id, status: 'ACTIVE', notes: 'Scoped to Company One' })
  });
  assert.equal(permRes.status, 200);
  const permBody = await permRes.json();
  assert.equal(permBody.role, 'admin');
  assert.equal(permBody.companyId, comp.id);

  // Change member to user locally; unchanged Portal role keeps local override
  const downgradeLocalRes = await app.request(`/api/admin-accounts/${memberLogin.account.id}/permissions`, {
    method: 'PUT',
    headers,
    body: JSON.stringify({ role: 'user', status: 'ACTIVE' })
  });
  assert.equal(downgradeLocalRes.status, 200);

  const reLoginSamePortalRole = await auth.loginPortalUser({
    email: 'member@saas.test',
    name: 'Workspace Member',
    workspaceId: 'ws-sso-lock',
    workspaceRole: 'admin'
  });
  assert.ok('token' in reLoginSamePortalRole);
  assert.equal(reLoginSamePortalRole.account.role, 'user');

  // Re-grant admin locally, then verify Portal downgrade still overrides back down
  await app.request(`/api/admin-accounts/${memberLogin.account.id}/permissions`, {
    method: 'PUT',
    headers,
    body: JSON.stringify({ role: 'admin', companyId: comp.id, status: 'ACTIVE' })
  });
  const portalDowngrade = await auth.loginPortalUser({
    email: 'member@saas.test',
    name: 'Workspace Member',
    workspaceId: 'ws-sso-lock',
    workspaceRole: 'viewer'
  });
  assert.ok('token' in portalDowngrade);
  assert.equal(portalDowngrade.account.role, 'user');

  // Lock member locally as user, then verify Portal promotion from viewer -> admin overrides up to super_admin
  await app.request(`/api/admin-accounts/${memberLogin.account.id}/permissions`, {
    method: 'PUT',
    headers,
    body: JSON.stringify({ role: 'user', status: 'ACTIVE' })
  });
  const portalPromote = await auth.loginPortalUser({
    email: 'member@saas.test',
    name: 'Workspace Member',
    workspaceId: 'ws-sso-lock',
    workspaceRole: 'admin'
  });
  assert.ok('token' in portalPromote);
  assert.equal(portalPromote.account.role, 'super_admin');

  // Deactivating a member revokes active sessions immediately
  const suspendRes = await app.request(`/api/admin-accounts/${memberLogin.account.id}/permissions`, {
    method: 'PUT',
    headers,
    body: JSON.stringify({ status: 'INACTIVE' })
  });
  assert.equal(suspendRes.status, 200);
  const revokedRes = await app.request('/api/stats', {
    headers: { Authorization: `Bearer ${portalPromote.token}` }
  });
  assert.equal(revokedRes.status, 401);
});

test('PUT /api/settings upserts unseeded keys independently per workspace', async () => {
  const sqlite = new Database(':memory:');
  sqlite.pragma('foreign_keys = ON');
  const migrationsDir = path.join(process.cwd(), 'migrations');
  const files = fs.readdirSync(migrationsDir).filter(file => file.endsWith('.sql')).sort();
  for (const file of files) {
    sqlite.transaction(() => {
      sqlite.exec(fs.readFileSync(path.join(migrationsDir, file), 'utf8'));
    })();
  }
  const db = new LocalSqliteDatabase(sqlite);
  const { AuthenticationService } = await import('./authentication-service.ts');
  const auth = new AuthenticationService(db);
  const ownerA = await auth.loginPortalUser({ email: 'a@one.test', name: 'A', workspaceId: 'ws-one', workspaceRole: 'owner' });
  const ownerB = await auth.loginPortalUser({ email: 'b@two.test', name: 'B', workspaceId: 'ws-two', workspaceRole: 'owner' });
  assert.ok('token' in ownerA && 'token' in ownerB);

  const app = createPortableApp(() => db, { AUTH_MODE: 'sso', STORAGE_MODE: 'sqlite' });

  const saveA = await app.request('/api/settings', {
    method: 'PUT',
    headers: { Authorization: `Bearer ${ownerA.token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ settings: [{ settingKey: 'organization_branch_selector_enabled', settingValue: 'false' }] })
  });
  assert.equal(saveA.status, 200);
  const rowsA = await saveA.json();
  assert.equal(rowsA.find(r => r.settingKey === 'organization_branch_selector_enabled')?.settingValue, 'false');

  const saveB = await app.request('/api/settings', {
    method: 'PUT',
    headers: { Authorization: `Bearer ${ownerB.token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ settings: [{ settingKey: 'organization_branch_selector_enabled', settingValue: 'true' }] })
  });
  assert.equal(saveB.status, 200);
  const rowsB = await saveB.json();
  assert.equal(rowsB.find(r => r.settingKey === 'organization_branch_selector_enabled')?.settingValue, 'true');

  // Re-reading workspace A still has 'false'
  const getA = await app.request('/api/settings', { headers: { Authorization: `Bearer ${ownerA.token}` } });
  const listA = await getA.json();
  assert.equal(listA.find(r => r.settingKey === 'organization_branch_selector_enabled')?.settingValue, 'false');
});
