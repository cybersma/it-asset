import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import Database from 'better-sqlite3';
import { createPortableApp } from './portable-app.ts';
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

test('portal directory and escalated ticket endpoints enforce token and workspace isolation', async () => {
  const sqlite = createFullDatabase();
  const now = new Date().toISOString();
  sqlite.prepare(`INSERT INTO users (id, workspace_id, employee_id, username, full_name, email, phone, job_title, department, status, created_at, updated_at)
    VALUES ('u1', 'ws_mkt', 'EMP01', 'anv', 'Nguyễn Văn A', 'a@mkt.com', '', 'Marketer', 'MKT', 'ACTIVE', ?, ?)`).run(now, now);
  sqlite.prepare(`INSERT INTO users (id, workspace_id, employee_id, username, full_name, email, phone, job_title, department, status, created_at, updated_at)
    VALUES ('u2', 'ws_other', 'EMP99', 'other', 'Other User', 'a@mkt.com', '', 'Staff', 'OPS', 'ACTIVE', ?, ?)`).run(now, now);
  sqlite.prepare(`INSERT INTO laptops (id, workspace_id, serial_number, model, brand_name, status, assigned_user_id, employee_name, created_at, updated_at)
    VALUES ('l1', 'ws_mkt', 'SN-MKT-01', 'Latitude 5440', 'Dell', 'IN_USE', 'u1', 'Nguyễn Văn A', ?, ?)`).run(now, now);

  const app = createPortableApp(() => new LocalSqliteDatabase(sqlite), { AUTH_MODE: 'sso' });
  const env = { AUTH_MODE: 'sso', PORTAL_SERVICE_TOKEN: 'shared-portal-secret' };

  // Unauthenticated rejected
  const unauth = await app.request('http://local/api/integrations/portal/directory?workspaceId=ws_mkt&q=a@mkt.com', {}, env);
  assert.equal(unauth.status, 401);

  // Scoped lookup returns only ws_mkt employee + laptop
  const dirRes = await app.request(
    'http://local/api/integrations/portal/directory?workspaceId=ws_mkt&q=a@mkt.com',
    { headers: { 'X-Portal-Service-Token': 'shared-portal-secret' } },
    env
  );
  assert.equal(dirRes.status, 200);
  const dir = await dirRes.json();
  assert.equal(dir.employees.length, 1);
  assert.equal(dir.employees[0].fullName, 'Nguyễn Văn A');
  assert.equal(dir.employees[0].status, 'ACTIVE');
  assert.equal(dir.employees[0].laptops[0].serialNumber, 'SN-MKT-01');

  // Escalate ticket from Desk
  const ticketRes = await app.request(
    'http://local/api/integrations/portal/tickets',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Portal-Service-Token': 'shared-portal-secret'
      },
      body: JSON.stringify({
        workspaceId: 'ws_mkt',
        title: '[DSK-2026-0001] Đổi laptop bị lỗi pin',
        template: 'DEVICE_SWAP',
        category: 'DEVICE',
        priority: 'HIGH',
        fullName: 'Nguyễn Văn A',
        email: 'a@mkt.com',
        createdBy: 'admin@cybersma.org'
      })
    },
    env
  );
  assert.equal(ticketRes.status, 201);
  const tBody = await ticketRes.json();
  assert.equal(tBody.ok, true);
  assert.equal(tBody.enrichedFromEmployee, true);
  assert.equal(tBody.template, 'DEVICE_SWAP');
  assert.equal(tBody.ticket.taskCount, 3);
  assert.ok(tBody.ticket.ticketCode.startsWith('TCK-'));

  const stored = sqlite.prepare("SELECT employee_id, username, department, related_user_id FROM it_tickets WHERE id = ?").get(tBody.ticket.id);
  assert.equal(stored.employee_id, 'EMP01');
  assert.equal(stored.username, 'anv');
  assert.equal(stored.department, 'MKT');
  assert.equal(stored.related_user_id, 'u1');

  const taskRows = sqlite.prepare("SELECT COUNT(*) AS count FROM it_ticket_tasks WHERE ticket_id = ?").get(tBody.ticket.id);
  assert.equal(taskRows.count, 3);

  // Other workspace has zero tickets
  const otherCount = sqlite.prepare("SELECT COUNT(*) AS count FROM it_tickets WHERE workspace_id = 'ws_other'").get();
  assert.equal(otherCount.count, 0);
});
