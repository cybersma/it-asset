import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import Database from 'better-sqlite3';
import { LocalSqliteDatabase } from './sqlite-database.ts';
import { OrganizationRepository } from './organization-repository.ts';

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
  return { sqlite, repository: new OrganizationRepository(new LocalSqliteDatabase(sqlite)) };
}

test('organization repository creates and filters companies, sites, and departments', async () => {
  const { sqlite, repository } = createRepository();
  try {
    const companyA = await repository.createCompany({
      code: 'ACME',
      name: 'Acme Corporation',
      shortName: 'Acme',
      emailDomain: 'acme.example'
    });
    const companyB = await repository.createCompany({
      code: 'GLOBEX',
      name: 'Globex',
      shortName: 'Globex'
    });
    const site = await repository.createSite({
      companyId: companyA.id,
      code: 'HQ',
      name: 'Head Office'
    });
    const department = await repository.createDepartment({
      companyId: companyA.id,
      siteId: site.id,
      code: 'IT',
      name: 'Information Technology'
    });

    assert.deepEqual((await repository.getCompanies()).map(row => row.code), ['ACME', 'GLOBEX']);
    assert.deepEqual((await repository.getSites(companyA.id)).map(row => row.id), [site.id]);
    assert.deepEqual(
      (await repository.getDepartments(companyA.id, site.id)).map(row => row.id),
      [department.id]
    );
    assert.equal(department.siteId, site.id);
    assert.equal((await repository.getSites(companyB.id)).length, 0);
  } finally {
    sqlite.close();
  }
});

test('organization records are isolated by workspace', async () => {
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
  ]) sqlite.exec(readFileSync(migration, 'utf8'));
  const database = new LocalSqliteDatabase(sqlite);
  const workspaceA = new OrganizationRepository(database, 'workspace-a');
  const workspaceB = new OrganizationRepository(database, 'workspace-b');
  try {
    await workspaceA.createCompany({ code: 'ACME', name: 'Acme', shortName: 'ACME' });
    assert.equal((await workspaceA.getCompanies()).length, 1);
    assert.equal((await workspaceB.getCompanies()).length, 0);
  } finally {
    sqlite.close();
  }
});

test('organization repository validates department company/site consistency and updates fields', async () => {
  const { sqlite, repository } = createRepository();
  try {
    const companyA = await repository.createCompany({
      code: 'ACME',
      name: 'Acme Corporation',
      shortName: 'Acme',
      emailDomain: 'acme.example'
    });
    const companyB = await repository.createCompany({
      code: 'GLOBEX',
      name: 'Globex',
      shortName: 'Globex'
    });
    const siteA = await repository.createSite({
      companyId: companyA.id,
      code: 'HQ',
      name: 'Head Office',
      address: 'Old address'
    });
    const siteB = await repository.createSite({
      companyId: companyB.id,
      code: 'HQ',
      name: 'Other Head Office'
    });

    await assert.rejects(
      repository.createDepartment({
        companyId: companyA.id,
        siteId: siteB.id,
        code: 'IT',
        name: 'Information Technology'
      }),
      /siteId must belong to companyId/
    );
    const department = await repository.createDepartment({
      companyId: companyA.id,
      siteId: siteA.id,
      code: 'IT',
      name: 'Information Technology'
    });
    await assert.rejects(
      repository.updateDepartment(department.id, { siteId: siteB.id }),
      /siteId must belong to companyId/
    );

    const updatedSite = await repository.updateSite(siteA.id, { address: null });
    const updatedCompany = await repository.updateCompany(companyA.id, { emailDomain: null });
    assert.equal(updatedSite.address, '');
    assert.equal(updatedCompany.emailDomain, '');
    assert.equal(await repository.updateCompany('missing', { name: 'Missing' }), null);
  } finally {
    sqlite.close();
  }
});

test('organization repository rejects invalid and duplicate organization data', async () => {
  const { sqlite, repository } = createRepository();
  try {
    await assert.rejects(
      repository.createCompany({ code: ' ', name: 'Name', shortName: 'Name' }),
      /code is required/
    );
    await repository.createCompany({ code: 'ACME', name: 'Acme', shortName: 'Acme' });
    await assert.rejects(
      repository.createCompany({ code: 'ACME', name: 'Acme Two', shortName: 'Acme Two' })
    );
  } finally {
    sqlite.close();
  }
});

test('organization deletes preserve foreign-key behavior and roll back failed site deletes', async () => {
  const { sqlite, repository } = createRepository();
  try {
    const company = await repository.createCompany({
      code: 'ACME',
      name: 'Acme',
      shortName: 'Acme'
    });
    const site = await repository.createSite({
      companyId: company.id,
      code: 'HQ',
      name: 'Head Office'
    });
    const department = await repository.createDepartment({
      companyId: company.id,
      siteId: site.id,
      code: 'IT',
      name: 'Information Technology'
    });
    sqlite.exec(`
      CREATE TABLE site_references (
        site_id TEXT NOT NULL REFERENCES sites(id) ON DELETE RESTRICT
      )
    `);
    sqlite.prepare('INSERT INTO site_references (site_id) VALUES (?)').run(site.id);

    await assert.rejects(repository.deleteSite(site.id), /FOREIGN KEY constraint failed/);
    assert.equal((await repository.getDepartments(company.id))[0].siteId, site.id);

    sqlite.exec('DELETE FROM site_references');
    assert.equal(await repository.deleteSite(site.id), true);
    assert.equal((await repository.getDepartments(company.id))[0].siteId, undefined);
    await assert.rejects(repository.deleteCompany(company.id), { name: 'OrganizationInUseError' });
    assert.equal(await repository.deleteDepartment(department.id), true);
    assert.equal(await repository.deleteCompany(company.id), true);
  } finally {
    sqlite.close();
  }
});
