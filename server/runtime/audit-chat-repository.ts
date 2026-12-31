import type { AlertEvent, AuditLog, ChatMessage, ChatSession, NotificationEvent } from '../../src/types.js';
import type { SqlDatabase, SqlValue } from './sql-database.js';

function parseJson<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export class AuditAndChatRepository {
  constructor(
    private readonly database: SqlDatabase,
    private readonly workspaceId = 'legacy'
  ) {}

  async logAudit(entry: {
    action: string;
    tableName: string;
    recordId?: string;
    details: string;
    performedBy?: string;
  }): Promise<void> {
    try {
      await this.database.run(
        `INSERT INTO it_audit_logs (id, workspace_id, timestamp, action, table_name, record_id, details, performed_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          crypto.randomUUID(),
          this.workspaceId,
          new Date().toISOString(),
          entry.action,
          entry.tableName,
          entry.recordId || null,
          entry.details,
          entry.performedBy || 'SysAdmin'
        ]
      );
    } catch {
      // Non-critical audit write must not break business flow if table is not migrated in older tests.
    }
  }

  async listAuditLogs(params: {
    page?: number;
    limit?: number;
    search?: string;
    action?: string;
    table?: string;
  }): Promise<{ items: AuditLog[]; total: number; page: number; limit: number }> {
    const page = Number.isFinite(params.page) && (params.page as number) >= 1 ? Math.floor(params.page as number) : 1;
    const limit = Number.isFinite(params.limit) && (params.limit as number) >= 1
      ? Math.min(100, Math.floor(params.limit as number))
      : 25;
    const offset = (page - 1) * limit;

    const conditions = ['workspace_id = ?'];
    const values: SqlValue[] = [this.workspaceId];

    if (params.action && params.action !== 'ALL') {
      conditions.push('action = ?');
      values.push(params.action);
    }
    if (params.table && params.table !== 'ALL') {
      conditions.push('table_name = ?');
      values.push(params.table);
    }
    if (params.search?.trim()) {
      const pattern = `%${params.search.trim().toLowerCase()}%`;
      conditions.push('(lower(details) LIKE ? OR lower(performed_by) LIKE ? OR lower(COALESCE(record_id, \'\')) LIKE ?)');
      values.push(pattern, pattern, pattern);
    }

    const where = conditions.join(' AND ');
    const [countRow, rows] = await Promise.all([
      this.database.first<{ total: number }>(
        `SELECT COUNT(*) AS total FROM it_audit_logs WHERE ${where}`,
        values
      ),
      this.database.all<{
        id: string;
        timestamp: string;
        action: AuditLog['action'];
        tableName: AuditLog['tableName'];
        recordId: string | null;
        details: string;
        performedBy: string;
      }>(
        `SELECT id, timestamp, action, table_name AS tableName, record_id AS recordId, details, performed_by AS performedBy
         FROM it_audit_logs
         WHERE ${where}
         ORDER BY timestamp DESC
         LIMIT ? OFFSET ?`,
        [...values, limit, offset]
      )
    ]);

    return {
      items: rows.map(row => ({
        id: row.id,
        timestamp: row.timestamp,
        action: row.action,
        tableName: row.tableName,
        recordId: row.recordId || undefined,
        details: row.details,
        performedBy: row.performedBy
      })),
      total: Number(countRow?.total || 0),
      page,
      limit
    };
  }

  async listNotifications(limit = 100): Promise<NotificationEvent[]> {
    const safeLimit = Math.min(200, Math.max(1, Math.floor(limit || 100)));
    const rows = await this.database.all<{
      id: string;
      fingerprint: string;
      notificationType: string;
      payloadJson: string;
      deliveredAt: string;
    }>(
      `SELECT id, fingerprint, notification_type AS notificationType, payload_json AS payloadJson, delivered_at AS deliveredAt
       FROM it_notification_events
       WHERE workspace_id = ?
       ORDER BY delivered_at DESC
       LIMIT ?`,
      [this.workspaceId, safeLimit]
    );
    return rows.map(row => ({
      id: row.id,
      fingerprint: row.fingerprint,
      notificationType: row.notificationType,
      payload: parseJson<NotificationEvent['payload']>(row.payloadJson, {}),
      deliveredAt: row.deliveredAt
    }));
  }

  async listAlertEvents(limit = 100): Promise<AlertEvent[]> {
    const safeLimit = Math.min(200, Math.max(1, Math.floor(limit || 100)));
    const rows = await this.database.all<{
      id: string;
      fingerprint: string;
      category: string;
      alertType: string;
      severity: string;
      title: string;
      message: string;
      source: string;
      status: string;
      payloadJson: string;
      detectedAt: string;
      lastSeenAt: string;
      resolvedAt: string | null;
    }>(
      `SELECT id, fingerprint, category, alert_type AS alertType, severity, title, message, source, status,
              payload_json AS payloadJson, detected_at AS detectedAt, last_seen_at AS lastSeenAt, resolved_at AS resolvedAt
       FROM it_alert_events
       WHERE workspace_id = ?
       ORDER BY last_seen_at DESC
       LIMIT ?`,
      [this.workspaceId, safeLimit]
    );
    return rows.map(row => ({
      id: row.id,
      fingerprint: row.fingerprint,
      category: row.category,
      alertType: row.alertType,
      severity: row.severity,
      title: row.title,
      message: row.message,
      source: row.source,
      status: row.status,
      payload: parseJson<Record<string, unknown>>(row.payloadJson, {}),
      detectedAt: row.detectedAt,
      lastSeenAt: row.lastSeenAt,
      resolvedAt: row.resolvedAt || undefined
    }));
  }

  async listChatSessions(): Promise<ChatSession[]> {
    const rows = await this.database.all<{
      id: string;
      sessionCode: string;
      title: string;
      createdBy: string;
      messageCount: number;
      createdAt: string;
      updatedAt: string;
    }>(
      `SELECT id, session_code AS sessionCode, title, created_by AS createdBy,
              message_count AS messageCount, created_at AS createdAt, updated_at AS updatedAt
       FROM ai_chat_sessions
       WHERE workspace_id = ?
       ORDER BY updated_at DESC
       LIMIT 100`,
      [this.workspaceId]
    );
    return rows.map(row => ({
      ...row,
      messageCount: Number(row.messageCount || 0)
    }));
  }

  async createChatSession(input: { title?: string; createdBy?: string }): Promise<ChatSession> {
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const year = now.slice(0, 4);
    const suffix = id.slice(0, 6).toUpperCase();
    const sessionCode = `CHAT-${year}-${suffix}`;
    const title = String(input.title || '').trim() || 'Cuộc trò chuyện mới';
    const createdBy = String(input.createdBy || '').trim() || 'SysAdmin';

    await this.database.run(
      `INSERT INTO ai_chat_sessions (id, workspace_id, session_code, title, created_by, message_count, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 0, ?, ?)`,
      [id, this.workspaceId, sessionCode, title, createdBy, now, now]
    );

    return {
      id,
      sessionCode,
      title,
      createdBy,
      messageCount: 0,
      createdAt: now,
      updatedAt: now
    };
  }

  async getChatMessages(sessionId: string): Promise<ChatMessage[]> {
    const session = await this.database.first<{ id: string }>(
      `SELECT id FROM ai_chat_sessions WHERE id = ? AND workspace_id = ?`,
      [sessionId, this.workspaceId]
    );
    if (!session) return [];
    const rows = await this.database.all<{
      id: string;
      sessionId: string;
      role: 'user' | 'assistant';
      content: string;
      toolCallsJson: string | null;
      createdAt: string;
    }>(
      `SELECT id, session_id AS sessionId, role, content, tool_calls_json AS toolCallsJson, created_at AS createdAt
       FROM ai_chat_messages
       WHERE session_id = ? AND workspace_id = ?
       ORDER BY created_at ASC`,
      [sessionId, this.workspaceId]
    );
    return rows.map(row => ({
      id: row.id,
      sessionId: row.sessionId,
      role: row.role,
      content: row.content,
      toolCalls: row.toolCallsJson ? parseJson(row.toolCallsJson, undefined) : undefined,
      createdAt: row.createdAt
    }));
  }

  async addChatMessage(
    sessionId: string,
    input: { role: string; content: string; toolCalls?: unknown }
  ): Promise<ChatMessage> {
    const session = await this.database.first<{ id: string }>(
      `SELECT id FROM ai_chat_sessions WHERE id = ? AND workspace_id = ?`,
      [sessionId, this.workspaceId]
    );
    if (!session) throw new Error('Không tìm thấy phiên trò chuyện');

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const role: 'user' | 'assistant' = input.role === 'user' ? 'user' : 'assistant';
    const content = String(input.content || '');
    const toolCallsJson = input.toolCalls !== undefined ? JSON.stringify(input.toolCalls) : null;

    await this.database.batch([
      {
        sql: `INSERT INTO ai_chat_messages (id, workspace_id, session_id, role, content, tool_calls_json, created_at)
              VALUES (?, ?, ?, ?, ?, ?, ?)`,
        values: [id, this.workspaceId, sessionId, role, content, toolCallsJson, now]
      },
      {
        sql: `UPDATE ai_chat_sessions SET message_count = message_count + 1, updated_at = ?
              WHERE id = ? AND workspace_id = ?`,
        values: [now, sessionId, this.workspaceId]
      }
    ]);

    return {
      id,
      sessionId,
      role,
      content,
      toolCalls: input.toolCalls,
      createdAt: now
    };
  }

  async updateChatSessionTitle(sessionId: string, title: string): Promise<boolean> {
    const clean = title.trim().slice(0, 200);
    if (!clean) return false;
    const result = await this.database.run(
      `UPDATE ai_chat_sessions SET title = ?, updated_at = ? WHERE id = ? AND workspace_id = ?`,
      [clean, new Date().toISOString(), sessionId, this.workspaceId]
    );
    return result.changes > 0;
  }

  async deleteChatSession(sessionId: string): Promise<boolean> {
    const result = await this.database.run(
      `DELETE FROM ai_chat_sessions WHERE id = ? AND workspace_id = ?`,
      [sessionId, this.workspaceId]
    );
    return result.changes > 0;
  }
}
