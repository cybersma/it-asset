import type { PortableBindings, SqlDatabase } from './sql-database.js';
import { isWorkspaceUnlimitedSaasLimits } from './usage-reporter.js';

export type WorkspaceQuotaResource = 'assets' | 'users' | 'licenses' | 'tickets';

export interface WorkspaceQuotaLimits {
  maxAssets: number;
  maxUsers: number;
  maxLicenses: number;
  maxTickets: number;
  maxImportRows: number;
}

export interface WorkspaceQuotaUsage {
  assets: number;
  users: number;
  licenses: number;
  tickets: number;
}

export interface WorkspaceQuotaExceeded {
  resource: WorkspaceQuotaResource;
  current: number;
  limit: number;
  message: string;
}

/**
 * Free Plan enforces a default 200-user cap per workspace (overridable via
 * QUOTA_MAX_USERS). Assets, licenses, tickets, and import rows are unlimited
 * (0) by default and governed by shared workspace resource metering in CyberSMA Portal.
 * Operators may still opt in to explicit caps via QUOTA_MAX_* environment bindings.
 */
export const DEFAULT_FREE_PLAN_QUOTAS: WorkspaceQuotaLimits = {
  maxAssets: 0,
  maxUsers: 200,
  maxLicenses: 0,
  maxTickets: 0,
  maxImportRows: 0
};

function parsePositiveQuota(raw: string | undefined, fallback: number): number {
  if (!raw || !raw.trim()) return fallback;
  const parsed = Number(raw.trim());
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : fallback;
}

export function resolveWorkspaceQuotas(
  bindings: PortableBindings = {},
  options: { unlimited?: boolean } = {}
): WorkspaceQuotaLimits {
  if (options.unlimited) {
    return {
      maxAssets: 0,
      maxUsers: 0,
      maxLicenses: 0,
      maxTickets: 0,
      maxImportRows: 0
    };
  }
  return {
    maxAssets: parsePositiveQuota(bindings.QUOTA_MAX_ASSETS, DEFAULT_FREE_PLAN_QUOTAS.maxAssets),
    maxUsers: parsePositiveQuota(bindings.QUOTA_MAX_USERS, DEFAULT_FREE_PLAN_QUOTAS.maxUsers),
    maxLicenses: parsePositiveQuota(bindings.QUOTA_MAX_LICENSES, DEFAULT_FREE_PLAN_QUOTAS.maxLicenses),
    maxTickets: parsePositiveQuota(bindings.QUOTA_MAX_TICKETS, DEFAULT_FREE_PLAN_QUOTAS.maxTickets),
    maxImportRows: parsePositiveQuota(bindings.QUOTA_MAX_IMPORT_ROWS, DEFAULT_FREE_PLAN_QUOTAS.maxImportRows)
  };
}

async function safeCount(database: SqlDatabase, sql: string, values: readonly string[]): Promise<number> {
  try {
    const row = await database.first<{ count: number }>(sql, values);
    return Number(row?.count ?? 0);
  } catch (error) {
    if (error instanceof Error && /no such table/i.test(error.message)) {
      return 0;
    }
    throw error;
  }
}

export async function countWorkspaceAssets(database: SqlDatabase, workspaceId: string): Promise<number> {
  try {
    const row = await database.first<{ count: number }>(
      `SELECT
         (SELECT COUNT(*) FROM laptops WHERE workspace_id = ?)
         + (SELECT COUNT(*) FROM desktop_pcs WHERE workspace_id = ?)
         + (SELECT COUNT(*) FROM monitors WHERE workspace_id = ?)
         + (SELECT COUNT(*) FROM desk_phones WHERE workspace_id = ?)
         + (SELECT COUNT(*) FROM network_devices WHERE workspace_id = ?) AS count`,
      [workspaceId, workspaceId, workspaceId, workspaceId, workspaceId]
    );
    return Number(row?.count ?? 0);
  } catch (error) {
    if (error instanceof Error && /no such table: network_devices/i.test(error.message)) {
      const row = await database.first<{ count: number }>(
        `SELECT
           (SELECT COUNT(*) FROM laptops WHERE workspace_id = ?)
           + (SELECT COUNT(*) FROM desktop_pcs WHERE workspace_id = ?)
           + (SELECT COUNT(*) FROM monitors WHERE workspace_id = ?)
           + (SELECT COUNT(*) FROM desk_phones WHERE workspace_id = ?) AS count`,
        [workspaceId, workspaceId, workspaceId, workspaceId]
      );
      return Number(row?.count ?? 0);
    }
    throw error;
  }
}

export async function countWorkspaceResource(
  database: SqlDatabase,
  workspaceId: string,
  resource: WorkspaceQuotaResource
): Promise<number> {
  if (resource === 'assets') {
    return countWorkspaceAssets(database, workspaceId);
  }
  if (resource === 'users') {
    return safeCount(database, 'SELECT COUNT(*) AS count FROM users WHERE workspace_id = ?', [workspaceId]);
  }
  if (resource === 'licenses') {
    return safeCount(database, 'SELECT COUNT(*) AS count FROM software_licenses WHERE workspace_id = ?', [workspaceId]);
  }
  return safeCount(
    database,
    "SELECT COUNT(*) AS count FROM it_tickets WHERE workspace_id = ? AND status <> 'ARCHIVED'",
    [workspaceId]
  );
}

export async function getWorkspaceQuotaUsage(
  database: SqlDatabase,
  workspaceId: string
): Promise<WorkspaceQuotaUsage> {
  const [assets, users, licenses, tickets] = await Promise.all([
    countWorkspaceResource(database, workspaceId, 'assets'),
    countWorkspaceResource(database, workspaceId, 'users'),
    countWorkspaceResource(database, workspaceId, 'licenses'),
    countWorkspaceResource(database, workspaceId, 'tickets')
  ]);
  return { assets, users, licenses, tickets };
}

const RESOURCE_LABELS: Record<WorkspaceQuotaResource, string> = {
  assets: 'thiết bị',
  users: 'nhân sự',
  licenses: 'bản quyền phần mềm',
  tickets: 'ticket đang hoạt động'
};

export async function checkWorkspaceQuota(
  database: SqlDatabase,
  workspaceId: string,
  resource: WorkspaceQuotaResource,
  bindings: PortableBindings = {},
  additional = 1
): Promise<WorkspaceQuotaExceeded | null> {
  if (await isWorkspaceUnlimitedSaasLimits(bindings, workspaceId)) return null;
  const limits = resolveWorkspaceQuotas(bindings);
  const limit = resource === 'assets'
    ? limits.maxAssets
    : resource === 'users'
      ? limits.maxUsers
      : resource === 'licenses'
        ? limits.maxLicenses
        : limits.maxTickets;
  if (limit <= 0) return null;
  const current = await countWorkspaceResource(database, workspaceId, resource);
  if (current + additional > limit) {
    return {
      resource,
      current,
      limit,
      message: `Workspace đã đạt hạn mức Free Plan tối đa ${limit} ${RESOURCE_LABELS[resource]} (hiện có ${current}/${limit}).`
    };
  }
  return null;
}
