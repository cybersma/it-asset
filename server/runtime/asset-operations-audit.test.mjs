import assert from 'node:assert/strict';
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

const ENV = { AUTH_MODE: 'sso', CREDENTIALS_ENCRYPTION_KEY: 'test-encryption-key-32-bytes-min!' };

test('assign/return, lifecycle, change history, restore, and global audit logs work with workspace isolation', async () => {
  const sqlite = createFullDatabase();
  const app = createPortableApp(() => new LocalSqliteDatabase(sqlite));

  const wsA = await ssoHeaders(sqlite, 'owner-a@example.com', 'ws-a');
  const wsB = await ssoHeaders(sqlite, 'owner-b@example.com', 'ws-b');

  // Create organization and employee in workspace A
  const company = await requestJson(app, '/api/companies', wsA, 'POST', {
    code: 'CYB',
    name: 'CyberSMA Test',
    shortName: 'CYB',
    emailDomain: 'cybersma.example'
  }, ENV);
  assert.equal(company.response.status, 201);

  const dept = await requestJson(app, '/api/departments', wsA, 'POST', {
    companyId: company.body.id,
    code: 'IT',
    name: 'IT Dept'
  }, ENV);
  assert.equal(dept.response.status, 201);

  const user = await requestJson(app, '/api/users', wsA, 'POST', {
    employeeId: 'EMP-001',
    username: 'nguyenvana',
    fullName: 'Nguyễn Văn A',
    email: 'a@cybersma.example',
    department: 'IT Dept',
    companyId: company.body.id,
    departmentId: dept.body.id,
    status: 'ACTIVE'
  }, ENV);
  assert.equal(user.response.status, 201);

  // Create laptop, PC, monitor, and desk phone
  const laptop = await requestJson(app, '/api/laptops', wsA, 'POST', {
    serialNumber: 'LT-001',
    model: 'Latitude 5440',
    brandName: 'Dell',
    companyId: company.body.id,
    status: 'IN_STOCK'
  }, ENV);
  assert.equal(laptop.response.status, 201);

  const pc = await requestJson(app, '/api/pcs', wsA, 'POST', {
    pcNumber: 'PC-001',
    mainboard: 'B760M',
    companyId: company.body.id,
    status: 'IN_STOCK'
  }, ENV);
  assert.equal(pc.response.status, 201);

  const monitor = await requestJson(app, '/api/monitors', wsA, 'POST', {
    serialNumber: 'SN-MON-001',
    brandName: 'Dell',
    model: 'U2422H',
    size: '24 inch',
    resolution: 'Full HD',
    companyId: company.body.id,
    status: 'IN_STOCK'
  }, ENV);
  assert.equal(monitor.response.status, 201);

  const phone = await requestJson(app, '/api/desk-phones', wsA, 'POST', {
    model: 'Yealink T31P',
    phoneNumber: '4001',
    companyId: company.body.id,
    status: 'IN_STOCK'
  }, ENV);
  assert.equal(phone.response.status, 201);

  // Assign all 4 asset types via POST /api/assign (including monitor & desk_phone without hoDate/returnDate columns)
  for (const [assetType, assetId] of [
    ['laptop', laptop.body.id],
    ['pc', pc.body.id],
    ['monitor', monitor.body.id],
    ['desk_phone', phone.body.id]
  ]) {
    const res = await requestJson(app, '/api/assign', wsA, 'POST', {
      assetType,
      assetId,
      assignedUserId: user.body.id,
      employeeName: user.body.fullName,
      department: 'IT Dept',
      hoDate: '2026-12-20',
      notes: 'Cấp phát kiểm thử'
    }, ENV);
    assert.equal(res.response.status, 200, `assign failed for ${assetType}: ${JSON.stringify(res.body)}`);
    assert.equal(res.body.success, true);
    assert.equal(res.body.data.status, 'IN_USE');
    assert.equal(res.body.data.assignedUserId, user.body.id);
  }

  // Ticket device lock returns 409 on return
  const lockTicket = await requestJson(app, '/api/tickets', wsA, 'POST', {
    title: 'Thu hồi kiểm thử',
    status: 'IN_PROGRESS',
    tasks: [{
      title: 'Khóa laptop',
      taskType: 'AUTO',
      action: 'update_device_info',
      params: { computerType: 'laptop', computerAssetId: laptop.body.id }
    }]
  }, ENV);
  assert.equal(lockTicket.response.status, 201);

  const lockedReturn = await requestJson(app, '/api/return', wsA, 'POST', {
    assetType: 'laptop',
    assetId: laptop.body.id,
    returnDate: '2026-12-24'
  }, ENV);
  assert.equal(lockedReturn.response.status, 409);
  assert.equal(lockedReturn.body.errorCode, 'TICKET_DEVICE_LOCKED');

  // Complete lock ticket task then return monitor cleanly
  const returnMonitor = await requestJson(app, '/api/return', wsA, 'POST', {
    assetType: 'monitor',
    assetId: monitor.body.id,
    returnDate: '2026-12-24',
    notes: 'Thu hồi kiểm thử'
  }, ENV);
  assert.equal(returnMonitor.response.status, 200);
  assert.equal(returnMonitor.body.data.status, 'IN_STOCK');
  assert.equal(returnMonitor.body.data.assignedUserId, undefined);

  // Lifecycle & change history
  const lifecycle = await requestJson(app, `/api/assets/monitor/${monitor.body.id}/lifecycle`, wsA, 'GET', undefined, ENV);
  assert.equal(lifecycle.response.status, 200);
  assert.ok(lifecycle.body.some(e => e.eventType === 'CREATE'));
  assert.ok(lifecycle.body.some(e => e.eventType === 'HANDOVER'));
  assert.ok(lifecycle.body.some(e => e.eventType === 'RETURN'));

  const changes = await requestJson(app, `/api/assets/monitor/${monitor.body.id}/changes`, wsA, 'GET', undefined, ENV);
  assert.equal(changes.response.status, 200);
  const returnChange = changes.body.find(c => c.source === 'return');
  assert.ok(returnChange);

  // Restore monitor back to IN_USE using previous snapshot from returnChange
  const restored = await requestJson(app, `/api/assets/monitor/${monitor.body.id}/restore`, wsA, 'POST', {
    historyId: returnChange.id,
    reason: 'Khôi phục nhầm lẫn'
  }, ENV);
  assert.equal(restored.response.status, 200);
  assert.equal(restored.body.status, 'IN_USE');

  // Global audit logs recorded for workspace A and isolated from workspace B
  const auditA = await requestJson(app, '/api/audit-logs?limit=100', wsA, 'GET', undefined, ENV);
  assert.equal(auditA.response.status, 200);
  assert.ok(auditA.body.total >= 10, `expected >=10 audit logs, got ${auditA.body.total}`);
  assert.ok(auditA.body.items.some(i => i.action === 'CREATE' && i.tableName === 'laptops'));
  assert.ok(auditA.body.items.some(i => i.action === 'HANDOVER' && i.tableName === 'laptops'));
  assert.ok(auditA.body.items.some(i => i.action === 'RETURN' && i.tableName === 'monitors'));
  assert.ok(auditA.body.items.some(i => i.action === 'RESTORE' && i.tableName === 'monitors'));
  assert.ok(auditA.body.items.some(i => i.action === 'CREATE' && i.tableName === 'users' && i.details.includes('Nguyễn Văn A')));
  assert.ok(auditA.body.items.every(i => !/\/api\//.test(i.details)), 'audit log details must not expose raw API URLs');

  const auditB = await requestJson(app, '/api/audit-logs?limit=100', wsB, 'GET', undefined, ENV);
  assert.equal(auditB.response.status, 200);
  assert.equal(auditB.body.total, 0);

  // Update system settings writes audit log
  const settingUpdate = await requestJson(app, '/api/settings', wsA, 'PUT', {
    settings: [{ settingKey: 'company_selector_enabled', settingValue: 'false' }]
  }, ENV);
  assert.equal(settingUpdate.response.status, 200);
  const auditSettings = await requestJson(app, '/api/audit-logs?table=system_settings', wsA, 'GET', undefined, ENV);
  assert.ok(auditSettings.body.total >= 1);
});

test('reports, license assignment history, and ticket agent routes work cleanly', async () => {
  const sqlite = createFullDatabase();
  const app = createPortableApp(() => new LocalSqliteDatabase(sqlite));
  const ws = await ssoHeaders(sqlite, 'owner@example.com', 'ws-rep');

  const company = await requestJson(app, '/api/companies', ws, 'POST', {
    code: 'ACME',
    name: 'Acme Corp',
    shortName: 'ACME',
    emailDomain: 'acme.example'
  }, ENV);
  assert.equal(company.response.status, 201);
  const dept = await requestJson(app, '/api/departments', ws, 'POST', {
    companyId: company.body.id,
    code: 'SALES',
    name: 'Sales'
  }, ENV);
  assert.equal(dept.response.status, 201);
  const user = await requestJson(app, '/api/users', ws, 'POST', {
    employeeId: 'EMP-100',
    username: 'tranthib',
    fullName: 'Trần Thị B',
    email: 'b@acme.example',
    department: 'Sales',
    companyId: company.body.id,
    departmentId: dept.body.id,
    status: 'ACTIVE'
  }, ENV);
  assert.equal(user.response.status, 201);
  const pc = await requestJson(app, '/api/pcs', ws, 'POST', {
    pcNumber: 'PC-100',
    mainboard: 'H610M',
    companyId: company.body.id,
    status: 'IN_STOCK'
  }, ENV);
  assert.equal(pc.response.status, 201);

  // License assignment history
  const license = await requestJson(app, '/api/licenses', ws, 'POST', {
    softwareName: 'Office 365',
    assignedTo: 'EMP-100',
    seatsTotal: 5,
    seatsUsed: 1,
    companyId: company.body.id
  }, ENV);
  assert.equal(license.response.status, 201);

  const licHist = await requestJson(app, `/api/licenses/${license.body.id}/assignment-history`, ws, 'GET', undefined, ENV);
  assert.equal(licHist.response.status, 200);
  assert.equal(licHist.body.length, 1);
  assert.equal(licHist.body[0].employeeId, 'EMP-100');

  const licReport = await requestJson(app, '/api/reports/licenses/assignments?asOf=2026-12-25', ws, 'GET', undefined, ENV);
  assert.equal(licReport.response.status, 200);
  assert.ok(licReport.body.some(r => r.employeeId === 'EMP-100' && r.softwareName === 'Office 365'));

  // Laptop cost report
  const costReport = await requestJson(app, '/api/reports/laptops/cost?month=2026-12', ws, 'GET', undefined, ENV);
  assert.equal(costReport.response.status, 200);
  assert.equal(costReport.body.month, '2026-12');
  assert.equal(costReport.body.daysInMonth, 31);

  // Asset as-of report
  const asOfReport = await requestJson(app, '/api/reports/assets/pc/as-of?asOf=2026-12-31', ws, 'GET', undefined, ENV);
  assert.equal(asOfReport.response.status, 200);
  assert.equal(asOfReport.body.length, 1);

  // Agent employee search
  const empSearch = await requestJson(app, '/api/tickets/agent/employees?keyword=tran', ws, 'GET', undefined, ENV);
  assert.equal(empSearch.response.status, 200);
  assert.equal(empSearch.body.length, 1);

  // Agent ONBOARDING ticket + run-device-update
  const onboard = await requestJson(app, '/api/tickets/agent', ws, 'POST', {
    template: 'ONBOARDING',
    fullName: 'Lê Văn C',
    companyCode: 'ACME',
    department: 'Sales',
    computerType: 'pc',
    computerAssetId: pc.body.id
  }, ENV);
  assert.equal(onboard.response.status, 201);
  assert.ok(onboard.body.title.includes('Onboarding: Lê Văn C'));

  await requestJson(app, `/api/tickets/${onboard.body.id}/approve`, ws, 'POST', {}, ENV);
  const devTask = onboard.body.tasks.find(t => t.action === 'update_device_info');
  assert.ok(devTask);

  const runDev = await requestJson(app, `/api/tickets/${onboard.body.id}/tasks/${devTask.id}/run-device-update`, ws, 'POST', {}, ENV);
  assert.equal(runDev.response.status, 200);
  assert.equal(runDev.body.success, true);

  const updatedPc = await requestJson(app, `/api/pcs/${pc.body.id}`, ws, 'GET', undefined, ENV);
  assert.equal(updatedPc.body.status, 'IN_USE');
  assert.equal(updatedPc.body.employeeName, 'Lê Văn C');

  // Agent RESIGN ticket requires lastWorkingDate
  const missingLastDay = await requestJson(app, '/api/tickets/agent', ws, 'POST', {
    template: 'RESIGN',
    fullName: user.body.fullName,
    relatedUserId: user.body.id,
    employeeId: user.body.employeeId
  }, ENV);
  assert.equal(missingLastDay.response.status, 400);

  // Assign a desk phone to user so return task includes device type + phoneNumber
  const phone = await requestJson(app, '/api/desk-phones', ws, 'POST', {
    model: 'Yealink T31P',
    phoneNumber: '4099',
    companyId: company.body.id,
    status: 'IN_STOCK'
  }, ENV);
  assert.equal(phone.response.status, 201);
  await requestJson(app, '/api/assign', ws, 'POST', {
    assetType: 'desk_phone',
    assetId: phone.body.id,
    assignedUserId: user.body.id,
    employeeName: user.body.fullName,
    department: user.body.department
  }, ENV);

  // Agent RESIGN ticket for existing user
  const lastWorkingDate = '2026-12-31T10:00:00.000Z';
  const resign = await requestJson(app, '/api/tickets/agent', ws, 'POST', {
    template: 'RESIGN',
    fullName: user.body.fullName,
    relatedUserId: user.body.id,
    employeeId: user.body.employeeId,
    lastWorkingDate,
    description: 'Lý do nghỉ việc: Chuyển công tác'
  }, ENV);
  assert.equal(resign.response.status, 201);
  assert.ok(resign.body.title.includes('Nghỉ việc: Trần Thị B'));
  assert.equal(resign.body.lastWorkingDate, lastWorkingDate);
  assert.equal(resign.body.dueDate, lastWorkingDate);
  assert.ok(resign.body.scheduledAt);
  const returnTask = resign.body.tasks.find(t => t.title === 'Thu hồi thiết bị');
  assert.ok(returnTask);
  assert.equal(returnTask.params.devices[0].type, 'desk_phone');
  assert.equal(returnTask.params.devices[0].phoneNumber, '4099');

  // Updating lastWorkingDate via PUT /api/tickets/:id persists
  const nextLastWorkingDate = '2027-01-05T10:00:00.000Z';
  const updatedResign = await requestJson(app, `/api/tickets/${resign.body.id}`, ws, 'PUT', {
    lastWorkingDate: nextLastWorkingDate
  }, ENV);
  assert.equal(updatedResign.response.status, 200);
  assert.equal(updatedResign.body.lastWorkingDate, nextLastWorkingDate);

  // Analyze endpoint
  const analyze = await requestJson(app, '/api/tickets/agent/analyze', ws, 'POST', {
    prompt: 'Nhân viên Trần Thị B nghỉ việc ngày 2026-12-31'
  }, ENV);
  assert.equal(analyze.response.status, 200);
  assert.equal(analyze.body.template, 'RESIGN');
  assert.equal(analyze.body.lastWorkingDate, '2026-12-31');
});
