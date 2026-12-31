import type { Credential } from '../../src/types.js';
import { isValidDateOnly } from '../../src/lib/date-utils.js';
import {
  decryptCredentialPassword,
  encryptCredentialPassword
} from './credential-crypto.js';
import type { SqlDatabase, SqlValue } from './sql-database.js';

export class CredentialValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CredentialValidationError';
  }
}

type CredentialRow = Credential & {
  workspaceId: string;
};

const columns: Record<string, string> = {
  companyId: 'company_id',
  siteId: 'site_id',
  title: 'title',
  category: 'category',
  targetUrl: 'target_url',
  username: 'username',
  password: 'password',
  port: 'port',
  associatedDevice: 'associated_device',
  securityLevel: 'security_level',
  expiresAt: 'expires_at',
  notes: 'notes'
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function optionalText(value: unknown, key: string): string | null {
  if (value == null || value === '') return null;
  if (typeof value !== 'string') throw new CredentialValidationError(`${key} must be text`);
  return value.trim() || null;
}

export class CredentialRepository {
  constructor(
    private readonly database: SqlDatabase,
    private readonly workspaceId: string,
    private readonly encryptionKey?: string
  ) {}

  async list(filter: {
    search?: string;
    category?: string;
    securityLevel?: string;
  } = {}): Promise<Credential[]> {
    const conditions = ['workspace_id = ?'];
    const values: SqlValue[] = [this.workspaceId];
    if (filter.search?.trim()) {
      const search = `%${filter.search.trim()}%`;
      conditions.push('(LOWER(title) LIKE LOWER(?) OR LOWER(username) LIKE LOWER(?) OR LOWER(target_url) LIKE LOWER(?) OR LOWER(associated_device) LIKE LOWER(?))');
      values.push(search, search, search, search);
    }
    if (filter.category && filter.category !== 'ALL') {
      conditions.push('category = ?');
      values.push(filter.category);
    }
    if (filter.securityLevel && filter.securityLevel !== 'ALL') {
      conditions.push('security_level = ?');
      values.push(filter.securityLevel);
    }
    const rows = await this.database.all<CredentialRow>(
      `SELECT id, company_id AS companyId, site_id AS siteId, title, category,
              target_url AS targetUrl, username, password, port,
              associated_device AS associatedDevice, security_level AS securityLevel,
              expires_at AS expiresAt, notes, created_at AS createdAt, updated_at AS updatedAt,
              workspace_id AS workspaceId
       FROM password_credentials
       WHERE ${conditions.join(' AND ')}
       ORDER BY created_at DESC`,
      values
    );
    return Promise.all(rows.map(row => this.withDecryptedPassword(row)));
  }

  async get(id: string): Promise<Credential | null> {
    const row = await this.database.first<CredentialRow>(
      `SELECT id, company_id AS companyId, site_id AS siteId, title, category,
              target_url AS targetUrl, username, password, port,
              associated_device AS associatedDevice, security_level AS securityLevel,
              expires_at AS expiresAt, notes, created_at AS createdAt, updated_at AS updatedAt,
              workspace_id AS workspaceId
       FROM password_credentials WHERE id = ? AND workspace_id = ?`,
      [id, this.workspaceId]
    );
    return row ? this.withDecryptedPassword(row) : null;
  }

  async create(input: unknown): Promise<Credential> {
    if (!isRecord(input)) throw new CredentialValidationError('Thông tin credential không hợp lệ');
    const title = optionalText(input.title, 'title');
    const category = optionalText(input.category, 'category');
    const username = optionalText(input.username, 'username');
    if (!title || !category || !username || typeof input.password !== 'string') {
      throw new CredentialValidationError('Tiêu đề, phân loại, tên đăng nhập và mật khẩu là bắt buộc');
    }
    const password = await encryptCredentialPassword(input.password, this.encryptionKey);
    const id = typeof input.id === 'string' && input.id.trim() ? input.id.trim() : crypto.randomUUID();
    const now = new Date().toISOString();
    const values = this.valuesFromInput(input, {
      title,
      category,
      username,
      password,
      createdAt: now,
      updatedAt: now
    });
    await this.database.run(
      `INSERT INTO password_credentials
         (id, ${values.columns.join(', ')}, workspace_id, created_at, updated_at)
       VALUES (?, ${values.columns.map(() => '?').join(', ')}, ?, ?, ?)`,
      [id, ...values.values, this.workspaceId, now, now]
    );
    const created = await this.get(id);
    if (!created) throw new Error('Không thể tải credential vừa tạo');
    return created;
  }

  async update(id: string, input: unknown): Promise<Credential | null> {
    if (!isRecord(input)) throw new CredentialValidationError('Thông tin credential không hợp lệ');
    const current = await this.database.first<CredentialRow>(
      `SELECT id, company_id AS companyId, site_id AS siteId, title, category,
              target_url AS targetUrl, username, password, port,
              associated_device AS associatedDevice, security_level AS securityLevel,
              expires_at AS expiresAt, notes, created_at AS createdAt, updated_at AS updatedAt,
              workspace_id AS workspaceId
       FROM password_credentials WHERE id = ? AND workspace_id = ?`,
      [id, this.workspaceId]
    );
    if (!current) return null;
    const prepared: Record<string, unknown> = { ...current, ...input };
    if (typeof input.password === 'string') {
      prepared.password = await encryptCredentialPassword(input.password, this.encryptionKey);
    } else {
      prepared.password = current.password;
    }
    const updates = this.valuesFromInput(prepared);
    if (!updates.columns.length) return this.withDecryptedPassword(current);
    const now = new Date().toISOString();
    await this.database.run(
      `UPDATE password_credentials
       SET ${updates.columns.map(column => `${column} = ?`).join(', ')}, updated_at = ?
       WHERE id = ? AND workspace_id = ?`,
      [...updates.values, now, id, this.workspaceId]
    );
    return this.get(id);
  }

  async delete(id: string): Promise<boolean> {
    const result = await this.database.run(
      'DELETE FROM password_credentials WHERE id = ? AND workspace_id = ?',
      [id, this.workspaceId]
    );
    return result.changes > 0;
  }

  private valuesFromInput(
    input: Record<string, unknown>,
    required: Record<string, unknown> = {}
  ): { columns: string[]; values: SqlValue[] } {
    const prepared = { ...input, ...required };
    const keys = Object.keys(columns).filter(key => Object.hasOwn(prepared, key));
    const values: SqlValue[] = keys.map(key => {
      const value = prepared[key];
      if (key === 'title' || key === 'category' || key === 'username' || key === 'password') {
        const text = optionalText(value, key);
        if (!text) throw new CredentialValidationError(`${key} is required`);
        return text;
      }
      if (key === 'expiresAt') {
        if (value == null || value === '') return null;
        if (typeof value !== 'string' || !isValidDateOnly(value)) {
          throw new CredentialValidationError('expiresAt must be a valid YYYY-MM-DD date');
        }
        return value;
      }
      return optionalText(value, key);
    });
    return { columns: keys.map(key => columns[key]), values };
  }

  private async withDecryptedPassword(row: CredentialRow): Promise<Credential> {
    const { workspaceId: _workspaceId, ...credential } = row;
    return {
      ...credential,
      password: await decryptCredentialPassword(row.password, this.encryptionKey)
    };
  }
}
