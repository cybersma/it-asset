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
    'migrations/0013_ticket_audit_pagination.sql'
  ]) {
    sqlite.exec(readFileSync(migration, 'utf8'));
  }
  return sqlite;
}

function insertAccount(sqlite, username, role) {
  const salt = '0123456789abcdef0123456789abcdef';
  const password = 'Portable-test-password-1';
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

test('portable Ticket routes preserve CRUD, status, task, summary, and archive contracts', async () => {
  const sqlite = createPortableDatabase();
  const adminPassword = insertAccount(sqlite, 'ticket-admin', 'admin');
  const app = createPortableApp(() => new LocalSqliteDatabase(sqlite));
  try {
    const admin = await login(app, 'ticket-admin', adminPassword);
    const created = await requestJson(app, '/api/tickets', admin, 'POST', {
      title: 'Prepare laptop for new employee',
      description: 'Provision account and device',
      category: 'USER',
      priority: 'HIGH',
      createdBy: 'ticket-admin',
      assignedTo: 'ticket-admin',
      tasks: [{ title: 'Prepare the workstation' }]
    });
    assert.equal(created.response.status, 201);
    assert.match(created.body.ticketCode, /^TCK-\d{4}-\d{4}$/);
    assert.equal(created.body.tasks.length, 1);
    assert.equal(created.body.tasks[0].status, 'PENDING');

    const filtered = await requestJson(
      app,
      '/api/tickets?status=DRAFT&priority=HIGH&category=USER&search=employee',
      admin
    );
    assert.equal(filtered.response.status, 200);
    assert.deepEqual(filtered.body.map(ticket => ticket.id), [created.body.id]);

    const invalidCreate = await requestJson(app, '/api/tickets', admin, 'POST', {
      title: 12,
      tasks: 'not-an-array'
    });
    assert.equal(invalidCreate.response.status, 400);

    const updated = await requestJson(app, `/api/tickets/${created.body.id}`, admin, 'PUT', {
      notes: 'Ready for review'
    });
    assert.equal(updated.response.status, 200);
    assert.equal(updated.body.notes, 'Ready for review');

    const approved = await requestJson(
      app,
      `/api/tickets/${created.body.id}/approve`,
      admin,
      'POST',
      { performedBy: 'ticket-admin' }
    );
    assert.equal(approved.response.status, 200);
    assert.equal(approved.body.status, 'IN_PROGRESS');

    const task = created.body.tasks[0];
    const completedTask = await requestJson(
      app,
      `/api/tickets/${created.body.id}/tasks/${task.id}`,
      admin,
      'PUT',
      { status: 'DONE' }
    );
    assert.equal(completedTask.response.status, 200);
    assert.equal(completedTask.body.status, 'DONE');

    const summary = await requestJson(app, '/api/tickets/summary', admin);
    assert.equal(summary.response.status, 200);
    assert.equal(summary.body.total, 1);
    assert.equal(summary.body.byStatus.find(item => item.status === 'IN_PROGRESS').count, 1);

    const completed = await requestJson(
      app,
      `/api/tickets/${created.body.id}/complete`,
      admin,
      'POST',
      {}
    );
    assert.equal(completed.response.status, 200);
    assert.equal(completed.body.status, 'COMPLETED');

    const archived = await requestJson(
      app,
      `/api/tickets/${created.body.id}/archive`,
      admin,
      'POST',
      { reason: 'Resolved', performedBy: 'ticket-admin' }
    );
    assert.equal(archived.response.status, 200);
    const archiveList = await requestJson(app, '/api/tickets/archive', admin);
    assert.equal(archiveList.response.status, 200);
    assert.equal(archiveList.body.length, 1);
    assert.equal(archiveList.body[0].snapshotData.ticket.title, created.body.title);

    const restored = await requestJson(
      app,
      `/api/tickets/archive/${archiveList.body[0].id}/restore`,
      admin,
      'POST'
    );
    assert.equal(restored.response.status, 200);
    assert.equal((await requestJson(app, `/api/tickets/${created.body.id}`, admin)).body.status, 'IN_PROGRESS');

    const taskAdded = await requestJson(app, `/api/tickets/${created.body.id}/tasks`, admin, 'POST', {
      title: 'Follow-up task',
      taskType: 'AUTO',
      action: 'update_user_info'
    });
    assert.equal(taskAdded.response.status, 201);
    assert.equal(taskAdded.body.status, 'PENDING');
    const invalidTaskUpdate = await requestJson(
      app,
      `/api/tickets/${created.body.id}/tasks/${taskAdded.body.id}`,
      admin,
      'PUT',
      { action: 'delete_user' }
    );
    assert.equal(invalidTaskUpdate.response.status, 400);
    const deletedTask = await requestJson(
      app,
      `/api/tickets/${created.body.id}/tasks/${taskAdded.body.id}`,
      admin,
      'DELETE'
    );
    assert.equal(deletedTask.response.status, 200);
    assert.equal(deletedTask.body.success, true);
  } finally {
    sqlite.close();
  }
});

test('portable Ticket routes require the existing manage_tickets permission', async () => {
  const sqlite = createPortableDatabase();
  const userPassword = insertAccount(sqlite, 'ticket-reader', 'user');
  const app = createPortableApp(() => new LocalSqliteDatabase(sqlite));
  try {
    const reader = await login(app, 'ticket-reader', userPassword);
    const deniedList = await requestJson(app, '/api/tickets', reader);
    assert.equal(deniedList.response.status, 403);
    assert.equal((await requestJson(app, '/api/tickets/missing/audit', reader)).response.status, 403);
    assert.equal((await requestJson(app, '/api/tickets/agent/assets', reader)).response.status, 403);
    const deniedCreate = await requestJson(app, '/api/tickets', reader, 'POST', {
      title: 'Unauthorized ticket'
    });
    assert.equal(deniedCreate.response.status, 403);
  } finally {
    sqlite.close();
  }
});

test('portable Ticket device locks block asset edits until the Ticket is archived', async () => {
  const sqlite = createPortableDatabase();
  const adminPassword = insertAccount(sqlite, 'ticket-lock-admin', 'admin');
  const app = createPortableApp(() => new LocalSqliteDatabase(sqlite));
  try {
    const admin = await login(app, 'ticket-lock-admin', adminPassword);
    const laptop = await requestJson(app, '/api/laptops', admin, 'POST', {
      serialNumber: 'LOCKED-LAPTOP-1',
      status: 'IN_STOCK'
    });
    assert.equal(laptop.response.status, 201);

    const ticket = await requestJson(app, '/api/tickets', admin, 'POST', {
      title: 'Provision device',
      tasks: [{
        title: 'Configure laptop',
        taskType: 'AUTO',
        action: 'update_device_info',
        params: {
          computerType: 'laptop',
          computerAssetId: laptop.body.id
        }
      }]
    });
    assert.equal(ticket.response.status, 201);

    const locks = await requestJson(app, '/api/tickets/device-locks', admin);
    assert.equal(locks.response.status, 200);
    assert.deepEqual(locks.body, [{
      assetType: 'laptop',
      assetId: laptop.body.id,
      ticketId: ticket.body.id,
      taskId: ticket.body.tasks[0].id,
      ticketCode: ticket.body.ticketCode,
      ticketTitle: 'Provision device',
      taskTitle: 'Configure laptop'
    }]);

    const unavailable = await requestJson(app, '/api/laptops', admin, 'POST', {
      serialNumber: 'UNAVAILABLE-LAPTOP-1',
      status: 'MAINTENANCE'
    });
    assert.equal(unavailable.response.status, 201);
    const assets = await requestJson(app, '/api/tickets/agent/assets', admin);
    assert.equal(assets.response.status, 200);
    assert.deepEqual(assets.body.laptops.map(asset => asset.code), ['LOCKED-LAPTOP-1']);
    assert.deepEqual(assets.body.laptops[0].ticketLock, locks.body[0]);

    const blockedUpdate = await requestJson(
      app,
      `/api/laptops/${laptop.body.id}`,
      admin,
      'PUT',
      { notes: 'Manual change must wait' }
    );
    assert.equal(blockedUpdate.response.status, 409);
    assert.equal(blockedUpdate.body.errorCode, 'TICKET_DEVICE_LOCKED');

    const archived = await requestJson(
      app,
      `/api/tickets/${ticket.body.id}/archive`,
      admin,
      'POST',
      {}
    );
    assert.equal(archived.response.status, 200);
    assert.deepEqual((await requestJson(app, '/api/tickets/device-locks', admin)).body, []);

    const allowedUpdate = await requestJson(
      app,
      `/api/laptops/${laptop.body.id}`,
      admin,
      'PUT',
      { notes: 'Updated after archive' }
    );
    assert.equal(allowedUpdate.response.status, 200);
    assert.equal(allowedUpdate.body.notes, 'Updated after archive');
  } finally {
    sqlite.close();
  }
});

test('portable Ticket history returns the latest 50 entries, pages older entries, and isolates workspaces', async () => {
  const sqlite = createPortableDatabase();
  const password = insertAccount(sqlite, 'ticket-audit-admin', 'admin');
  const app = createPortableApp(() => new LocalSqliteDatabase(sqlite));
  try {
    const admin = await login(app, 'ticket-audit-admin', password);
    const created = await requestJson(app, '/api/tickets', admin, 'POST', { title: 'Paged audit' });
    assert.equal(created.response.status, 201);
    const ticketPath = `/api/tickets/${created.body.id}`;
    const insertAudit = sqlite.prepare(`
      INSERT INTO it_ticket_audit (id, ticket_id, workspace_id, timestamp, action) VALUES (?, ?, ?, ?, 'TEST')
    `);
    const ids = Array.from({ length: 51 }, (_, index) => `audit-${String(index).padStart(2, '0')}`);
    for (const id of ids) insertAudit.run(id, created.body.id, 'legacy', '2020-01-01T00:00:00.000Z');
    insertAudit.run('audit-other-ws', created.body.id, 'other-workspace', '2025-01-01T00:00:00.000Z');

    const detail = await requestJson(app, ticketPath, admin);
    assert.equal(detail.response.status, 200);
    assert.equal(detail.body.auditHasMore, true);
    assert.deepEqual(detail.body.audit.map(item => item.id), [...ids.slice(2), created.body.audit[0].id]);

    const older = await requestJson(app, `${ticketPath}/audit?offset=50`, admin);
    assert.equal(older.response.status, 200);
    assert.deepEqual(older.body.items.map(item => item.id), ids.slice(0, 2));
    assert.equal(older.body.hasMore, false);
    assert.equal((await requestJson(app, `${ticketPath}/audit?offset=-1`, admin)).response.status, 400);
    assert.equal((await requestJson(app, '/api/tickets/missing/audit', admin)).response.status, 404);
  } finally {
    sqlite.close();
  }
});
