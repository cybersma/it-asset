import assert from 'node:assert/strict';
import { randomUUID, scryptSync } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import Database from 'better-sqlite3';
import { createPortableApp } from './portable-app.ts';
import { LocalSqliteDatabase } from './sqlite-database.ts';
import { OrganizationRepository } from './organization-repository.ts';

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
    'migrations/0015_relax_user_nationality.sql'
  ]) {
    sqlite.transaction(() => {
      sqlite.exec(readFileSync(migration, 'utf8'));
    })();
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

async function seedOrganization(sqlite) {
  const organization = new OrganizationRepository(new LocalSqliteDatabase(sqlite));
  const company = await organization.createCompany({
    code: 'ACME',
    name: 'Acme Corporation',
    shortName: 'Acme'
  });
  const site = await organization.createSite({
    companyId: company.id,
    code: 'HQ',
    name: 'Head Office'
  });
  const department = await organization.createDepartment({
    companyId: company.id,
    siteId: site.id,
    code: 'IT',
    name: 'Information Technology'
  });
  return { company, site, department };
}

test('portable inventory CRUD routes preserve filters, fields, identifiers, and HTTP contracts', async () => {
  const sqlite = createPortableDatabase();
  const superPassword = insertAccount(sqlite, 'superadmin', 'super_admin');
  const app = createPortableApp(() => new LocalSqliteDatabase(sqlite));

  try {
    const { company, site, department } = await seedOrganization(sqlite);
    const auth = await login(app, 'superadmin', superPassword);

    const userCreate = await requestJson(app, '/api/users', auth, 'POST', {
      id: 'api-employee-id',
      employeeId: 'EMP-API-001',
      username: 'jdoe',
      fullName: 'Jane Doe',
      email: 'jane@example.test',
      phone: '12345',
      jobTitle: 'Engineer',
      department: 'Information Technology',
      nationality: 'Vietnamese',
      startDate: '2024-01-15',
      status: 'ACTIVE',
      notes: 'API-created employee',
      companyId: company.id,
      siteId: site.id,
      departmentId: department.id
    });
    assert.equal(userCreate.response.status, 201);
    assert.equal(userCreate.body.id, 'api-employee-id');
    assert.equal(userCreate.body.nationality, 'VN');
    assert.equal(userCreate.body.departmentId, department.id);

    const userFiltered = await requestJson(
      app,
      `/api/users?search=Jane&status=ACTIVE&department=Information%20Technology&companyId=${company.id}&siteId=${site.id}&departmentId=${department.id}`,
      auth
    );
    assert.equal(userFiltered.response.status, 200);
    assert.deepEqual(userFiltered.body.map(row => row.id), ['api-employee-id']);
    const userDetail = await requestJson(app, '/api/users/api-employee-id', auth);
    assert.equal(userDetail.body.fullName, 'Jane Doe');
    const duplicateEmployee = await requestJson(app, '/api/users', auth, 'POST', {
      employeeId: 'EMP-API-001',
      department: 'Information Technology',
      companyId: company.id
    });
    assert.equal(duplicateEmployee.response.status, 409);
    assert.equal(duplicateEmployee.body.errorCode, 'DUPLICATE_RECORD');
    assert.equal(duplicateEmployee.body.field, 'employeeId');
    const internationalEmployee = await requestJson(app, '/api/users', auth, 'POST', {
      employeeId: 'EMP-INTL-001',
      nationality: 'Japan',
      department: 'Information Technology',
      companyId: company.id
    });
    assert.equal(internationalEmployee.response.status, 201);
    assert.equal(internationalEmployee.body.nationality, 'JP');

    const invalidEmployee = await requestJson(app, '/api/users', auth, 'POST', {
      employeeId: 'EMP-BAD',
      nationality: 'X'.repeat(65),
      department: 'Information Technology',
      companyId: company.id
    });
    assert.equal(invalidEmployee.response.status, 400);

    const laptopCreate = await requestJson(app, '/api/laptops', auth, 'POST', {
      id: 'api-laptop-id',
      serialNumber: 'API-SERIAL-001',
      model: 'Latitude',
      brandName: 'Dell',
      status: 'IN_USE',
      companyId: company.id,
      siteId: site.id,
      assignedUserId: 'api-employee-id'
    });
    assert.equal(laptopCreate.response.status, 201);
    assert.equal(laptopCreate.body.id, 'api-laptop-id');
    assert.equal(laptopCreate.body.assignedUserId, 'api-employee-id');
    const laptopFiltered = await requestJson(
      app,
      `/api/laptops?search=latitude&status=IN_USE&brand=dELL&companyId=${company.id}&siteId=${site.id}`,
      auth
    );
    assert.equal(laptopFiltered.body.length, 1);
    const laptopUpdate = await requestJson(app, '/api/laptops/api-laptop-id', auth, 'PUT', {
      status: 'IN_USE',
      assignedUserId: 'api-employee-id'
    });
    assert.equal(laptopUpdate.response.status, 200);
    assert.equal(laptopUpdate.body.status, 'IN_USE');
    const laptopBadStatus = await requestJson(app, '/api/laptops', auth, 'POST', {
      serialNumber: 'API-SERIAL-BAD',
      status: 'LOST'
    });
    assert.equal(laptopBadStatus.response.status, 400);

    const pcCreate = await requestJson(app, '/api/pcs', auth, 'POST', {
      pcNumber: 'API-PC-001',
      type: 'Mini PC',
      status: 'IN_USE',
      companyId: company.id,
      assignedUserId: 'api-employee-id'
    });
    assert.equal(pcCreate.response.status, 201);
    const pcDetail = await requestJson(app, `/api/pcs/${pcCreate.body.id}`, auth);
    assert.equal(pcDetail.body.pcNumber, 'API-PC-001');
    const pcUpdate = await requestJson(app, `/api/pcs/${pcCreate.body.id}`, auth, 'PUT', {
      status: 'MAINTENANCE'
    });
    assert.equal(pcUpdate.body.status, 'MAINTENANCE');

    const monitorCreate = await requestJson(app, '/api/monitors', auth, 'POST', {
      serialNumber: 'API-MON-SERIAL',
      model: 'UltraSharp',
      brandName: 'Dell',
      size: '27 inch',
      resolution: '4K',
      status: 'IN_STOCK',
      companyId: company.id,
      siteId: site.id
    });
    assert.equal(monitorCreate.response.status, 201);
    assert.equal(monitorCreate.body.monitorNumber, 'ACME_MNT.001');
    const monitorFiltered = await requestJson(
      app,
      `/api/monitors?search=ultrasharp&status=IN_STOCK&brand=DELL&companyId=${company.id}`,
      auth
    );
    assert.equal(monitorFiltered.body[0].id, monitorCreate.body.id);
    const monitorUpdate = await requestJson(
      app,
      `/api/monitors/${monitorCreate.body.id}`,
      auth,
      'PUT',
      { status: 'IN_USE', departmentManaged: true }
    );
    assert.equal(monitorUpdate.body.status, 'IN_USE');
    const missingMonitorSerial = await requestJson(app, '/api/monitors', auth, 'POST', {
      companyId: company.id
    });
    assert.equal(missingMonitorSerial.response.status, 400);

    const phoneCreate = await requestJson(app, '/api/desk-phones', auth, 'POST', {
      model: 'IP Phone',
      phoneNumber: '1001',
      status: 'IN_STOCK',
      companyId: company.id,
      siteId: site.id
    });
    assert.equal(phoneCreate.response.status, 201);
    assert.equal(phoneCreate.body.deviceCode, 'ACME-DP.1');
    const phoneFiltered = await requestJson(
      app,
      `/api/desk-phones?search=1001&status=IN_STOCK&companyId=${company.id}&siteId=${site.id}`,
      auth
    );
    assert.equal(phoneFiltered.body[0].id, phoneCreate.body.id);
    const phoneUpdate = await requestJson(
      app,
      `/api/desk-phones/${phoneCreate.body.id}`,
      auth,
      'PUT',
      { status: 'IN_USE', assignedUserId: 'api-employee-id' }
    );
    assert.equal(phoneUpdate.body.status, 'IN_USE');

    const deactivateAssignedEmployee = await requestJson(
      app,
      '/api/users/api-employee-id',
      auth,
      'PUT',
      { status: 'INACTIVE' }
    );
    assert.equal(deactivateAssignedEmployee.response.status, 409);
    assert.equal(deactivateAssignedEmployee.body.errorCode, 'ASSIGNED_ASSETS');

    for (const [path, recordId] of [
      ['/api/laptops', 'api-laptop-id'],
      ['/api/pcs', pcCreate.body.id],
      ['/api/monitors', monitorCreate.body.id],
      ['/api/desk-phones', phoneCreate.body.id]
    ]) {
      const deleted = await requestJson(app, `${path}/${recordId}`, auth, 'DELETE');
      assert.equal(deleted.response.status, 200);
      assert.equal(deleted.body.success, true);
    }
    const userUpdate = await requestJson(app, '/api/users/api-employee-id', auth, 'PUT', {
      status: 'ON_LEAVE'
    });
    assert.equal(userUpdate.response.status, 200);
    assert.equal(userUpdate.body.status, 'ON_LEAVE');
    const userDeleted = await requestJson(app, '/api/users/api-employee-id', auth, 'DELETE');
    assert.equal(userDeleted.response.status, 200);
    assert.equal(userDeleted.body.success, true);
  } finally {
    sqlite.close();
  }
});

test('portable inventory routes use the existing view, edit, and delete permission matrix', async () => {
  const sqlite = createPortableDatabase();
  const userPassword = insertAccount(sqlite, 'readonly', 'user');
  const adminPassword = insertAccount(sqlite, 'admin', 'admin');
  const superPassword = insertAccount(sqlite, 'superadmin', 'super_admin');
  const app = createPortableApp(() => new LocalSqliteDatabase(sqlite));
  try {
    const { company, department } = await seedOrganization(sqlite);
    const readonly = await login(app, 'readonly', userPassword);
    const admin = await login(app, 'admin', adminPassword);
    const superAdmin = await login(app, 'superadmin', superPassword);

    assert.equal((await app.request('/api/users', { headers: readonly })).status, 200);
    assert.equal((await app.request('/api/laptops', { headers: readonly })).status, 200);
    assert.equal((await app.request('/api/users', {
      method: 'POST',
      headers: { ...readonly, 'content-type': 'application/json' },
      body: JSON.stringify({ employeeId: 'DENIED' })
    })).status, 403);
    assert.equal((await app.request('/api/laptops', {
      method: 'POST',
      headers: { ...readonly, 'content-type': 'application/json' },
      body: JSON.stringify({ serialNumber: 'DENIED' })
    })).status, 403);

    const employee = await requestJson(app, '/api/users', admin, 'POST', {
      employeeId: 'EMP-ADMIN-CREATED',
      department: department.name,
      departmentId: department.id,
      companyId: company.id
    });
    assert.equal(employee.response.status, 201);
    assert.equal((await app.request(`/api/users/${employee.body.id}`, {
      method: 'DELETE',
      headers: admin
    })).status, 403);

    const laptop = await requestJson(app, '/api/laptops', admin, 'POST', {
      serialNumber: 'SERIAL-ADMIN-CREATED'
    });
    assert.equal(laptop.response.status, 201);
    assert.equal((await app.request(`/api/laptops/${laptop.body.id}`, {
      method: 'DELETE',
      headers: admin
    })).status, 403);
    assert.equal((await app.request(`/api/laptops/${laptop.body.id}`, {
      method: 'DELETE',
      headers: superAdmin
    })).status, 200);
    assert.equal((await app.request(`/api/users/${employee.body.id}`, {
      method: 'DELETE',
      headers: superAdmin
    })).status, 200);
  } finally {
    sqlite.close();
  }
});
