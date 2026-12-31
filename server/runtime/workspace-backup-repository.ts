import type { BackupAudit, BackupFile } from '../../src/types.js';
import type { PortableBindings, SqlDatabase, SqlStatement, SqlValue } from './sql-database.js';
import { resolveWorkspaceQuotas } from './workspace-quota.js';
import { isWorkspaceUnlimitedSaasLimits } from './usage-reporter.js';

export const WORKSPACE_BACKUP_FORMAT = 'cybersma-it-asset-workspace-backup';
export const WORKSPACE_BACKUP_FORMAT_VERSION = 1;
export const DEFAULT_MAX_STORED_BACKUPS = 3;
export const MAX_BACKUP_UPLOAD_BYTES = 5 * 1024 * 1024;

export class WorkspaceBackupError extends Error {
  constructor(message: string, readonly statusCode = 400) {
    super(message);
    this.name = 'WorkspaceBackupError';
  }
}

interface TableSpec {
  readonly name: string;
  readonly columns: readonly string[];
  readonly whereExtra?: string;
  readonly insertOrIgnore?: boolean;
}

/**
 * Ordered parent -> child for INSERT; reversed child -> parent for DELETE.
 * Every table has an explicit column allowlist and strict workspace_id scope.
 * Authentication tables (admin_accounts, auth_sessions) and backup metadata
 * are intentionally excluded. Vault passwords remain AES-256-GCM ciphertext.
 */
const BACKUP_TABLES: readonly TableSpec[] = [
  {
    name: 'companies',
    columns: ['id', 'workspace_id', 'code', 'name', 'short_name', 'email_domain', 'status', 'created_at', 'updated_at']
  },
  {
    name: 'sites',
    columns: ['id', 'workspace_id', 'company_id', 'code', 'name', 'address', 'status', 'created_at', 'updated_at']
  },
  {
    name: 'departments',
    columns: ['id', 'workspace_id', 'company_id', 'site_id', 'code', 'name', 'status', 'created_at', 'updated_at']
  },
  {
    name: 'users',
    columns: [
      'id', 'workspace_id', 'employee_id', 'username', 'full_name', 'email', 'phone',
      'job_title', 'department', 'nationality', 'start_date', 'status', 'notes',
      'company_id', 'site_id', 'department_id', 'created_at', 'updated_at'
    ]
  },
  {
    name: 'laptop_rental_contracts',
    columns: [
      'id', 'workspace_id', 'contract_no', 'monthly_rental_cost',
      'rental_start_date', 'rental_end_date', 'created_at', 'updated_at'
    ]
  },
  {
    name: 'laptop_rental_contract_model_rates',
    columns: ['id', 'workspace_id', 'contract_id', 'model_name', 'monthly_rental_cost', 'created_at', 'updated_at']
  },
  {
    name: 'laptops',
    columns: [
      'id', 'workspace_id', 'serial_number', 'contract_no', 'rental_contract_id',
      'asset_type', 'ownership_type', 'purchase_date', 'purchase_cost',
      'monthly_rental_cost', 'rental_price_override', 'rental_end_date',
      'warranty_until', 'model', 'brand_name', 'cpu', 'storage', 'ram',
      'mac_address', 'current_os', 'office_ver', 'ho_date', 'return_date',
      'employee_name', 'department', 'status', 'notes',
      'company_id', 'site_id', 'department_id', 'assigned_user_id', 'created_at', 'updated_at'
    ]
  },
  {
    name: 'desktop_pcs',
    columns: [
      'id', 'workspace_id', 'pc_number', 'asset_type', 'purchase_date', 'warranty_until',
      'mainboard', 'cpu', 'storage', 'ram', 'mac_address', 'current_os', 'office_ver',
      'ho_date', 'return_date', 'employee_name', 'shared_name', 'department',
      'status', 'notes', 'company_id', 'site_id', 'department_id', 'assigned_user_id',
      'created_at', 'updated_at'
    ]
  },
  {
    name: 'monitors',
    columns: [
      'id', 'workspace_id', 'monitor_number', 'serial_number', 'asset_type',
      'purchase_date', 'warranty_until', 'model', 'brand_name', 'size', 'resolution',
      'status', 'employee_name', 'shared_name', 'department', 'department_managed',
      'notes', 'company_id', 'site_id', 'department_id', 'assigned_user_id',
      'created_at', 'updated_at'
    ]
  },
  {
    name: 'desk_phones',
    columns: [
      'id', 'workspace_id', 'device_code', 'model', 'purchase_date', 'warranty_until',
      'mac_address', 'phone_number', 'employee_name', 'shared_name', 'department',
      'department_managed', 'status', 'notes', 'company_id', 'site_id',
      'department_id', 'assigned_user_id', 'created_at', 'updated_at'
    ]
  },
  {
    name: 'network_devices',
    columns: [
      'id', 'workspace_id', 'device_code', 'device_name', 'device_type', 'brand_name',
      'model', 'serial_number', 'ip_address', 'mac_address', 'location',
      'purchase_date', 'warranty_until', 'price', 'vendor_name', 'status',
      'management_url', 'notes', 'company_id', 'site_id', 'created_at', 'updated_at'
    ]
  },
  {
    name: 'software_licenses',
    columns: [
      'id', 'workspace_id', 'software_name', 'service_type', 'pricing_model',
      'service_description', 'unit_price', 'quantity', 'contract_number',
      'license_type', 'billing_cycle', 'seats_total', 'seats_used',
      'purchase_date', 'expiration_date', 'price', 'vendor_name', 'assigned_to',
      'license_key', 'status', 'notes', 'company_id', 'site_id', 'created_at', 'updated_at'
    ]
  },
  {
    name: 'third_party_vendors',
    columns: [
      'id', 'workspace_id', 'vendor_code', 'name', 'vendor_type', 'contact_person',
      'phone', 'email', 'address', 'tax_id', 'contract_number', 'services_provided',
      'support_hotline', 'sla', 'status', 'notes', 'company_id', 'created_at', 'updated_at'
    ]
  },
  {
    name: 'password_credentials',
    columns: [
      'id', 'workspace_id', 'title', 'category', 'target_url', 'username', 'password',
      'port', 'associated_device', 'security_level', 'expires_at', 'notes',
      'company_id', 'site_id', 'created_at', 'updated_at'
    ]
  },
  {
    name: 'it_tickets',
    columns: [
      'id', 'workspace_id', 'ticket_code', 'title', 'description', 'category',
      'priority', 'status', 'created_by', 'assigned_to', 'related_user_id',
      'employee_id', 'full_name', 'username', 'email', 'department',
      'company_id', 'last_working_date', 'due_date', 'scheduled_at', 'started_at',
      'completed_at', 'archived_at', 'notes', 'created_at', 'updated_at'
    ]
  },
  {
    name: 'it_ticket_tasks',
    columns: [
      'id', 'workspace_id', 'ticket_id', 'title', 'task_type', 'status', 'action',
      'params', 'result', 'scheduled_at', 'executed_at', 'executed_by',
      'sort_order', 'created_at', 'updated_at'
    ]
  },
  {
    name: 'it_ticket_audit',
    columns: ['id', 'workspace_id', 'ticket_id', 'timestamp', 'action', 'performed_by', 'details']
  },
  {
    name: 'it_ticket_archive',
    columns: ['id', 'workspace_id', 'ticket_id', 'snapshot_data', 'archive_reason', 'archived_at', 'archived_by']
  },
  {
    name: 'it_asset_archive',
    columns: [
      'id', 'workspace_id', 'source_table', 'source_record_id', 'asset_type',
      'asset_code', 'snapshot_data', 'archive_reason', 'archived_at', 'archived_by',
      'restored_at', 'restored_by'
    ]
  },
  {
    name: 'mailing_lists',
    columns: ['id', 'workspace_id', 'company_id', 'name', 'email_address', 'scope', 'department_id', 'created_at', 'updated_at']
  },
  {
    name: 'mailing_external_emails',
    columns: ['id', 'workspace_id', 'email', 'display_name', 'notes', 'created_at', 'updated_at']
  },
  {
    name: 'mailing_list_members',
    columns: ['id', 'workspace_id', 'mailing_list_id', 'user_id', 'external_email_id', 'added_at']
  },
  {
    name: 'seat_maps',
    columns: [
      'id', 'workspace_id', 'company_id', 'floor', 'rows', 'columns',
      'seat_cells_json', 'seat_spans_json', 'map_labels_json', 'assignments_json',
      'pc_assignments_json', 'created_at', 'updated_at'
    ]
  },
  {
    name: 'ai_chat_sessions',
    columns: ['id', 'workspace_id', 'session_code', 'title', 'created_by', 'message_count', 'created_at', 'updated_at']
  },
  {
    name: 'ai_chat_messages',
    columns: ['id', 'workspace_id', 'session_id', 'role', 'content', 'tool_calls_json', 'created_at']
  },
  {
    name: 'system_settings',
    columns: ['id', 'workspace_id', 'setting_key', 'setting_value', 'category', 'label', 'description', 'updated_at'],
    whereExtra: "setting_key <> 'platform_deployment_status'",
    insertOrIgnore: true
  }
];

export interface WorkspaceBackupPayload {
  format: typeof WORKSPACE_BACKUP_FORMAT;
  formatVersion: number;
  product: 'it-asset';
  workspaceId: string;
  exportedAt: string;
  exportedBy: string;
  counts: Record<string, number>;
  checksum: string;
  tables: Record<string, Record<string, unknown>[]>;
}

const encoder = new TextEncoder();

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(value));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}

function toSqlValue(value: unknown): SqlValue {
  if (value === undefined || value === null) return null;
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'bigint') return value;
  if (typeof value === 'boolean') return value ? 1 : 0;
  return JSON.stringify(value);
}

function formatBackupTimestamp(date: Date): string {
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export class WorkspaceBackupRepository {
  constructor(
    private readonly database: SqlDatabase,
    private readonly workspaceId = 'legacy',
    private readonly bindings: PortableBindings = {},
    private readonly maxStoredBackups = DEFAULT_MAX_STORED_BACKUPS
  ) {}

  async listAudit(limit = 30): Promise<BackupAudit[]> {
    const rows = await this.database.all<{
      id: string;
      backupFile: string | null;
      status: string;
      triggeredBy: string | null;
      sizeBytes: number | null;
      errorMessage: string | null;
      startedAt: string;
      completedAt: string | null;
    }>(
      `SELECT id, backup_file AS "backupFile", status, triggered_by AS "triggeredBy",
              size_bytes AS "sizeBytes", error_message AS "errorMessage",
              started_at AS "startedAt", completed_at AS "completedAt"
       FROM backup_audit_logs
       WHERE workspace_id = ?
       ORDER BY started_at DESC
       LIMIT ?`,
      [this.workspaceId, Math.max(1, Math.min(limit, 50))]
    );
    return rows.map(row => ({
      id: row.id,
      backupFile: row.backupFile ?? undefined,
      status: (row.status === 'RUNNING' || row.status === 'SUCCESS' || row.status === 'FAILED' || row.status === 'RESTORED'
        ? row.status
        : 'SUCCESS') as BackupAudit['status'],
      triggeredBy: row.triggeredBy || 'manual',
      sizeBytes: row.sizeBytes ?? undefined,
      errorMessage: row.errorMessage ?? undefined,
      startedAt: row.startedAt,
      completedAt: row.completedAt ?? undefined
    }));
  }

  async listFiles(): Promise<BackupFile[]> {
    const rows = await this.database.all<{
      name: string;
      sizeBytes: number;
      modifiedAt: string;
    }>(
      `SELECT name, size_bytes AS "sizeBytes", created_at AS "modifiedAt"
       FROM workspace_backups
       WHERE workspace_id = ?
       ORDER BY created_at DESC`,
      [this.workspaceId]
    );
    return rows.map(row => ({
      name: row.name,
      sizeBytes: Number(row.sizeBytes),
      modifiedAt: row.modifiedAt
    }));
  }

  async getBackupPayload(name: string): Promise<{ name: string; payloadJson: string; sizeBytes: number } | null> {
    const row = await this.database.first<{
      name: string;
      payloadJson: string;
      sizeBytes: number;
    }>(
      `SELECT name, payload_json AS "payloadJson", size_bytes AS "sizeBytes"
       FROM workspace_backups
       WHERE workspace_id = ? AND name = ?`,
      [this.workspaceId, name]
    );
    return row ? { name: row.name, payloadJson: row.payloadJson, sizeBytes: Number(row.sizeBytes) } : null;
  }

  async buildSnapshotPayload(performedBy: string): Promise<{
    payload: WorkspaceBackupPayload;
    payloadJson: string;
    sizeBytes: number;
    checksum: string;
    counts: Record<string, number>;
    totalRows: number;
    now: Date;
    nowIso: string;
  }> {
    const now = new Date();
    const nowIso = now.toISOString();
    const tables: Record<string, Record<string, unknown>[]> = {};
    const counts: Record<string, number> = {};

    const fetched = await Promise.all(
      BACKUP_TABLES.map(async spec => {
        const where = spec.whereExtra
          ? `WHERE workspace_id = ? AND ${spec.whereExtra}`
          : 'WHERE workspace_id = ?';
        try {
          const rows = await this.database.all<Record<string, unknown>>(
            `SELECT ${spec.columns.join(', ')} FROM ${spec.name} ${where}`,
            [this.workspaceId]
          );
          return { name: spec.name, rows };
        } catch (error) {
          if (error instanceof Error && /no such table/i.test(error.message)) {
            return { name: spec.name, rows: [] };
          }
          throw error;
        }
      })
    );

    let totalRows = 0;
    for (const item of fetched) {
      tables[item.name] = item.rows;
      counts[item.name] = item.rows.length;
      totalRows += item.rows.length;
    }

    const checksum = await sha256Hex(JSON.stringify(tables));
    const payload: WorkspaceBackupPayload = {
      format: WORKSPACE_BACKUP_FORMAT,
      formatVersion: WORKSPACE_BACKUP_FORMAT_VERSION,
      product: 'it-asset',
      workspaceId: this.workspaceId,
      exportedAt: nowIso,
      exportedBy: performedBy,
      counts,
      checksum,
      tables
    };

    const payloadJson = JSON.stringify(payload);
    const sizeBytes = encoder.encode(payloadJson).byteLength;
    return { payload, payloadJson, sizeBytes, checksum, counts, totalRows, now, nowIso };
  }

  async exportSnapshotPayload(performedBy = 'cybersma-portal'): Promise<{
    payload: WorkspaceBackupPayload;
    payloadJson: string;
    sizeBytes: number;
    checksum: string;
    counts: Record<string, number>;
    totalRows: number;
  }> {
    const built = await this.buildSnapshotPayload(performedBy);
    return {
      payload: built.payload,
      payloadJson: built.payloadJson,
      sizeBytes: built.sizeBytes,
      checksum: built.checksum,
      counts: built.counts,
      totalRows: built.totalRows
    };
  }

  async purgeWorkspaceData(): Promise<{ deletedRows: number }> {
    if (!this.workspaceId || !this.workspaceId.trim() || this.workspaceId.trim().toLowerCase() === 'legacy') {
      throw new WorkspaceBackupError('Không thể xóa dữ liệu workspace mặc định', 400);
    }

    const extraTables = [
      'admin_accounts',
      'workspace_backups',
      'backup_audit_logs',
      'ai_chat_messages',
      'ai_chat_sessions',
      'it_alert_events',
      'it_notification_events',
      'it_audit_logs',
      'it_asset_archive',
      'it_asset_lifecycle_events',
      'asset_change_history',
      'license_assignment_history',
      'it_ticket_archive',
      'it_ticket_audit',
      'it_ticket_tasks',
      'it_tickets',
      'desk_phone_id_sequences',
      'monitor_id_sequences'
    ];
    const backupTableNames = new Set(BACKUP_TABLES.map(spec => spec.name));
    const orderedTables = [
      ...[...BACKUP_TABLES].reverse().map(spec => spec.name),
      ...extraTables.filter(name => !backupTableNames.has(name))
    ];

    let deletedRows = 0;
    try {
      const sessionRes = await this.database.run(
        `DELETE FROM auth_sessions
         WHERE account_id IN (SELECT id FROM admin_accounts WHERE workspace_id = ?)`,
        [this.workspaceId]
      );
      deletedRows += sessionRes.changes;
    } catch (error) {
      if (!(error instanceof Error && /no such (table|column)/i.test(error.message))) throw error;
    }

    for (const table of orderedTables) {
      try {
        const res = await this.database.run(`DELETE FROM ${table} WHERE workspace_id = ?`, [this.workspaceId]);
        deletedRows += res.changes;
      } catch (error) {
        if (error instanceof Error && /no such (table|column)/i.test(error.message)) {
          continue;
        }
        throw error;
      }
    }

    return { deletedRows };
  }

  async createBackup(performedBy: string): Promise<{ name: string; sizeBytes: number; checksum: string; counts: Record<string, number> }> {
    const { payloadJson, sizeBytes, checksum, counts, now, nowIso } = await this.buildSnapshotPayload(performedBy);
    const safeWorkspace = this.workspaceId.replace(/[^a-z0-9_-]/gi, '').slice(0, 24) || 'workspace';
    const suffix = crypto.randomUUID().slice(0, 6);
    const name = `it-asset-${safeWorkspace}-${formatBackupTimestamp(now)}-${suffix}.json`;

    const existingBackups = await this.database.all<{ id: string }>(
      `SELECT id FROM workspace_backups
       WHERE workspace_id = ?
       ORDER BY created_at DESC`,
      [this.workspaceId]
    );
    const staleIds = existingBackups
      .slice(Math.max(0, this.maxStoredBackups - 1))
      .map(row => row.id);

    const statements: SqlStatement[] = [
      {
        sql: `INSERT INTO workspace_backups
                (id, workspace_id, name, schema_version, checksum, size_bytes, payload_json, created_by, created_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        values: [
          crypto.randomUUID(),
          this.workspaceId,
          name,
          WORKSPACE_BACKUP_FORMAT_VERSION,
          checksum,
          sizeBytes,
          payloadJson,
          performedBy,
          nowIso
        ]
      },
      {
        sql: `INSERT INTO backup_audit_logs
                (id, workspace_id, backup_file, status, triggered_by, size_bytes, error_message, started_at, completed_at)
              VALUES (?, ?, ?, 'SUCCESS', ?, ?, NULL, ?, ?)`,
        values: [crypto.randomUUID(), this.workspaceId, name, performedBy, sizeBytes, nowIso, nowIso]
      }
    ];

    for (const staleId of staleIds) {
      statements.push({
        sql: 'DELETE FROM workspace_backups WHERE id = ? AND workspace_id = ?',
        values: [staleId, this.workspaceId]
      });
    }

    await this.database.batch(statements);
    return { name, sizeBytes, checksum, counts };
  }

  async restoreBackupByName(name: string, performedBy: string): Promise<{ restoredCounts: Record<string, number>; message: string }> {
    const stored = await this.getBackupPayload(name);
    if (!stored) {
      throw new WorkspaceBackupError('Không tìm thấy bản backup trong workspace', 404);
    }
    return this.restoreFromJson(stored.payloadJson, stored.name, performedBy);
  }

  async restoreFromJson(rawJson: string, sourceName: string, performedBy: string): Promise<{ restoredCounts: Record<string, number>; message: string }> {
    const sizeBytes = encoder.encode(rawJson).byteLength;
    if (sizeBytes === 0 || sizeBytes > MAX_BACKUP_UPLOAD_BYTES) {
      throw new WorkspaceBackupError('Kích thước file backup không hợp lệ (tối đa 5 MB)', 400);
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(rawJson);
    } catch {
      throw new WorkspaceBackupError('File backup không phải định dạng JSON hợp lệ', 400);
    }

    if (!isPlainRecord(parsed)
      || parsed.format !== WORKSPACE_BACKUP_FORMAT
      || parsed.formatVersion !== WORKSPACE_BACKUP_FORMAT_VERSION
      || parsed.product !== 'it-asset'
      || typeof parsed.checksum !== 'string'
      || !isPlainRecord(parsed.tables)) {
      throw new WorkspaceBackupError('Cấu trúc file backup IT Asset không hợp lệ hoặc không được hỗ trợ', 400);
    }

    const expectedChecksum = await sha256Hex(JSON.stringify(parsed.tables));
    if (expectedChecksum !== parsed.checksum) {
      throw new WorkspaceBackupError('Mã kiểm tra toàn vẹn (SHA-256 checksum) của file backup không khớp', 400);
    }

    // Validate Free Plan workspace quotas before mutating any data
    const unlimited = await isWorkspaceUnlimitedSaasLimits(this.bindings, this.workspaceId);
    const limits = resolveWorkspaceQuotas(this.bindings, { unlimited });
    const tableRows = new Map<string, Record<string, unknown>[]>();
    for (const spec of BACKUP_TABLES) {
      const candidate = parsed.tables[spec.name];
      if (candidate === undefined) {
        tableRows.set(spec.name, []);
        continue;
      }
      if (!Array.isArray(candidate) || !candidate.every(isPlainRecord)) {
        throw new WorkspaceBackupError(`Dữ liệu bảng "${spec.name}" trong file backup không hợp lệ`, 400);
      }
      tableRows.set(spec.name, candidate);
    }

    const assetCount = ['laptops', 'desktop_pcs', 'monitors', 'desk_phones', 'network_devices']
      .reduce((sum, name) => sum + (tableRows.get(name)?.length || 0), 0);
    const userCount = tableRows.get('users')?.length || 0;
    const licenseCount = tableRows.get('software_licenses')?.length || 0;
    const activeTicketCount = (tableRows.get('it_tickets') || [])
      .filter(row => row.status !== 'ARCHIVED').length;

    if (limits.maxAssets > 0 && assetCount > limits.maxAssets) {
      throw new WorkspaceBackupError(`Bản backup có ${assetCount} thiết bị, vượt hạn mức Free Plan (${limits.maxAssets})`, 403);
    }
    if (limits.maxUsers > 0 && userCount > limits.maxUsers) {
      throw new WorkspaceBackupError(`Bản backup có ${userCount} nhân sự, vượt hạn mức Free Plan (${limits.maxUsers})`, 403);
    }
    if (limits.maxLicenses > 0 && licenseCount > limits.maxLicenses) {
      throw new WorkspaceBackupError(`Bản backup có ${licenseCount} bản quyền, vượt hạn mức Free Plan (${limits.maxLicenses})`, 403);
    }
    if (limits.maxTickets > 0 && activeTicketCount > limits.maxTickets) {
      throw new WorkspaceBackupError(`Bản backup có ${activeTicketCount} ticket đang mở, vượt hạn mức Free Plan (${limits.maxTickets})`, 403);
    }

    const nowIso = new Date().toISOString();
    const statements: SqlStatement[] = [];

    // 1. Delete existing workspace rows in reverse FK order (children -> parents)
    for (const spec of [...BACKUP_TABLES].reverse()) {
      const where = spec.whereExtra
        ? `WHERE workspace_id = ? AND ${spec.whereExtra}`
        : 'WHERE workspace_id = ?';
      statements.push({
        sql: `DELETE FROM ${spec.name} ${where}`,
        values: [this.workspaceId]
      });
    }

    // 2. Re-insert rows in forward FK order (parents -> children), strictly forcing workspace_id
    const restoredCounts: Record<string, number> = {};
    for (const spec of BACKUP_TABLES) {
      const rows = tableRows.get(spec.name) || [];
      restoredCounts[spec.name] = rows.length;
      const placeholders = spec.columns.map(() => '?').join(', ');
      const verb = spec.insertOrIgnore ? 'INSERT OR IGNORE INTO' : 'INSERT INTO';
      const sql = `${verb} ${spec.name} (${spec.columns.join(', ')}) VALUES (${placeholders})`;
      for (const row of rows) {
        if (spec.name === 'system_settings' && row.setting_key === 'platform_deployment_status') {
          continue;
        }
        const values = spec.columns.map(column =>
          column === 'workspace_id' ? this.workspaceId : toSqlValue(row[column])
        );
        statements.push({ sql, values });
      }
    }

    statements.push({
      sql: `INSERT INTO backup_audit_logs
              (id, workspace_id, backup_file, status, triggered_by, size_bytes, error_message, started_at, completed_at)
            VALUES (?, ?, ?, 'RESTORED', ?, ?, NULL, ?, ?)`,
      values: [crypto.randomUUID(), this.workspaceId, sourceName, performedBy, sizeBytes, nowIso, nowIso]
    });

    try {
      await this.database.batch(statements);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Lỗi khôi phục dữ liệu workspace';
      await this.database.run(
        `INSERT INTO backup_audit_logs
           (id, workspace_id, backup_file, status, triggered_by, size_bytes, error_message, started_at, completed_at)
         VALUES (?, ?, ?, 'FAILED', ?, ?, ?, ?, ?)`,
        [crypto.randomUUID(), this.workspaceId, sourceName, performedBy, sizeBytes, message.slice(0, 500), nowIso, nowIso]
      ).catch(() => {});
      throw new WorkspaceBackupError(`Không thể khôi phục bản backup: ${message}`, 400);
    }

    const totalRows = Object.values(restoredCounts).reduce((sum, count) => sum + count, 0);
    return {
      restoredCounts,
      message: `Đã khôi phục thành công ${totalRows} bản ghi từ ${sourceName}`
    };
  }
}

export interface ScheduledBackupResult {
  attempted: number;
  succeeded: string[];
  failed: Array<{ workspaceId: string; error: string }>;
}

/**
 * Safely backs up a bounded batch of non-empty workspaces whose most recent
 * snapshot is missing or older than `minIntervalMs` (default: 23 hours).
 * Designed for Cloudflare Workers Free Plan CPU & D1 query limits.
 */
export async function runScheduledWorkspaceBackups(
  database: SqlDatabase,
  bindings: PortableBindings = {},
  options: { maxWorkspaces?: number; minIntervalMs?: number; now?: Date } = {}
): Promise<ScheduledBackupResult> {
  const maxWorkspaces = Math.max(1, Math.min(10, options.maxWorkspaces ?? 3));
  const minIntervalMs = options.minIntervalMs ?? 23 * 60 * 60 * 1000;
  const now = options.now ?? new Date();
  const cutoffIso = new Date(now.getTime() - minIntervalMs).toISOString();

  // Single SQL query: find non-empty workspaces missing a recent backup, oldest first.
  const candidates = await database.all<{ workspaceId: string; lastBackupAt: string | null }>(
    `WITH active_workspaces AS (
       SELECT DISTINCT workspace_id FROM companies
       UNION
       SELECT DISTINCT workspace_id FROM users
       UNION
       SELECT DISTINCT workspace_id FROM laptops
     ),
     latest_backups AS (
       SELECT workspace_id, MAX(created_at) AS last_backup_at
       FROM workspace_backups
       GROUP BY workspace_id
     )
     SELECT
       aw.workspace_id AS workspaceId,
       lb.last_backup_at AS lastBackupAt
     FROM active_workspaces aw
     LEFT JOIN latest_backups lb ON lb.workspace_id = aw.workspace_id
     WHERE aw.workspace_id IS NOT NULL
       AND trim(aw.workspace_id) <> ''
       AND (lb.last_backup_at IS NULL OR lb.last_backup_at < ?)
     ORDER BY COALESCE(lb.last_backup_at, '') ASC, aw.workspace_id ASC
     LIMIT ?`,
    [cutoffIso, maxWorkspaces]
  );

  const succeeded: string[] = [];
  const failed: Array<{ workspaceId: string; error: string }> = [];

  for (const row of candidates) {
    try {
      const repo = new WorkspaceBackupRepository(database, row.workspaceId, bindings);
      await repo.createBackup('scheduler');
      succeeded.push(row.workspaceId);
    } catch (error) {
      failed.push({
        workspaceId: row.workspaceId,
        error: error instanceof Error ? error.message : String(error)
      });
    }
  }

  return {
    attempted: candidates.length,
    succeeded,
    failed
  };
}
