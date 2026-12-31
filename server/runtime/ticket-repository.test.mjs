import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import Database from 'better-sqlite3';
import { LocalSqliteDatabase } from './sqlite-database.ts';
import { TicketRepository } from './ticket-repository.ts';

function createRepository() {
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
    'migrations/0008_workspace_isolation.sql'
  ]) {
    sqlite.exec(readFileSync(migration, 'utf8'));
  }
  return {
    sqlite,
    tickets: new TicketRepository(new LocalSqliteDatabase(sqlite))
  };
}

test('ticket repository stores ticket/task/audit records and keeps response fields', async () => {
  const { sqlite, tickets } = createRepository();
  try {
    const ticket = await tickets.createTicket({
      title: 'New employee laptop',
      description: 'Prepare a workstation',
      category: 'USER',
      priority: 'HIGH',
      createdBy: 'IT Admin',
      assignedTo: 'Jane Doe',
      relatedUserId: 'employee-1',
      dueDate: '2020-01-01T00:00:00.000Z',
      tasks: [{
        title: 'Create account',
        taskType: 'AUTO',
        action: 'create_domain_user',
        params: { department: 'Engineering' },
        scheduledAt: '2024-01-01T12:00:00.000Z'
      }]
    });

    assert.ok(ticket);
    assert.match(ticket.ticketCode, /^TCK-\d{4}-\d{4}$/);
    assert.equal(ticket.title, 'New employee laptop');
    assert.equal(ticket.assignedTo, 'Jane Doe');
    assert.equal(ticket.tasks.length, 1);
    assert.equal(ticket.tasks[0].status, 'SCHEDULED');
    assert.deepEqual(ticket.tasks[0].params, { department: 'Engineering' });
    assert.deepEqual(ticket.audit.map(item => item.action), ['CREATE']);

    const updated = await tickets.updateTicket(ticket.id, { notes: 'Urgent', priority: 'URGENT' });
    assert.equal(updated.notes, 'Urgent');
    assert.equal(updated.priority, 'URGENT');
    assert.equal(updated.createdAt, ticket.createdAt);
    assert.ok(updated.updatedAt >= ticket.updatedAt);

    const task = await tickets.updateTask(ticket.tasks[0].id, {
      status: 'FAILED',
      result: { error: 'Provisioning failed' }
    });
    assert.equal(task.status, 'FAILED');
    assert.deepEqual(task.result, { error: 'Provisioning failed' });

    const listed = await tickets.getTickets({ priority: 'URGENT', search: 'LAPTOP' });
    assert.equal(listed.length, 1);
    assert.equal(listed[0].id, ticket.id);
    assert.equal(listed[0].failedTaskCount, 1);
    assert.equal((await tickets.getTickets({ category: 'SYSTEM' })).length, 0);

    const detail = await tickets.getTicketById(ticket.id);
    assert.deepEqual(detail.tasks[0].result, { error: 'Provisioning failed' });
    assert.equal(await tickets.deleteTask(ticket.tasks[0].id), true);
    assert.equal(await tickets.deleteTask(ticket.tasks[0].id), false);
  } finally {
    sqlite.close();
  }
});

test('ticket status changes enforce completion and write audit atomically', async () => {
  const { sqlite, tickets } = createRepository();
  try {
    const ticket = await tickets.createTicket({
      title: 'Complete only after tasks',
      tasks: [{ title: 'Confirm task' }]
    });
    const task = ticket.tasks[0];

    await assert.rejects(tickets.setStatus(ticket.id, 'COMPLETED', 'IT Admin'), /cannot|hoàn tất/i);
    assert.equal((await tickets.getTicketById(ticket.id)).status, 'DRAFT');
    assert.equal((await tickets.getTicketById(ticket.id)).audit.length, 1);

    await tickets.updateTask(task.id, { status: 'DONE' });
    const completed = await tickets.setStatus(ticket.id, 'COMPLETED', 'IT Admin');
    assert.equal(completed.status, 'COMPLETED');
    assert.ok(completed.completedAt);
    assert.deepEqual(
      (await tickets.getTicketById(ticket.id)).audit.map(item => item.action),
      ['CREATE', 'COMPLETE']
    );
    assert.equal((await tickets.getSummary()).completedThisMonth, 1);
    assert.equal((await tickets.getSummary()).overdue, 0);
  } finally {
    sqlite.close();
  }
});

test('ticket archive and restore preserve snapshots and roll back invalid creates', async () => {
  const { sqlite, tickets } = createRepository();
  try {
    const before = await tickets.getTickets();
    await assert.rejects(tickets.createTicket({
      title: 'Invalid organization reference',
      companyId: 'missing-company',
      tasks: [{ title: 'Must roll back too' }]
    }));
    assert.equal((await tickets.getTickets()).length, before.length);
    assert.equal(sqlite.prepare('SELECT COUNT(*) AS count FROM it_ticket_audit').get().count, 0);

    const ticket = await tickets.createTicket({
      title: 'Archive this ticket',
      tasks: [{ title: 'Keep task', params: { key: 'value' } }]
    });
    assert.equal(await tickets.archiveTicket(ticket.id, 'Resolved', 'IT Admin'), true);
    assert.equal((await tickets.getTicketById(ticket.id)).status, 'ARCHIVED');
    assert.equal((await tickets.getSummary()).total, 0);

    const [archive] = await tickets.getArchivedTickets();
    assert.equal(archive.ticketCode, ticket.ticketCode);
    assert.equal(archive.archiveReason, 'Resolved');
    assert.equal(archive.snapshotData.tasks[0].title, 'Keep task');
    assert.equal(await tickets.restoreArchivedTicket(archive.id), true);
    assert.equal(await tickets.restoreArchivedTicket(archive.id), false);
    const restored = await tickets.getTicketById(ticket.id);
    assert.equal(restored.status, 'IN_PROGRESS');
    assert.deepEqual(restored.tasks[0].params, { key: 'value' });
    assert.equal((await tickets.getArchivedTickets()).length, 0);

    assert.equal(await tickets.archiveTicket(ticket.id), true);
    const secondArchive = (await tickets.getArchivedTickets())[0];
    assert.equal(await tickets.permanentlyDeleteArchivedTicket(secondArchive.id), true);
    assert.equal(await tickets.permanentlyDeleteArchivedTicket(secondArchive.id), false);
    assert.equal((await tickets.getTicketById(ticket.id)).status, 'ARCHIVED');
  } finally {
    sqlite.close();
  }
});
