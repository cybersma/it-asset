import type {
  MailingEmailSearchResult,
  MailingExternalEmail,
  MailingList,
  MailingListMember,
  MailingListScope,
  UserStatus
} from '../../src/types.js';
import type { SqlDatabase } from './sql-database.js';

export class MailingValidationError extends Error {
  constructor(message: string, readonly statusCode = 400) {
    super(message);
    this.name = 'MailingValidationError';
  }
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function normalizeEmail(raw: unknown): string {
  return String(raw || '').trim().toLowerCase();
}

export interface MailingListRecord extends MailingList {
  emailDomain?: string;
}

export class MailingRepository {
  constructor(
    private readonly database: SqlDatabase,
    private readonly workspaceId = 'legacy'
  ) {}

  async listMailingLists(): Promise<MailingListRecord[]> {
    const rows = await this.database.all<{
      id: string;
      companyId: string;
      companyName: string | null;
      emailDomain: string | null;
      name: string;
      emailAddress: string;
      scope: MailingListScope;
      departmentId: string | null;
      departmentName: string | null;
      memberCount: number;
      createdAt: string;
      updatedAt: string;
    }>(
      `SELECT
         ml.id,
         ml.company_id AS companyId,
         c.name AS companyName,
         c.email_domain AS emailDomain,
         ml.name,
         ml.email_address AS emailAddress,
         ml.scope,
         ml.department_id AS departmentId,
         d.name AS departmentName,
         (SELECT COUNT(*) FROM mailing_list_members m WHERE m.mailing_list_id = ml.id AND m.workspace_id = ml.workspace_id) AS memberCount,
         ml.created_at AS createdAt,
         ml.updated_at AS updatedAt
       FROM mailing_lists ml
       LEFT JOIN companies c ON c.id = ml.company_id AND c.workspace_id = ml.workspace_id
       LEFT JOIN departments d ON d.id = ml.department_id AND d.workspace_id = ml.workspace_id
       WHERE ml.workspace_id = ?
       ORDER BY ml.scope ASC, lower(ml.name) ASC`,
      [this.workspaceId]
    );
    return rows.map(row => ({
      id: row.id,
      companyId: row.companyId,
      companyName: row.companyName || undefined,
      emailDomain: row.emailDomain || undefined,
      name: row.name,
      emailAddress: row.emailAddress,
      scope: row.scope,
      departmentId: row.departmentId || undefined,
      departmentName: row.departmentName || undefined,
      memberCount: Number(row.memberCount || 0),
      createdAt: row.createdAt,
      updatedAt: row.updatedAt
    }));
  }

  async getMailingListById(id: string): Promise<MailingListRecord | null> {
    const lists = await this.listMailingLists();
    return lists.find(item => item.id === id) || null;
  }

  async validateMailingListData(
    input: Record<string, unknown>,
    excludeId?: string
  ): Promise<{
    companyId: string;
    name: string;
    emailAddress: string;
    scope: MailingListScope;
    departmentId: string | null;
  }> {
    const name = String(input.name || '').trim();
    if (!name) throw new MailingValidationError('Tên mailing list là bắt buộc');

    const scope = input.scope === 'DEPARTMENT' ? 'DEPARTMENT' : input.scope === 'COMPANY' ? 'COMPANY' : null;
    if (!scope) throw new MailingValidationError('Phạm vi mailing list phải là COMPANY hoặc DEPARTMENT');

    const companyId = String(input.companyId || '').trim();
    if (!companyId) throw new MailingValidationError('Vui lòng chọn công ty cho mailing list');

    const company = await this.database.first<{ id: string; emailDomain: string | null }>(
      `SELECT id, email_domain AS emailDomain FROM companies WHERE id = ? AND workspace_id = ?`,
      [companyId, this.workspaceId]
    );
    if (!company) throw new MailingValidationError('Công ty không tồn tại trong workspace hiện tại');

    let departmentId: string | null = null;
    if (scope === 'DEPARTMENT') {
      const rawDeptId = String(input.departmentId || '').trim();
      if (!rawDeptId) throw new MailingValidationError('Mailing list theo phòng ban phải chọn phòng ban');
      const dept = await this.database.first<{ id: string; companyId: string }>(
        `SELECT id, company_id AS companyId FROM departments WHERE id = ? AND workspace_id = ?`,
        [rawDeptId, this.workspaceId]
      );
      if (!dept || dept.companyId !== companyId) {
        throw new MailingValidationError('Phòng ban không thuộc công ty đã chọn');
      }
      departmentId = dept.id;
    }

    let emailAddress = normalizeEmail(input.emailAddress);
    if (!emailAddress && company.emailDomain) {
      const domain = company.emailDomain.trim().replace(/^@/, '').toLowerCase();
      emailAddress = name.includes('@') ? name.toLowerCase() : `${name.toLowerCase()}@${domain}`;
    }
    if (!emailAddress || !EMAIL_PATTERN.test(emailAddress)) {
      throw new MailingValidationError('Địa chỉ email của mailing list không hợp lệ');
    }

    const existing = await this.database.first<{ id: string }>(
      `SELECT id FROM mailing_lists WHERE workspace_id = ? AND lower(email_address) = ?`,
      [this.workspaceId, emailAddress]
    );
    if (existing && existing.id !== excludeId) {
      throw new MailingValidationError(`Mailing list ${emailAddress} đã tồn tại`, 409);
    }

    return { companyId, name, emailAddress, scope, departmentId };
  }

  async createMailingList(input: Record<string, unknown>): Promise<MailingListRecord> {
    const validated = await this.validateMailingListData(input);
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    await this.database.run(
      `INSERT INTO mailing_lists
        (id, workspace_id, company_id, name, email_address, scope, department_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        this.workspaceId,
        validated.companyId,
        validated.name,
        validated.emailAddress,
        validated.scope,
        validated.departmentId,
        now,
        now
      ]
    );
    const created = await this.getMailingListById(id);
    if (!created) throw new Error('Could not load created mailing list');
    return created;
  }

  async updateMailingList(id: string, input: Record<string, unknown>): Promise<MailingListRecord | null> {
    const existing = await this.getMailingListById(id);
    if (!existing) return null;
    const merged = {
      companyId: input.companyId ?? existing.companyId,
      name: input.name ?? existing.name,
      emailAddress: input.emailAddress ?? existing.emailAddress,
      scope: input.scope ?? existing.scope,
      departmentId: input.scope === 'COMPANY' ? null : (input.departmentId ?? existing.departmentId ?? null)
    };
    const validated = await this.validateMailingListData(merged, id);
    const now = new Date().toISOString();
    await this.database.run(
      `UPDATE mailing_lists
       SET company_id = ?, name = ?, email_address = ?, scope = ?, department_id = ?, updated_at = ?
       WHERE id = ? AND workspace_id = ?`,
      [
        validated.companyId,
        validated.name,
        validated.emailAddress,
        validated.scope,
        validated.departmentId,
        now,
        id,
        this.workspaceId
      ]
    );
    return this.getMailingListById(id);
  }

  async deleteMailingList(id: string): Promise<boolean> {
    const result = await this.database.run(
      `DELETE FROM mailing_lists WHERE id = ? AND workspace_id = ?`,
      [id, this.workspaceId]
    );
    return result.changes > 0;
  }

  async getMembers(mailingListId: string): Promise<MailingListMember[]> {
    const rows = await this.database.all<{
      id: string;
      mailingListId: string;
      userId: string | null;
      externalEmailId: string | null;
      userEmail: string | null;
      userName: string | null;
      userDepartment: string | null;
      userStatus: UserStatus | null;
      userNotes: string | null;
      extEmail: string | null;
      extName: string | null;
      extNotes: string | null;
      addedAt: string;
    }>(
      `SELECT
         m.id,
         m.mailing_list_id AS mailingListId,
         m.user_id AS userId,
         m.external_email_id AS externalEmailId,
         u.email AS userEmail,
         u.full_name AS userName,
         u.department AS userDepartment,
         u.status AS userStatus,
         u.notes AS userNotes,
         e.email AS extEmail,
         e.display_name AS extName,
         e.notes AS extNotes,
         m.added_at AS addedAt
       FROM mailing_list_members m
       LEFT JOIN users u ON u.id = m.user_id AND u.workspace_id = m.workspace_id
       LEFT JOIN mailing_external_emails e ON e.id = m.external_email_id AND e.workspace_id = m.workspace_id
       WHERE m.mailing_list_id = ? AND m.workspace_id = ?
       ORDER BY lower(COALESCE(u.email, e.email, '')) ASC`,
      [mailingListId, this.workspaceId]
    );
    return rows.map(row => {
      const isUser = Boolean(row.userId);
      const trimmedUserEmail = String(row.userEmail || '').trim();
      const trimmedExtEmail = String(row.extEmail || '').trim();
      const trimmedUserName = String(row.userName || '').trim();
      const trimmedExtName = String(row.extName || '').trim();
      const email = (isUser ? trimmedUserEmail : trimmedExtEmail) || trimmedUserEmail || trimmedExtEmail || '';
      const displayName = (isUser ? trimmedUserName : trimmedExtName) || trimmedUserName || trimmedExtName || email;
      return {
        id: row.id,
        mailingListId: row.mailingListId,
        userId: row.userId || undefined,
        externalEmailId: row.externalEmailId || undefined,
        email,
        displayName,
        department: row.userDepartment || undefined,
        status: isUser ? (row.userStatus || 'ACTIVE') : 'EXTERNAL',
        notes: (isUser ? row.userNotes : row.extNotes) || undefined,
        addedAt: row.addedAt
      };
    });
  }

  async addMember(
    mailingListId: string,
    input: { email: string; userId?: string; displayName?: string; notes?: string }
  ): Promise<void> {
    const email = normalizeEmail(input.email);
    if (!email || !EMAIL_PATTERN.test(email)) {
      throw new MailingValidationError(`Email "${input.email}" không hợp lệ`);
    }
    const list = await this.getMailingListById(mailingListId);
    if (!list) throw new MailingValidationError('Không tìm thấy mailing list', 404);

    const now = new Date().toISOString();
    let userId: string | null = null;
    let externalEmailId: string | null = null;

    if (input.userId) {
      const user = await this.database.first<{ id: string; email: string | null }>(
        `SELECT id, email FROM users WHERE id = ? AND workspace_id = ?`,
        [input.userId, this.workspaceId]
      );
      if (!user || normalizeEmail(user.email) !== email) {
        throw new MailingValidationError('Email không khớp với nhân viên đã chọn');
      }
      userId = user.id;
    } else {
      const matchedUser = await this.database.first<{ id: string }>(
        `SELECT id FROM users WHERE workspace_id = ? AND lower(email) = ? LIMIT 1`,
        [this.workspaceId, email]
      );
      if (matchedUser) {
        userId = matchedUser.id;
      } else {
        const existingExt = await this.database.first<{ id: string }>(
          `SELECT id FROM mailing_external_emails WHERE workspace_id = ? AND lower(email) = ? LIMIT 1`,
          [this.workspaceId, email]
        );
        if (existingExt) {
          externalEmailId = existingExt.id;
        } else {
          externalEmailId = crypto.randomUUID();
          await this.database.run(
            `INSERT INTO mailing_external_emails
              (id, workspace_id, email, display_name, notes, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [
              externalEmailId,
              this.workspaceId,
              email,
              String(input.displayName || '').trim() || email.split('@')[0],
              String(input.notes || '').trim(),
              now,
              now
            ]
          );
        }
      }
    }

    await this.database.run(
      `INSERT OR IGNORE INTO mailing_list_members
        (id, workspace_id, mailing_list_id, user_id, external_email_id, added_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [crypto.randomUUID(), this.workspaceId, mailingListId, userId, externalEmailId, now]
    );
  }

  async removeMember(mailingListId: string, memberId: string): Promise<boolean> {
    const result = await this.database.run(
      `DELETE FROM mailing_list_members WHERE id = ? AND mailing_list_id = ? AND workspace_id = ?`,
      [memberId, mailingListId, this.workspaceId]
    );
    return result.changes > 0;
  }

  async removeMemberByEmail(mailingListId: string, rawEmail: string): Promise<number> {
    const email = normalizeEmail(rawEmail);
    const members = await this.getMembers(mailingListId);
    const matching = members.filter(member => normalizeEmail(member.email) === email);
    let removed = 0;
    for (const member of matching) {
      if (await this.removeMember(mailingListId, member.id)) removed += 1;
    }
    return removed;
  }

  async syncMembersFromList(mailingListId: string, emails: string[], removeMissing: boolean) {
    const list = await this.getMailingListById(mailingListId);
    if (!list) throw new MailingValidationError('Không tìm thấy mailing list', 404);

    const normalized = [...new Set(emails.map(normalizeEmail).filter(e => EMAIL_PATTERN.test(e)))];
    const current = await this.getMembers(mailingListId);
    const currentMap = new Map(current.map(m => [normalizeEmail(m.email), m]));
    const incomingSet = new Set(normalized);

    let addedCount = 0;
    for (const email of normalized) {
      if (!currentMap.has(email)) {
        await this.addMember(mailingListId, { email });
        addedCount += 1;
      }
    }

    let removedCount = 0;
    if (removeMissing) {
      for (const member of current) {
        if (!incomingSet.has(normalizeEmail(member.email))) {
          if (await this.removeMember(mailingListId, member.id)) removedCount += 1;
        }
      }
    }

    const updated = await this.getMembers(mailingListId);
    return {
      mailingListId: list.id,
      mailing: list.emailAddress,
      emails: updated.map(m => m.email),
      previousCount: current.length,
      syncedCount: updated.length,
      addedCount,
      removedCount
    };
  }

  async listExternalEmails(search = ''): Promise<MailingExternalEmail[]> {
    const query = search.trim().toLowerCase();
    const [externals, memberships] = await Promise.all([
      this.database.all<{
        id: string;
        email: string;
        displayName: string;
        notes: string;
        createdAt: string;
        updatedAt: string;
      }>(
        `SELECT id, email, display_name AS displayName, notes, created_at AS createdAt, updated_at AS updatedAt
         FROM mailing_external_emails
         WHERE workspace_id = ?
         ORDER BY lower(email) ASC`,
        [this.workspaceId]
      ),
      this.database.all<{
        externalEmailId: string;
        mailingListId: string;
        emailAddress: string;
      }>(
        `SELECT m.external_email_id AS externalEmailId, ml.id AS mailingListId, ml.email_address AS emailAddress
         FROM mailing_list_members m
         JOIN mailing_lists ml ON ml.id = m.mailing_list_id AND ml.workspace_id = m.workspace_id
         WHERE m.workspace_id = ? AND m.external_email_id IS NOT NULL`,
        [this.workspaceId]
      )
    ]);

    const byExtId = new Map<string, { ids: string[]; names: string[] }>();
    for (const row of memberships) {
      const entry = byExtId.get(row.externalEmailId) || { ids: [], names: [] };
      entry.ids.push(row.mailingListId);
      entry.names.push(row.emailAddress);
      byExtId.set(row.externalEmailId, entry);
    }

    return externals
      .filter(ext => !query || ext.email.toLowerCase().includes(query) || ext.displayName.toLowerCase().includes(query) || ext.notes.toLowerCase().includes(query))
      .map(ext => {
        const linked = byExtId.get(ext.id) || { ids: [], names: [] };
        return {
          id: ext.id,
          email: ext.email,
          displayName: ext.displayName,
          notes: ext.notes,
          mailingLists: linked.names,
          mailingListIds: linked.ids,
          createdAt: ext.createdAt,
          updatedAt: ext.updatedAt
        };
      });
  }

  async saveExternalEmail(input: Record<string, unknown>): Promise<MailingExternalEmail | null> {
    const email = normalizeEmail(input.email);
    if (!email || !EMAIL_PATTERN.test(email)) {
      throw new MailingValidationError('Địa chỉ email ngoài công ty không hợp lệ');
    }
    const displayName = String(input.displayName || '').trim() || email.split('@')[0];
    const notes = String(input.notes || '').trim();
    const id = typeof input.id === 'string' && input.id.trim() ? input.id.trim() : null;
    const now = new Date().toISOString();

    const conflict = await this.database.first<{ id: string }>(
      `SELECT id FROM mailing_external_emails WHERE workspace_id = ? AND lower(email) = ?`,
      [this.workspaceId, email]
    );
    if (conflict && conflict.id !== id) {
      throw new MailingValidationError(`Email ${email} đã tồn tại`, 409);
    }

    let targetId = id;
    if (id) {
      const existing = await this.database.first<{ id: string }>(
        `SELECT id FROM mailing_external_emails WHERE id = ? AND workspace_id = ?`,
        [id, this.workspaceId]
      );
      if (!existing) return null;
      await this.database.run(
        `UPDATE mailing_external_emails SET email = ?, display_name = ?, notes = ?, updated_at = ?
         WHERE id = ? AND workspace_id = ?`,
        [email, displayName, notes, now, id, this.workspaceId]
      );
    } else {
      targetId = crypto.randomUUID();
      await this.database.run(
        `INSERT INTO mailing_external_emails (id, workspace_id, email, display_name, notes, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [targetId, this.workspaceId, email, displayName, notes, now, now]
      );
    }

    const list = await this.listExternalEmails();
    return list.find(item => item.id === targetId) || null;
  }

  async deleteExternalEmail(id: string): Promise<boolean> {
    const result = await this.database.run(
      `DELETE FROM mailing_external_emails WHERE id = ? AND workspace_id = ?`,
      [id, this.workspaceId]
    );
    return result.changes > 0;
  }

  async searchMailingEmail(
    rawQuery: string,
    type?: 'EMPLOYEE' | 'EXTERNAL'
  ): Promise<MailingEmailSearchResult[]> {
    const query = rawQuery.trim().toLowerCase();
    const [lists, members, users, externals] = await Promise.all([
      this.listMailingLists(),
      this.database.all<{
        mailingListId: string;
        userId: string | null;
        externalEmailId: string | null;
      }>(
        `SELECT mailing_list_id AS mailingListId, user_id AS userId, external_email_id AS externalEmailId
         FROM mailing_list_members WHERE workspace_id = ?`,
        [this.workspaceId]
      ),
      type === 'EXTERNAL'
        ? Promise.resolve([])
        : this.database.all<{
          id: string;
          employeeId: string;
          fullName: string | null;
          email: string | null;
          department: string | null;
          status: UserStatus;
          notes: string | null;
        }>(
          `SELECT id, employee_id AS employeeId, full_name AS fullName, email, department, status, notes
           FROM users WHERE workspace_id = ? AND email IS NOT NULL AND trim(email) <> ''`,
          [this.workspaceId]
        ),
      type === 'EMPLOYEE'
        ? Promise.resolve([])
        : this.database.all<{
          id: string;
          email: string;
          displayName: string;
          notes: string;
        }>(
          `SELECT id, email, display_name AS displayName, notes
           FROM mailing_external_emails WHERE workspace_id = ?`,
          [this.workspaceId]
        )
    ]);

    const listMap = new Map(
      lists.map(list => [
        list.id,
        {
          id: list.id,
          name: list.name,
          emailAddress: list.emailAddress,
          scope: list.scope,
          departmentName: list.departmentName
        }
      ])
    );

    const userLists = new Map<string, MailingEmailSearchResult['mailingLists']>();
    const extLists = new Map<string, MailingEmailSearchResult['mailingLists']>();
    for (const member of members) {
      const list = listMap.get(member.mailingListId);
      if (!list) continue;
      if (member.userId) {
        const arr = userLists.get(member.userId) || [];
        arr.push(list);
        userLists.set(member.userId, arr);
      }
      if (member.externalEmailId) {
        const arr = extLists.get(member.externalEmailId) || [];
        arr.push(list);
        extLists.set(member.externalEmailId, arr);
      }
    }

    const results: MailingEmailSearchResult[] = [];
    for (const user of users) {
      const email = String(user.email || '').trim();
      const displayName = String(user.fullName || email);
      if (query && !email.toLowerCase().includes(query) && !displayName.toLowerCase().includes(query) && !user.employeeId.toLowerCase().includes(query)) {
        continue;
      }
      results.push({
        id: user.id,
        email,
        displayName,
        type: 'EMPLOYEE',
        employeeId: user.employeeId,
        department: user.department || undefined,
        status: user.status,
        notes: user.notes || undefined,
        mailingLists: userLists.get(user.id) || []
      });
    }

    for (const ext of externals) {
      if (query && !ext.email.toLowerCase().includes(query) && !ext.displayName.toLowerCase().includes(query)) {
        continue;
      }
      results.push({
        id: ext.id,
        email: ext.email,
        displayName: ext.displayName || ext.email,
        type: 'EXTERNAL',
        status: 'EXTERNAL',
        notes: ext.notes || undefined,
        mailingLists: extLists.get(ext.id) || []
      });
    }

    return results.sort((a, b) => a.email.localeCompare(b.email));
  }
}
