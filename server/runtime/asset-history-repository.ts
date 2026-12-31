import type { LicenseAssignmentHistory, LicenseAssignmentReportRow } from '../../src/types.js';
import type { InventoryRepository } from './inventory-repository.js';
import type { SqlDatabase, SqlValue } from './sql-database.js';

export type LifecycleAssetType = 'laptop' | 'pc' | 'monitor' | 'desk_phone';
export type HistoryAssetType =
  | LifecycleAssetType
  | 'user'
  | 'network_device'
  | 'software_license'
  | 'vendor'
  | 'credential';

export interface AssetLifecycleEvent {
  id: string;
  assetType: string;
  assetId: string;
  eventType: string;
  fromStatus: string | null;
  toStatus: string | null;
  details: Record<string, unknown>;
  createdAt: string;
  performedBy: string;
}

export interface AssetChangeRecord {
  id: string;
  assetType: string;
  assetId: string;
  effectiveDate: string;
  changedFields: string[];
  previousValues: Record<string, unknown>;
  newValues: Record<string, unknown>;
  source: string;
  performedBy: string;
  recordedAt: string;
}

const IGNORED_DIFF_KEYS = new Set([
  'id',
  'createdAt',
  'updatedAt',
  'ticketLock',
  'password',
  'secret'
]);

const RESTORABLE_FIELDS: Record<LifecycleAssetType, readonly string[]> = {
  laptop: [
    'companyId', 'siteId', 'departmentId', 'assignedUserId', 'serialNumber',
    'type', 'warrantyUntil', 'model', 'brandName', 'cpu', 'storage', 'ram',
    'macAddress', 'currentOs', 'officeVer', 'hoDate', 'returnDate',
    'employeeName', 'department', 'status', 'notes'
  ],
  pc: [
    'companyId', 'siteId', 'departmentId', 'assignedUserId', 'pcNumber',
    'type', 'purchaseDate', 'warrantyUntil', 'mainboard', 'cpu', 'storage', 'ram',
    'macAddress', 'currentOs', 'officeVer', 'hoDate', 'returnDate',
    'employeeName', 'sharedName', 'department', 'status', 'notes'
  ],
  monitor: [
    'companyId', 'siteId', 'departmentId', 'assignedUserId', 'monitorNumber',
    'serialNumber', 'type', 'purchaseDate', 'warrantyUntil', 'model', 'brandName',
    'size', 'resolution', 'status', 'employeeName', 'sharedName', 'department',
    'departmentManaged', 'notes'
  ],
  desk_phone: [
    'companyId', 'siteId', 'departmentId', 'assignedUserId', 'deviceCode',
    'model', 'purchaseDate', 'warrantyUntil', 'macAddress', 'phoneNumber',
    'employeeName', 'sharedName', 'department', 'departmentManaged', 'status', 'notes'
  ]
};

function parseJson<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function sanitizeValues(raw: Record<string, unknown> | null | undefined): Record<string, unknown> {
  if (!raw) return {};
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (key === 'ticketLock' || key === 'password' || key === 'secret') continue;
    out[key] = value === undefined ? null : value;
  }
  return out;
}

function normalizeDateOnly(value: unknown, fallback?: string): string {
  const str = String(value ?? '').trim();
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(str);
  if (match) return match[1];
  return fallback || new Date().toISOString().slice(0, 10);
}

function addUtcDays(dateStr: string, days: number): string {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function proratedMonthlyRentalCost(monthlyCost: number, daysInMonth: number, assetDays: number): number {
  if (daysInMonth <= 0 || assetDays <= 0 || monthlyCost <= 0) return 0;
  return (monthlyCost / daysInMonth) * assetDays;
}

function parseEmployeeIds(raw: unknown): string[] {
  return [...new Set(
    String(raw ?? '')
      .split(',')
      .map(part => part.trim())
      .filter(Boolean)
  )];
}

export class AssetHistoryRepository {
  constructor(
    private readonly database: SqlDatabase,
    private readonly workspaceId = 'legacy'
  ) {}

  async recordLifecycleEvent(input: {
    assetType: LifecycleAssetType;
    assetId: string;
    eventType: string;
    fromStatus?: string | null;
    toStatus?: string | null;
    details?: Record<string, unknown>;
    performedBy?: string;
  }): Promise<void> {
    try {
      await this.database.run(
        `INSERT INTO it_asset_lifecycle_events
          (id, workspace_id, asset_type, asset_id, event_type, from_status, to_status, details_json, performed_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          crypto.randomUUID(),
          this.workspaceId,
          input.assetType,
          input.assetId,
          input.eventType,
          input.fromStatus ?? null,
          input.toStatus ?? null,
          JSON.stringify(input.details || {}),
          input.performedBy || 'SysAdmin',
          new Date().toISOString()
        ]
      );
    } catch {
      // Non-critical history write must not break business flow on older schemas.
    }
  }

  async getAssetLifecycle(assetType: string, assetId: string): Promise<AssetLifecycleEvent[]> {
    const rows = await this.database.all<{
      id: string;
      assetType: string;
      assetId: string;
      eventType: string;
      fromStatus: string | null;
      toStatus: string | null;
      detailsJson: string;
      performedBy: string;
      createdAt: string;
    }>(
      `SELECT id, asset_type AS assetType, asset_id AS assetId, event_type AS eventType,
              from_status AS fromStatus, to_status AS toStatus, details_json AS detailsJson,
              performed_by AS performedBy, created_at AS createdAt
       FROM it_asset_lifecycle_events
       WHERE workspace_id = ? AND asset_type = ? AND asset_id = ?
       ORDER BY created_at DESC`,
      [this.workspaceId, assetType, assetId]
    );
    return rows.map(row => ({
      id: row.id,
      assetType: row.assetType,
      assetId: row.assetId,
      eventType: row.eventType,
      fromStatus: row.fromStatus,
      toStatus: row.toStatus,
      details: parseJson<Record<string, unknown>>(row.detailsJson, {}),
      createdAt: row.createdAt,
      performedBy: row.performedBy
    }));
  }

  async recordAssetChange(input: {
    assetType: HistoryAssetType;
    assetId: string;
    effectiveDate?: string;
    previousValues?: Record<string, unknown> | null;
    newValues: Record<string, unknown>;
    source?: string;
    performedBy?: string;
    force?: boolean;
  }): Promise<void> {
    try {
      const prev = sanitizeValues(input.previousValues);
      const next = sanitizeValues(input.newValues);
      const keys = new Set([...Object.keys(prev), ...Object.keys(next)]);
      const changedFields: string[] = [];
      for (const key of keys) {
        if (IGNORED_DIFF_KEYS.has(key)) continue;
        const beforeVal = prev[key] ?? '';
        const afterVal = next[key] ?? '';
        if (String(beforeVal) !== String(afterVal)) {
          changedFields.push(key);
        }
      }
      if (!input.force && input.previousValues && changedFields.length === 0) {
        return;
      }
      const effectiveDate = normalizeDateOnly(
        input.effectiveDate || next.returnDate || next.hoDate || next.purchaseDate
      );
      await this.database.run(
        `INSERT INTO asset_change_history
          (id, workspace_id, asset_type, asset_id, effective_date, changed_fields_json,
           previous_values_json, new_values_json, source, performed_by, recorded_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          crypto.randomUUID(),
          this.workspaceId,
          input.assetType,
          input.assetId,
          effectiveDate,
          JSON.stringify(changedFields),
          JSON.stringify(prev),
          JSON.stringify(next),
          input.source || (input.previousValues ? 'update' : 'create'),
          input.performedBy || 'SysAdmin',
          new Date().toISOString()
        ]
      );
    } catch {
      // Non-critical history write must not break business flow on older schemas.
    }
  }

  async getAssetChangeHistory(assetType: string, assetId: string): Promise<AssetChangeRecord[]> {
    const rows = await this.database.all<{
      id: string;
      assetType: string;
      assetId: string;
      effectiveDate: string;
      changedFieldsJson: string;
      previousValuesJson: string;
      newValuesJson: string;
      source: string;
      performedBy: string;
      recordedAt: string;
    }>(
      `SELECT id, asset_type AS assetType, asset_id AS assetId, effective_date AS effectiveDate,
              changed_fields_json AS changedFieldsJson, previous_values_json AS previousValuesJson,
              new_values_json AS newValuesJson, source, performed_by AS performedBy,
              recorded_at AS recordedAt
       FROM asset_change_history
       WHERE workspace_id = ? AND asset_type = ? AND asset_id = ?
       ORDER BY effective_date DESC, recorded_at DESC, id DESC`,
      [this.workspaceId, assetType, assetId]
    );
    return rows.map(row => ({
      id: row.id,
      assetType: row.assetType,
      assetId: row.assetId,
      effectiveDate: row.effectiveDate,
      changedFields: parseJson<string[]>(row.changedFieldsJson, []),
      previousValues: sanitizeValues(parseJson<Record<string, unknown>>(row.previousValuesJson, {})),
      newValues: sanitizeValues(parseJson<Record<string, unknown>>(row.newValuesJson, {})),
      source: row.source,
      performedBy: row.performedBy,
      recordedAt: row.recordedAt
    }));
  }

  async restoreAssetState(
    assetType: LifecycleAssetType,
    assetId: string,
    historyId: string,
    reason: string,
    performedBy: string,
    inventoryRepo: InventoryRepository
  ): Promise<Record<string, unknown>> {
    const trimmedReason = reason.trim();
    if (!trimmedReason) throw new Error('Vui lòng nhập lý do khôi phục');
    const historyRow = await this.database.first<{
      id: string;
      effectiveDate: string;
      previousValuesJson: string;
    }>(
      `SELECT id, effective_date AS effectiveDate, previous_values_json AS previousValuesJson
       FROM asset_change_history
       WHERE id = ? AND workspace_id = ? AND asset_type = ? AND asset_id = ?`,
      [historyId, this.workspaceId, assetType, assetId]
    );
    if (!historyRow) throw new Error('Không tìm thấy bản ghi thay đổi của tài sản');

    const previousSnapshot = parseJson<Record<string, unknown>>(historyRow.previousValuesJson, {});
    const allowedFields = new Set(RESTORABLE_FIELDS[assetType]);
    const patch: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(previousSnapshot)) {
      if (allowedFields.has(key)) {
        patch[key] = value;
      }
    }
    if (Object.keys(patch).length === 0) {
      throw new Error('Bản ghi này không có dữ liệu để khôi phục');
    }

    const getCurrent = async () => {
      if (assetType === 'laptop') return await inventoryRepo.getLaptop(assetId);
      if (assetType === 'pc') return await inventoryRepo.getDesktopPC(assetId);
      if (assetType === 'monitor') return await inventoryRepo.getMonitor(assetId);
      return await inventoryRepo.getDeskPhone(assetId);
    };
    const current = await getCurrent();
    if (!current) throw new Error('Không tìm thấy tài sản để khôi phục');

    let updated: unknown = null;
    if (assetType === 'laptop') {
      updated = await inventoryRepo.updateLaptop(assetId, patch as Parameters<InventoryRepository['updateLaptop']>[1]);
    } else if (assetType === 'pc') {
      updated = await inventoryRepo.updateDesktopPC(assetId, patch as Parameters<InventoryRepository['updateDesktopPC']>[1]);
    } else if (assetType === 'monitor') {
      updated = await inventoryRepo.updateMonitor(assetId, patch as Parameters<InventoryRepository['updateMonitor']>[1]);
    } else {
      updated = await inventoryRepo.updateDeskPhone(assetId, patch as Parameters<InventoryRepository['updateDeskPhone']>[1]);
    }
    if (!updated) throw new Error('Không tìm thấy tài sản để khôi phục');

    const restoredObj = updated as Record<string, unknown>;
    await this.recordAssetChange({
      assetType,
      assetId,
      effectiveDate: normalizeDateOnly(restoredObj.returnDate || restoredObj.hoDate || historyRow.effectiveDate),
      previousValues: current as unknown as Record<string, unknown>,
      newValues: restoredObj,
      source: 'restore',
      performedBy,
      force: true
    });
    await this.recordLifecycleEvent({
      assetType,
      assetId,
      eventType: 'RESTORE',
      fromStatus: String((current as unknown as Record<string, unknown>).status ?? ''),
      toStatus: String(restoredObj.status ?? ''),
      details: { historyId, reason: trimmedReason },
      performedBy
    });
    return restoredObj;
  }

  async syncLicenseAssignmentHistory(
    licenseId: string,
    previousAssignedTo: unknown,
    nextAssignedTo: unknown,
    meta: { companyId?: string; siteId?: string },
    inventoryRepo: InventoryRepository
  ): Promise<void> {
    try {
      const prevIds = new Set(parseEmployeeIds(previousAssignedTo));
      const nextIds = new Set(parseEmployeeIds(nextAssignedTo));
      const today = new Date().toISOString().slice(0, 10);
      const now = new Date().toISOString();

      const removed = [...prevIds].filter(id => !nextIds.has(id));
      const added = [...nextIds].filter(id => !prevIds.has(id));
      if (!removed.length && !added.length) return;

      for (const empId of removed) {
        await this.database.run(
          `UPDATE license_assignment_history
           SET ended_at = ?, occurred_at = ?
           WHERE workspace_id = ? AND license_id = ? AND employee_id = ?
             AND action = 'ASSIGNED' AND ended_at IS NULL`,
          [today, now, this.workspaceId, licenseId, empId]
        );
      }

      if (added.length) {
        const users = await inventoryRepo.listUsers();
        const userByEmpId = new Map(users.map(user => [user.employeeId, user]));
        for (const empId of added) {
          const user = userByEmpId.get(empId);
          await this.database.run(
            `INSERT INTO license_assignment_history
              (id, workspace_id, license_id, employee_id, action, started_at, ended_at,
               department_id, department_name, company_id, site_id, source, occurred_at)
             VALUES (?, ?, ?, ?, 'ASSIGNED', ?, NULL, ?, ?, ?, ?, 'license_assignment', ?)`,
            [
              crypto.randomUUID(),
              this.workspaceId,
              licenseId,
              empId,
              today,
              user?.departmentId || null,
              user?.department || null,
              user?.companyId || meta.companyId || null,
              user?.siteId || meta.siteId || null,
              now
            ]
          );
        }
      }
    } catch {
      // Non-critical history sync must not break license updates on older schemas.
    }
  }

  async getLicenseAssignmentHistory(licenseId: string): Promise<LicenseAssignmentHistory[]> {
    const rows = await this.database.all<{
      id: string;
      licenseId: string;
      employeeId: string;
      action: string;
      occurredAt: string;
      startedAt: string;
      endedAt: string | null;
      departmentId: string | null;
      departmentName: string | null;
      companyId: string | null;
      siteId: string | null;
      source: string;
    }>(
      `SELECT id, license_id AS licenseId, employee_id AS employeeId, action,
              occurred_at AS occurredAt, started_at AS startedAt, ended_at AS endedAt,
              department_id AS departmentId, department_name AS departmentName,
              company_id AS companyId, site_id AS siteId, source
       FROM license_assignment_history
       WHERE workspace_id = ? AND license_id = ?
       ORDER BY started_at DESC, occurred_at DESC`,
      [this.workspaceId, licenseId]
    );
    return rows.map(row => ({
      ...row,
      action: row.action as LicenseAssignmentHistory['action'],
      endedAt: row.endedAt || undefined,
      departmentId: row.departmentId || undefined,
      departmentName: row.departmentName || undefined,
      companyId: row.companyId || undefined,
      siteId: row.siteId || undefined
    }));
  }

  async getLicenseAssignmentsAtDate(
    asOfDate: string,
    departmentName: string | undefined,
    inventoryRepo: InventoryRepository
  ): Promise<LicenseAssignmentReportRow[]> {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(asOfDate)) {
      throw new Error('Ngày chốt báo cáo không hợp lệ');
    }
    const values: SqlValue[] = [this.workspaceId, asOfDate, asOfDate];
    const departmentClause = departmentName
      ? ' AND COALESCE(h.department_name, u.department) = ?'
      : '';
    if (departmentName) values.push(departmentName);

    const rows = await this.database.all<{
      id: string;
      licenseId: string;
      softwareName: string;
      employeeId: string;
      departmentId: string | null;
      departmentName: string | null;
      companyId: string | null;
      siteId: string | null;
      startedAt: string;
      endedAt: string | null;
      source: string;
    }>(
      `SELECT h.id, h.license_id AS licenseId, l.software_name AS softwareName,
              h.employee_id AS employeeId, COALESCE(h.department_id, u.department_id) AS departmentId,
              COALESCE(h.department_name, u.department) AS departmentName,
              COALESCE(h.company_id, u.company_id, l.company_id) AS companyId,
              h.site_id AS siteId, h.started_at AS startedAt, h.ended_at AS endedAt,
              h.source
       FROM license_assignment_history h
       JOIN software_licenses l ON l.id = h.license_id AND l.workspace_id = h.workspace_id
       LEFT JOIN users u ON u.employee_id = h.employee_id AND u.workspace_id = h.workspace_id
       WHERE h.workspace_id = ?
         AND h.action = 'ASSIGNED'
         AND h.started_at <= ?
         AND (h.ended_at IS NULL OR h.ended_at > ?)${departmentClause}`,
      values
    );

    const licensesWithHistory = new Set(rows.map(row => row.licenseId));
    const fallbackRows: LicenseAssignmentReportRow[] = [];
    const [licenses, users] = await Promise.all([
      inventoryRepo.listSoftwareLicenses(),
      inventoryRepo.listUsers()
    ]);
    const userByEmpId = new Map(users.map(user => [user.employeeId, user]));
    for (const license of licenses) {
      if (licensesWithHistory.has(license.id)) continue;
      for (const empId of parseEmployeeIds(license.assignedTo)) {
        const user = userByEmpId.get(empId);
        const dept = user?.department || undefined;
        if (departmentName && dept !== departmentName) continue;
        fallbackRows.push({
          id: `fallback-${license.id}-${empId}`,
          licenseId: license.id,
          softwareName: license.softwareName,
          employeeId: empId,
          departmentId: user?.departmentId || undefined,
          departmentName: dept,
          companyId: user?.companyId || license.companyId || undefined,
          siteId: user?.siteId || license.siteId || undefined,
          startedAt: normalizeDateOnly(license.createdAt, asOfDate),
          endedAt: undefined,
          source: 'current_assignment'
        });
      }
    }

    return [
      ...rows.map(row => ({
        id: row.id,
        licenseId: row.licenseId,
        softwareName: row.softwareName,
        employeeId: row.employeeId,
        departmentId: row.departmentId || undefined,
        departmentName: row.departmentName || undefined,
        companyId: row.companyId || undefined,
        siteId: row.siteId || undefined,
        startedAt: row.startedAt,
        endedAt: row.endedAt || undefined,
        source: row.source
      })),
      ...fallbackRows
    ].sort((a, b) =>
      String(a.departmentName || 'zzz').localeCompare(String(b.departmentName || 'zzz'))
      || a.softwareName.localeCompare(b.softwareName)
      || a.employeeId.localeCompare(b.employeeId)
    );
  }

  async getAssetInventoryAtDate(
    assetType: 'user' | 'pc' | 'monitor' | 'desk_phone' | 'laptop',
    asOfDate: string,
    inventoryRepo: InventoryRepository
  ): Promise<Record<string, unknown>[]> {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(asOfDate)) {
      throw new Error('Ngày chốt báo cáo không hợp lệ');
    }
    const currentRows = (
      assetType === 'user'
        ? await inventoryRepo.listUsers()
        : assetType === 'laptop'
          ? await inventoryRepo.listLaptops()
          : assetType === 'pc'
            ? await inventoryRepo.listDesktopPCs()
            : assetType === 'monitor'
              ? await inventoryRepo.listMonitors()
              : await inventoryRepo.listDeskPhones()
    ) as unknown as Record<string, unknown>[];

    const changeRows = await this.database.all<{
      assetId: string;
      newValuesJson: string;
    }>(
      `SELECT asset_id AS assetId, new_values_json AS newValuesJson
       FROM asset_change_history
       WHERE workspace_id = ? AND asset_type = ? AND effective_date <= ?
       ORDER BY asset_id, effective_date ASC, recorded_at ASC, id ASC`,
      [this.workspaceId, assetType, asOfDate]
    );

    const mergedByAsset = new Map<string, Record<string, unknown>>();
    for (const row of changeRows) {
      const next = sanitizeValues(parseJson<Record<string, unknown>>(row.newValuesJson, {}));
      mergedByAsset.set(row.assetId, {
        ...(mergedByAsset.get(row.assetId) || {}),
        ...next
      });
    }

    return currentRows
      .filter(current => {
        const id = String(current.id || '');
        if (mergedByAsset.has(id)) return true;
        const createdDate = normalizeDateOnly(current.createdAt, '9999-12-31');
        return createdDate <= asOfDate;
      })
      .map(current => {
        const id = String(current.id || '');
        const historical = mergedByAsset.get(id);
        return {
          ...(historical || current),
          id,
          assetId: id,
          snapshotDataAvailable: Boolean(historical)
        };
      });
  }

  async getEntitySnapshotAtDate(
    entityType: string,
    entityId: string,
    asOfDate: string,
    inventoryRepo: InventoryRepository
  ): Promise<Record<string, unknown> | null> {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(asOfDate)) {
      throw new Error('Ngày chốt báo cáo không hợp lệ');
    }
    const changes = await this.database.all<{ newValuesJson: string }>(
      `SELECT new_values_json AS newValuesJson
       FROM asset_change_history
       WHERE workspace_id = ? AND asset_type = ? AND asset_id = ? AND effective_date <= ?
       ORDER BY effective_date ASC, recorded_at ASC, id ASC`,
      [this.workspaceId, entityType, entityId, asOfDate]
    );
    let current: unknown = null;
    if (entityType === 'laptop') current = await inventoryRepo.getLaptop(entityId);
    else if (entityType === 'pc') current = await inventoryRepo.getDesktopPC(entityId);
    else if (entityType === 'monitor') current = await inventoryRepo.getMonitor(entityId);
    else if (entityType === 'desk_phone') current = await inventoryRepo.getDeskPhone(entityId);
    else if (entityType === 'user') current = await inventoryRepo.getUser(entityId);
    else if (entityType === 'network_device') current = await inventoryRepo.getNetworkDevice(entityId);
    else if (entityType === 'software_license') current = await inventoryRepo.getSoftwareLicense(entityId);
    else if (entityType === 'vendor') current = await inventoryRepo.getVendor(entityId);

    if (!current && changes.length === 0) return null;
    let merged: Record<string, unknown> = current ? sanitizeValues(current as Record<string, unknown>) : {};
    for (const row of changes) {
      merged = { ...merged, ...sanitizeValues(parseJson<Record<string, unknown>>(row.newValuesJson, {})) };
    }
    return {
      ...merged,
      id: entityId,
      asOf: asOfDate,
      snapshotDataAvailable: changes.length > 0
    };
  }

  async getLaptopInventorySummary(asOfDate: string, inventoryRepo: InventoryRepository) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(asOfDate)) {
      throw new Error('Ngày chốt báo cáo không hợp lệ');
    }
    const snapshot = await this.getAssetInventoryAtDate('laptop', asOfDate, inventoryRepo);
    const byStatus: Record<string, number> = {};
    const byOwnership: Record<string, number> = {};
    for (const row of snapshot) {
      const status = String(row.status || 'UNKNOWN');
      const ownership = String(row.ownershipType || 'PURCHASED');
      byStatus[status] = (byStatus[status] || 0) + 1;
      byOwnership[ownership] = (byOwnership[ownership] || 0) + 1;
    }
    return {
      asOf: asOfDate,
      total: snapshot.length,
      inUse: byStatus.IN_USE || 0,
      inStock: byStatus.IN_STOCK || 0,
      maintenance: byStatus.MAINTENANCE || 0,
      broken: byStatus.BROKEN || 0,
      disposed: byStatus.DISPOSED || 0,
      rented: byOwnership.RENTED || 0,
      purchased: byOwnership.PURCHASED || 0,
      byStatus,
      byOwnership
    };
  }

  async getLaptopAssignmentReport(fromDate: string, toDate: string, inventoryRepo: InventoryRepository) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fromDate) || !/^\d{4}-\d{2}-\d{2}$/.test(toDate)) {
      throw new Error('Khoảng thời gian báo cáo không hợp lệ');
    }
    const [laptops, users] = await Promise.all([
      inventoryRepo.listLaptops(),
      inventoryRepo.listUsers()
    ]);
    const userById = new Map(users.map(u => [u.id, u]));
    const endExclusive = addUtcDays(toDate, 1);

    return laptops
      .filter(laptop => ['IN_USE', 'IN_STOCK', 'MAINTENANCE'].includes(laptop.status))
      .map(laptop => {
        const handover = laptop.hoDate ? normalizeDateOnly(laptop.hoDate) : null;
        const isInUse = laptop.status === 'IN_USE' && handover !== null && handover < endExclusive;
        const periodStart = isInUse && handover && handover > fromDate ? handover : fromDate;
        const employee = laptop.assignedUserId ? userById.get(laptop.assignedUserId) : undefined;
        return {
          id: `laptop-${laptop.id}-${periodStart}`,
          assetId: laptop.id,
          serialNumber: laptop.serialNumber,
          model: laptop.model,
          contractNo: laptop.contractNo || '',
          ownershipType: laptop.ownershipType || 'PURCHASED',
          purchaseDate: laptop.purchaseDate || '',
          rentalEndDate: laptop.rentalEndDate || '',
          monthlyRentalCost: Number(laptop.monthlyRentalCost || 0),
          companyId: laptop.companyId,
          siteId: laptop.siteId,
          assignedUserId: isInUse ? laptop.assignedUserId || null : null,
          employeeId: isInUse ? employee?.employeeId || '' : '',
          employeeName: isInUse ? laptop.employeeName || '' : '',
          department: isInUse ? laptop.department || 'Chưa phân loại' : 'Administration',
          locationType: isInUse
            ? 'USER'
            : laptop.status === 'MAINTENANCE'
              ? 'MAINTENANCE'
              : 'IT_INVENTORY',
          periodStart,
          periodEnd: endExclusive
        };
      });
  }

  async getLaptopCostReport(month: string, inventoryRepo: InventoryRepository) {
    if (!/^\d{4}-\d{2}$/.test(month)) throw new Error('Tháng báo cáo không hợp lệ');
    const [year, monthNumber] = month.split('-').map(Number);
    if (monthNumber < 1 || monthNumber > 12) throw new Error('Tháng báo cáo không hợp lệ');

    const daysInMonth = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
    const fromDate = `${month}-01`;
    const toDate = `${month}-${String(daysInMonth).padStart(2, '0')}`;
    const monthEndExclusiveDate = addUtcDays(toDate, 1);

    const [laptops, users] = await Promise.all([
      inventoryRepo.listLaptops(),
      inventoryRepo.listUsers()
    ]);
    const employeeIdsByUserId = new Map(users.map(u => [u.id, u.employeeId]));
    const rentedLaptops = laptops.filter(laptop =>
      laptop.ownershipType === 'RENTED'
      && Number(laptop.monthlyRentalCost || 0) > 0
      && ['IN_USE', 'IN_STOCK', 'MAINTENANCE'].includes(laptop.status)
    );

    const periods: Array<Record<string, unknown> & { days: number; periodStart: string; periodEnd: string; assetId: string; monthlyRentalCost: number; locationType: string; department: string }> = [];

    const pushBounded = (base: Record<string, unknown>, periodStart: string, periodEnd: string, contractStart: string, contractEnd: string) => {
      const start = contractStart > periodStart ? contractStart : periodStart;
      const end = contractEnd < periodEnd ? contractEnd : periodEnd;
      if (start >= end) return;
      const days = Math.round((new Date(`${end}T00:00:00Z`).getTime() - new Date(`${start}T00:00:00Z`).getTime()) / 86400000);
      if (days <= 0) return;
      periods.push({
        ...(base as { assetId: string; monthlyRentalCost: number; locationType: string; department: string }),
        periodStart: start,
        periodEnd: end,
        days
      });
    };

    for (const laptop of rentedLaptops) {
      const contractStart = laptop.purchaseDate ? normalizeDateOnly(laptop.purchaseDate) : fromDate;
      const contractEnd = laptop.rentalEndDate ? addUtcDays(normalizeDateOnly(laptop.rentalEndDate), 1) : monthEndExclusiveDate;
      const handoverDate = laptop.hoDate ? normalizeDateOnly(laptop.hoDate) : null;
      const hasTeamHandover = laptop.status === 'IN_USE'
        && handoverDate !== null
        && Boolean(String(laptop.department || '').trim());
      const common = {
        assetId: laptop.id,
        companyId: laptop.companyId,
        serialNumber: laptop.serialNumber,
        model: laptop.model,
        contractNo: laptop.contractNo || '',
        monthlyRentalCost: Number(laptop.monthlyRentalCost || 0)
      };

      if (!hasTeamHandover || !handoverDate || handoverDate >= monthEndExclusiveDate) {
        pushBounded({
          ...common,
          employeeId: '',
          employeeName: '',
          department: 'Administration',
          locationType: laptop.status === 'MAINTENANCE' ? 'MAINTENANCE' : 'IT_INVENTORY'
        }, fromDate, monthEndExclusiveDate, contractStart, contractEnd);
        continue;
      }

      if (handoverDate > fromDate) {
        pushBounded({
          ...common,
          employeeId: '',
          employeeName: '',
          department: 'Administration',
          locationType: 'IT_INVENTORY'
        }, fromDate, handoverDate, contractStart, contractEnd);
      }

      pushBounded({
        ...common,
        employeeId: employeeIdsByUserId.get(laptop.assignedUserId || '') || '',
        employeeName: laptop.employeeName || '',
        department: laptop.department || 'Chưa phân loại',
        locationType: 'USER'
      }, handoverDate > fromDate ? handoverDate : fromDate, monthEndExclusiveDate, contractStart, contractEnd);
    }

    const coveredDays = new Set<string>();
    const departmentTotals = new Map<string, {
      key: string;
      department: string;
      locationType: string;
      assetDays: number;
      totalCost: number;
      laptopIds: Set<string>;
    }>();
    const laptopRows: Array<Record<string, unknown>> = [];

    for (const row of periods) {
      for (let day = 0; day < row.days; day += 1) {
        coveredDays.add(addUtcDays(row.periodStart, day));
      }
      const totalCost = proratedMonthlyRentalCost(Number(row.monthlyRentalCost || 0), daysInMonth, row.days);
      const department = row.locationType === 'USER' ? (row.department || 'Chưa phân loại') : 'Common';
      laptopRows.push({
        assetId: row.assetId,
        companyId: row.companyId,
        serialNumber: row.serialNumber,
        model: row.model,
        contractNo: row.contractNo,
        monthlyRentalCost: row.monthlyRentalCost,
        department,
        locationType: row.locationType,
        employeeId: row.employeeId,
        employeeName: row.employeeName,
        periodStart: row.periodStart,
        periodEnd: row.periodEnd,
        assetDays: row.days,
        totalCost: Number(totalCost.toFixed(2))
      });

      const currentDept = departmentTotals.get(department) || {
        key: department,
        department,
        locationType: row.locationType === 'USER' ? 'USER' : 'ADMINISTRATION',
        assetDays: 0,
        totalCost: 0,
        laptopIds: new Set<string>()
      };
      currentDept.assetDays += row.days;
      currentDept.totalCost += totalCost;
      currentDept.laptopIds.add(row.assetId);
      departmentTotals.set(department, currentDept);
    }

    const departmentRows = [...departmentTotals.values()]
      .map(({ laptopIds, ...rest }) => ({
        ...rest,
        laptopCount: laptopIds.size,
        totalCost: Number(rest.totalCost.toFixed(2))
      }))
      .sort((a, b) => b.totalCost - a.totalCost);

    laptopRows.sort((a, b) =>
      String(a.serialNumber || '').localeCompare(String(b.serialNumber || ''))
      || String(a.periodStart || '').localeCompare(String(b.periodStart || ''))
    );

    return {
      month,
      daysInMonth,
      coveredDays: coveredDays.size,
      totalCost: Number(departmentRows.reduce((sum, row) => sum + row.totalCost, 0).toFixed(2)),
      rows: laptopRows,
      departmentRows
    };
  }
}
