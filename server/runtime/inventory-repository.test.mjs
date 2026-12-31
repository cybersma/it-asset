import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import Database from 'better-sqlite3';
import { LocalSqliteDatabase } from './sqlite-database.ts';
import {
  InventoryRepository,
  InventoryValidationError
} from './inventory-repository.ts';
import { OrganizationRepository } from './organization-repository.ts';

function createRepositories() {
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
  const database = new LocalSqliteDatabase(sqlite);
  return {
    sqlite,
    inventory: new InventoryRepository(database),
    organization: new OrganizationRepository(database)
  };
}

async function createOrganization(organization) {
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

test('inventory repository preserves employee and asset API fields, IDs, assignments, and timestamps', async () => {
  const { sqlite, inventory, organization } = createRepositories();
  try {
    const { company, site, department } = await createOrganization(organization);
    const createdAt = '2024-02-03T04:05:06.000Z';
    const employee = await inventory.createUser({
      id: 'employee-stable-id',
      employeeId: 'EMP-001',
      username: 'jdoe',
      fullName: 'Jane Doe',
      email: 'jane@example.test',
      phone: '12345',
      jobTitle: 'Engineer',
      department: 'Information Technology',
      nationality: 'VN',
      startDate: '2024-01-15',
      status: 'ACTIVE',
      notes: 'Employee notes',
      companyId: company.id,
      siteId: site.id,
      departmentId: department.id,
      createdAt,
      updatedAt: createdAt
    });

    const laptop = await inventory.createLaptop({
      id: 'laptop-stable-id',
      serialNumber: 'SN-001',
      type: 'Business',
      ownershipType: 'RENTED',
      contractNo: 'CONTRACT-1',
      rentalContractId: 'rental-contract-id',
      purchaseDate: '2023-01-01',
      purchaseCost: 0,
      monthlyRentalCost: 125,
      rentalPriceOverride: true,
      rentalEndDate: '2027-01-01',
      warrantyUntil: '2026-01-01',
      model: 'Latitude',
      brandName: 'Dell',
      cpu: 'Core i7',
      storage: '512GB SSD',
      ram: '16GB',
      macAddress: '00:11:22:33:44:55',
      currentOs: 'Windows 11',
      officeVer: 'M365',
      hoDate: '2023-01-10',
      returnDate: '',
      employeeName: 'Jane Doe',
      department: 'Information Technology',
      status: 'IN_USE',
      notes: 'Loaner',
      companyId: company.id,
      siteId: site.id,
      departmentId: department.id,
      assignedUserId: employee.id
    });
    const pc = await inventory.createDesktopPC({
      pcNumber: 'PC-001',
      companyId: company.id,
      siteId: site.id,
      departmentId: department.id,
      assignedUserId: employee.id,
      sharedName: 'Build Station',
      status: 'MAINTENANCE'
    });
    const monitor = await inventory.createMonitor({
      monitorNumber: 'MON-001',
      serialNumber: 'MON-SN-1',
      type: 'IPS',
      model: 'UltraSharp',
      brandName: 'Dell',
      size: '27 inch',
      resolution: '4K',
      purchaseDate: '2024-01-01',
      warrantyUntil: '2027-01-01',
      status: 'IN_USE',
      departmentManaged: true,
      companyId: company.id,
      siteId: site.id,
      departmentId: department.id,
      assignedUserId: employee.id
    });
    const phone = await inventory.createDeskPhone({
      deviceCode: 'DP-001',
      model: 'IP Phone',
      purchaseDate: '2024-01-01',
      warrantyUntil: '2026-01-01',
      macAddress: 'AA:BB:CC:DD:EE:FF',
      phoneNumber: '1001',
      status: 'IN_STOCK',
      sharedName: 'Reception',
      departmentManaged: true,
      companyId: company.id,
      siteId: site.id,
      departmentId: department.id
    });

    assert.equal(employee.id, 'employee-stable-id');
    assert.equal(employee.createdAt, createdAt);
    assert.equal(employee.departmentId, department.id);
    assert.equal(laptop.id, 'laptop-stable-id');
    assert.equal(laptop.rentalPriceOverride, true);
    assert.equal(laptop.rentalContractId, 'rental-contract-id');
    assert.equal(laptop.assignedUserId, employee.id);
    assert.equal(laptop.returnDate, '');
    assert.equal(pc.sharedName, 'Build Station');
    assert.equal(pc.departmentId, department.id);
    assert.equal(monitor.departmentManaged, true);
    assert.equal(monitor.serialNumber, 'MON-SN-1');
    assert.equal(phone.phoneNumber, '1001');
    assert.equal(phone.departmentManaged, true);
    assert.equal((await inventory.listLaptops({ companyId: company.id })).length, 1);
    assert.equal((await inventory.listLaptops({ assignedUserId: employee.id }))[0].id, laptop.id);
    assert.equal((await inventory.listUsers({ departmentId: department.id }))[0].id, employee.id);

    const updated = await inventory.updateLaptop(laptop.id, { notes: 'Updated notes' });
    assert.equal(updated.createdAt, laptop.createdAt);
    assert.notEqual(updated.updatedAt, laptop.updatedAt);
    assert.equal(updated.notes, 'Updated notes');
    assert.equal((await inventory.getDeskPhone(phone.id)).id, phone.id);
    assert.equal(await inventory.deleteMonitor(monitor.id), true);
    assert.equal(await inventory.deleteMonitor(monitor.id), false);
    assert.equal(await inventory.getMonitor(monitor.id), null);
  } finally {
    sqlite.close();
  }
});

test('inventory repository rejects invalid and cross-organization records', async () => {
  const { sqlite, inventory, organization } = createRepositories();
  try {
    const { company, site, department } = await createOrganization(organization);
    const otherCompany = await organization.createCompany({
      code: 'OTHER',
      name: 'Other Corporation',
      shortName: 'Other'
    });
    const otherSite = await organization.createSite({
      companyId: otherCompany.id,
      code: 'OTHER-HQ',
      name: 'Other Office'
    });

    await assert.rejects(
      inventory.createUser({ employeeId: '  ', status: 'ACTIVE' }),
      { name: 'InventoryValidationError', message: /employeeId is required/ }
    );
    await assert.rejects(
      inventory.createUser({
        employeeId: 'EMP-INVALID',
        nationality: 'X'.repeat(65)
      }),
      InventoryValidationError
    );
    await assert.rejects(
      inventory.createUser({ employeeId: 'EMP-NULL-STATUS', status: null }),
      /status is required/
    );
    await assert.rejects(
      inventory.createUser({
        employeeId: 'EMP-BAD-DATE',
        startDate: '2024-02-31'
      }),
      /startDate must be a valid YYYY-MM-DD date/
    );
    await assert.rejects(
      inventory.createLaptop({
        serialNumber: 'SN-NEGATIVE',
        purchaseCost: -1
      }),
      /purchaseCost must be at least 0/
    );
    await assert.rejects(
      inventory.createLaptop({
        serialNumber: 'SN-BAD-STATUS',
        status: 'LOST'
      }),
      /status has an invalid value/
    );
    await assert.rejects(
      inventory.createDesktopPC({
        pcNumber: 'PC-WRONG-SITE',
        companyId: company.id,
        siteId: otherSite.id
      }),
      /siteId must belong to companyId/
    );
    await assert.rejects(
      inventory.createDesktopPC({
        pcNumber: 'PC-MISSING-COMPANY',
        companyId: 'not-a-company'
      }),
      /companyId does not reference an existing company/
    );
    await assert.rejects(
      inventory.createMonitor({
        monitorNumber: 'MON-MISSING-USER',
        assignedUserId: 'not-an-employee'
      }),
      /assignedUserId does not reference an existing user/
    );
    assert.equal(site.companyId, company.id);
    assert.equal(department.companyId, company.id);
  } finally {
    sqlite.close();
  }
});

test('inventory repository rejects duplicate business identifiers on create and update', async () => {
  const { sqlite, inventory } = createRepositories();
  try {
    await inventory.createUser({ employeeId: 'EMP-DUP' });
    await assert.rejects(
      inventory.createUser({ employeeId: 'EMP-DUP' }),
      { name: 'InventoryDuplicateError', field: 'employeeId' }
    );
    await inventory.createLaptop({ serialNumber: 'SN-DUP' });
    await assert.rejects(
      inventory.createLaptop({ serialNumber: 'SN-DUP' }),
      { name: 'InventoryDuplicateError', field: 'serialNumber' }
    );
    await inventory.createDesktopPC({ pcNumber: 'PC-DUP' });
    await assert.rejects(
      inventory.createDesktopPC({ pcNumber: 'PC-DUP' }),
      { name: 'InventoryDuplicateError', field: 'pcNumber' }
    );
    await inventory.createMonitor({ monitorNumber: 'MON-DUP' });
    await assert.rejects(
      inventory.createMonitor({ monitorNumber: 'MON-DUP' }),
      { name: 'InventoryDuplicateError', field: 'monitorNumber' }
    );
    await inventory.createDeskPhone({ deviceCode: 'DP-DUP' });
    await assert.rejects(
      inventory.createDeskPhone({ deviceCode: 'DP-DUP' }),
      { name: 'InventoryDuplicateError', field: 'deviceCode' }
    );

    const first = await inventory.createLaptop({ serialNumber: 'SN-FIRST' });
    await inventory.createLaptop({ serialNumber: 'SN-SECOND' });
    await assert.rejects(
      inventory.updateLaptop(first.id, { serialNumber: 'SN-SECOND' }),
      { name: 'InventoryDuplicateError', field: 'serialNumber' }
    );
  } finally {
    sqlite.close();
  }
});
