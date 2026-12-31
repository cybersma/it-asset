import type {
  Ticket,
  TicketAudit,
  TicketDeviceLock,
  TicketDeviceType,
  TicketDetail,
  TicketSummary,
  TicketTask
} from '../../src/types.js';
import type { SqlDatabase, SqlStatement, SqlValue } from './sql-database.js';
import {
  resolveTicketEmployeeInfo,
  stripHardcodedTaskIdentityParams,
  syncTemplateTicketText
} from '../../src/lib/ticket-employee-info.js';

type TicketFilter = {
  status?: string;
  priority?: string;
  category?: string;
  search?: string;
};

type TicketInput = Partial<Ticket> & {
  department?: string;
  tasks?: Partial<TicketTask>[];
};

type TicketArchiveSnapshot = {
  ticket: Ticket;
  tasks: TicketTask[];
  audit: TicketAudit[];
};

type ArchiveRow = {
  id: string;
  ticketCode: string;
  snapshotData: string | TicketArchiveSnapshot;
  archiveReason: string | null;
  archivedAt: string;
  archivedBy: string;
};

export class TicketCompletionError extends Error {
  constructor() {
    super('Không thể hoàn tất khi vẫn còn công việc chưa xác nhận xong');
    this.name = 'TicketCompletionError';
  }
}

const ticketColumns = `
  id, ticket_code AS "ticketCode", title, description, category, priority, status,
  created_by AS "createdBy", assigned_to AS "assignedTo", related_user_id AS "relatedUserId",
  employee_id AS "employeeId", full_name AS "fullName", username, email, department,
  company_id AS "companyId", last_working_date AS "lastWorkingDate",
  due_date AS "dueDate", scheduled_at AS "scheduledAt", started_at AS "startedAt",
  completed_at AS "completedAt", archived_at AS "archivedAt", notes,
  created_at AS "createdAt", updated_at AS "updatedAt"
`;

const taskColumns = `
  id, ticket_id AS "ticketId", title, task_type AS "taskType", status, action, params, result,
  scheduled_at AS "scheduledAt", executed_at AS "executedAt", executed_by AS "executedBy",
  sort_order AS "sortOrder", created_at AS "createdAt", updated_at AS "updatedAt"
`;

const auditColumns = `
  id, ticket_id AS "ticketId", timestamp, action,
  performed_by AS "performedBy", details
`;

function normalizeDate(value: string | null | undefined): string | undefined {
  if (!value) return undefined;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? value : parsed.toISOString();
}

function normalizeTicket(row: Ticket & Record<string, unknown>): Ticket {
  return {
    ...row,
    lastWorkingDate: normalizeDate(row.lastWorkingDate),
    dueDate: normalizeDate(row.dueDate),
    scheduledAt: normalizeDate(row.scheduledAt),
    startedAt: normalizeDate(row.startedAt),
    completedAt: normalizeDate(row.completedAt),
    archivedAt: normalizeDate(row.archivedAt),
    createdAt: normalizeDate(row.createdAt) ?? row.createdAt,
    updatedAt: normalizeDate(row.updatedAt) ?? row.updatedAt
  };
}

function parseJsonObject(value: unknown): Record<string, any> | undefined {
  if (value == null || value === '') return undefined;
  if (typeof value !== 'string') return value as Record<string, any>;
  try {
    return JSON.parse(value) as Record<string, any>;
  } catch {
    return undefined;
  }
}

function normalizeTask(row: TicketTask & Record<string, unknown>): TicketTask {
  return {
    ...row,
    params: parseJsonObject(row.params),
    result: parseJsonObject(row.result),
    scheduledAt: normalizeDate(row.scheduledAt),
    executedAt: normalizeDate(row.executedAt),
    createdAt: normalizeDate(row.createdAt) ?? row.createdAt,
    updatedAt: normalizeDate(row.updatedAt) ?? row.updatedAt
  };
}

function normalizeAudit(row: TicketAudit): TicketAudit {
  return { ...row, timestamp: normalizeDate(row.timestamp) ?? row.timestamp };
}

function jsonValue(value: unknown): SqlValue {
  return value == null ? null : JSON.stringify(value);
}

function timestamp(value?: string): string | null {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? value : parsed.toISOString();
}

export class TicketRepository {
  constructor(private readonly database: SqlDatabase, private readonly workspaceId = 'legacy') {}

  async getTickets(filter: TicketFilter = {}): Promise<Ticket[]> {
    const conditions: string[] = ['ticket.workspace_id = ?'];
    const values: SqlValue[] = [this.workspaceId];
    if (filter.status) {
      conditions.push('ticket.status = ?');
      values.push(filter.status);
    }
    if (filter.priority) {
      conditions.push('ticket.priority = ?');
      values.push(filter.priority);
    }
    if (filter.category) {
      conditions.push('ticket.category = ?');
      values.push(filter.category);
    }
    if (filter.search) {
      conditions.push(`(
        lower(ticket.title) LIKE lower(?) OR
        lower(ticket.ticket_code) LIKE lower(?) OR
        lower(COALESCE(ticket.assigned_to, '')) LIKE lower(?)
      )`);
      const search = `%${filter.search}%`;
      values.push(search, search, search);
    }
    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const rows = await this.database.all<Ticket & Record<string, unknown>>(
      `SELECT ${ticketColumns},
        (SELECT COUNT(*) FROM it_ticket_tasks task
         WHERE task.ticket_id = ticket.id AND task.status = 'FAILED') AS "failedTaskCount"
       FROM it_tickets ticket ${where}
       ORDER BY ticket.created_at DESC`,
      values
    );
    return rows.map(normalizeTicket);
  }

  async getTicket(id: string): Promise<Ticket | null> {
    const row = await this.database.first<Ticket & Record<string, unknown>>(
      `SELECT ${ticketColumns} FROM it_tickets WHERE id = ? AND workspace_id = ?`,
      [id, this.workspaceId]
    );
    return row ? normalizeTicket(row) : null;
  }

  async getTicketById(
    id: string,
    { includeAudit = true, auditLimit }: { includeAudit?: boolean; auditLimit?: number } = {}
  ): Promise<TicketDetail | null> {
    const ticket = await this.getTicket(id);
    if (!ticket) return null;
    const [taskRows, audit] = await Promise.all([
      this.database.all<TicketTask & Record<string, unknown>>(
        `SELECT ${taskColumns} FROM it_ticket_tasks WHERE ticket_id = ? AND workspace_id = ? ORDER BY sort_order, created_at`,
        [id, this.workspaceId]
      ),
      this.readAudit(id, includeAudit, auditLimit)
    ]);
    return {
      ...ticket,
      tasks: taskRows.map(normalizeTask),
      audit: audit.items,
      ...(auditLimit !== undefined ? { auditHasMore: audit.hasMore } : {})
    };
  }

  private async readAudit(ticketId: string, includeAudit: boolean, limit?: number) {
    if (!includeAudit) return { items: [], hasMore: false };
    if (limit !== undefined) return this.getTicketAuditPage(ticketId, 0, limit);
    const rows = await this.database.all<TicketAudit>(
      `SELECT ${auditColumns} FROM it_ticket_audit WHERE ticket_id = ? AND workspace_id = ? ORDER BY timestamp, id`,
      [ticketId, this.workspaceId]
    );
    return { items: rows.map(normalizeAudit), hasMore: false };
  }

  async getTicketAuditPage(ticketId: string, offset: number, limit: number) {
    const rows = await this.database.all<TicketAudit>(
      `SELECT ${auditColumns} FROM it_ticket_audit
       WHERE ticket_id = ? AND workspace_id = ?
       ORDER BY timestamp DESC, id DESC
       LIMIT ? OFFSET ?`,
      [ticketId, this.workspaceId, limit + 1, offset]
    );
    return {
      items: rows.slice(0, limit).reverse().map(normalizeAudit),
      hasMore: rows.length > limit
    };
  }

  async getDeviceLocks(): Promise<TicketDeviceLock[]> {
    const rows = await this.database.all<{
      ticketId: string;
      ticketCode: string;
      taskId: string;
      ticketTitle: string;
      taskTitle: string;
      status: string;
      action: string | null;
      params: unknown;
    }>(
      `SELECT ticket.id AS "ticketId", ticket.ticket_code AS "ticketCode",
          task.id AS "taskId", ticket.title AS "ticketTitle", task.title AS "taskTitle",
          task.status, task.action, task.params
       FROM it_ticket_tasks task
       JOIN it_tickets ticket ON ticket.id = task.ticket_id
       WHERE ticket.workspace_id = ? AND ticket.status <> 'ARCHIVED'
         AND (
           task.status IN ('PENDING', 'SCHEDULED', 'RUNNING')
           OR EXISTS (
             SELECT 1 FROM it_ticket_tasks device_update
             WHERE device_update.ticket_id = task.ticket_id
               AND device_update.action = 'update_device_info'
               AND device_update.status NOT IN ('DONE', 'SKIPPED')
           )
         )
       ORDER BY ticket.created_at, task.sort_order, task.created_at`, [this.workspaceId]
    );
    const lockByAsset = new Map<string, TicketDeviceLock>();
    const addLock = (
      row: typeof rows[number],
      assetType: TicketDeviceType,
      rawAssetId: unknown,
      taskId = row.taskId,
      taskTitle = row.taskTitle
    ) => {
      const assetId = typeof rawAssetId === 'string' ? rawAssetId.trim() : '';
      if (!assetId) return;
      const key = `${assetType}:${assetId}`;
      if (!lockByAsset.has(key)) {
        lockByAsset.set(key, {
          assetType,
          assetId,
          ticketId: row.ticketId,
          taskId,
          ticketCode: row.ticketCode,
          ticketTitle: row.ticketTitle,
          taskTitle
        });
      }
    };
    const addTaskDeviceLocks = (
      row: typeof rows[number],
      taskId = row.taskId,
      taskTitle = row.taskTitle
    ) => {
      const params = parseJsonObject(row.params) || {};
      if (params.computerAssetId) {
        addLock(
          row,
          String(params.computerType || '').toLowerCase() === 'laptop' ? 'laptop' : 'pc',
          params.computerAssetId,
          taskId,
          taskTitle
        );
      }
      if (params.monitorAssetId) {
        addLock(row, 'monitor', params.monitorAssetId, taskId, taskTitle);
      }
      if (params.deskPhoneAssetId) {
        addLock(row, 'desk_phone', params.deskPhoneAssetId, taskId, taskTitle);
      }
      if (Array.isArray(params.devices)) {
        for (const device of params.devices) {
          const assetType = String(device?.type || '').toLowerCase();
          if (assetType === 'laptop' || assetType === 'pc'
            || assetType === 'monitor' || assetType === 'desk_phone') {
            addLock(row, assetType, device.id, taskId, taskTitle);
          }
        }
      }
    };
    const rowsByTicket = new Map<string, typeof rows>();
    for (const row of rows) {
      const ticketRows = rowsByTicket.get(row.ticketId) || [];
      ticketRows.push(row);
      rowsByTicket.set(row.ticketId, ticketRows);
      if (['PENDING', 'SCHEDULED', 'RUNNING'].includes(row.status)) {
        addTaskDeviceLocks(row);
      }
    }
    for (const updateTask of rows.filter(row =>
      row.action === 'update_device_info' && !['DONE', 'SKIPPED'].includes(row.status)
    )) {
      for (const ticketTask of rowsByTicket.get(updateTask.ticketId) || []) {
        addTaskDeviceLocks(ticketTask, updateTask.taskId, updateTask.taskTitle);
      }
    }
    return [...lockByAsset.values()];
  }

  async createTicket(data: TicketInput): Promise<TicketDetail | null> {
    const now = new Date().toISOString();
    const id = crypto.randomUUID();
    const ticketYear = now.slice(0, 4);
    const codePattern = `TCK-${ticketYear}-%`;
    const tasks = Array.isArray(data.tasks) ? data.tasks : [];
    const statements: SqlStatement[] = [
      {
        sql: `INSERT INTO it_tickets (
          id, workspace_id, ticket_code, title, description, category, priority, status, created_by,
          assigned_to, related_user_id, employee_id, full_name, username, email, department,
          company_id, last_working_date, due_date,
          scheduled_at, notes, created_at, updated_at
        ) VALUES (
          ?, ?, 'TCK-' || ? || '-' || printf('%04d', COALESCE((
            SELECT MAX(CAST(substr(ticket_code, 10) AS INTEGER))
            FROM it_tickets WHERE ticket_code LIKE ? AND workspace_id = ?
          ), 0) + 1),
          ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
        )`,
        values: [
          id, this.workspaceId, ticketYear, codePattern, this.workspaceId, data.title || 'Ticket mới', data.description ?? null,
          data.category || 'OTHER', data.priority || 'MEDIUM', data.status || 'DRAFT',
          data.createdBy || null, data.assignedTo || null, data.relatedUserId || null,
          data.employeeId?.trim() || null,
          data.fullName?.trim() || null,
          data.username?.trim().toLowerCase() || null,
          data.email?.trim().toLowerCase() || null,
          data.department?.trim() || null,
          data.companyId || null, timestamp(data.lastWorkingDate), timestamp(data.dueDate),
          timestamp(data.scheduledAt), data.notes || null, now, now
        ]
      },
      {
        sql: `INSERT INTO it_ticket_audit (id, workspace_id, ticket_id, timestamp, action, performed_by, details)
              VALUES (?, ?, ?, ?, 'CREATE', ?, ?)`,
        values: [
          crypto.randomUUID(), this.workspaceId, id, now, data.createdBy || 'SysAdmin',
          `Tạo ticket: ${data.title || 'Ticket mới'}`
        ]
      }
    ];
    tasks.forEach((task, index) => {
      statements.push({
        sql: `INSERT INTO it_ticket_tasks (
          id, workspace_id, ticket_id, title, task_type, status, action, params, scheduled_at,
          sort_order, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        values: [
          task.id || crypto.randomUUID(), this.workspaceId, id, task.title || 'Task', task.taskType || 'MANUAL',
          task.taskType === 'AUTO' ? (task.scheduledAt ? 'SCHEDULED' : 'PENDING') : 'PENDING',
          task.action || null, jsonValue(task.params), timestamp(task.scheduledAt),
          index, now, now
        ]
      });
    });
    await this.database.batch(statements);
    return this.getTicketById(id);
  }

  async updateTicket(id: string, updates: Partial<Ticket>, performedBy = 'SysAdmin'): Promise<Ticket | null> {
    const currentDetail = await this.getTicketById(id, { includeAudit: false });
    if (!currentDetail) return null;

    const normalizeOptionalText = (value: unknown): string | null => {
      if (value === null || value === undefined) return null;
      const trimmed = String(value).trim();
      return trimmed || null;
    };
    const normalizeOptionalIdentity = (value: unknown): string | null => {
      const trimmed = normalizeOptionalText(value);
      return trimmed ? trimmed.toLowerCase() : null;
    };

    const normalizedUpdates: Record<string, unknown> = {
      ...updates,
      ...(updates.employeeId !== undefined ? { employeeId: normalizeOptionalText(updates.employeeId) } : {}),
      ...(updates.fullName !== undefined ? { fullName: normalizeOptionalText(updates.fullName) } : {}),
      ...(updates.username !== undefined ? { username: normalizeOptionalIdentity(updates.username) } : {}),
      ...(updates.email !== undefined ? { email: normalizeOptionalIdentity(updates.email) } : {}),
      ...(updates.department !== undefined ? { department: normalizeOptionalText(updates.department) } : {})
    };

    const basicInfoFields = ['employeeId', 'fullName', 'username', 'email', 'department'] as const;
    const hasBasicInfoUpdate = basicInfoFields.some(field => normalizedUpdates[field] !== undefined);
    const previousInfo = resolveTicketEmployeeInfo(currentDetail, currentDetail.tasks);
    const nextInfo = {
      employeeId: normalizedUpdates.employeeId !== undefined ? (normalizedUpdates.employeeId as string | null || undefined) : previousInfo.employeeId,
      fullName: normalizedUpdates.fullName !== undefined ? (normalizedUpdates.fullName as string | null || undefined) : previousInfo.fullName,
      username: normalizedUpdates.username !== undefined ? (normalizedUpdates.username as string | null || undefined) : previousInfo.username,
      email: normalizedUpdates.email !== undefined ? (normalizedUpdates.email as string | null || undefined) : previousInfo.email,
      department: normalizedUpdates.department !== undefined ? (normalizedUpdates.department as string | null || undefined) : previousInfo.department
    };

    if (hasBasicInfoUpdate && normalizedUpdates.title === undefined && normalizedUpdates.description === undefined) {
      const templateText = syncTemplateTicketText(
        { title: currentDetail.title, description: currentDetail.description },
        previousInfo,
        nextInfo,
        currentDetail.tasks
      );
      if (templateText.title !== undefined) normalizedUpdates.title = templateText.title;
      if (templateText.description !== undefined) normalizedUpdates.description = templateText.description;
    }

    const allowed: Array<[keyof Ticket, string]> = [
      ['title', 'title'], ['description', 'description'], ['category', 'category'],
      ['priority', 'priority'], ['assignedTo', 'assigned_to'], ['createdBy', 'created_by'],
      ['relatedUserId', 'related_user_id'], ['employeeId', 'employee_id'],
      ['fullName', 'full_name'], ['username', 'username'], ['email', 'email'],
      ['department', 'department'], ['companyId', 'company_id'],
      ['lastWorkingDate', 'last_working_date'],
      ['dueDate', 'due_date'], ['scheduledAt', 'scheduled_at'], ['notes', 'notes']
    ];
    const sets: string[] = [];
    const values: SqlValue[] = [];
    for (const [key, column] of allowed) {
      const value = normalizedUpdates[key];
      if (value !== undefined) {
        sets.push(`${column} = ?`);
        values.push(key === 'lastWorkingDate' || key === 'dueDate' || key === 'scheduledAt' ? timestamp(value as string) : value as SqlValue);
      }
    }
    if (!sets.length) {
      const row = await this.database.first<Ticket & Record<string, unknown>>(
        `SELECT ${ticketColumns} FROM it_tickets WHERE id = ? AND workspace_id = ?`, [id, this.workspaceId]
      );
      return row ? normalizeTicket(row) : null;
    }
    sets.push('updated_at = ?');
    values.push(new Date().toISOString(), id, this.workspaceId);
    await this.database.run(`UPDATE it_tickets SET ${sets.join(', ')} WHERE id = ? AND workspace_id = ?`, values);

    if (hasBasicInfoUpdate) {
      const now = new Date().toISOString();
      for (const task of currentDetail.tasks) {
        if (task.status === 'DONE' || task.status === 'RUNNING') continue;
        if (!task.params) continue;
        const stripped = stripHardcodedTaskIdentityParams(task.action, task.params);
        if (JSON.stringify(stripped) !== JSON.stringify(task.params)) {
          await this.database.run(
            `UPDATE it_ticket_tasks SET params = ?, updated_at = ? WHERE id = ? AND workspace_id = ?`,
            [stripped ? JSON.stringify(stripped) : null, now, task.id, this.workspaceId]
          );
        }
      }

      const changes = basicInfoFields
        .filter(field => {
          const prevVal = previousInfo[field] || '';
          const nextVal = nextInfo[field] || '';
          return normalizedUpdates[field] !== undefined && prevVal !== nextVal;
        })
        .map(field => `${field}: "${previousInfo[field] || '—'}" → "${nextInfo[field] || '—'}"`);
      if (changes.length > 0) {
        await this.addAudit(
          id,
          'UPDATE',
          performedBy || 'SysAdmin',
          `Cập nhật thông tin cơ bản: ${changes.join(', ')}`
        );
      }
    }

    const row = await this.database.first<Ticket & Record<string, unknown>>(
      `SELECT ${ticketColumns} FROM it_tickets WHERE id = ? AND workspace_id = ?`, [id, this.workspaceId]
    );
    return row ? normalizeTicket(row) : null;
  }

  async addTask(ticketId: string, task: Partial<TicketTask>): Promise<TicketTask | null> {
    const parent = await this.database.first<{ id: string }>(
      'SELECT id FROM it_tickets WHERE id = ? AND workspace_id = ?', [ticketId, this.workspaceId]
    );
    if (!parent) return null;
    const now = new Date().toISOString();
    const id = task.id || crypto.randomUUID();
    const taskType = task.taskType || 'MANUAL';
    const taskStatus = taskType === 'AUTO' && task.scheduledAt ? 'SCHEDULED' : 'PENDING';
    const sortOrder = task.sortOrder ?? await this.nextTaskOrder(ticketId);
    await this.database.run(
        `INSERT INTO it_ticket_tasks (
        id, workspace_id, ticket_id, title, task_type, status, action, params, scheduled_at,
        sort_order, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id, this.workspaceId, ticketId, task.title || 'Task', taskType, taskStatus, task.action || null,
        jsonValue(task.params), timestamp(task.scheduledAt), sortOrder, now, now
      ]
    );
    return this.getTaskById(id);
  }

  async getTaskById(taskId: string): Promise<TicketTask | null> {
    const row = await this.database.first<TicketTask & Record<string, unknown>>(
      `SELECT ${taskColumns} FROM it_ticket_tasks WHERE id = ? AND workspace_id = ?`, [taskId, this.workspaceId]
    );
    return row ? normalizeTask(row) : null;
  }

  async updateTask(taskId: string, updates: Partial<TicketTask>): Promise<TicketTask | null> {
    const allowed: Array<[keyof TicketTask, string]> = [
      ['title', 'title'], ['taskType', 'task_type'], ['status', 'status'], ['action', 'action'],
      ['params', 'params'], ['result', 'result'], ['scheduledAt', 'scheduled_at'],
      ['executedAt', 'executed_at'], ['executedBy', 'executed_by'], ['sortOrder', 'sort_order']
    ];
    const sets: string[] = [];
    const values: SqlValue[] = [];
    for (const [key, column] of allowed) {
      const value = updates[key];
      if (value === undefined) continue;
      sets.push(`${column} = ?`);
      if (key === 'params' || key === 'result') values.push(jsonValue(value));
      else if (key === 'scheduledAt' || key === 'executedAt') values.push(timestamp(value as string));
      else values.push(value as SqlValue);
    }
    if (!sets.length) return null;
    sets.push('updated_at = ?');
    values.push(new Date().toISOString(), taskId, this.workspaceId);
    await this.database.run(`UPDATE it_ticket_tasks SET ${sets.join(', ')} WHERE id = ? AND workspace_id = ?`, values);
    return this.getTaskById(taskId);
  }

  async deleteTask(taskId: string): Promise<boolean> {
    const result = await this.database.run('DELETE FROM it_ticket_tasks WHERE id = ? AND workspace_id = ?', [taskId, this.workspaceId]);
    return result.changes === 1;
  }

  async addAudit(ticketId: string, action: string, performedBy: string, details: string): Promise<void> {
    await this.database.run(
      `INSERT INTO it_ticket_audit (id, workspace_id, ticket_id, timestamp, action, performed_by, details)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [crypto.randomUUID(), this.workspaceId, ticketId, new Date().toISOString(), action, performedBy, details]
    );
  }

  async setStatus(id: string, status: string, performedBy: string): Promise<Ticket | null> {
    if (status === 'COMPLETED') {
      const pending = await this.database.first<{ count: number }>(
        `SELECT COUNT(*) AS count FROM it_ticket_tasks
         WHERE ticket_id = ? AND workspace_id = ? AND status NOT IN ('DONE', 'SKIPPED')`,
        [id, this.workspaceId]
      );
      if ((pending?.count ?? 0) > 0) {
        throw new TicketCompletionError();
      }
    }
    const now = new Date().toISOString();
    const sets = ['status = ?', 'updated_at = ?'];
    const values: SqlValue[] = [status, now];
    if (status === 'IN_PROGRESS' || status === 'APPROVED') sets.push('started_at = ?'), values.push(now);
    if (status === 'COMPLETED') sets.push('completed_at = ?'), values.push(now);
    if (status === 'ARCHIVED') sets.push('archived_at = ?'), values.push(now);
    values.push(id, this.workspaceId);
    const completionGuard = status === 'COMPLETED'
      ? ` AND NOT EXISTS (
          SELECT 1 FROM it_ticket_tasks
          WHERE ticket_id = it_tickets.id AND status NOT IN ('DONE', 'SKIPPED')
        )`
      : '';
    const results = await this.database.batch([
      { sql: `UPDATE it_tickets SET ${sets.join(', ')} WHERE id = ? AND workspace_id = ?${completionGuard}`, values },
      {
        sql: `INSERT INTO it_ticket_audit (id, workspace_id, ticket_id, timestamp, action, performed_by, details)
              SELECT ?, ?, ?, ?, ?, ?, ? WHERE changes() > 0`,
        values: [
          crypto.randomUUID(), this.workspaceId, id, now,
          status === 'ARCHIVED' ? 'ARCHIVE' : status === 'COMPLETED' ? 'COMPLETE' :
            status === 'IN_PROGRESS' ? 'APPROVE' : 'UPDATE',
          performedBy, `Chuyển trạng thái sang ${status}`
        ]
      }
    ]);
    if (status === 'COMPLETED' && results[0]?.changes === 0) {
      const pending = await this.database.first<{ count: number }>(
        `SELECT COUNT(*) AS count FROM it_ticket_tasks
         WHERE ticket_id = ? AND workspace_id = ? AND status NOT IN ('DONE', 'SKIPPED')`,
        [id, this.workspaceId]
      );
      if ((pending?.count ?? 0) > 0) {
        throw new TicketCompletionError();
      }
    }
    const row = await this.database.first<Ticket & Record<string, unknown>>(
      `SELECT ${ticketColumns} FROM it_tickets WHERE id = ? AND workspace_id = ?`, [id, this.workspaceId]
    );
    return row ? normalizeTicket(row) : null;
  }

  async archiveTicket(id: string, reason?: string, performedBy = 'SysAdmin'): Promise<boolean> {
    const detail = await this.getTicketById(id);
    if (!detail) return false;
    const archivedAt = new Date().toISOString();
    const snapshot = JSON.stringify({ ticket: detail, tasks: detail.tasks, audit: detail.audit });
    await this.database.batch([
      {
        sql: `INSERT INTO it_ticket_archive (
          id, workspace_id, ticket_id, snapshot_data, archive_reason, archived_at, archived_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(ticket_id) DO NOTHING`,
        values: [crypto.randomUUID(), this.workspaceId, detail.ticketCode, snapshot, reason || null, archivedAt, performedBy]
      },
      {
        sql: `UPDATE it_tickets SET status = 'ARCHIVED', archived_at = ?, updated_at = ?
              WHERE id = ? AND workspace_id = ?`,
        values: [archivedAt, archivedAt, id, this.workspaceId]
      }
    ]);
    return true;
  }

  async getArchivedTickets(): Promise<Array<{
    id: string;
    ticketCode: string;
    snapshotData: { ticket: Ticket; tasks: TicketTask[]; audit: TicketAudit[] };
    archiveReason: string | null;
    archivedAt: string;
    archivedBy: string;
  }>> {
    const rows = await this.database.all<ArchiveRow>(
      `SELECT id, ticket_id AS "ticketCode", snapshot_data AS "snapshotData",
        archive_reason AS "archiveReason", archived_at AS "archivedAt", archived_by AS "archivedBy"
       FROM it_ticket_archive WHERE workspace_id = ? ORDER BY archived_at DESC`, [this.workspaceId]
    );
    return rows.map(row => ({
      ...row,
      snapshotData: typeof row.snapshotData === 'string'
        ? JSON.parse(row.snapshotData) as TicketArchiveSnapshot
        : row.snapshotData,
      archivedAt: normalizeDate(row.archivedAt) ?? row.archivedAt
    }));
  }

  async restoreArchivedTicket(archiveId: string): Promise<boolean> {
    const archive = await this.database.first<ArchiveRow>(
      `SELECT id, ticket_id AS "ticketCode", snapshot_data AS "snapshotData",
        archive_reason AS "archiveReason", archived_at AS "archivedAt", archived_by AS "archivedBy"
       FROM it_ticket_archive WHERE id = ? AND workspace_id = ?`,
      [archiveId, this.workspaceId]
    );
    if (!archive) return false;
    const snapshot = typeof archive.snapshotData === 'string'
      ? JSON.parse(archive.snapshotData) as TicketArchiveSnapshot
      : archive.snapshotData;
    const ticket = snapshot.ticket;
    const now = new Date().toISOString();
    const statements: SqlStatement[] = [
      {
        sql: `UPDATE it_tickets SET status = 'IN_PROGRESS', archived_at = NULL, updated_at = ?
              WHERE id = ? AND workspace_id = ?`,
        values: [now, ticket.id, this.workspaceId]
      }
    ];
    for (const task of snapshot.tasks || []) {
      statements.push({
        sql: `INSERT INTO it_ticket_tasks (
          id, workspace_id, ticket_id, title, task_type, status, action, params, result, scheduled_at,
          executed_at, executed_by, sort_order, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING`,
        values: [
          task.id, this.workspaceId, ticket.id, task.title, task.taskType, task.status, task.action ?? null,
          jsonValue(task.params), jsonValue(task.result), timestamp(task.scheduledAt),
          timestamp(task.executedAt), task.executedBy ?? null, task.sortOrder ?? 0,
          timestamp(task.createdAt) ?? now, timestamp(task.updatedAt) ?? now
        ]
      });
    }
    statements.push({ sql: 'DELETE FROM it_ticket_archive WHERE id = ? AND workspace_id = ?', values: [archiveId, this.workspaceId] });
    const results = await this.database.batch(statements);
    return results[0]?.changes === 1;
  }

  async permanentlyDeleteArchivedTicket(archiveId: string): Promise<boolean> {
    const result = await this.database.run('DELETE FROM it_ticket_archive WHERE id = ? AND workspace_id = ?', [archiveId, this.workspaceId]);
    return result.changes === 1;
  }

  async getSummary(): Promise<TicketSummary> {
    // Single lightweight query instead of 8 separate COUNT/GROUP BY scans on it_tickets.
    const rows = await this.database.all<{
      status: string;
      category: string;
      priority: string;
      assignedTo: string | null;
      completedAt: string | null;
      createdAt: string | null;
      dueDate: string | null;
    }>(
      `SELECT status, category, priority, assigned_to AS "assignedTo",
              completed_at AS "completedAt", created_at AS "createdAt", due_date AS "dueDate"
       FROM it_tickets
       WHERE workspace_id = ?`,
      [this.workspaceId]
    );

    const nowIso = new Date().toISOString();
    const currentMonth = nowIso.slice(0, 7);
    let total = 0;
    let completedThisMonth = 0;
    let createdThisMonth = 0;
    let overdue = 0;
    const statusMap = new Map<string, number>();
    const categoryMap = new Map<string, number>();
    const priorityMap = new Map<string, number>();
    const assigneeMap = new Map<string, number>();

    for (const row of rows) {
      if (row.createdAt && row.createdAt.slice(0, 7) === currentMonth) {
        createdThisMonth += 1;
      }
      if (row.status === 'COMPLETED' && row.completedAt && row.completedAt.slice(0, 7) === currentMonth) {
        completedThisMonth += 1;
      }
      if (
        (row.status === 'DRAFT' || row.status === 'APPROVED' || row.status === 'IN_PROGRESS')
        && row.dueDate
        && row.dueDate < nowIso
      ) {
        overdue += 1;
      }
      if (row.status !== 'ARCHIVED') {
        total += 1;
        statusMap.set(row.status, (statusMap.get(row.status) ?? 0) + 1);
        categoryMap.set(row.category, (categoryMap.get(row.category) ?? 0) + 1);
        priorityMap.set(row.priority, (priorityMap.get(row.priority) ?? 0) + 1);
        const assignee = row.assignedTo || 'Chưa phân công';
        assigneeMap.set(assignee, (assigneeMap.get(assignee) ?? 0) + 1);
      }
    }

    return {
      total,
      byStatus: [...statusMap.entries()].map(([status, count]) => ({ status: status as TicketSummary['byStatus'][number]['status'], count })),
      byCategory: [...categoryMap.entries()].map(([category, count]) => ({ category: category as TicketSummary['byCategory'][number]['category'], count })),
      byPriority: [...priorityMap.entries()].map(([priority, count]) => ({ priority: priority as TicketSummary['byPriority'][number]['priority'], count })),
      byAssignee: [...assigneeMap.entries()].map(([assignee, count]) => ({ assignee, count })),
      completedThisMonth,
      createdThisMonth,
      overdue
    };
  }

  private async nextTaskOrder(ticketId: string): Promise<number> {
    const result = await this.database.first<{ nextOrder: number }>(
      `SELECT COALESCE(MAX(sort_order), -1) + 1 AS nextOrder
       FROM it_ticket_tasks WHERE ticket_id = ? AND workspace_id = ?`,
      [ticketId, this.workspaceId]
    );
    return result?.nextOrder ?? 0;
  }
}
