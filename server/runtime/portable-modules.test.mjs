import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import Database from 'better-sqlite3';
import { LocalSqliteDatabase } from './sqlite-database.ts';
import { AuthenticationService } from './authentication-service.ts';
import { createPortableApp } from './portable-app.ts';
import { OrganizationRepository } from './organization-repository.ts';
import { InventoryRepository } from './inventory-repository.ts';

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
  return sqlite;
}

async function ssoHeaders(sqlite, email, workspaceId, workspaceRole = 'owner') {
  const auth = new AuthenticationService(new LocalSqliteDatabase(sqlite));
  const result = await auth.loginPortalUser({ email, name: email, workspaceId, workspaceRole });
  assert.ok('token' in result);
  return {
    Authorization: `Bearer ${result.token}`,
    'Content-Type': 'application/json'
  };
}

test('Mailing Lists, Seat Maps, Audit/Notifications, and AI Chat/MCP work on D1/SQLite with workspace isolation and RBAC', async () => {
  const sqlite = createFullDatabase();
  const db = new LocalSqliteDatabase(sqlite);
  const app = createPortableApp(() => db, { AUTH_MODE: 'sso', STORAGE_MODE: 'sqlite' });

  const ownerA = await ssoHeaders(sqlite, 'owner@alpha.test', 'ws-alpha', 'owner');
  const memberA = await ssoHeaders(sqlite, 'viewer@alpha.test', 'ws-alpha', 'member');
  const ownerB = await ssoHeaders(sqlite, 'owner@beta.test', 'ws-beta', 'owner');

  // Seed company + site + dept + user in ws-alpha
  const orgA = new OrganizationRepository(db, 'ws-alpha');
  const compA = await orgA.createCompany({ code: 'ALP', name: 'Alpha Corp', shortName: 'Alpha', emailDomain: 'alpha.test' });
  const siteA = await orgA.createSite({ companyId: compA.id, code: 'HQ', name: 'Alpha HQ' });
  const deptA = await orgA.createDepartment({ companyId: compA.id, siteId: siteA.id, code: 'IT', name: 'IT Ops' });
  const invA = new InventoryRepository(db, 'ws-alpha');
  const empA = await invA.createUser({
    employeeId: 'ALP-001',
    username: 'alice',
    fullName: 'Alice Nguyen',
    email: 'alice@alpha.test',
    department: 'IT Ops',
    companyId: compA.id,
    siteId: siteA.id,
    departmentId: deptA.id,
    status: 'ACTIVE'
  });

  // 1. MAILING LISTS + EXTERNAL EMAILS + SEARCH
  const deniedMailingCreate = await app.request('/api/mailing-lists', {
    method: 'POST',
    headers: memberA,
    body: JSON.stringify({ companyId: compA.id, name: 'all', scope: 'COMPANY' })
  });
  assert.equal(deniedMailingCreate.status, 403);

  const createdListRes = await app.request('/api/mailing-lists', {
    method: 'POST',
    headers: ownerA,
    body: JSON.stringify({ companyId: compA.id, name: 'it-team', scope: 'DEPARTMENT', departmentId: deptA.id })
  });
  assert.equal(createdListRes.status, 201);
  const createdList = await createdListRes.json();
  assert.equal(createdList.emailAddress, 'it-team@alpha.test');
  assert.equal(createdList.departmentName, 'IT Ops');

  // Add both employee and external member
  const addMembersRes = await app.request(`/api/mailing-lists/${createdList.id}/members`, {
    method: 'POST',
    headers: ownerA,
    body: JSON.stringify({ email: 'alice@alpha.test, partner@vendor.test' })
  });
  assert.equal(addMembersRes.status, 201);
  const members = await addMembersRes.json();
  assert.equal(members.length, 2);
  assert.ok(members.some(m => m.userId === empA.id && m.email === 'alice@alpha.test'));
  assert.ok(members.some(m => m.status === 'EXTERNAL' && m.email === 'partner@vendor.test'));

  // Search mailing email
  const searchRes = await app.request('/api/mailing-lists/search?email=alice&type=ALL', { headers: memberA });
  assert.equal(searchRes.status, 200);
  const searchResults = await searchRes.json();
  assert.equal(searchResults.length, 1);
  assert.equal(searchResults[0].mailingLists[0].emailAddress, 'it-team@alpha.test');

  // External emails CRUD
  const extListRes = await app.request('/api/mailing-external-emails', { headers: ownerA });
  assert.equal(extListRes.status, 200);
  const extList = await extListRes.json();
  assert.equal(extList.length, 1);
  assert.equal(extList[0].email, 'partner@vendor.test');

  // Workspace B cannot see Workspace A's mailing lists
  const listsB = await (await app.request('/api/mailing-lists', { headers: ownerB })).json();
  assert.equal(listsB.length, 0);

  // Removing an employee member whose email was cleared still works cleanly
  sqlite.prepare("UPDATE users SET email = '' WHERE id = ?").run(empA.id);
  const membersAfterClear = await (await app.request(`/api/mailing-lists/${createdList.id}/members`, { headers: ownerA })).json();
  const clearedEmpMember = membersAfterClear.find(m => m.userId === empA.id);
  assert.ok(clearedEmpMember);
  assert.equal(clearedEmpMember.email, '');
  assert.equal(clearedEmpMember.displayName, empA.fullName);
  const removeClearedRes = await app.request(`/api/mailing-lists/${createdList.id}/members/${clearedEmpMember.id}`, {
    method: 'DELETE',
    headers: ownerA
  });
  assert.equal(removeClearedRes.status, 200);
  sqlite.prepare("UPDATE users SET email = 'alice@alpha.test' WHERE id = ?").run(empA.id);

  // 2. SEAT MAPS
  const createSeatRes = await app.request('/api/seat-maps', {
    method: 'POST',
    headers: ownerA,
    body: JSON.stringify({ companyId: compA.id, floor: 'Floor 3', rows: 6, columns: 8 })
  });
  assert.equal(createSeatRes.status, 201);
  const seatMap = await createSeatRes.json();
  assert.equal(seatMap.floor, 'Floor 3');

  // Duplicate floor returns 409
  const dupSeatRes = await app.request('/api/seat-maps', {
    method: 'POST',
    headers: ownerA,
    body: JSON.stringify({ companyId: compA.id, floor: 'floor 3', rows: 6, columns: 8 })
  });
  assert.equal(dupSeatRes.status, 409);

  // Save layout
  const saveSeatRes = await app.request('/api/seat-maps', {
    method: 'PUT',
    headers: ownerA,
    body: JSON.stringify({
      ...seatMap,
      seatCells: ['0-0', '0-1'],
      assignments: { '0-0': empA.id }
    })
  });
  assert.equal(saveSeatRes.status, 200);
  const savedSeat = await saveSeatRes.json();
  assert.deepEqual(savedSeat.assignments, { '0-0': empA.id });

  // Workspace B sees 0 seat maps
  assert.equal((await (await app.request('/api/seat-maps', { headers: ownerB })).json()).length, 0);

  // Delete seat map
  assert.equal((await app.request(`/api/seat-maps/${seatMap.id}`, { method: 'DELETE', headers: ownerA })).status, 200);

  // 3. AUDIT LOGS, NOTIFICATIONS, ALERTS (RBAC: manage_settings)
  assert.equal((await app.request('/api/audit-logs', { headers: memberA })).status, 403);
  const auditRes = await app.request('/api/audit-logs?page=1&limit=10', { headers: ownerA });
  assert.equal(auditRes.status, 200);
  const auditBody = await auditRes.json();
  assert.ok(auditBody.total >= 1);
  assert.equal((await app.request('/api/notifications', { headers: ownerA })).status, 200);
  assert.equal((await app.request('/api/alert-events', { headers: ownerA })).status, 200);

  // 4. AI CHAT SESSIONS, MCP & AI COPILOT
  const chatRes = await app.request('/api/chat-sessions', {
    method: 'POST',
    headers: ownerA,
    body: JSON.stringify({ title: 'Inventory check' })
  });
  assert.equal(chatRes.status, 201);
  const session = await chatRes.json();

  const msgRes = await app.request(`/api/chat-sessions/${session.id}/messages`, {
    method: 'POST',
    headers: ownerA,
    body: JSON.stringify({ role: 'user', content: 'How many users?' })
  });
  assert.equal(msgRes.status, 201);

  const loadedMsgs = await (await app.request(`/api/chat-sessions/${session.id}/messages`, { headers: ownerA })).json();
  assert.equal(loadedMsgs.length, 1);
  assert.equal((await (await app.request('/api/chat-sessions', { headers: ownerB })).json()).length, 0);

  // MCP tools/list & tools/call
  const mcpListRes = await app.request('/api/mcp', {
    method: 'POST',
    headers: ownerA,
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' })
  });
  assert.equal(mcpListRes.status, 200);
  const mcpList = await mcpListRes.json();
  assert.ok(mcpList.result.tools.length >= 5);

  const mcpCallRes = await app.request('/api/mcp', {
    method: 'POST',
    headers: ownerA,
    body: JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'list_mailing_lists', arguments: {} } })
  });
  assert.equal(mcpCallRes.status, 200);
  const mcpCall = await mcpCallRes.json();
  assert.match(mcpCall.result.content[0].text, /it-team@alpha\.test/);

  // AI Copilot fallback summary (no provider API key configured yet)
  const copilotRes = await app.request('/api/ai/copilot', {
    method: 'POST',
    headers: ownerA,
    body: JSON.stringify({ prompt: 'Tóm tắt tài sản hiện tại' })
  });
  assert.equal(copilotRes.status, 200);
  const copilot = await copilotRes.json();
  assert.match(copilot.reply, /Workspace/);
});
