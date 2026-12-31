import scryptPackage from 'scrypt-js';
import type { AdminAccount, AdminRole } from '../../src/types.js';
import type { SqlDatabase } from './sql-database.js';

const { scrypt } = scryptPackage;
const SCRYPT_N = 16_384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SCRYPT_KEY_LENGTH = 64;
const SCRYPT_SALT_LENGTH = 16;
const PBKDF2_ITERATIONS = 100_000;
const PBKDF2_KEY_BYTES = 32;
const PBKDF2_PREFIX = 'pbkdf2';
const SESSION_RENEW_WINDOW_MS = 20 * 60_000; // Only renew session when <= 20 min remain
const SESSION_TOKEN_BYTES = 48;
const encoder = new TextEncoder();

interface AccountRow {
  id: string;
  workspaceId: string | null;
  companyId: string | null;
  username: string;
  fullName: string | null;
  email: string | null;
  phone: string | null;
  role: string;
  status: string;
  passwordHash?: string | null;
  mustChangePassword: number;
  lastLogin: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

interface SessionAccountRow extends Omit<AccountRow, 'passwordHash'> {
  sessionExpiresAt?: string;
}

function randomHex(byteLength: number): string {
  const bytes = crypto.getRandomValues(new Uint8Array(byteLength));
  return Array.from(bytes, value => value.toString(16).padStart(2, '0')).join('');
}

function parseHex(value: string): Uint8Array | null {
  if (!/^(?:[0-9a-f]{2})+$/i.test(value)) return null;
  return Uint8Array.from(value.match(/.{2}/g)!, pair => Number.parseInt(pair, 16));
}

function constantTimeEqual(left: Uint8Array, right: Uint8Array): boolean {
  let difference = left.length ^ right.length;
  const length = Math.max(left.length, right.length);
  for (let index = 0; index < length; index += 1) {
    difference |= (left[index] ?? 0) ^ (right[index] ?? 0);
  }
  return difference === 0;
}

async function deriveScryptKey(password: string, salt: string): Promise<Uint8Array> {
  return scrypt(
    encoder.encode(password),
    encoder.encode(salt),
    SCRYPT_N,
    SCRYPT_R,
    SCRYPT_P,
    SCRYPT_KEY_LENGTH
  );
}

async function derivePbkdf2Key(
  password: string,
  salt: Uint8Array,
  iterations: number
): Promise<Uint8Array> {
  const baseKey = await crypto.subtle.importKey(
    'raw',
    encoder.encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
    baseKey,
    PBKDF2_KEY_BYTES * 8
  );
  return new Uint8Array(bits);
}

function isLegacyScryptHash(storedHash: string | null | undefined): boolean {
  return Boolean(storedHash && !storedHash.startsWith(`${PBKDF2_PREFIX}:`));
}

async function verifyPassword(password: string, storedHash: string | null | undefined): Promise<boolean> {
  if (!storedHash) return false;
  if (storedHash.startsWith(`${PBKDF2_PREFIX}:`)) {
    const [, rawIterations, saltHex, keyHex, ...extra] = storedHash.split(':');
    const iterations = Number(rawIterations);
    const salt = saltHex ? parseHex(saltHex) : null;
    const expectedKey = keyHex ? parseHex(keyHex) : null;
    if (
      extra.length > 0
      || !Number.isInteger(iterations)
      || iterations < 10_000
      || iterations > 200_000
      || !salt
      || !expectedKey
    ) {
      return false;
    }
    const actualKey = await derivePbkdf2Key(password, salt, iterations);
    return constantTimeEqual(expectedKey, actualKey);
  }

  // Legacy scrypt-js hash format (`saltHex32:keyHex128`) kept for backwards compatibility.
  const [salt, encodedKey, ...extra] = storedHash.split(':');
  const validEncoding = extra.length === 0
    && /^[0-9a-f]{32}$/i.test(salt || '')
    && /^[0-9a-f]{128}$/i.test(encodedKey || '');
  const effectiveSalt = validEncoding ? salt : '00000000000000000000000000000000';
  const expectedKey = validEncoding ? parseHex(encodedKey) : new Uint8Array(SCRYPT_KEY_LENGTH);
  const actualKey = await deriveScryptKey(password, effectiveSalt);
  return validEncoding && expectedKey !== null && constantTimeEqual(expectedKey, actualKey);
}

/** Hash new passwords using native Web Crypto PBKDF2-SHA256 (stays within Free Plan 10 ms CPU). */
async function hashPassword(password: string): Promise<string> {
  const saltBytes = crypto.getRandomValues(new Uint8Array(SCRYPT_SALT_LENGTH));
  const key = await derivePbkdf2Key(password, saltBytes, PBKDF2_ITERATIONS);
  const saltHex = Array.from(saltBytes, value => value.toString(16).padStart(2, '0')).join('');
  const keyHex = Array.from(key, value => value.toString(16).padStart(2, '0')).join('');
  return `${PBKDF2_PREFIX}:${PBKDF2_ITERATIONS}:${saltHex}:${keyHex}`;
}

function toAdminAccount(row: SessionAccountRow): AdminAccount {
  return {
    id: row.id,
    ...(row.workspaceId ? { workspaceId: row.workspaceId } : {}),
    ...(row.companyId ? { companyId: row.companyId } : {}),
    username: row.username,
    fullName: row.fullName ?? '',
    email: row.email ?? '',
    ...(row.phone ? { phone: row.phone } : {}),
    role: row.role as AdminRole,
    status: row.status as AdminAccount['status'],
    mustChangePassword: Boolean(row.mustChangePassword),
    ...(row.lastLogin ? { lastLogin: row.lastLogin } : {}),
    ...(row.notes ? { notes: row.notes } : {}),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt
  };
}

export type LoginResult =
  | { error: string }
  | { token: string; account: AdminAccount };

export type PasswordChangeResult =
  | { error: string }
  | { success: true };

export interface AdminAccountInput {
  username?: string;
  fullName?: string | null;
  email?: string | null;
  phone?: string | null;
  role?: AdminRole;
  status?: AdminAccount['status'];
  notes?: string | null;
  companyId?: string | null;
  password?: string;
}

export class AdminAccountInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AdminAccountInputError';
  }
}

export class AuthenticationService {
  constructor(private readonly database: SqlDatabase, private readonly workspaceId = 'legacy') {}

  async getAdminAccounts(): Promise<AdminAccount[]> {
    const accounts = await this.database.all<SessionAccountRow>(
      `SELECT id, workspace_id AS "workspaceId", company_id AS "companyId", username,
        full_name AS "fullName", email, phone, role, status,
        must_change_password AS "mustChangePassword",
        last_login AS "lastLogin", notes,
        created_at AS "createdAt", updated_at AS "updatedAt"
       FROM admin_accounts WHERE workspace_id = ?
       ORDER BY CASE role WHEN 'super_admin' THEN 1 WHEN 'admin' THEN 2 ELSE 3 END,
      created_at ASC`, [this.workspaceId]
    );
    return accounts.map(toAdminAccount);
  }

  async createAdminAccount(input: AdminAccountInput): Promise<AdminAccount> {
    const username = input.username?.trim();
    if (!username || username.length > 100) {
      throw new AdminAccountInputError('Tên đăng nhập phải có từ 1 đến 100 ký tự');
    }
    if (input.role !== undefined && !['user', 'admin', 'super_admin'].includes(input.role)) {
      throw new AdminAccountInputError('Vai trò tài khoản không hợp lệ');
    }
    if (input.status !== undefined && !['ACTIVE', 'INACTIVE'].includes(input.status)) {
      throw new AdminAccountInputError('Trạng thái tài khoản không hợp lệ');
    }
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const passwordHash = input.password ? await hashPassword(input.password) : null;
    await this.database.run(
      `INSERT INTO admin_accounts
        (id, workspace_id, company_id, username, full_name, email, phone, role, status,
         password_hash, notes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        this.workspaceId,
        input.companyId || null,
        username,
        input.fullName?.trim() || null,
        input.email?.trim() || null,
        input.phone?.trim() || null,
        input.role || 'user',
        input.status || 'ACTIVE',
        passwordHash,
        input.notes?.trim() || null,
        now,
        now
      ]
    );
    const account = await this.database.first<SessionAccountRow>(
      `SELECT id, workspace_id AS "workspaceId", company_id AS "companyId", username,
        full_name AS "fullName", email, phone, role, status,
        must_change_password AS "mustChangePassword",
        last_login AS "lastLogin", notes,
        created_at AS "createdAt", updated_at AS "updatedAt"
       FROM admin_accounts WHERE id = ? AND workspace_id = ?`,
      [id, this.workspaceId]
    );
    if (!account) throw new Error('Không thể tải tài khoản vừa tạo');
    return toAdminAccount(account);
  }

  async updateAdminAccount(id: string, input: AdminAccountInput): Promise<AdminAccount | null> {
    const columns: Record<keyof AdminAccountInput, string> = {
      username: 'username',
      fullName: 'full_name',
      email: 'email',
      phone: 'phone',
      role: 'role',
      status: 'status',
      notes: 'notes',
      companyId: 'company_id',
      password: 'password_hash'
    };
    if (input.role !== undefined && !['user', 'admin', 'super_admin'].includes(input.role)) {
      throw new AdminAccountInputError('Vai trò tài khoản không hợp lệ');
    }
    if (input.status !== undefined && !['ACTIVE', 'INACTIVE'].includes(input.status)) {
      throw new AdminAccountInputError('Trạng thái tài khoản không hợp lệ');
    }
    if (input.username !== undefined && (!input.username.trim() || input.username.length > 100)) {
      throw new AdminAccountInputError('Tên đăng nhập phải có từ 1 đến 100 ký tự');
    }

    const entries = Object.entries(input)
      .filter(([key, value]) => key in columns && value !== undefined)
      .filter(([key, value]) => key !== 'password' || Boolean(value));
    if (!entries.length) return null;

    const assignments: string[] = [];
    const values: (string | null)[] = [];
    for (const [key, value] of entries) {
      const column = columns[key as keyof AdminAccountInput];
      assignments.push(`${column} = ?`);
      values.push(key === 'password'
        ? await hashPassword(value as string)
        : typeof value === 'string' ? value.trim() || null : value as null);
    }
    assignments.push('updated_at = ?');
    values.push(new Date().toISOString(), id, this.workspaceId);
    const updated = await this.database.run(
      `UPDATE admin_accounts SET ${assignments.join(', ')} WHERE id = ? AND workspace_id = ?`,
      values
    );
    if (!updated.changes) return null;

    const account = await this.database.first<SessionAccountRow>(
      `SELECT id, workspace_id AS "workspaceId", company_id AS "companyId", username,
        full_name AS "fullName", email, phone, role, status,
        must_change_password AS "mustChangePassword",
        last_login AS "lastLogin", notes,
        created_at AS "createdAt", updated_at AS "updatedAt"
       FROM admin_accounts WHERE id = ? AND workspace_id = ?`,
      [id, this.workspaceId]
    );
    return account ? toAdminAccount(account) : null;
  }

  async updateAccountPermissions(
    id: string,
    input: {
      role?: AdminRole;
      companyId?: string | null;
      status?: 'ACTIVE' | 'INACTIVE';
      notes?: string | null;
      syncFromPortal?: boolean;
    }
  ): Promise<AdminAccount | null> {
    if (input.role !== undefined && !['user', 'admin', 'super_admin'].includes(input.role)) {
      throw new AdminAccountInputError('Vai trò tài khoản không hợp lệ');
    }
    if (input.status !== undefined && !['ACTIVE', 'INACTIVE'].includes(input.status)) {
      throw new AdminAccountInputError('Trạng thái tài khoản không hợp lệ');
    }
    const current = await this.database.first<SessionAccountRow & { portalRole?: AdminRole | null }>(
      `SELECT id, workspace_id AS "workspaceId", company_id AS "companyId", username,
        full_name AS "fullName", email, phone, role, status,
        must_change_password AS "mustChangePassword",
        last_login AS "lastLogin", notes,
        created_at AS "createdAt", updated_at AS "updatedAt",
        portal_role AS "portalRole"
       FROM admin_accounts WHERE id = ? AND workspace_id = ?`,
      [id, this.workspaceId]
    );
    if (!current) return null;

    const nextRole: AdminRole = input.syncFromPortal
      ? (current.portalRole || (current.role as AdminRole))
      : (input.role ?? (current.role as AdminRole));
    const nextStatus: 'ACTIVE' | 'INACTIVE' = input.status ?? (current.status as 'ACTIVE' | 'INACTIVE');
    const nextRoleOverride = input.syncFromPortal ? 0 : 1;

    // Never allow downgrading or suspending the last active super_admin in this workspace
    if (
      current.role === 'super_admin'
      && current.status === 'ACTIVE'
      && (nextRole !== 'super_admin' || nextStatus !== 'ACTIVE')
    ) {
      const otherSuperAdmins = await this.database.first<{ count: number }>(
        `SELECT COUNT(*) AS count FROM admin_accounts
         WHERE workspace_id = ? AND role = 'super_admin' AND status = 'ACTIVE' AND id <> ?`,
        [this.workspaceId, id]
      );
      if (Number(otherSuperAdmins?.count ?? 0) === 0) {
        throw new AdminAccountInputError(
          'Không thể hạ quyền hoặc khóa tài khoản Super Admin đang hoạt động duy nhất trong workspace.'
        );
      }
    }

    let nextCompanyId: string | null = nextRole === 'admin'
      ? (input.companyId !== undefined ? (input.companyId?.trim() || null) : (current.companyId || null))
      : null;

    if (nextRole === 'admin' && nextCompanyId) {
      const company = await this.database.first<{ id: string }>(
        'SELECT id FROM companies WHERE id = ? AND workspace_id = ?',
        [nextCompanyId, this.workspaceId]
      );
      if (!company) {
        throw new AdminAccountInputError('Công ty phụ trách không tồn tại trong workspace này');
      }
    }

    const nextNotes = input.notes !== undefined ? (input.notes?.trim() || null) : (current.notes || null);
    const nowIso = new Date().toISOString();

    await this.database.run(
      `UPDATE admin_accounts
       SET role = ?, company_id = ?, status = ?, notes = ?, role_override = ?, updated_at = ?
       WHERE id = ? AND workspace_id = ?`,
      [nextRole, nextCompanyId, nextStatus, nextNotes, nextRoleOverride, nowIso, id, this.workspaceId]
    );

    if (nextStatus === 'INACTIVE') {
      await this.database.run('DELETE FROM auth_sessions WHERE account_id = ?', [id]);
    }

    const updated = await this.database.first<SessionAccountRow>(
      `SELECT id, workspace_id AS "workspaceId", company_id AS "companyId", username,
        full_name AS "fullName", email, phone, role, status,
        must_change_password AS "mustChangePassword",
        last_login AS "lastLogin", notes,
        created_at AS "createdAt", updated_at AS "updatedAt"
       FROM admin_accounts WHERE id = ? AND workspace_id = ?`,
      [id, this.workspaceId]
    );
    return updated ? toAdminAccount(updated) : null;
  }

  async deleteAdminAccount(id: string): Promise<boolean> {
    const result = await this.database.run('DELETE FROM admin_accounts WHERE id = ? AND workspace_id = ?', [id, this.workspaceId]);
    return result.changes > 0;
  }

  async resetPassword(accountId: string, newPassword: string): Promise<{ success: boolean } | { error: string }> {
    const minimumLength = await this.getSecuritySettingNumber('password_min_length', 8, 8);
    if (!newPassword || newPassword.length < minimumLength || newPassword.length > 1024) {
      return { error: `Mật khẩu phải có ít nhất ${minimumLength} ký tự` };
    }
    const result = await this.database.run(
      `UPDATE admin_accounts
       SET password_hash = ?, must_change_password = 0, updated_at = ?
       WHERE id = ? AND workspace_id = ?`,
      [await hashPassword(newPassword), new Date().toISOString(), accountId, this.workspaceId]
    );
    return { success: result.changes === 1 };
  }

  async bootstrapInitialAdmin(username: string, password: string): Promise<void> {
    const bootstrap = await this.database.first<{ value: string }>(
      "SELECT value FROM app_meta WHERE key = 'initial_admin_bootstrap'"
    );
    if (bootstrap?.value !== 'pending') return;

    const existing = await this.database.first<{ count: number }>(
      'SELECT COUNT(*) AS count FROM admin_accounts'
    );
    if (existing && existing.count > 0) {
      await this.database.run(
        `UPDATE app_meta SET value = 'complete'
         WHERE key = 'initial_admin_bootstrap' AND value = 'pending'`
      );
      return;
    }

    if (!password) return;
    const normalizedUsername = username.trim();
    if (!normalizedUsername || normalizedUsername.length > 100) {
      throw new Error('PORTABLE_INITIAL_ADMIN_USERNAME must be 1-100 characters');
    }
    const minimumLength = await this.getSecuritySettingNumber('password_min_length', 8, 8);
    if (password.length < minimumLength || password.length > 1024) {
      throw new Error(`PORTABLE_INITIAL_ADMIN_PASSWORD must be ${minimumLength}-1024 characters`);
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const passwordHash = await hashPassword(password);
    await this.database.batch([
      {
        sql: `INSERT INTO admin_accounts
          (id, username, full_name, role, status, password_hash,
           must_change_password, created_at, updated_at)
          SELECT ?, ?, ?, 'super_admin', 'ACTIVE', ?, 1, ?, ?
          WHERE EXISTS (
            SELECT 1 FROM app_meta
            WHERE key = 'initial_admin_bootstrap' AND value = 'pending'
          )
          AND NOT EXISTS (SELECT 1 FROM admin_accounts)`,
        values: [id, normalizedUsername, normalizedUsername, passwordHash, now, now]
      },
      {
        sql: `UPDATE app_meta SET value = 'complete'
          WHERE key = 'initial_admin_bootstrap' AND value = 'pending'
          AND EXISTS (SELECT 1 FROM admin_accounts WHERE id = ?)`,
        values: [id]
      }
    ]);
  }

  async login(username: string, password: string): Promise<LoginResult> {
    const account = await this.database.first<AccountRow>(
      `SELECT id, workspace_id AS "workspaceId", company_id AS "companyId", username, full_name AS "fullName",
        email, phone, role, status, password_hash AS "passwordHash",
        must_change_password AS "mustChangePassword", last_login AS "lastLogin",
        notes, created_at AS "createdAt", updated_at AS "updatedAt"
       FROM admin_accounts WHERE workspace_id = ? AND lower(username) = lower(?)`,
      [this.workspaceId, username]
    );
    if (account?.status !== 'ACTIVE') {
      return { error: account ? 'Tài khoản đã bị ngưng hoạt động' : 'Tên đăng nhập hoặc mật khẩu không đúng' };
    }

    if (!(await verifyPassword(password, account.passwordHash))) {
      return { error: 'Tên đăng nhập hoặc mật khẩu không đúng' };
    }

    const token = randomHex(SESSION_TOKEN_BYTES);
    const now = new Date();
    const nowIso = now.toISOString();
    const timeoutMinutes = await this.getSecuritySettingNumber('session_timeout_minutes', 60, 1);
    const expiresIso = new Date(now.getTime() + timeoutMinutes * 60_000).toISOString();
    const upgradedHash = isLegacyScryptHash(account.passwordHash) ? await hashPassword(password) : null;
    await this.database.batch([
      {
        sql: `INSERT INTO auth_sessions (id, token, account_id, created_at, expires_at)
              VALUES (?, ?, ?, ?, ?)`,
        values: [crypto.randomUUID(), token, account.id, nowIso, expiresIso]
      },
      upgradedHash
        ? {
            sql: 'UPDATE admin_accounts SET password_hash = ?, last_login = ?, updated_at = ? WHERE id = ? AND workspace_id = ?',
            values: [upgradedHash, nowIso, nowIso, account.id, account.workspaceId || this.workspaceId]
          }
        : {
            sql: 'UPDATE admin_accounts SET last_login = ?, updated_at = ? WHERE id = ? AND workspace_id = ?',
            values: [nowIso, nowIso, account.id, account.workspaceId || this.workspaceId]
          },
      {
        sql: 'DELETE FROM auth_sessions WHERE rowid IN (SELECT rowid FROM auth_sessions WHERE expires_at < ? LIMIT 50)',
        values: [nowIso]
      }
    ]);

    const { passwordHash: _passwordHash, ...safeAccount } = account;
    return {
      token,
      account: toAdminAccount({ ...safeAccount, lastLogin: nowIso })
    };
  }

  async loginPortalUser(input: { email: string; name?: string | null; workspaceId?: string | null; workspaceRole?: string | null }): Promise<LoginResult> {
    const email = input.email.trim().toLowerCase();
    if (!email) return { error: 'SSO không cung cấp email người dùng' };
    const workspaceId = input.workspaceId?.trim() || 'legacy';
    const requestedRole: AdminRole = ['owner', 'admin'].includes(input.workspaceRole || '')
      ? 'super_admin'
      : input.workspaceRole === 'operator' ? 'admin' : 'user';
    let account = await this.database.first<AccountRow & { portalRole?: AdminRole | null; roleOverride?: number | null }>(
      `SELECT id, workspace_id AS "workspaceId", company_id AS "companyId", username, full_name AS "fullName",
        email, phone, role, status, password_hash AS "passwordHash",
        must_change_password AS "mustChangePassword", last_login AS "lastLogin",
        notes, created_at AS "createdAt", updated_at AS "updatedAt",
        portal_role AS "portalRole", role_override AS "roleOverride"
       FROM admin_accounts WHERE workspace_id = ? AND lower(email) = lower(?) LIMIT 1`,
      [workspaceId, email]
    );
    if (!account) {
      const base = email.split('@')[0].replace(/[^a-z0-9]+/gi, '_').replace(/^_+|_+$/g, '').slice(0, 40) || 'workspace_user';
      const username = `${base}_${randomHex(4)}`.slice(0, 100);
      const id = crypto.randomUUID();
      const now = new Date().toISOString();
      await this.database.run(
        `INSERT INTO admin_accounts
          (id, workspace_id, username, full_name, email, role, portal_role, role_override, status, notes, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 0, 'ACTIVE', ?, ?, ?)`,
        [id, workspaceId, username, input.name?.trim() || email, email, requestedRole, requestedRole, 'Created by CyberSMA workspace SSO', now, now]
      );
      account = await this.database.first<AccountRow & { portalRole?: AdminRole | null; roleOverride?: number | null }>(
        `SELECT id, workspace_id AS "workspaceId", company_id AS "companyId", username, full_name AS "fullName",
          email, phone, role, status, password_hash AS "passwordHash",
          must_change_password AS "mustChangePassword", last_login AS "lastLogin",
          notes, created_at AS "createdAt", updated_at AS "updatedAt",
          portal_role AS "portalRole", role_override AS "roleOverride"
         FROM admin_accounts WHERE id = ? AND workspace_id = ?`,
        [id, workspaceId]
      );
    }
    if (!account || account.status !== 'ACTIVE') return { error: 'Tài khoản IT Asset không hoạt động' };
    const storedPortalRole = account.portalRole || null;
    const hasLocalOverride = Number(account.roleOverride || 0) === 1;
    const portalRoleChanged = storedPortalRole !== null && requestedRole !== storedPortalRole;
    if (!hasLocalOverride || portalRoleChanged) {
      if (account.role !== requestedRole || storedPortalRole !== requestedRole || hasLocalOverride) {
        await this.database.run(
          'UPDATE admin_accounts SET role = ?, portal_role = ?, role_override = 0, updated_at = ? WHERE id = ? AND workspace_id = ?',
          [requestedRole, requestedRole, new Date().toISOString(), account.id, workspaceId]
        );
        account = { ...account, role: requestedRole, portalRole: requestedRole, roleOverride: 0 };
      }
    } else if (storedPortalRole !== requestedRole) {
      await this.database.run(
        'UPDATE admin_accounts SET portal_role = ?, updated_at = ? WHERE id = ? AND workspace_id = ?',
        [requestedRole, new Date().toISOString(), account.id, workspaceId]
      );
      account = { ...account, portalRole: requestedRole };
    }
    const token = randomHex(SESSION_TOKEN_BYTES);
    const now = new Date();
    const nowIso = now.toISOString();
    const timeoutMinutes = await this.getSecuritySettingNumber('session_timeout_minutes', 60, 1);
    await this.database.batch([
      {
        sql: `INSERT INTO auth_sessions (id, token, account_id, created_at, expires_at)
              VALUES (?, ?, ?, ?, ?)`,
        values: [crypto.randomUUID(), token, account.id, nowIso, new Date(now.getTime() + timeoutMinutes * 60_000).toISOString()]
      },
      {
        sql: 'UPDATE admin_accounts SET last_login = ?, updated_at = ? WHERE id = ? AND workspace_id = ?',
        values: [nowIso, nowIso, account.id, workspaceId]
      },
      {
        sql: 'DELETE FROM auth_sessions WHERE rowid IN (SELECT rowid FROM auth_sessions WHERE expires_at < ? LIMIT 50)',
        values: [nowIso]
      }
    ]);
    return { token, account: toAdminAccount({ ...account, lastLogin: nowIso }) };
  }

  async getSessionAccount(token: string): Promise<AdminAccount | null> {
    if (!/^[0-9a-f]{96}$/i.test(token)) return null;
    const now = new Date();
    const nowIso = now.toISOString();
    const account = await this.database.first<SessionAccountRow>(
      `SELECT a.id, a.workspace_id AS "workspaceId", a.company_id AS "companyId", a.username,
        a.full_name AS "fullName", a.email, a.phone, a.role, a.status,
        a.must_change_password AS "mustChangePassword",
        a.last_login AS "lastLogin", a.notes,
        a.created_at AS "createdAt", a.updated_at AS "updatedAt",
        s.expires_at AS "sessionExpiresAt"
       FROM auth_sessions s
       JOIN admin_accounts a ON a.id = s.account_id
       WHERE s.token = ? AND s.expires_at > ? AND a.status = 'ACTIVE'`,
      [token, nowIso]
    );
    if (!account) return null;

    // Only slide the session expiry when it is close to expiring so read-only
    // API calls consume 1 D1 read and 0 D1 writes instead of writing every request.
    const expiresMs = account.sessionExpiresAt ? Date.parse(account.sessionExpiresAt) : 0;
    const remainingMs = Number.isFinite(expiresMs) ? expiresMs - now.getTime() : 0;
    if (remainingMs <= SESSION_RENEW_WINDOW_MS) {
      const timeoutMinutes = await this.getSecuritySettingNumber('session_timeout_minutes', 60, 1);
      const renewed = await this.database.run(
        'UPDATE auth_sessions SET expires_at = ? WHERE token = ? AND expires_at > ?',
        [
          new Date(now.getTime() + timeoutMinutes * 60_000).toISOString(),
          token,
          nowIso
        ]
      );
      if (!renewed.changes) return null;
    }

    return toAdminAccount(account);
  }

  async logout(token: string): Promise<boolean> {
    if (!/^[0-9a-f]{96}$/i.test(token)) return false;
    const result = await this.database.run('DELETE FROM auth_sessions WHERE token = ?', [token]);
    return result.changes > 0;
  }

  async changePassword(
    accountId: string,
    currentPassword: string,
    newPassword: string
  ): Promise<PasswordChangeResult> {
    const account = await this.database.first<{
      passwordHash: string | null;
      mustChangePassword: number;
    }>(
      `SELECT password_hash AS "passwordHash",
        must_change_password AS "mustChangePassword"
       FROM admin_accounts WHERE id = ?`,
      [accountId]
    );
    if (!account) return { error: 'Không tìm thấy tài khoản' };
    if (!account.mustChangePassword && !(await verifyPassword(currentPassword, account.passwordHash))) {
      return { error: 'Mật khẩu hiện tại không đúng' };
    }

    const minimumLength = await this.getSecuritySettingNumber('password_min_length', 8, 8);
    if (!newPassword || newPassword.length < minimumLength) {
      return { error: `Mật khẩu mới phải có ít nhất ${minimumLength} ký tự` };
    }

    await this.database.run(
      `UPDATE admin_accounts
       SET password_hash = ?, must_change_password = 0, updated_at = ?
       WHERE id = ? AND workspace_id = ?`,
      [await hashPassword(newPassword), new Date().toISOString(), accountId, this.workspaceId]
    );
    return { success: true };
  }

  async updateAccountCompany(
    accountId: string,
    companyId: string | null
  ): Promise<{ companyId: string | null } | { error: string } | null> {
    if (companyId) {
      const company = await this.database.first<{ id: string }>(
        `SELECT id FROM companies WHERE id = ? AND workspace_id = ? AND status = 'ACTIVE'`,
        [companyId, this.workspaceId]
      );
      if (!company) return { error: 'Không tìm thấy công ty đang hoạt động' };
    }
    const result = await this.database.run(
      'UPDATE admin_accounts SET company_id = ?, updated_at = ? WHERE id = ? AND workspace_id = ?',
      [companyId, new Date().toISOString(), accountId, this.workspaceId]
    );
    if (!result.changes) return null;
    return { companyId };
  }

  private async getSecuritySettingNumber(
    key: string,
    fallback: number,
    minimum: number
  ): Promise<number> {
    const setting = await this.database.first<{ value: string | null }>(
      'SELECT setting_value AS value FROM system_settings WHERE setting_key = ? AND workspace_id = ?',
      [key, this.workspaceId]
    );
    const configured = Number(setting?.value);
    return Number.isFinite(configured) && configured >= minimum ? configured : fallback;
  }
}
