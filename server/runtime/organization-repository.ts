import type { SqlDatabase, SqlValue } from './sql-database.js';

export type OrganizationStatus = 'ACTIVE' | 'INACTIVE';

export interface Company {
  id: string;
  code: string;
  name: string;
  shortName: string;
  emailDomain: string;
  status: OrganizationStatus;
  createdAt: string;
  updatedAt: string;
}

export interface Site {
  id: string;
  companyId: string;
  code: string;
  name: string;
  address: string;
  status: OrganizationStatus;
  createdAt: string;
  updatedAt: string;
}

export interface Department {
  id: string;
  companyId: string;
  siteId?: string;
  code: string;
  name: string;
  status: OrganizationStatus;
  createdAt: string;
  updatedAt: string;
}

export interface CompanyInput {
  code: string;
  name: string;
  shortName: string;
  emailDomain?: string | null;
  status?: OrganizationStatus;
}

export interface SiteInput {
  companyId: string;
  code: string;
  name: string;
  address?: string | null;
  status?: OrganizationStatus;
}

export interface DepartmentInput {
  companyId: string;
  siteId?: string | null;
  code: string;
  name: string;
  status?: OrganizationStatus;
}

export class OrganizationValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'OrganizationValidationError';
  }
}

export class OrganizationInUseError extends Error {
  constructor() {
    super('Company is referenced by existing records');
    this.name = 'OrganizationInUseError';
  }
}

type CompanyRow = Omit<Company, 'emailDomain'> & { emailDomain: string | null };
type SiteRow = Omit<Site, 'address'> & { address: string | null };

const companyColumns = `
  id, code, name, short_name AS "shortName",
  email_domain AS "emailDomain", status,
  created_at AS "createdAt", updated_at AS "updatedAt"
`;

const siteColumns = `
  id, company_id AS "companyId", code, name, address, status,
  created_at AS "createdAt", updated_at AS "updatedAt"
`;

const departmentColumns = `
  id, company_id AS "companyId", site_id AS "siteId", code, name, status,
  created_at AS "createdAt", updated_at AS "updatedAt"
`;

function requiredText(value: unknown, field: string): string {
  if (typeof value !== 'string' || !value.trim()) {
    throw new OrganizationValidationError(`${field} is required`);
  }
  return value.trim();
}

function optionalText(value: unknown, field: string): string | null {
  if (value == null) return null;
  if (typeof value !== 'string') throw new OrganizationValidationError(`${field} must be text`);
  return value.trim() || null;
}

function validStatus(value: unknown): OrganizationStatus {
  if (value === 'ACTIVE' || value === 'INACTIVE') return value;
  throw new OrganizationValidationError('status must be ACTIVE or INACTIVE');
}

function asCompany(row: CompanyRow): Company {
  return { ...row, emailDomain: row.emailDomain ?? '' };
}

function asSite(row: SiteRow): Site {
  return { ...row, address: row.address ?? '' };
}

export class OrganizationRepository {
  constructor(private readonly database: SqlDatabase, private readonly workspaceId = 'legacy') {}

  async getCompanies(): Promise<Company[]> {
    const rows = await this.database.all<CompanyRow>(
      `SELECT ${companyColumns} FROM companies WHERE workspace_id = ? ORDER BY name`, [this.workspaceId]
    );
    return rows.map(asCompany);
  }

  async createCompany(input: CompanyInput): Promise<Company> {
    const id = crypto.randomUUID();
    const timestamp = new Date().toISOString();
    await this.database.run(
      `INSERT INTO companies
       (id, workspace_id, code, name, short_name, email_domain, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        this.workspaceId,
        requiredText(input.code, 'code'),
        requiredText(input.name, 'name'),
        requiredText(input.shortName, 'shortName'),
        optionalText(input.emailDomain, 'emailDomain'),
        input.status === undefined ? 'ACTIVE' : validStatus(input.status),
        timestamp,
        timestamp
      ]
    );
    const company = await this.database.first<CompanyRow>(
      `SELECT ${companyColumns} FROM companies WHERE id = ? AND workspace_id = ?`,
      [id, this.workspaceId]
    );
    if (!company) throw new Error('Created company could not be loaded');
    return asCompany(company);
  }

  async updateCompany(id: string, input: Partial<CompanyInput>): Promise<Company | null> {
    const updates: string[] = [];
    const values: SqlValue[] = [];
    if (input.code !== undefined) {
      updates.push('code = ?');
      values.push(requiredText(input.code, 'code'));
    }
    if (input.name !== undefined) {
      updates.push('name = ?');
      values.push(requiredText(input.name, 'name'));
    }
    if (input.shortName !== undefined) {
      updates.push('short_name = ?');
      values.push(requiredText(input.shortName, 'shortName'));
    }
    if (input.emailDomain !== undefined) {
      updates.push('email_domain = ?');
      values.push(optionalText(input.emailDomain, 'emailDomain'));
    }
    if (input.status !== undefined) {
      updates.push('status = ?');
      values.push(validStatus(input.status));
    }
    return this.update<CompanyRow, Company>(
      'companies',
      companyColumns,
      id,
      updates,
      values,
      asCompany
    );
  }

  async deleteCompany(id: string): Promise<boolean> {
    try {
      const result = await this.database.run('DELETE FROM companies WHERE id = ? AND workspace_id = ?', [id, this.workspaceId]);
      return result.changes > 0;
    } catch (error) {
      if (error instanceof Error && /FOREIGN KEY constraint failed/i.test(error.message)) {
        throw new OrganizationInUseError();
      }
      throw error;
    }
  }

  async getSites(companyId?: string): Promise<Site[]> {
    const rows = await this.database.all<SiteRow>(
      `SELECT ${siteColumns} FROM sites
       WHERE workspace_id = ?${companyId ? ' AND company_id = ?' : ''}
       ORDER BY name`,
      companyId ? [this.workspaceId, companyId] : [this.workspaceId]
    );
    return rows.map(asSite);
  }

  async createSite(input: SiteInput): Promise<Site> {
    const companyId = requiredText(input.companyId, 'companyId');
    const id = crypto.randomUUID();
    const timestamp = new Date().toISOString();
    await this.database.run(
      `INSERT INTO sites
       (id, workspace_id, company_id, code, name, address, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        this.workspaceId,
        companyId,
        requiredText(input.code, 'code'),
        requiredText(input.name, 'name'),
        optionalText(input.address, 'address'),
        input.status === undefined ? 'ACTIVE' : validStatus(input.status),
        timestamp,
        timestamp
      ]
    );
    const site = await this.database.first<SiteRow>(
      `SELECT ${siteColumns} FROM sites WHERE id = ? AND workspace_id = ?`,
      [id, this.workspaceId]
    );
    if (!site) throw new Error('Created site could not be loaded');
    return asSite(site);
  }

  async updateSite(id: string, input: Partial<Omit<SiteInput, 'companyId'>>): Promise<Site | null> {
    const updates: string[] = [];
    const values: SqlValue[] = [];
    if (input.code !== undefined) {
      updates.push('code = ?');
      values.push(requiredText(input.code, 'code'));
    }
    if (input.name !== undefined) {
      updates.push('name = ?');
      values.push(requiredText(input.name, 'name'));
    }
    if (input.address !== undefined) {
      updates.push('address = ?');
      values.push(optionalText(input.address, 'address'));
    }
    if (input.status !== undefined) {
      updates.push('status = ?');
      values.push(validStatus(input.status));
    }
    return this.update<SiteRow, Site>('sites', siteColumns, id, updates, values, asSite);
  }

  async deleteSite(id: string): Promise<boolean> {
    const results = await this.database.batch([
      { sql: 'UPDATE departments SET site_id = NULL WHERE site_id = ? AND workspace_id = ?', values: [id, this.workspaceId] },
      { sql: 'DELETE FROM sites WHERE id = ? AND workspace_id = ?', values: [id, this.workspaceId] }
    ]);
    return (results[1]?.changes ?? 0) > 0;
  }

  async getDepartments(companyId?: string, siteId?: string): Promise<Department[]> {
    const conditions: string[] = [];
    const values: SqlValue[] = [];
    if (companyId) {
      conditions.push('company_id = ?');
      values.push(companyId);
    }
    if (siteId) {
      conditions.push('site_id = ?');
      values.push(siteId);
    }
    const rows = await this.database.all<Department>(
      `SELECT ${departmentColumns} FROM departments
       WHERE workspace_id = ?${conditions.length ? ` AND ${conditions.join(' AND ')}` : ''}
       ORDER BY name`,
      [this.workspaceId, ...values]
    );
    return rows.map(row => ({ ...row, siteId: row.siteId || undefined }));
  }

  async createDepartment(input: DepartmentInput): Promise<Department> {
    const companyId = requiredText(input.companyId, 'companyId');
    const siteId = optionalText(input.siteId, 'siteId');
    if (siteId) await this.ensureSiteBelongsToCompany(siteId, companyId);
    const id = crypto.randomUUID();
    const timestamp = new Date().toISOString();
    await this.database.run(
      `INSERT INTO departments
       (id, workspace_id, company_id, site_id, code, name, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        this.workspaceId,
        companyId,
        siteId,
        requiredText(input.code, 'code'),
        requiredText(input.name, 'name'),
        input.status === undefined ? 'ACTIVE' : validStatus(input.status),
        timestamp,
        timestamp
      ]
    );
    const department = await this.database.first<Department>(
      `SELECT ${departmentColumns} FROM departments WHERE id = ? AND workspace_id = ?`,
      [id, this.workspaceId]
    );
    if (!department) throw new Error('Created department could not be loaded');
    return { ...department, siteId: department.siteId || undefined };
  }

  async updateDepartment(
    id: string,
    input: Partial<Omit<DepartmentInput, 'companyId'>>
  ): Promise<Department | null> {
    const existing = await this.database.first<{ companyId: string }>(
      'SELECT company_id AS "companyId" FROM departments WHERE id = ? AND workspace_id = ?',
      [id, this.workspaceId]
    );
    if (!existing) return null;

    const updates: string[] = [];
    const values: SqlValue[] = [];
    if (input.siteId !== undefined) {
      const siteId = optionalText(input.siteId, 'siteId');
      if (siteId) await this.ensureSiteBelongsToCompany(siteId, existing.companyId);
      updates.push('site_id = ?');
      values.push(siteId);
    }
    if (input.code !== undefined) {
      updates.push('code = ?');
      values.push(requiredText(input.code, 'code'));
    }
    if (input.name !== undefined) {
      updates.push('name = ?');
      values.push(requiredText(input.name, 'name'));
    }
    if (input.status !== undefined) {
      updates.push('status = ?');
      values.push(validStatus(input.status));
    }
    const row = await this.update<Department, Department>(
      'departments',
      departmentColumns,
      id,
      updates,
      values,
      department => ({ ...department, siteId: department.siteId || undefined })
    );
    return row;
  }

  async deleteDepartment(id: string): Promise<boolean> {
    const result = await this.database.run('DELETE FROM departments WHERE id = ? AND workspace_id = ?', [id, this.workspaceId]);
    return result.changes > 0;
  }

  private async ensureSiteBelongsToCompany(siteId: string, companyId: string): Promise<void> {
    const site = await this.database.first<{ id: string }>(
      'SELECT id FROM sites WHERE id = ? AND company_id = ? AND workspace_id = ?',
      [siteId, companyId, this.workspaceId]
    );
    if (!site) throw new OrganizationValidationError('siteId must belong to companyId');
  }

  private async update<TRow, T>(
    table: 'companies' | 'sites' | 'departments',
    columns: string,
    id: string,
    updates: string[],
    values: SqlValue[],
    map: (row: TRow) => T
  ): Promise<T | null> {
    updates.push('updated_at = ?');
    values.push(new Date().toISOString(), id, this.workspaceId);
    const result = await this.database.run(
      `UPDATE ${table} SET ${updates.join(', ')} WHERE id = ? AND workspace_id = ?`,
      values
    );
    if (!result.changes) return null;
    const row = await this.database.first<TRow>(
      `SELECT ${columns} FROM ${table} WHERE id = ? AND workspace_id = ?`,
      [id, this.workspaceId]
    );
    return row ? map(row) : null;
  }
}
