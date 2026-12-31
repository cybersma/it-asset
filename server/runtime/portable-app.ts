import { Hono, type MiddlewareHandler } from 'hono';
import { D1SqlDatabase } from './d1-database.js';
import { isWorkspaceUnlimitedSaasLimits, sharedItAssetUsageBuffer } from './usage-reporter.js';
import {
  AdminAccountInputError,
  AuthenticationService,
  type AdminAccountInput
} from './authentication-service.js';
import { hasPortablePermission, type PortablePermission } from './authorization.js';
import {
  OrganizationRepository,
  OrganizationInUseError,
  OrganizationValidationError,
  type CompanyInput,
  type DepartmentInput,
  type SiteInput
} from './organization-repository.js';
import {
  InventoryDuplicateError,
  InventoryRepository,
  InventoryValidationError,
  type DeskPhoneInput,
  type DesktopPCInput,
  type EmployeeInput,
  type InventoryFilter,
  type LaptopInput,
  type MonitorInput
} from './inventory-repository.js';
import {
  TicketRepository,
  TicketCompletionError
} from './ticket-repository.js';
import {
  LaptopRentalContractError,
  LaptopRentalContractRepository
} from './laptop-rental-contract-repository.js';
import { ArchiveError, ArchiveRepository } from './archive-repository.js';
import { CredentialEncryptionError } from './credential-crypto.js';
import {
  CredentialRepository,
  CredentialValidationError
} from './credential-repository.js';
import type {
  AdminAccount,
  SystemStats,
  SystemSetting,
  Ticket,
  TicketDeviceLock,
  TicketDeviceType,
  TicketTask
} from '../../src/types.js';
import type { PortableBindings, SqlDatabase } from './sql-database.js';
import {
  checkWorkspaceQuota,
  countWorkspaceResource,
  getWorkspaceQuotaUsage,
  resolveWorkspaceQuotas,
  type WorkspaceQuotaResource
} from './workspace-quota.js';
import {
  WorkspaceBackupError,
  WorkspaceBackupRepository
} from './workspace-backup-repository.js';
import { SlidingWindowRateLimiter } from './rate-limit.js';
import { MailingRepository, MailingValidationError } from './mailing-repository.js';
import { SeatMapError, SeatMapRepository } from './seat-map-repository.js';
import { AuditAndChatRepository } from './audit-chat-repository.js';
import {
  AssetHistoryRepository,
  type LifecycleAssetType
} from './asset-history-repository.js';
import {
  generateEmail,
  generateUsername,
  removeVietnameseDiacritics
} from '../name-utils.js';
import { getResignationSchedule } from '../resignation-schedule.js';
import {
  canFinalizeResignationUserStatus,
  isResignationAccountActionAllowed
} from '../ticket-automation-policy.js';
import {
  PORTABLE_MCP_TOOLS,
  executePortableMcpTool,
  runPortableAiCopilot
} from './portable-mcp.js';

type AppEnvironment = {
  Bindings: PortableBindings;
  Variables: {
    database: SqlDatabase;
    account: AdminAccount;
    bootstrapUsername: string;
    bootstrapPassword: string;
    externalApiKey: string;
    credentialEncryptionKey: string;
    authMode: 'sso' | 'local';
    storageMode: 'd1' | 'sqlite';
    auditLogged?: boolean;
  };
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isOptionalText(value: unknown): boolean {
  return value === undefined || value === null || typeof value === 'string';
}

function isOptionalStatus(value: unknown): boolean {
  return value === undefined || value === 'ACTIVE' || value === 'INACTIVE';
}

async function readJsonObject(context: {
  req: { json: () => Promise<unknown> };
}): Promise<Record<string, unknown> | null> {
  try {
    const body = await context.req.json();
    return isRecord(body) ? body : null;
  } catch (error) {
    if (error instanceof SyntaxError) return null;
    throw error;
  }
}

function isCompanyInput(value: unknown): value is CompanyInput {
  return isRecord(value)
    && typeof value.code === 'string'
    && typeof value.name === 'string'
    && typeof value.shortName === 'string'
    && isOptionalText(value.emailDomain)
    && isOptionalStatus(value.status);
}

function isCompanyPatch(value: unknown): value is Partial<CompanyInput> {
  return isRecord(value)
    && isOptionalText(value.code)
    && isOptionalText(value.name)
    && isOptionalText(value.shortName)
    && isOptionalText(value.emailDomain)
    && isOptionalStatus(value.status);
}

function isSiteInput(value: unknown): value is SiteInput {
  return isRecord(value)
    && typeof value.companyId === 'string'
    && typeof value.code === 'string'
    && typeof value.name === 'string'
    && isOptionalText(value.address)
    && isOptionalStatus(value.status);
}

function isSitePatch(value: unknown): value is Partial<Omit<SiteInput, 'companyId'>> {
  return isRecord(value)
    && isOptionalText(value.code)
    && isOptionalText(value.name)
    && isOptionalText(value.address)
    && isOptionalStatus(value.status);
}

function isDepartmentInput(value: unknown): value is DepartmentInput {
  return isRecord(value)
    && typeof value.companyId === 'string'
    && typeof value.code === 'string'
    && typeof value.name === 'string'
    && isOptionalText(value.siteId)
    && isOptionalStatus(value.status);
}

function isDepartmentPatch(
  value: unknown
): value is Partial<Omit<DepartmentInput, 'companyId'>> {
  return isRecord(value)
    && isOptionalText(value.siteId)
    && isOptionalText(value.code)
    && isOptionalText(value.name)
    && isOptionalStatus(value.status);
}

function isAdminAccountInput(value: unknown): value is AdminAccountInput {
  return isRecord(value)
    && (value.username === undefined || typeof value.username === 'string')
    && isOptionalText(value.fullName)
    && isOptionalText(value.email)
    && isOptionalText(value.phone)
    && isOptionalText(value.notes)
    && isOptionalText(value.companyId)
    && (value.password === undefined || typeof value.password === 'string')
    && (value.role === undefined || ['user', 'admin', 'super_admin'].includes(String(value.role)))
    && (value.status === undefined || ['ACTIVE', 'INACTIVE'].includes(String(value.status)));
}

function isSettingUpdates(
  value: unknown
): value is Array<{ settingKey: string; settingValue: string }> {
  return Array.isArray(value)
    && value.every(item => isRecord(item)
      && typeof item.settingKey === 'string'
      && typeof item.settingValue === 'string');
}

function isOptionalTicketObject(value: unknown): boolean {
  return value === undefined || isRecord(value);
}

function isOptionalTicketText(value: unknown): boolean {
  return value === undefined || typeof value === 'string';
}

function isTicketTaskInput(value: unknown): value is Partial<TicketTask> {
  return isRecord(value)
    && isOptionalTicketText(value.id)
    && isOptionalTicketText(value.title)
    && isOptionalTicketText(value.taskType)
    && isOptionalTicketText(value.status)
    && isOptionalTicketText(value.action)
    && isOptionalTicketObject(value.params)
    && isOptionalTicketObject(value.result)
    && isOptionalTicketText(value.scheduledAt)
    && isOptionalTicketText(value.executedAt)
    && isOptionalTicketText(value.executedBy)
    && (value.sortOrder === undefined
      || (typeof value.sortOrder === 'number' && Number.isFinite(value.sortOrder)));
}

function isTicketInput(
  value: unknown
): value is Partial<Ticket> & { department?: string; tasks?: Partial<TicketTask>[] } {
  return isRecord(value)
    && isOptionalTicketText(value.id)
    && isOptionalTicketText(value.title)
    && isOptionalTicketText(value.description)
    && isOptionalTicketText(value.category)
    && isOptionalTicketText(value.priority)
    && isOptionalTicketText(value.status)
    && isOptionalTicketText(value.createdBy)
    && isOptionalTicketText(value.assignedTo)
    && isOptionalTicketText(value.relatedUserId)
    && isOptionalTicketText(value.employeeId)
    && isOptionalTicketText(value.fullName)
    && isOptionalTicketText(value.username)
    && isOptionalTicketText(value.email)
    && isOptionalTicketText(value.companyId)
    && isOptionalTicketText(value.lastWorkingDate)
    && isOptionalTicketText(value.dueDate)
    && isOptionalTicketText(value.scheduledAt)
    && isOptionalTicketText(value.notes)
    && isOptionalTicketText(value.department)
    && (value.tasks === undefined
      || (Array.isArray(value.tasks) && value.tasks.every(isTicketTaskInput)));
}

function validateSettingUpdates(settings: Array<{ settingKey: string; settingValue: string }>) {
  for (const { settingKey, settingValue } of settings) {
    if (settingKey === 'auto_backup_enabled' && settingValue !== 'true') {
      throw new Error('Tự động sao lưu luôn bật để đảm bảo có ít nhất một bản backup mỗi tuần');
    }
    if (settingKey === 'backup_frequency' && !['daily', 'weekly'].includes(settingValue)) {
      throw new Error('Tần suất sao lưu chỉ được là daily hoặc weekly');
    }
    if (settingKey === 'backup_time' && !/^([01]\d|2[0-3]):[0-5]\d$/.test(settingValue)) {
      throw new Error('Giờ sao lưu phải theo định dạng HH:MM, từ 00:00 đến 23:59');
    }
    if (['notification_license_expiring_days', 'notification_credential_expiring_days'].includes(settingKey)) {
      const days = settingValue.split(',').map(part => part.trim()).map(Number);
      if (
        days.some(day => !Number.isInteger(day) || day < 1 || day > 3650)
        || new Set(days).size !== days.length
        || days.some((day, index) => index > 0 && days[index - 1] <= day)
      ) {
        throw new Error(`${settingKey} phải là danh sách ngày duy nhất theo thứ tự giảm dần, từ 1 đến 3650 (ví dụ: 30,7,1)`);
      }
    }
  }
}

function adminAccountError(
  context: Parameters<MiddlewareHandler<AppEnvironment>>[0],
  error: unknown
) {
  if (error instanceof AdminAccountInputError) {
    return context.json({ error: error.message }, 400);
  }
  if (error instanceof Error && /UNIQUE constraint failed/i.test(error.message)) {
    return context.json({ error: 'Tên đăng nhập đã được sử dụng' }, 409);
  }
  if (error instanceof Error && /FOREIGN KEY constraint failed/i.test(error.message)) {
    return context.json({ error: 'Công ty không hợp lệ' }, 400);
  }
  throw error;
}

function requirePermission(permission: PortablePermission): MiddlewareHandler<AppEnvironment> {
  return async (context, next) => {
    if (!hasPortablePermission(context.get('account').role, permission)) {
      return context.json({ error: 'Bạn không có quyền thực hiện thao tác này' }, 403);
    }
    await next();
  };
}

function currentWorkspaceId(context: Parameters<MiddlewareHandler<AppEnvironment>>[0]): string {
  return context.get('account').workspaceId || 'legacy';
}

function organizationError(
  context: Parameters<MiddlewareHandler<AppEnvironment>>[0],
  error: unknown
) {
  if (error instanceof OrganizationValidationError) {
    return context.json({ error: error.message }, 400);
  }
  if (error instanceof Error && /UNIQUE constraint failed/i.test(error.message)) {
    return context.json({ error: 'Mã này đã được sử dụng' }, 409);
  }
  if (error instanceof Error && /FOREIGN KEY constraint failed/i.test(error.message)) {
    return context.json({ error: 'Liên kết công ty hoặc chi nhánh không hợp lệ' }, 400);
  }
  throw error;
}

function inventoryError(
  context: Parameters<MiddlewareHandler<AppEnvironment>>[0],
  error: unknown
) {
  if (error instanceof InventoryValidationError) {
    return context.json({ error: error.message }, 400);
  }
  if (error instanceof InventoryDuplicateError) {
    return context.json({
      error: error.message,
      errorCode: 'DUPLICATE_RECORD',
      field: error.field
    }, 409);
  }
  if (error instanceof Error && /FOREIGN KEY constraint failed/i.test(error.message)) {
    return context.json({ error: 'Bản ghi đang được tham chiếu và không thể xóa' }, 409);
  }
  throw error;
}

function laptopRentalContractError(
  context: Parameters<MiddlewareHandler<AppEnvironment>>[0],
  error: unknown
) {
  if (error instanceof LaptopRentalContractError) {
    return context.json({ error: error.message }, error.status);
  }
  if (error instanceof Error && /UNIQUE constraint failed/i.test(error.message)) {
    return context.json({ error: 'Contract No đã được sử dụng' }, 409);
  }
  throw error;
}

function archiveError(
  context: Parameters<MiddlewareHandler<AppEnvironment>>[0],
  error: unknown
) {
  if (error instanceof ArchiveError) {
    return context.json({ error: error.message }, error.status);
  }
  throw error;
}

function credentialError(
  context: Parameters<MiddlewareHandler<AppEnvironment>>[0],
  error: unknown
) {
  if (error instanceof CredentialEncryptionError) {
    return context.json({ error: error.message }, 503);
  }
  if (error instanceof CredentialValidationError) {
    return context.json({ error: error.message }, 400);
  }
  if (error instanceof Error && /UNIQUE constraint failed/i.test(error.message)) {
    return context.json({ error: 'Tiêu đề credential đã được sử dụng' }, 409);
  }
  throw error;
}

function inventoryFilter(context: Parameters<MiddlewareHandler<AppEnvironment>>[0]): InventoryFilter {
  return {
    search: context.req.query('search'),
    status: context.req.query('status'),
    department: context.req.query('department'),
    brand: context.req.query('brand'),
    companyId: context.req.query('companyId'),
    siteId: context.req.query('siteId'),
    departmentId: context.req.query('departmentId'),
    assignedUserId: context.req.query('assignedUserId'),
    deviceType: context.req.query('deviceType'),
    vendorType: context.req.query('vendorType'),
    category: context.req.query('category'),
    securityLevel: context.req.query('securityLevel')
  };
}

async function findTicketDeviceLock(
  context: Parameters<MiddlewareHandler<AppEnvironment>>[0],
  assetType: TicketDeviceType,
  assetId: string
): Promise<TicketDeviceLock | undefined> {
  const locks = await new TicketRepository(context.get('database'), currentWorkspaceId(context)).getDeviceLocks();
  return locks.find(lock => lock.assetType === assetType && lock.assetId === assetId);
}

function ticketDeviceLockedResponse(
  context: Parameters<MiddlewareHandler<AppEnvironment>>[0],
  lock: TicketDeviceLock
) {
  return context.json({
    error: `Thiết bị đang chờ xử lý bởi Ticket ${lock.ticketCode}: ${lock.taskTitle}.`,
    errorCode: 'TICKET_DEVICE_LOCKED'
  }, 409);
}

function normalizeNationality(value: unknown): unknown {
  if (value == null || value === '') return value;
  if (typeof value !== 'string') {
    throw new InventoryValidationError('Quốc tịch phải là chuỗi ký tự hợp lệ');
  }
  const trimmed = value.trim();
  if (!trimmed) return '';
  if (trimmed.length > 64 || /[\u0000-\u001F\u007F]/.test(trimmed)) {
    throw new InventoryValidationError('Quốc tịch không hợp lệ (tối đa 64 ký tự)');
  }
  const normalized = trimmed.toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const nationalityByAlias: Record<string, string> = {
    VN: 'VN',
    VIETNAM: 'VN',
    'VIET NAM': 'VN',
    VIETNAMESE: 'VN',
    KR: 'KR',
    KOREA: 'KR',
    KOREAN: 'KR',
    'SOUTH KOREA': 'KR',
    'REPUBLIC OF KOREA': 'KR',
    'HAN QUOC': 'KR',
    IN: 'IN',
    INDIA: 'IN',
    INDIAN: 'IN',
    'AN DO': 'IN',
    BHARAT: 'IN',
    US: 'US',
    USA: 'US',
    'UNITED STATES': 'US',
    JP: 'JP',
    JAPAN: 'JP',
    JAPANESE: 'JP',
    'NHAT BAN': 'JP',
    SG: 'SG',
    SINGAPORE: 'SG',
    CN: 'CN',
    CHINA: 'CN',
    CHINESE: 'CN',
    TW: 'TW',
    TAIWAN: 'TW',
    TH: 'TH',
    THAILAND: 'TH',
    UK: 'GB',
    GB: 'GB',
    'UNITED KINGDOM': 'GB'
  };
  if (nationalityByAlias[normalized]) {
    return nationalityByAlias[normalized];
  }
  if (/^[a-zA-Z]{2}$/.test(trimmed)) {
    return trimmed.toUpperCase();
  }
  return trimmed;
}

async function normalizeInventoryPayload(
  context: Parameters<MiddlewareHandler<AppEnvironment>>[0],
  body: Record<string, unknown>,
  resource: 'users' | 'laptops' | 'desktop_pcs' | 'monitors' | 'desk_phones',
  requireDepartment = false
): Promise<Record<string, unknown>> {
  const database = context.get('database');
  const settings = await database.all<{ settingKey: string; settingValue: string | null }>(
    `SELECT setting_key AS "settingKey", setting_value AS "settingValue"
     FROM system_settings WHERE workspace_id = ?`, [currentWorkspaceId(context)]
  );
  const values = new Map(settings.map(setting => [setting.settingKey, setting.settingValue ?? '']));
  const normalized = { ...body };
  if (normalized.nationality !== undefined) {
    normalized.nationality = normalizeNationality(normalized.nationality);
  }

  if (values.get('organization_company_selector_enabled') === 'false') {
    const companies = await new OrganizationRepository(database, currentWorkspaceId(context)).getCompanies();
    const configuredCompanyName = (values.get('company_name') || '').trim().toLowerCase();
    const defaultCompanyId = companies.find(
      company => company.name.trim().toLowerCase() === configuredCompanyName
    )?.id || values.get('organization_default_company_id') || companies[0]?.id || '';
    if (!defaultCompanyId) throw new InventoryValidationError('Chưa cấu hình công ty mặc định');
    normalized.companyId = defaultCompanyId;
  }

  if (
    'ownershipType' in normalized
    && (values.get('asset_ownership_purchased_enabled') === 'false'
      || values.get('asset_ownership_rented_enabled') === 'false')
  ) {
    normalized.ownershipType = values.get('asset_ownership_rented_enabled') !== 'false'
      ? 'RENTED'
      : 'PURCHASED';
  }

  if (resource !== 'users') {
    const rawStatus = normalized.status;
    if (rawStatus !== undefined && rawStatus !== null) {
      if (typeof rawStatus !== 'string') {
        throw new InventoryValidationError('status must be text');
      }
      const status = rawStatus.trim().toLowerCase()
        .replace(/đ/g, 'd')
        .replace(/[\u200B-\u200D\uFEFF]/g, '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/\s+/g, ' ');
      const statusAliases: Record<string, string> = {
        'dang cap phat': 'IN_USE',
        'dang su dung': 'IN_USE',
        'trong kho': 'IN_STOCK',
        'san sang': 'IN_STOCK',
        'dang sua chua': 'MAINTENANCE',
        'bao hanh': 'MAINTENANCE',
        broken: 'BROKEN',
        'hu hong': 'BROKEN',
        'da thanh ly': 'DISPOSED'
      };
      normalized.status = statusAliases[status] ?? rawStatus.trim();
    } else if (rawStatus === undefined) {
      normalized.status = 'IN_STOCK';
    }

    if (resource === 'laptops') {
      const ownership = typeof normalized.ownershipType === 'string'
        ? normalized.ownershipType.trim().toLowerCase()
          .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
        : '';
      const rentedAliases = ['rent', 'rental', 'rented', 'lease', 'leased', 'thue', 'dang thue'];
      const purchasedAliases = ['purchased', 'purchase', 'owned', 'bought', 'mua', 'so huu'];
      if (ownership) {
        if (rentedAliases.includes(ownership)) normalized.ownershipType = 'RENTED';
        else if (purchasedAliases.includes(ownership)) normalized.ownershipType = 'PURCHASED';
        else throw new InventoryValidationError('Hình thức sở hữu không hợp lệ; dùng Purchased/Mua hoặc Rented/Thuê');
      } else if (
        (normalized.monthlyRentalCost != null && String(normalized.monthlyRentalCost).trim() !== '')
        || Boolean(normalized.rentalEndDate)
      ) {
        normalized.ownershipType = 'RENTED';
      } else if (normalized.ownershipType === '') {
        normalized.ownershipType = 'PURCHASED';
      }

      const hasRentalFields = (
        normalized.monthlyRentalCost != null
        && String(normalized.monthlyRentalCost).trim() !== ''
      ) || Boolean(normalized.rentalEndDate);
      if (normalized.ownershipType === 'PURCHASED' && hasRentalFields) {
        throw new InventoryValidationError('Laptop Mua không được có giá thuê hoặc ngày kết thúc thuê');
      }
    }
  }

  if (normalized.companyId != null && normalized.companyId !== '') {
    if (typeof normalized.companyId !== 'string') {
      throw new InventoryValidationError('companyId must be text');
    }
    const companyCode = normalized.companyId.trim();
    const company = await database.first<{ id: string }>(
      `SELECT id FROM companies
       WHERE id = ? OR LOWER(code) = LOWER(?) OR LOWER(name) = LOWER(?)
       LIMIT 1`,
      [companyCode, companyCode, companyCode]
    );
    if (!company) throw new InventoryValidationError(`Công ty "${companyCode}" không tồn tại trong danh mục Cài đặt`);
    normalized.companyId = company.id;
  }

  if (resource !== 'users') {
    const assignedUserId = normalized.assignedUserId == null
      ? ''
      : typeof normalized.assignedUserId === 'string'
        ? normalized.assignedUserId.trim()
        : (() => { throw new InventoryValidationError('assignedUserId must be text'); })();
    const assignedEmployeeId = normalized.assignedEmployeeId == null
      ? ''
      : typeof normalized.assignedEmployeeId === 'string'
        ? normalized.assignedEmployeeId.trim()
        : (() => { throw new InventoryValidationError('assignedEmployeeId must be text'); })();
    const assignedUsername = normalized.assignedUsername == null
      ? ''
      : typeof normalized.assignedUsername === 'string'
        ? normalized.assignedUsername.trim()
        : (() => { throw new InventoryValidationError('assignedUsername must be text'); })();

    if (assignedUserId || assignedEmployeeId || assignedUsername) {
      const users = await database.all<{
        id: string;
        status: string;
        fullName: string | null;
        companyId: string | null;
        siteId: string | null;
        departmentId: string | null;
        department: string | null;
      }>(
        `SELECT id, status, full_name AS "fullName", company_id AS "companyId",
                site_id AS "siteId", department_id AS "departmentId", department
         FROM users
         WHERE (? <> '' AND id = ?)
            OR (? <> '' AND LOWER(employee_id) = LOWER(?))
            OR (? <> '' AND LOWER(COALESCE(username, '')) = LOWER(?))
         LIMIT 2`,
        [
          assignedUserId, assignedUserId,
          assignedEmployeeId, assignedEmployeeId,
          assignedUsername, assignedUsername
        ]
      );
      if (!users.length) {
        throw new InventoryValidationError(
          `Không tìm thấy nhân viên với Employee ID "${assignedEmployeeId || assignedUsername || assignedUserId}"`
        );
      }
      if (users.length > 1) {
        throw new InventoryValidationError('Thông tin nhân viên được gán không khớp');
      }
      const user = users[0];
      if (user.status !== 'ACTIVE') {
        throw new InventoryValidationError('Không thể cấp phát tài sản cho nhân viên không hoạt động');
      }
      if (assignedUserId && assignedUserId !== user.id) {
        throw new InventoryValidationError('Thông tin nhân viên được gán không khớp');
      }
      normalized.assignedUserId = user.id;
      normalized.employeeName = user.fullName ?? '';
      normalized.companyId = normalized.companyId || user.companyId || undefined;
      normalized.siteId = normalized.siteId || user.siteId || undefined;
      normalized.departmentId = normalized.departmentId || user.departmentId || undefined;
      normalized.department = user.department || normalized.department || undefined;
    }

    if (resource === 'desk_phones') {
      const status = normalized.status;
      if (status === 'BROKEN' || status === 'MAINTENANCE') {
        normalized.sharedName = typeof normalized.sharedName === 'string'
          ? normalized.sharedName.trim() || null
          : normalized.sharedName;
      } else if (normalized.assignedUserId || assignedEmployeeId || assignedUsername) {
        normalized.status = 'IN_USE';
        normalized.sharedName = null;
      } else if (typeof normalized.sharedName === 'string' && normalized.sharedName.trim()) {
        normalized.status = 'IN_USE';
        normalized.assignedUserId = null;
        normalized.employeeName = null;
      } else {
        normalized.status = 'IN_STOCK';
        normalized.employeeName = null;
        normalized.department = null;
        normalized.departmentId = null;
      }
    }
  }

  const departmentText = typeof normalized.department === 'string'
    ? normalized.department.trim()
    : '';
  if (requireDepartment && !departmentText && !normalized.departmentId) {
    throw new InventoryValidationError('Phòng ban là bắt buộc');
  }
  const isInventory = resource !== 'users'
    && (normalized.status === 'IN_STOCK' || /^Kho IT/i.test(departmentText));
  if (
    isInventory
    && (normalized.assignedEmployeeId || normalized.assignedUsername
      || (typeof normalized.employeeName === 'string' && normalized.employeeName.trim()))
  ) {
    throw new InventoryValidationError(
      'Tài sản Trong kho không được có thông tin nhân viên; muốn mapping user phải chọn Đang cấp phát'
    );
  }

  if (normalized.departmentId) {
    const department = await database.first<{
      id: string;
      companyId: string;
      name: string;
      code: string;
    }>(
      `SELECT id, company_id AS "companyId", name, code
       FROM departments WHERE id = ? AND status = 'ACTIVE'`,
      [String(normalized.departmentId).trim()]
    );
    if (!department) {
      throw new InventoryValidationError('Bộ phận không tồn tại hoặc đã ngưng sử dụng');
    }
    if (normalized.companyId && normalized.companyId !== department.companyId) {
      throw new InventoryValidationError('Bộ phận không thuộc công ty đã chọn');
    }
    normalized.companyId = normalized.companyId || department.companyId;
    normalized.departmentId = department.id;
    normalized.department = department.name;
  } else if (departmentText && !isInventory) {
    const companyId = typeof normalized.companyId === 'string' ? normalized.companyId : '';
    const parameters = companyId
      ? [departmentText, departmentText, companyId]
      : [departmentText, departmentText];
    const departments = await database.all<{
      id: string;
      companyId: string;
      name: string;
    }>(
      `SELECT id, company_id AS "companyId", name
       FROM departments
       WHERE status = 'ACTIVE'
         AND (LOWER(name) = LOWER(?) OR LOWER(code) = LOWER(?))
         ${companyId ? 'AND company_id = ?' : ''}
       LIMIT 2`,
      parameters
    );
    if (departments.length > 1) {
      throw new InventoryValidationError(
        `Bộ phận "${departmentText}" không xác định duy nhất; vui lòng chọn công ty và bộ phận cụ thể`
      );
    }
    const department = departments[0];
    if (!department) {
      throw new InventoryValidationError(`Bộ phận "${departmentText}" chưa được khai báo trong Cài đặt`);
    }
    normalized.departmentId = department.id;
    normalized.companyId = normalized.companyId || department.companyId;
    normalized.department = department.name;
  }

  if (isInventory) {
    normalized.department = null;
    normalized.departmentId = null;
    normalized.assignedUserId = null;
    normalized.employeeName = null;
  }
  if (
    ['laptops', 'desktop_pcs', 'monitors'].includes(resource)
    && normalized.status === 'IN_USE'
    && !(typeof normalized.employeeName === 'string' && normalized.employeeName.trim())
    && !normalized.departmentManaged
  ) {
    throw new InventoryValidationError('Tài sản đang sử dụng bắt buộc phải có người sử dụng');
  }
  return normalized;
}

export type PortableRuntimeConfig = Pick<
  PortableBindings,
  'AUTH_MODE' | 'PORTABLE_INITIAL_ADMIN_USERNAME' | 'PORTABLE_INITIAL_ADMIN_PASSWORD' | 'EXTERNAL_API_KEY'
  | 'CREDENTIALS_ENCRYPTION_KEY' | 'MAIL_CREDENTIALS_KEY' | 'STORAGE_MODE'
> & {
  RATE_LIMIT_LOGIN_PER_MIN?: number;
  RATE_LIMIT_BACKUP_PER_MIN?: number;
  RATE_LIMIT_IMPORT_PER_MIN?: number;
};

const BASE_SECURITY_HEADERS: ReadonlyArray<readonly [string, string]> = [
  ['X-Content-Type-Options', 'nosniff'],
  ['X-Frame-Options', 'DENY'],
  ['Referrer-Policy', 'strict-origin-when-cross-origin'],
  ['Permissions-Policy', 'camera=(), microphone=(), geolocation=()'],
  ['Strict-Transport-Security', 'max-age=31536000; includeSubDomains']
];

function applySecurityHeaders(response: Response, noStore: boolean): Response {
  const headers = new Headers(response.headers);
  for (const [name, value] of BASE_SECURITY_HEADERS) {
    if (!headers.has(name)) headers.set(name, value);
  }
  if (noStore && !headers.has('Cache-Control')) {
    headers.set('Cache-Control', 'no-store');
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers
  });
}

function getClientIp(context: Parameters<MiddlewareHandler<AppEnvironment>>[0]): string {
  const cfIp = context.req.header('cf-connecting-ip')?.trim();
  if (cfIp) return cfIp;
  const forwarded = context.req.header('x-forwarded-for')?.split(',')[0]?.trim();
  if (forwarded) return forwarded;
  return 'local';
}

export function createPortableApp(
  createDatabase: (bindings: PortableBindings) => SqlDatabase = bindings => {
    if (!bindings.DB) throw new Error('D1 database binding DB is not configured');
    return new D1SqlDatabase(bindings.DB);
  },
  runtimeConfig: PortableRuntimeConfig = {}
) {
  const app = new Hono<AppEnvironment>();
  const rateLimiter = new SlidingWindowRateLimiter();
  const loginRateLimit = runtimeConfig.RATE_LIMIT_LOGIN_PER_MIN ?? 15;
  const backupRateLimit = runtimeConfig.RATE_LIMIT_BACKUP_PER_MIN ?? 10;
  const importRateLimit = runtimeConfig.RATE_LIMIT_IMPORT_PER_MIN ?? 10;
  const rateWindowMs = 60_000;

  const enforceRateLimit = (
    context: Parameters<MiddlewareHandler<AppEnvironment>>[0],
    bucket: string,
    limit: number
  ) => {
    const result = rateLimiter.consume(bucket, limit, rateWindowMs);
    if (!result.allowed) {
      context.header('Retry-After', String(result.retryAfterSeconds));
      return context.json(
        {
          error: `Bạn thao tác quá nhanh. Vui lòng thử lại sau ${result.retryAfterSeconds} giây.`,
          errorCode: 'RATE_LIMITED'
        },
        429
      );
    }
    return null;
  };

  app.use('*', async (context, next) => {
    await next();
    const isSensitivePath = context.req.path.startsWith('/api/')
      || context.req.path.startsWith('/__asset_');
    context.res = applySecurityHeaders(context.res, isSensitivePath);
  });

  app.onError((error, context) => {
    console.error('[it-asset] unhandled error', {
      method: context.req.method,
      path: context.req.path,
      name: error instanceof Error ? error.name : 'UnknownError',
      message: error instanceof Error ? error.message : String(error)
    });
    const response = context.json(
      { error: 'Lỗi hệ thống nội bộ. Vui lòng thử lại sau.' },
      500
    );
    return applySecurityHeaders(response, true);
  });

  const getAuthMode = (bindings: PortableBindings): 'sso' | 'local' =>
    runtimeConfig.AUTH_MODE ?? bindings.AUTH_MODE ?? 'local';
  const getStorageMode = (bindings: PortableBindings): 'd1' | 'sqlite' =>
    runtimeConfig.STORAGE_MODE ?? bindings.STORAGE_MODE ?? 'd1';

  // The SSO callback is a public browser route rather than an /api route,
  // but it still needs the D1-backed account/session service to exchange the
  // one-time Platform token for an Asset session.
  app.use('/__asset_sso_callback', async (context, next) => {
    const bindings = context.env || {};
    context.set('database', createDatabase(bindings));
    context.set('authMode', getAuthMode(bindings));
    context.set('storageMode', getStorageMode(bindings));
    await next();
  });

  app.use('/api/*', async (context, next) => {
    const bindings = context.env || {};
    context.set('database', createDatabase(bindings));
    context.set(
      'bootstrapUsername',
      runtimeConfig.PORTABLE_INITIAL_ADMIN_USERNAME
        ?? bindings.PORTABLE_INITIAL_ADMIN_USERNAME
        ?? 'superadmin'
    );
    context.set(
      'bootstrapPassword',
      runtimeConfig.PORTABLE_INITIAL_ADMIN_PASSWORD
        ?? bindings.PORTABLE_INITIAL_ADMIN_PASSWORD
        ?? ''
    );
    context.set('externalApiKey', runtimeConfig.EXTERNAL_API_KEY ?? bindings.EXTERNAL_API_KEY ?? '');
    context.set(
      'credentialEncryptionKey',
      runtimeConfig.CREDENTIALS_ENCRYPTION_KEY
        ?? runtimeConfig.MAIL_CREDENTIALS_KEY
        ?? bindings.CREDENTIALS_ENCRYPTION_KEY
        ?? bindings.MAIL_CREDENTIALS_KEY
        ?? ''
    );
    context.set('authMode', getAuthMode(bindings));
    context.set('storageMode', getStorageMode(bindings));
    await next();
  });

  const statsCache = new Map<string, { value: unknown; expiresAt: number }>();
  const deploymentStatusCache = new Map<string, { status: 'active' | 'paused' | 'stopped'; expiresAt: number }>();

  const getDeploymentStatus = async (database: SqlDatabase, workspaceId = 'legacy'): Promise<'active' | 'paused' | 'stopped'> => {
    const cacheKey = workspaceId || 'legacy';
    const now = Date.now();
    const cached = deploymentStatusCache.get(cacheKey);
    if (cached && cached.expiresAt > now) {
      return cached.status;
    }
    let status: 'active' | 'paused' | 'stopped' = 'active';
    try {
      if (cacheKey === 'legacy') {
        const setting = await database.first<{ value: string }>(
          "SELECT setting_value AS value FROM system_settings WHERE setting_key = 'platform_deployment_status' AND workspace_id = 'legacy'"
        );
        if (setting?.value === 'paused' || setting?.value === 'stopped') {
          status = setting.value;
        }
      } else {
        const rows = await database.all<{ workspaceId: string; value: string }>(
          "SELECT workspace_id AS workspaceId, setting_value AS value FROM system_settings WHERE setting_key = 'platform_deployment_status' AND workspace_id IN (?, 'legacy')",
          [cacheKey]
        );
        const scoped = rows.find(row => row.workspaceId === cacheKey);
        const fallback = rows.find(row => row.workspaceId === 'legacy');
        const resolved = scoped?.value ?? fallback?.value;
        if (resolved === 'paused' || resolved === 'stopped') {
          status = resolved;
        }
      }
    } catch {
      // Older test databases may not have system_settings yet.
    }
    deploymentStatusCache.set(cacheKey, { status, expiresAt: now + 30_000 });
    return status;
  };

  app.use('/api/*', async (context, next) => {
    const isHealthCheck = context.req.path === '/api/health';
    const isAuthModeRequest = context.req.path === '/api/auth/mode' && context.req.method === 'GET';
    const isLoginRequest = context.req.path === '/api/auth/login' && context.req.method === 'POST';
    const isPortalIntegration = context.req.path.startsWith('/api/integrations/portal');
    if (isHealthCheck || isAuthModeRequest || isPortalIntegration) return next();

    const deploymentStatus = await getDeploymentStatus(context.get('database'));
    if (deploymentStatus !== 'active') {
      return context.json(
        {
          error: 'Hệ thống đang tạm dừng hoạt động. Vui lòng kích hoạt lại trong CyberSMA Portal.',
          errorCode: 'DEPLOYMENT_INACTIVE',
          deploymentStatus
        },
        503
      );
    }

    if (isLoginRequest) return next();

    const authorization = context.req.header('authorization') || '';
    const token = /^Bearer ([0-9a-f]{96})$/i.exec(authorization)?.[1];
    if (!token) return context.json({ error: 'Chưa đăng nhập hoặc phiên đã hết hạn' }, 401);

    const account = await new AuthenticationService(context.get('database')).getSessionAccount(token);
    if (!account) return context.json({ error: 'Chưa đăng nhập hoặc phiên đã hết hạn' }, 401);
    context.set('account', account);
    if (account.workspaceId && account.workspaceId !== 'legacy') {
      const workspaceStatus = await getDeploymentStatus(context.get('database'), account.workspaceId);
      if (workspaceStatus !== 'active') {
        return context.json(
          {
            error: 'Workspace đang tạm dừng hoạt động. Vui lòng kích hoạt lại trong CyberSMA Portal.',
            errorCode: 'DEPLOYMENT_INACTIVE',
            deploymentStatus: workspaceStatus
          },
          503
        );
      }
    }
    if (
      context.req.method !== 'GET'
      && context.req.method !== 'HEAD'
      && !context.req.path.startsWith('/api/auth/')
      && sharedItAssetUsageBuffer.isBlocked(account.workspaceId)
    ) {
      return context.json(
        {
          error: 'Workspace đã chạm 100% hạn mức tài nguyên. Bạn có thể bật x2 hạn mức hôm nay trong CyberSMA Portal hoặc chờ sang chu kỳ mới.',
          errorCode: 'WORKSPACE_QUOTA_EXCEEDED'
        },
        429
      );
    }
    const database = context.get('database');
    const startMs = Date.now();
    let d1ReadRows = 0;
    let d1WriteRows = 0;
    const trackD1 = database instanceof D1SqlDatabase;
    if (trackD1) {
      database.setMetricsListener(metrics => {
        d1ReadRows += metrics.d1ReadRows;
        d1WriteRows += metrics.d1WriteRows;
      });
    }
    try {
      await next();
    } finally {
      if (trackD1) {
        database.setMetricsListener(null);
      }
      if (account.workspaceId && account.workspaceId !== 'legacy') {
        sharedItAssetUsageBuffer.record(account.workspaceId, {
          requests: 1,
          cpuMs: Math.max(1, Date.now() - startMs),
          d1ReadRows,
          d1WriteRows
        });
        const flushPromise = sharedItAssetUsageBuffer.maybeFlush(context.env || {});
        try {
          context.executionCtx?.waitUntil(flushPromise);
        } catch {
          flushPromise.catch(() => {});
        }
      }
    }
    if (context.req.method !== 'GET' && context.req.method !== 'HEAD') {
      statsCache.delete(account.workspaceId || 'legacy');
      if (
        !context.get('auditLogged')
        && context.res.status >= 200
        && context.res.status < 300
        && shouldAutoAuditPath(context.req.path)
      ) {
        const inferred = inferAuditEntry(context.req.method, context.req.path);
        if (inferred) {
          await new AuditAndChatRepository(context.get('database'), account.workspaceId || 'legacy').logAudit({
            action: inferred.action,
            tableName: inferred.tableName,
            recordId: inferred.recordId,
            details: inferred.details,
            performedBy: account.fullName || account.username || 'SysAdmin'
          });
        }
      }
    }
  });

  const writeAuditLog = async (
    context: Parameters<MiddlewareHandler<AppEnvironment>>[0],
    entry: { action: string; tableName: string; recordId?: string; details: string }
  ) => {
    context.set('auditLogged', true);
    const account = context.get('account');
    await new AuditAndChatRepository(context.get('database'), currentWorkspaceId(context)).logAudit({
      ...entry,
      performedBy: account?.fullName || account?.username || 'SysAdmin'
    });
  };

  function shouldAutoAuditPath(path: string): boolean {
    if (
      path.startsWith('/api/auth/')
      || path.startsWith('/api/chat-sessions')
      || path.startsWith('/api/mcp')
      || path.startsWith('/api/ai/')
      || path.startsWith('/api/integrations/portal')
    ) {
      return false;
    }
    return path.startsWith('/api/');
  }

  function inferAuditEntry(
    method: string,
    path: string
  ): { action: string; tableName: string; recordId?: string; details: string } | null {
    const tableRoutes: Array<[RegExp, string]> = [
      [/^\/api\/laptops(?:\/([^/]+))?/, 'laptops'],
      [/^\/api\/pcs(?:\/([^/]+))?/, 'desktop_pcs'],
      [/^\/api\/monitors(?:\/([^/]+))?/, 'monitors'],
      [/^\/api\/desk-phones(?:\/([^/]+))?/, 'desk_phones'],
      [/^\/api\/users(?:\/([^/]+))?/, 'users'],
      [/^\/api\/network-devices(?:\/([^/]+))?/, 'network_devices'],
      [/^\/api\/licenses(?:\/([^/]+))?/, 'software_licenses'],
      [/^\/api\/vendors(?:\/([^/]+))?/, 'third_party_vendors'],
      [/^\/api\/credentials(?:\/([^/]+))?/, 'password_credentials'],
      [/^\/api\/mailing-lists\/[^/]+\/members(?:\/([^/]+))?/, 'mailing_list_members'],
      [/^\/api\/mailing-lists(?:\/([^/]+))?/, 'mailing_lists'],
      [/^\/api\/mailing-external-emails(?:\/([^/]+))?/, 'mailing_external_emails'],
      [/^\/api\/tickets(?:\/([^/]+))?/, 'it_tickets'],
      [/^\/api\/companies(?:\/([^/]+))?/, 'companies'],
      [/^\/api\/sites(?:\/([^/]+))?/, 'sites'],
      [/^\/api\/departments(?:\/([^/]+))?/, 'departments'],
      [/^\/api\/seat-maps(?:\/([^/]+))?/, 'seat_maps'],
      [/^\/api\/laptop-rental-contracts(?:\/([^/]+))?/, 'laptop_rental_contracts'],
      [/^\/api\/admin-accounts(?:\/([^/]+))?/, 'admin_accounts'],
      [/^\/api\/settings(?:\/([^/]+))?/, 'system_settings'],
      [/^\/api\/external-api(?:\/([^/]+))?/, 'system_settings'],
      [/^\/api\/backups(?:\/([^/]+))?/, 'workspace_backups'],
      [/^\/api\/archive(?:\/([^/]+))?/, 'archive']
    ];
    let tableName = '';
    let recordId: string | undefined;
    for (const [pattern, name] of tableRoutes) {
      const match = pattern.exec(path);
      if (match) {
        tableName = name;
        const candidate = match[1];
        if (candidate && !['restore', 'archive', 'sync', 'now', 'approve', 'complete', 'run'].includes(candidate)) {
          recordId = decodeURIComponent(candidate);
        }
        break;
      }
    }
    if (!tableName) return null;

    let action = method === 'POST' ? 'CREATE' : method === 'DELETE' ? 'DELETE' : 'UPDATE';
    if (path.includes('/restore')) action = 'RESTORE';
    else if (path.includes('/archive') && method === 'POST') action = 'ARCHIVE';
    else if (path === '/api/backups/now') action = 'BACKUP';

    const actionLabels: Record<string, string> = {
      CREATE: 'Thêm mới',
      UPDATE: 'Cập nhật',
      DELETE: 'Xóa',
      ARCHIVE: 'Lưu trữ',
      RESTORE: 'Khôi phục',
      BACKUP: 'Sao lưu'
    };
    const tableLabels: Record<string, string> = {
      laptops: 'laptop',
      desktop_pcs: 'máy tính bàn (PC)',
      monitors: 'màn hình',
      desk_phones: 'điện thoại bàn',
      users: 'nhân viên',
      network_devices: 'thiết bị mạng',
      software_licenses: 'bản quyền phần mềm',
      third_party_vendors: 'đối tác',
      password_credentials: 'thông tin đăng nhập',
      mailing_lists: 'mailing list',
      mailing_list_members: 'thành viên mailing list',
      mailing_external_emails: 'email ngoài',
      it_tickets: 'ticket',
      companies: 'công ty',
      sites: 'chi nhánh',
      departments: 'phòng ban',
      seat_maps: 'sơ đồ chỗ ngồi',
      laptop_rental_contracts: 'hợp đồng thuê laptop',
      admin_accounts: 'tài khoản quản trị',
      system_settings: 'cài đặt hệ thống',
      workspace_backups: 'bản sao lưu',
      archive: 'bản ghi lưu trữ'
    };

    const actionLabel = actionLabels[action] || action;
    const tableLabel = tableLabels[tableName] || tableName;

    return {
      action,
      tableName,
      recordId,
      details: `${actionLabel} ${tableLabel}`
    };
  }

  const enforceQuota = async (
    context: Parameters<MiddlewareHandler<AppEnvironment>>[0],
    resource: WorkspaceQuotaResource,
    additional = 1
  ) => {
    const exceeded = await checkWorkspaceQuota(
      context.get('database'),
      currentWorkspaceId(context),
      resource,
      context.env || {},
      additional
    );
    if (!exceeded) return null;
    return context.json({
      error: exceeded.message,
      errorCode: 'WORKSPACE_QUOTA_EXCEEDED',
      quota: {
        resource: exceeded.resource,
        current: exceeded.current,
        limit: exceeded.limit
      }
    }, 403);
  };

  app.get('/api/workspace/quota', requirePermission('view_assets'), async context => {
    const workspaceId = currentWorkspaceId(context);
    const unlimited = await isWorkspaceUnlimitedSaasLimits(context.env || {}, workspaceId);
    const [usage, limits] = await Promise.all([
      getWorkspaceQuotaUsage(context.get('database'), workspaceId),
      Promise.resolve(resolveWorkspaceQuotas(context.env || {}, { unlimited }))
    ]);
    return context.json({ workspaceId, limits, usage });
  });

  app.get('/api/health', async context => {
    const timestamp = new Date().toISOString();
    try {
      const schema = await context.get('database').first<{ value: string }>(
        "SELECT value FROM app_meta WHERE key = 'schema_version'"
      );
      if (!schema) throw new Error('Database schema migration is missing');
      let setting: { value: string } | null = null;
      try {
        setting = await context.get('database').first<{ value: string }>(
          "SELECT setting_value AS value FROM system_settings WHERE setting_key = 'platform_deployment_status'"
        );
      } catch {
        // Older portable test databases may not have settings yet.
      }
      const deploymentStatus = setting?.value === 'paused' || setting?.value === 'stopped' ? setting.value : 'active';
      const payload = { status: 'ok', product: 'it-asset', contractVersion: '1', deploymentStatus, timestamp, db: context.get('storageMode') === 'sqlite' ? 'SQLite connected' : 'D1 connected' };
      return context.json(payload, deploymentStatus === 'active' ? 200 : 503);
    } catch (error) {
      console.error('[Portable health check failed]:', error instanceof Error ? error.message : error);
      return context.json({ status: 'error', timestamp, db: 'SQLite compatible storage unavailable' }, 503);
    }
  });

  const requirePortalService: MiddlewareHandler<AppEnvironment> = async (context, next) => {
    const expected = context.env.PORTAL_SERVICE_TOKEN || '';
    if (!expected || context.req.header('x-portal-service-token') !== expected) {
      return context.json({ error: 'Portal service chưa được xác thực' }, 401);
    }
    await next();
  };

  const exchangePortalSsoToken = async (context: Parameters<MiddlewareHandler<AppEnvironment>>[0], rawToken: string) => {
    const verifyUrl = context.env.PLATFORM_SSO_VERIFY_URL;
    const serviceToken = context.env.PLATFORM_SSO_SERVICE_TOKEN || context.env.PORTAL_SERVICE_TOKEN;
    if (!verifyUrl || !serviceToken) throw new Error('SSO Platform chưa được cấu hình');
    const response = await fetch(verifyUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-portal-service-token': serviceToken },
      body: JSON.stringify({ token: rawToken })
    });
    const body = await response.json().catch(() => ({})) as { error?: string; productCode?: string; email?: string; name?: string; workspaceId?: string; workspaceRole?: string; user?: { email?: string; name?: string; fullName?: string; workspaceId?: string; workspaceRole?: string } };
    if (!response.ok || body.productCode !== 'it-asset') throw new Error(body.error || 'SSO token không hợp lệ hoặc đã hết hạn');
    const resolvedWorkspaceId = (body.user?.workspaceId || body.workspaceId || '').trim();
    const pinnedWorkspaceId = (context.env.BYOC_WORKSPACE_ID || '').trim();
    if (pinnedWorkspaceId && resolvedWorkspaceId !== pinnedWorkspaceId) {
      throw new Error('Tài khoản không thuộc workspace của IT Asset BYOC này');
    }
    return new AuthenticationService(context.get('database')).loginPortalUser({
      email: body.user?.email || body.email || '',
      name: body.user?.name || body.user?.fullName || body.name,
      workspaceId: resolvedWorkspaceId || undefined,
      workspaceRole: body.user?.workspaceRole || body.workspaceRole
    });
  };

  app.get('/__asset_access', context => {
    if (getAuthMode(context.env || {}) === 'local') return context.redirect('/');
    const access = context.req.query('access');
    if (access) return context.redirect(`/__asset_sso_callback?access=${encodeURIComponent(access)}`);
    const startUrl = context.env.PLATFORM_SSO_START_URL;
    if (!startUrl) return context.text('SSO Platform chưa được cấu hình', 503);
    const target = new URL(startUrl);
    target.searchParams.set('product', 'it-asset');
    target.searchParams.set('return_to', `${new URL(context.req.url).origin}/__asset_sso_callback`);
    return context.redirect(target.toString());
  });

  app.get('/__asset_sso_callback', async context => {
    if (getAuthMode(context.env || {}) === 'local') return context.redirect('/');
    const access = context.req.query('access');
    if (!access) return context.redirect('/__asset_access');
    try {
      const result = await exchangePortalSsoToken(context, access);
      if ('error' in result) return context.text(result.error, 401);
      return context.redirect(`/#sso_token=${encodeURIComponent(result.token)}`);
    } catch (error) {
      return context.text(error instanceof Error ? error.message : 'SSO không thành công', 401);
    }
  });

  app.get('/api/integrations/portal/health', requirePortalService, async context => {
    const setting = await context.get('database').first<{ value: string }>(
      "SELECT setting_value AS value FROM system_settings WHERE setting_key = 'platform_deployment_status'"
    );
    const deploymentStatus = setting?.value === 'paused' || setting?.value === 'stopped' ? setting.value : 'active';
    return context.json({ status: 'ok', product: 'it-asset', contractVersion: '1', deploymentStatus });
  });

  app.get('/api/auth/mode', context => context.json({ mode: context.get('authMode') }));

  app.post('/api/integrations/portal/lifecycle', requirePortalService, async context => {
    const body = await readJsonObject(context);
    const action = body?.action;
    const deploymentStatus = action === 'pause' ? 'paused' : action === 'stop' ? 'stopped' : action === 'deploy' || action === 'resume' ? 'active' : null;
    if (!deploymentStatus) return context.json({ error: 'Lifecycle action không hợp lệ' }, 400);
    const workspaceId = typeof body?.workspaceId === 'string' && body.workspaceId.trim() ? body.workspaceId.trim() : 'legacy';
    const pinnedWorkspaceId = (context.env.BYOC_WORKSPACE_ID || '').trim();
    if (pinnedWorkspaceId && workspaceId !== pinnedWorkspaceId) {
      return context.json({ error: 'Token BYOC không khớp workspace' }, 403);
    }
    await context.get('database').run(
      `INSERT INTO system_settings (id, workspace_id, setting_key, setting_value, category, label, description, updated_at)
       VALUES (?, ?, 'platform_deployment_status', ?, 'PLATFORM', 'Deployment status', 'Managed by CyberSMA Portal lifecycle', ?)
       ON CONFLICT(workspace_id, setting_key) DO UPDATE SET setting_value = excluded.setting_value, updated_at = excluded.updated_at`,
      [crypto.randomUUID(), workspaceId, deploymentStatus, new Date().toISOString()]
    );
    deploymentStatusCache.set(workspaceId, { status: deploymentStatus, expiresAt: Date.now() + 30_000 });
    return context.json({ status: 'ok', product: 'it-asset', workspaceId, deploymentStatus });
  });

  app.post('/api/integrations/portal/snapshot', requirePortalService, async context => {
    const body = await readJsonObject(context);
    const workspaceId = typeof body?.workspaceId === 'string' ? body.workspaceId.trim() : '';
    if (!workspaceId || workspaceId.toLowerCase() === 'legacy') {
      return context.json({ error: 'workspaceId không hợp lệ' }, 400);
    }
    const pinnedWorkspaceId = (context.env.BYOC_WORKSPACE_ID || '').trim();
    if (pinnedWorkspaceId && workspaceId !== pinnedWorkspaceId) {
      return context.json({ error: 'Token BYOC không khớp workspace' }, 403);
    }
    const repo = new WorkspaceBackupRepository(context.get('database'), workspaceId);
    const result = await repo.exportSnapshotPayload('cybersma-portal');
    return context.json({
      ok: true,
      status: 'ok',
      product: 'it-asset',
      workspaceId,
      hasData: result.totalRows > 0,
      sizeBytes: result.sizeBytes,
      checksum: result.checksum,
      counts: result.counts,
      snapshot: result.payload
    });
  });

  app.post('/api/integrations/portal/destroy', requirePortalService, async context => {
    const body = await readJsonObject(context);
    const workspaceId = typeof body?.workspaceId === 'string' ? body.workspaceId.trim() : '';
    if (!workspaceId || workspaceId.toLowerCase() === 'legacy') {
      return context.json({ error: 'workspaceId không hợp lệ' }, 400);
    }
    const pinnedWorkspaceId = (context.env.BYOC_WORKSPACE_ID || '').trim();
    if (pinnedWorkspaceId && workspaceId !== pinnedWorkspaceId) {
      return context.json({ error: 'Token BYOC không khớp workspace' }, 403);
    }
    const repo = new WorkspaceBackupRepository(context.get('database'), workspaceId);
    try {
      const { deletedRows } = await repo.purgeWorkspaceData();
      statsCache.delete(workspaceId);
      deploymentStatusCache.delete(workspaceId);
      return context.json({
        ok: true,
        status: 'ok',
        product: 'it-asset',
        workspaceId,
        deleted: true,
        deletedRows
      });
    } catch (error) {
      if (error instanceof WorkspaceBackupError) {
        return context.json({ error: error.message }, error.statusCode as 400);
      }
      throw error;
    }
  });

  app.post('/api/integrations/portal/restore', requirePortalService, async context => {
    const body = await readJsonObject(context);
    const workspaceId = typeof body?.workspaceId === 'string' ? body.workspaceId.trim() : '';
    if (!workspaceId || workspaceId.toLowerCase() === 'legacy') {
      return context.json({ error: 'workspaceId không hợp lệ' }, 400);
    }
    const pinnedWorkspaceId = (context.env.BYOC_WORKSPACE_ID || '').trim();
    if (pinnedWorkspaceId && workspaceId !== pinnedWorkspaceId) {
      return context.json({ error: 'Token BYOC không khớp workspace' }, 403);
    }
    const rawSnapshot = body?.snapshot;
    const snapshotJson = typeof rawSnapshot === 'string'
      ? rawSnapshot
      : isRecord(rawSnapshot)
        ? JSON.stringify(rawSnapshot)
        : '';
    if (!snapshotJson) {
      return context.json({ error: 'Thiếu dữ liệu snapshot hợp lệ' }, 400);
    }
    const repo = new WorkspaceBackupRepository(context.get('database'), workspaceId);
    try {
      const restored = await repo.restoreFromJson(
        snapshotJson,
        'portal-recovery-restore.json',
        'cybersma-portal'
      );
      statsCache.delete(workspaceId);
      return context.json({
        ok: true,
        status: 'ok',
        product: 'it-asset',
        workspaceId,
        restored: true,
        restoredCounts: restored.restoredCounts
      });
    } catch (error) {
      if (error instanceof WorkspaceBackupError) {
        return context.json({ error: error.message }, error.statusCode as 400 | 403 | 404 | 413);
      }
      throw error;
    }
  });

  app.get('/api/integrations/portal/directory', requirePortalService, async context => {
    const workspaceId = (context.req.query('workspaceId') || '').trim();
    const query = (context.req.query('q') || '').trim().toLowerCase();
    if (!workspaceId || workspaceId.toLowerCase() === 'legacy') {
      return context.json({ error: 'workspaceId không hợp lệ' }, 400);
    }
    const repository = new InventoryRepository(context.get('database'), workspaceId);
    const [users, laptops, pcs, monitors, licenses] = await Promise.all([
      repository.listUsers(query ? { search: query } : {}),
      repository.listLaptops(),
      repository.listDesktopPCs(),
      repository.listMonitors(),
      repository.listSoftwareLicenses()
    ]);

    const matchedUsers = users
      .filter(user => !query || `${user.fullName} ${user.email} ${user.employeeId} ${user.username}`.toLowerCase().includes(query))
      .slice(0, 10);

    const employees = matchedUsers.map(user => {
      const emailLower = String(user.email || '').trim().toLowerCase();
      const fullNameLower = String(user.fullName || '').trim().toLowerCase();
      const matchesPerson = (assignedUserId?: string, employeeName?: string) =>
        Boolean(
          (assignedUserId && assignedUserId === user.id)
          || (fullNameLower && employeeName && employeeName.trim().toLowerCase() === fullNameLower)
        );
      return {
        id: user.id,
        employeeId: user.employeeId,
        username: user.username,
        fullName: user.fullName,
        email: user.email,
        department: user.department,
        companyId: user.companyId,
        jobTitle: user.jobTitle,
        status: user.status,
        laptops: laptops
          .filter(item => matchesPerson(item.assignedUserId, item.employeeName))
          .slice(0, 5)
          .map(item => ({ id: item.id, serialNumber: item.serialNumber, model: item.model, status: item.status })),
        desktopPcs: pcs
          .filter(item => matchesPerson(item.assignedUserId, item.employeeName))
          .slice(0, 5)
          .map(item => ({ id: item.id, assetCode: item.pcNumber, model: item.cpu || item.type, status: item.status })),
        monitors: monitors
          .filter(item => matchesPerson(item.assignedUserId, item.employeeName))
          .slice(0, 5)
          .map(item => ({ id: item.id, assetCode: item.monitorNumber, model: item.model, status: item.status })),
        licenses: licenses
          .filter(item => {
            const rawAssigned = String((item as { assignedUsers?: string; notes?: string }).assignedUsers || '').toLowerCase();
            return Boolean(emailLower && rawAssigned.includes(emailLower));
          })
          .slice(0, 5)
          .map(item => ({ id: item.id, softwareName: item.softwareName, status: item.status }))
      };
    });

    return context.json({
      ok: true,
      status: 'ok',
      product: 'it-asset',
      workspaceId,
      employees
    });
  });

  app.post('/api/integrations/portal/tickets', requirePortalService, async context => {
    const body = await readJsonObject(context);
    const workspaceId = typeof body?.workspaceId === 'string' ? body.workspaceId.trim() : '';
    if (!workspaceId || workspaceId.toLowerCase() === 'legacy') {
      return context.json({ error: 'workspaceId không hợp lệ' }, 400);
    }
    const title = typeof body?.title === 'string' ? body.title.trim().slice(0, 200) : '';
    if (!title) {
      return context.json({ error: 'Tiêu đề ticket không được để trống' }, 400);
    }
    const allowedCategories = ['USER', 'SYSTEM', 'DEVICE', 'NETWORK', 'SOFTWARE', 'OTHER'];
    const allowedPriorities = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'];
    const rawTemplate = typeof body?.template === 'string' ? body.template.trim().toUpperCase() : 'STANDARD';
    const templatePresets: Record<string, { category: string; tasks: Array<{ title: string; taskType: 'MANUAL'; status: 'PENDING'; sortOrder: number }> }> = {
      DEVICE_SWAP: {
        category: 'DEVICE',
        tasks: [
          { title: 'Kiểm tra tình trạng thiết bị lỗi và xác nhận bảo hành', taskType: 'MANUAL', status: 'PENDING', sortOrder: 1 },
          { title: 'Chuẩn bị & bàn giao thiết bị thay thế cho nhân viên', taskType: 'MANUAL', status: 'PENDING', sortOrder: 2 },
          { title: 'Cập nhật trạng thái thiết bị cũ/mới trong IT Asset', taskType: 'MANUAL', status: 'PENDING', sortOrder: 3 }
        ]
      },
      ONBOARDING: {
        category: 'USER',
        tasks: [
          { title: 'Tạo hồ sơ nhân viên & tài khoản email/hệ thống', taskType: 'MANUAL', status: 'PENDING', sortOrder: 1 },
          { title: 'Cấp phát Laptop/PC, màn hình và bản quyền phần mềm', taskType: 'MANUAL', status: 'PENDING', sortOrder: 2 },
          { title: 'Thêm nhân viên vào Mailing List và nhóm phòng ban', taskType: 'MANUAL', status: 'PENDING', sortOrder: 3 }
        ]
      },
      RESIGN: {
        category: 'USER',
        tasks: [
          { title: 'Thu hồi Laptop, PC, màn hình và phụ kiện bàn giao', taskType: 'MANUAL', status: 'PENDING', sortOrder: 1 },
          { title: 'Khóa tài khoản, gỡ Mailing List và thu hồi Software License', taskType: 'MANUAL', status: 'PENDING', sortOrder: 2 },
          { title: 'Chuyển trạng thái hồ sơ nhân viên sang INACTIVE', taskType: 'MANUAL', status: 'PENDING', sortOrder: 3 }
        ]
      },
      MAILING: {
        category: 'SYSTEM',
        tasks: [
          { title: 'Cập nhật thành viên trong Mailing List theo yêu cầu', taskType: 'MANUAL', status: 'PENDING', sortOrder: 1 },
          { title: 'Xác nhận kết quả gửi/nhận với người yêu cầu', taskType: 'MANUAL', status: 'PENDING', sortOrder: 2 }
        ]
      },
      ACCESS: {
        category: 'SOFTWARE',
        tasks: [
          { title: 'Kiểm tra phê duyệt cấp quyền / bản quyền phần mềm', taskType: 'MANUAL', status: 'PENDING', sortOrder: 1 },
          { title: 'Cấp quyền hoặc gán License cho nhân viên', taskType: 'MANUAL', status: 'PENDING', sortOrder: 2 },
          { title: 'Cập nhật lịch sử phân bổ License trong IT Asset', taskType: 'MANUAL', status: 'PENDING', sortOrder: 3 }
        ]
      }
    };
    const preset = templatePresets[rawTemplate];
    const category = preset
      ? preset.category
      : typeof body?.category === 'string' && allowedCategories.includes(body.category.toUpperCase())
        ? body.category.toUpperCase()
        : 'OTHER';
    const priority = typeof body?.priority === 'string' && allowedPriorities.includes(body.priority.toUpperCase())
      ? body.priority.toUpperCase()
      : 'MEDIUM';

    const requestedEmail = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
    let matchedUser: { id: string; employeeId?: string; username?: string; fullName?: string; email?: string; department?: string; companyId?: string } | undefined;
    if (requestedEmail) {
      const inventoryRepo = new InventoryRepository(context.get('database'), workspaceId);
      const found = await inventoryRepo.listUsers({ search: requestedEmail });
      matchedUser = found.find(u => String(u.email || '').trim().toLowerCase() === requestedEmail);
    }

    const ticketRepo = new TicketRepository(context.get('database'), workspaceId);
    const created = await ticketRepo.createTicket({
      title,
      description: typeof body?.description === 'string' ? body.description.slice(0, 4000) : undefined,
      category,
      priority,
      status: 'DRAFT',
      createdBy: typeof body?.createdBy === 'string' ? body.createdBy.slice(0, 160) : 'cybersma-desk',
      relatedUserId: matchedUser?.id,
      companyId: matchedUser?.companyId,
      employeeId: matchedUser?.employeeId || (typeof body?.employeeId === 'string' ? body.employeeId.slice(0, 80) : undefined),
      username: matchedUser?.username || (typeof body?.username === 'string' ? body.username.slice(0, 120) : undefined),
      fullName: matchedUser?.fullName || (typeof body?.fullName === 'string' ? body.fullName.slice(0, 160) : undefined),
      email: matchedUser?.email || (requestedEmail ? requestedEmail.slice(0, 160) : undefined),
      department: matchedUser?.department || (typeof body?.department === 'string' ? body.department.slice(0, 120) : undefined),
      tasks: preset?.tasks as unknown as TicketTask[]
    });
    if (!created) {
      return context.json({ error: 'Không thể tạo ticket trên IT Asset' }, 500);
    }
    return context.json({
      ok: true,
      status: 'ok',
      product: 'it-asset',
      workspaceId,
      enrichedFromEmployee: Boolean(matchedUser),
      template: preset ? rawTemplate : 'STANDARD',
      ticket: {
        id: created.id,
        ticketCode: created.ticketCode,
        title: created.title,
        status: created.status,
        priority: created.priority,
        category: created.category,
        taskCount: preset?.tasks.length || 0
      }
    }, 201);
  });

  app.post('/api/auth/login', async context => {
    if (context.get('authMode') !== 'local') {
      return context.json({ error: 'Bản SaaS chỉ cho phép đăng nhập bằng CyberSMA SSO' }, 403);
    }
    const limited = enforceRateLimit(context, `login:${getClientIp(context)}`, loginRateLimit);
    if (limited) return limited;
    const body = await readJsonObject(context);
    if (
      typeof body?.username !== 'string'
      || !body.username.trim()
      || typeof body.password !== 'string'
      || !body.password
      || body.username.length > 100
      || body.password.length > 1024
    ) {
      return context.json({ error: 'Vui lòng nhập tên đăng nhập và mật khẩu hợp lệ' }, 400);
    }

    const authentication = new AuthenticationService(context.get('database'));
    await authentication.bootstrapInitialAdmin(
      context.get('bootstrapUsername'),
      context.get('bootstrapPassword')
    );
    const result = await authentication.login(body.username, body.password);
    if ('error' in result) return context.json({ error: result.error }, 401);
    return context.json(result);
  });

  app.get('/api/auth/me', context => context.json(context.get('account')));

  app.post('/api/auth/logout', async context => {
    const token = /^Bearer ([0-9a-f]{96})$/i.exec(
      context.req.header('authorization') || ''
    )?.[1];
    if (token) await new AuthenticationService(context.get('database')).logout(token);
    return context.json({ success: true });
  });

  app.post('/api/auth/change-password', async context => {
    const body = await readJsonObject(context);
    if (
      typeof body?.currentPassword !== 'string'
      || typeof body.newPassword !== 'string'
      || body.newPassword.length > 1024
    ) {
      return context.json({ error: 'Thông tin mật khẩu không hợp lệ' }, 400);
    }

    const result = await new AuthenticationService(context.get('database')).changePassword(
      context.get('account').id,
      body.currentPassword,
      body.newPassword
    );
    if ('error' in result) return context.json({ error: result.error }, 400);
    return context.json(result);
  });

  app.put('/api/auth/company', async context => {
    const body = await readJsonObject(context);
    if (!body) return context.json({ error: 'Công ty không hợp lệ' }, 400);
    const rawCompanyId = body.companyId;
    if (rawCompanyId !== null && typeof rawCompanyId !== 'string') {
      return context.json({ error: 'Công ty không hợp lệ' }, 400);
    }
    const companyId = typeof rawCompanyId === 'string' ? rawCompanyId : null;

    const result = await new AuthenticationService(context.get('database'), currentWorkspaceId(context))
      .updateAccountCompany(context.get('account').id, companyId);
    if (result && 'error' in result) return context.json({ error: result.error }, 400);
    if (!result) return context.json({ error: 'Không tìm thấy tài khoản' }, 404);
    return context.json(result);
  });

  const requireLocalAuthMode: MiddlewareHandler<AppEnvironment> = async (context, next) => {
    if (context.get('authMode') === 'sso') {
      return context.json(
        {
          error: 'Tài khoản SaaS được quản lý tập trung qua CyberSMA Portal SSO. Vui lòng mời hoặc thay đổi quyền thành viên trong Portal.',
          errorCode: 'SSO_MANAGED_ACCOUNTS'
        },
        403
      );
    }
    await next();
  };

  app.get('/api/admin-accounts', requirePermission('manage_accounts'), async context => {
    const accounts = await new AuthenticationService(context.get('database'), currentWorkspaceId(context)).getAdminAccounts();
    return context.json(accounts);
  });

  app.post('/api/admin-accounts', requirePermission('manage_accounts'), requireLocalAuthMode, async context => {
    const body = await readJsonObject(context);
    if (!isAdminAccountInput(body)) return context.json({ error: 'Thông tin tài khoản không hợp lệ' }, 400);
    try {
      const account = await new AuthenticationService(context.get('database'), currentWorkspaceId(context)).createAdminAccount(body);
      return context.json(account, 201);
    } catch (error) {
      return adminAccountError(context, error);
    }
  });

  app.put('/api/admin-accounts/:id/permissions', requirePermission('manage_accounts'), async context => {
    const body = await readJsonObject(context);
    if (!body) return context.json({ error: 'Thông tin phân quyền không hợp lệ' }, 400);
    const role = body.role;
    const status = body.status;
    const companyId = body.companyId;
    const notes = body.notes;
    const syncFromPortal = body.syncFromPortal;
    if (
      (role !== undefined && (typeof role !== 'string' || !['user', 'admin', 'super_admin'].includes(role)))
      || (status !== undefined && (typeof status !== 'string' || !['ACTIVE', 'INACTIVE'].includes(status)))
      || (companyId !== undefined && companyId !== null && typeof companyId !== 'string')
      || (notes !== undefined && notes !== null && typeof notes !== 'string')
      || (syncFromPortal !== undefined && typeof syncFromPortal !== 'boolean')
    ) {
      return context.json({ error: 'Thông tin phân quyền không hợp lệ' }, 400);
    }
    try {
      const workspaceId = currentWorkspaceId(context);
      const id = context.req.param('id');
      const auth = new AuthenticationService(context.get('database'), workspaceId);
      const updated = await auth.updateAccountPermissions(id, {
        role: role as AdminAccount['role'] | undefined,
        companyId: companyId as string | null | undefined,
        status: status as 'ACTIVE' | 'INACTIVE' | undefined,
        notes: notes as string | null | undefined,
        syncFromPortal: syncFromPortal as boolean | undefined
      });
      if (!updated) return context.json({ error: 'Không tìm thấy tài khoản' }, 404);
      const company = updated.companyId
        ? (await new OrganizationRepository(context.get('database'), workspaceId).getCompanies())
          .find(item => item.id === updated.companyId)
        : undefined;
      await writeAuditLog(context, {
        action: 'UPDATE',
        tableName: 'admin_accounts',
        recordId: updated.username,
        details: `Phân quyền tài khoản ${updated.fullName || updated.username}: vai trò ${updated.role}${company ? ` (${company.name})` : ''}, trạng thái ${updated.status}`
      });
      return context.json(updated);
    } catch (error) {
      return adminAccountError(context, error);
    }
  });

  app.put('/api/admin-accounts/:id', requirePermission('manage_accounts'), requireLocalAuthMode, async context => {
    const body = await readJsonObject(context);
    if (!isAdminAccountInput(body)) return context.json({ error: 'Thông tin tài khoản không hợp lệ' }, 400);
    try {
      const account = await new AuthenticationService(context.get('database'), currentWorkspaceId(context))
        .updateAdminAccount(context.req.param('id'), body);
      if (!account) return context.json({ error: 'Không tìm thấy tài khoản' }, 404);
      return context.json(account);
    } catch (error) {
      return adminAccountError(context, error);
    }
  });

  app.delete('/api/admin-accounts/:id', requirePermission('manage_accounts'), requireLocalAuthMode, async context => {
    const deleted = await new AuthenticationService(context.get('database'), currentWorkspaceId(context))
      .deleteAdminAccount(context.req.param('id'));
    if (!deleted) return context.json({ error: 'Không tìm thấy tài khoản' }, 404);
    return context.json({ success: true });
  });

  app.post('/api/admin-accounts/:id/reset-password', requirePermission('manage_accounts'), requireLocalAuthMode, async context => {
    const body = await readJsonObject(context);
    if (typeof body?.newPassword !== 'string') {
      return context.json({ error: 'Mật khẩu mới không hợp lệ' }, 400);
    }
    const result = await new AuthenticationService(context.get('database'), currentWorkspaceId(context))
      .resetPassword(context.req.param('id'), body.newPassword);
    if ('error' in result) return context.json(result, 400);
    return context.json(result);
  });

  app.get('/api/settings', requirePermission('manage_settings'), async context => {
    const settings = await context.get('database').all<SystemSetting>(
      `SELECT id, setting_key AS "settingKey", setting_value AS "settingValue",
        category, label, description, updated_at AS "updatedAt"
       FROM system_settings WHERE workspace_id = ? ORDER BY category, setting_key`, [currentWorkspaceId(context)]
    );
    return context.json(settings);
  });

  app.put('/api/settings', requirePermission('manage_settings'), async context => {
    const body = await readJsonObject(context);
    if (body?.settings !== undefined && !isSettingUpdates(body.settings)) {
      return context.json({ error: 'Danh sách cài đặt không hợp lệ' }, 400);
    }
    const settings = body?.settings === undefined ? [] : body.settings as Array<{
      settingKey: string;
      settingValue: string;
    }>;
    try {
      validateSettingUpdates(settings);
    } catch (error) {
      if (error instanceof Error) return context.json({ error: error.message }, 400);
      throw error;
    }

    if (settings.length) {
      const updatedAt = new Date().toISOString();
      const workspaceId = currentWorkspaceId(context);
      await context.get('database').batch(settings.map(setting => ({
        sql: `INSERT INTO system_settings
            (id, workspace_id, setting_key, setting_value, category, label, description, updated_at)
          VALUES (?, ?, ?, ?, 'GENERAL', ?, '', ?)
          ON CONFLICT(workspace_id, setting_key) DO UPDATE SET
            setting_value = excluded.setting_value,
            updated_at = excluded.updated_at`,
        values: [crypto.randomUUID(), workspaceId, setting.settingKey, setting.settingValue, setting.settingKey, updatedAt]
      })));
    }
    const allSettings = await context.get('database').all<SystemSetting>(
      `SELECT id, setting_key AS "settingKey", setting_value AS "settingValue",
        category, label, description, updated_at AS "updatedAt"
       FROM system_settings WHERE workspace_id = ? ORDER BY category, setting_key`, [currentWorkspaceId(context)]
    );
    return context.json(allSettings);
  });

  app.put('/api/settings/:key', requirePermission('manage_settings'), async context => {
    const body = await readJsonObject(context);
    const settingValue = body?.settingValue ?? '';
    if (typeof settingValue !== 'string') {
      return context.json({ error: 'Giá trị cài đặt không hợp lệ' }, 400);
    }
    try {
      validateSettingUpdates([{ settingKey: context.req.param('key'), settingValue }]);
    } catch (error) {
      if (error instanceof Error) return context.json({ error: error.message }, 400);
      throw error;
    }
    const updated = await context.get('database').run(
      `UPDATE system_settings SET setting_value = ?, updated_at = ?
       WHERE setting_key = ? AND workspace_id = ?`,
      [settingValue, new Date().toISOString(), context.req.param('key'), currentWorkspaceId(context)]
    );
    if (!updated.changes) return context.json({ error: 'Không tìm thấy cài đặt' }, 404);
    const setting = await context.get('database').first<SystemSetting>(
      `SELECT id, setting_key AS "settingKey", setting_value AS "settingValue",
        category, label, description, updated_at AS "updatedAt"
       FROM system_settings WHERE setting_key = ? AND workspace_id = ?`,
      [context.req.param('key'), currentWorkspaceId(context)]
    );
    if (!setting) throw new Error('Không thể tải cài đặt vừa cập nhật');
    return context.json(setting);
  });

  app.get('/api/external-api/status', requirePermission('manage_settings'), async context => {
    const setting = await context.get('database').first<{ enabled: string | null }>(
      `SELECT setting_value AS enabled FROM system_settings
       WHERE setting_key = 'external_api_enabled' AND workspace_id = ?`, [currentWorkspaceId(context)]
    );
    return context.json({
      enabled: setting?.enabled === 'true',
      keyConfigured: context.get('externalApiKey').length >= 32
    });
  });

  app.put('/api/external-api/enabled', requirePermission('manage_settings'), async context => {
    const body = await readJsonObject(context);
    if (typeof body?.enabled !== 'boolean') {
      return context.json({ error: 'Giá trị enabled phải là true hoặc false' }, 400);
    }
    if (body.enabled && context.get('externalApiKey').length < 32) {
      return context.json({
        error: 'Hãy cấu hình EXTERNAL_API_KEY có ít nhất 32 ký tự trước khi bật API bên ngoài'
      }, 400);
    }
    const updated = await context.get('database').run(
      `UPDATE system_settings SET setting_value = ?, updated_at = ?
       WHERE setting_key = 'external_api_enabled' AND workspace_id = ?`,
      [String(body.enabled), new Date().toISOString(), currentWorkspaceId(context)]
    );
    if (!updated.changes) return context.json({ error: 'Không tìm thấy cấu hình API bên ngoài' }, 500);
    return context.json({ enabled: body.enabled });
  });

  app.get('/api/companies', requirePermission('view_users'), async context => {
    const companies = await new OrganizationRepository(context.get('database'), currentWorkspaceId(context)).getCompanies();
    return context.json(companies);
  });

  app.post('/api/companies', requirePermission('manage_settings'), async context => {
    const body = await readJsonObject(context);
    if (!isCompanyInput(body)) return context.json({ error: 'Thông tin công ty không hợp lệ' }, 400);
    try {
      const company = await new OrganizationRepository(context.get('database'), currentWorkspaceId(context)).createCompany(body);
      await writeAuditLog(context, {
        action: 'CREATE',
        tableName: 'companies',
        recordId: company.code,
        details: `Thêm công ty ${company.name} (${company.code})`
      });
      return context.json(company, 201);
    } catch (error) {
      return organizationError(context, error);
    }
  });

  app.put('/api/companies/:id', requirePermission('manage_settings'), async context => {
    const body = await readJsonObject(context);
    if (!isCompanyPatch(body)) return context.json({ error: 'Thông tin công ty không hợp lệ' }, 400);
    try {
      const company = await new OrganizationRepository(context.get('database'), currentWorkspaceId(context))
        .updateCompany(context.req.param('id'), body);
      if (!company) return context.json({ error: 'Không tìm thấy công ty' }, 404);
      await writeAuditLog(context, {
        action: 'UPDATE',
        tableName: 'companies',
        recordId: company.code,
        details: `Cập nhật công ty ${company.name} (${company.code})`
      });
      return context.json(company);
    } catch (error) {
      return organizationError(context, error);
    }
  });

  app.delete('/api/companies/:id', requirePermission('manage_settings'), async context => {
    try {
      const orgRepo = new OrganizationRepository(context.get('database'), currentWorkspaceId(context));
      const id = context.req.param('id');
      const existing = (await orgRepo.getCompanies()).find(item => item.id === id);
      const deleted = await orgRepo.deleteCompany(id);
      if (!deleted) return context.json({ error: 'Không tìm thấy công ty' }, 404);
      await writeAuditLog(context, {
        action: 'DELETE',
        tableName: 'companies',
        recordId: existing?.code || id,
        details: existing ? `Xóa công ty ${existing.name} (${existing.code})` : 'Xóa công ty'
      });
      return context.json({ success: true });
    } catch (error) {
      if (error instanceof OrganizationInUseError) {
        return context.json({ errorCode: 'COMPANY_IN_USE' }, 409);
      }
      return organizationError(context, error);
    }
  });

  app.get('/api/sites', requirePermission('view_users'), async context => {
    const sites = await new OrganizationRepository(context.get('database'), currentWorkspaceId(context))
      .getSites(context.req.query('companyId'));
    return context.json(sites);
  });

  app.post('/api/sites', requirePermission('manage_settings'), async context => {
    const body = await readJsonObject(context);
    if (!isSiteInput(body)) return context.json({ error: 'Thông tin chi nhánh không hợp lệ' }, 400);
    try {
      const site = await new OrganizationRepository(context.get('database'), currentWorkspaceId(context)).createSite(body);
      await writeAuditLog(context, {
        action: 'CREATE',
        tableName: 'sites',
        recordId: site.code,
        details: `Thêm chi nhánh ${site.name} (${site.code})`
      });
      return context.json(site, 201);
    } catch (error) {
      return organizationError(context, error);
    }
  });

  app.put('/api/sites/:id', requirePermission('manage_settings'), async context => {
    const body = await readJsonObject(context);
    if (!isSitePatch(body)) return context.json({ error: 'Thông tin chi nhánh không hợp lệ' }, 400);
    try {
      const site = await new OrganizationRepository(context.get('database'), currentWorkspaceId(context))
        .updateSite(context.req.param('id'), body);
      if (!site) return context.json({ error: 'Không tìm thấy chi nhánh' }, 404);
      await writeAuditLog(context, {
        action: 'UPDATE',
        tableName: 'sites',
        recordId: site.code,
        details: `Cập nhật chi nhánh ${site.name} (${site.code})`
      });
      return context.json(site);
    } catch (error) {
      return organizationError(context, error);
    }
  });

  app.delete('/api/sites/:id', requirePermission('manage_settings'), async context => {
    try {
      const orgRepo = new OrganizationRepository(context.get('database'), currentWorkspaceId(context));
      const id = context.req.param('id');
      const existing = (await orgRepo.getSites()).find(item => item.id === id);
      const deleted = await orgRepo.deleteSite(id);
      if (!deleted) return context.json({ error: 'Không tìm thấy chi nhánh' }, 404);
      await writeAuditLog(context, {
        action: 'DELETE',
        tableName: 'sites',
        recordId: existing?.code || id,
        details: existing ? `Xóa chi nhánh ${existing.name} (${existing.code})` : 'Xóa chi nhánh'
      });
      return context.json({ success: true });
    } catch (error) {
      return organizationError(context, error);
    }
  });

  app.get('/api/departments', requirePermission('view_users'), async context => {
    const departments = await new OrganizationRepository(context.get('database'), currentWorkspaceId(context))
      .getDepartments(context.req.query('companyId'), context.req.query('siteId'));
    return context.json(departments);
  });

  app.post('/api/departments', requirePermission('manage_settings'), async context => {
    const body = await readJsonObject(context);
    if (!isDepartmentInput(body)) {
      return context.json({ error: 'Thông tin phòng ban không hợp lệ' }, 400);
    }
    try {
      const department = await new OrganizationRepository(context.get('database'), currentWorkspaceId(context))
        .createDepartment(body);
      await writeAuditLog(context, {
        action: 'CREATE',
        tableName: 'departments',
        recordId: department.code,
        details: `Thêm phòng ban ${department.name} (${department.code})`
      });
      return context.json(department, 201);
    } catch (error) {
      return organizationError(context, error);
    }
  });

  app.put('/api/departments/:id', requirePermission('manage_settings'), async context => {
    const body = await readJsonObject(context);
    if (!isDepartmentPatch(body)) {
      return context.json({ error: 'Thông tin phòng ban không hợp lệ' }, 400);
    }
    try {
      const department = await new OrganizationRepository(context.get('database'), currentWorkspaceId(context))
        .updateDepartment(context.req.param('id'), body);
      if (!department) return context.json({ error: 'Không tìm thấy phòng ban' }, 404);
      await writeAuditLog(context, {
        action: 'UPDATE',
        tableName: 'departments',
        recordId: department.code,
        details: `Cập nhật phòng ban ${department.name} (${department.code})`
      });
      return context.json(department);
    } catch (error) {
      return organizationError(context, error);
    }
  });

  app.delete('/api/departments/:id', requirePermission('manage_settings'), async context => {
    try {
      const orgRepo = new OrganizationRepository(context.get('database'), currentWorkspaceId(context));
      const id = context.req.param('id');
      const existing = (await orgRepo.getDepartments()).find(item => item.id === id);
      const deleted = await orgRepo.deleteDepartment(id);
      if (!deleted) return context.json({ error: 'Không tìm thấy phòng ban' }, 404);
      await writeAuditLog(context, {
        action: 'DELETE',
        tableName: 'departments',
        recordId: existing?.code || id,
        details: existing ? `Xóa phòng ban ${existing.name} (${existing.code})` : 'Xóa phòng ban'
      });
      return context.json({ success: true });
    } catch (error) {
      return organizationError(context, error);
    }
  });

  app.get('/api/users', requirePermission('view_users'), async context => {
    const users = await new InventoryRepository(context.get('database'), currentWorkspaceId(context)).listUsers(inventoryFilter(context));
    return context.json(users);
  });

  app.get('/api/users/:id', requirePermission('view_users'), async context => {
    const user = await new InventoryRepository(context.get('database'), currentWorkspaceId(context)).getUser(context.req.param('id'));
    if (!user) return context.json({ error: 'Không tìm thấy Nhân viên' }, 404);
    return context.json(user);
  });

  app.post('/api/users', requirePermission('edit_users'), async context => {
    const body = await readJsonObject(context);
    if (!body) return context.json({ error: 'Thông tin nhân viên không hợp lệ' }, 400);
    const quotaResponse = await enforceQuota(context, 'users');
    if (quotaResponse) return quotaResponse;
    try {
      const payload = await normalizeInventoryPayload(context, body, 'users', true);
      const created = await new InventoryRepository(context.get('database'), currentWorkspaceId(context))
        .createUser(payload as EmployeeInput);
      await writeAuditLog(context, {
        action: 'CREATE',
        tableName: 'users',
        recordId: created.employeeId || created.id,
        details: `Thêm nhân viên ${created.fullName || created.username || created.employeeId}${created.employeeId ? ` (${created.employeeId})` : ''}`
      });
      return context.json(created, 201);
    } catch (error) {
      return inventoryError(context, error);
    }
  });

  app.put('/api/users/:id', requirePermission('edit_users'), async context => {
    const body = await readJsonObject(context);
    if (!body) return context.json({ error: 'Thông tin nhân viên không hợp lệ' }, 400);
    try {
      const repository = new InventoryRepository(context.get('database'), currentWorkspaceId(context));
      const id = context.req.param('id');
      const current = await repository.getUser(id);
      if (!current) return context.json({ error: 'Không tìm thấy Nhân viên để cập nhật' }, 404);
      const payload = await normalizeInventoryPayload(
        context,
        { ...current, ...body },
        'users'
      );
      if (payload.status === 'INACTIVE' && current.status !== 'INACTIVE') {
        const assigned = await context.get('database').first<{ count: number }>(
          `SELECT
             (SELECT COUNT(*) FROM laptops WHERE assigned_user_id = ?)
             + (SELECT COUNT(*) FROM desktop_pcs WHERE assigned_user_id = ?)
             + (SELECT COUNT(*) FROM monitors WHERE assigned_user_id = ?)
             + (SELECT COUNT(*) FROM desk_phones WHERE assigned_user_id = ?) AS count`,
          [id, id, id, id]
        );
        if (Number(assigned?.count ?? 0) > 0) {
          return context.json({
            error: 'Hãy thu hồi tài sản đang cấp phát trước khi ngưng hoạt động nhân viên',
            errorCode: 'ASSIGNED_ASSETS'
          }, 409);
        }
      }
      const updated = await repository.updateUser(id, payload);
      if (!updated) return context.json({ error: 'Không tìm thấy Nhân viên để cập nhật' }, 404);
      const changed: string[] = [];
      if (current.fullName !== updated.fullName) changed.push('họ tên');
      if (current.department !== updated.department) changed.push(`phòng ban → ${updated.department || '—'}`);
      if (current.email !== updated.email) changed.push('email');
      if (current.status !== updated.status) changed.push(`trạng thái → ${updated.status}`);
      if (current.jobTitle !== updated.jobTitle) changed.push('chức danh');
      await writeAuditLog(context, {
        action: 'UPDATE',
        tableName: 'users',
        recordId: updated.employeeId || id,
        details: `Cập nhật nhân viên ${updated.fullName || updated.username || updated.employeeId}${updated.employeeId ? ` (${updated.employeeId})` : ''}${changed.length ? ` — thay đổi: ${changed.join(', ')}` : ''}`
      });
      return context.json(updated);
    } catch (error) {
      return inventoryError(context, error);
    }
  });

  app.delete('/api/users/:id', requirePermission('manage_accounts'), async context => {
    try {
      const repository = new InventoryRepository(context.get('database'), currentWorkspaceId(context));
      const id = context.req.param('id');
      const existing = await repository.getUser(id);
      const deleted = await repository.deleteUser(id);
      if (!deleted) return context.json({ error: 'Không tìm thấy Nhân viên' }, 404);
      await writeAuditLog(context, {
        action: 'DELETE',
        tableName: 'users',
        recordId: existing?.employeeId || id,
        details: existing
          ? `Xóa nhân viên ${existing.fullName || existing.username || existing.employeeId}${existing.employeeId ? ` (${existing.employeeId})` : ''}`
          : 'Xóa nhân viên'
      });
      return context.json({ success: true, message: 'Đã xóa Nhân viên thành công' });
    } catch (error) {
      return inventoryError(context, error);
    }
  });

  app.get('/api/laptop-rental-contracts', requirePermission('view_assets'), async context => {
    const contracts = await new LaptopRentalContractRepository(
      context.get('database'),
      currentWorkspaceId(context)
    ).list();
    return context.json(contracts);
  });

  app.post('/api/laptop-rental-contracts', requirePermission('edit_assets'), async context => {
    const body = await readJsonObject(context);
    if (!body) return context.json({ error: 'Thông tin hợp đồng thuê Laptop không hợp lệ' }, 400);
    try {
      const workspaceId = currentWorkspaceId(context);
      if (Array.isArray(body.laptopIds) && body.laptopIds.length > 0) {
        const locks = await new TicketRepository(context.get('database'), workspaceId).getDeviceLocks();
        const lockByLaptopId = new Map(
          locks.filter(l => l.assetType === 'laptop').map(l => [l.assetId, l])
        );
        for (const laptopId of body.laptopIds) {
          if (typeof laptopId !== 'string') continue;
          const lock = lockByLaptopId.get(laptopId);
          if (lock) return ticketDeviceLockedResponse(context, lock);
        }
      }
      const contract = await new LaptopRentalContractRepository(
        context.get('database'),
        workspaceId
      ).create(body);
      return context.json(contract, 201);
    } catch (error) {
      return laptopRentalContractError(context, error);
    }
  });

  app.put('/api/laptop-rental-contracts/:id', requirePermission('edit_assets'), async context => {
    const body = await readJsonObject(context);
    if (!body) return context.json({ error: 'Thông tin hợp đồng thuê Laptop không hợp lệ' }, 400);
    try {
      const workspaceId = currentWorkspaceId(context);
      const repository = new LaptopRentalContractRepository(
        context.get('database'),
        workspaceId
      );
      const contractId = context.req.param('id');
      const contractLaptopIds = await repository.getLaptopIds(contractId);
      if (!contractLaptopIds) return context.json({ error: 'Không tìm thấy hợp đồng thuê Laptop' }, 404);
      const affectedIds = new Set([
        ...contractLaptopIds,
        ...(Array.isArray(body.addLaptopIds) ? body.addLaptopIds : []),
        ...(Array.isArray(body.removeLaptopIds) ? body.removeLaptopIds : [])
      ]);
      if (affectedIds.size > 0) {
        const locks = await new TicketRepository(context.get('database'), workspaceId).getDeviceLocks();
        const lockByLaptopId = new Map(
          locks.filter(l => l.assetType === 'laptop').map(l => [l.assetId, l])
        );
        for (const laptopId of affectedIds) {
          if (typeof laptopId !== 'string') continue;
          const lock = lockByLaptopId.get(laptopId);
          if (lock) return ticketDeviceLockedResponse(context, lock);
        }
      }
      const contract = await repository.update(contractId, body);
      return context.json(contract);
    } catch (error) {
      return laptopRentalContractError(context, error);
    }
  });

  app.get('/api/network-devices', requirePermission('view_network'), async context => {
    const records = await new InventoryRepository(context.get('database'), currentWorkspaceId(context))
      .listNetworkDevices(inventoryFilter(context));
    return context.json(records);
  });

  app.get('/api/network-devices/:id', requirePermission('view_network'), async context => {
    const record = await new InventoryRepository(context.get('database'), currentWorkspaceId(context))
      .getNetworkDevice(context.req.param('id'));
    if (!record) return context.json({ error: 'Không tìm thấy Thiết bị mạng' }, 404);
    return context.json(record);
  });

  app.post('/api/network-devices', requirePermission('edit_assets'), async context => {
    const body = await readJsonObject(context);
    if (!body) return context.json({ error: 'Thông tin thiết bị mạng không hợp lệ' }, 400);
    const quotaResponse = await enforceQuota(context, 'assets');
    if (quotaResponse) return quotaResponse;
    try {
      const record = await new InventoryRepository(context.get('database'), currentWorkspaceId(context))
        .createNetworkDevice(body);
      await writeAuditLog(context, {
        action: 'CREATE',
        tableName: 'network_devices',
        recordId: record.deviceCode || record.id,
        details: `Thêm thiết bị mạng ${record.deviceName || record.deviceCode} (${record.deviceCode})`
      });
      return context.json(record, 201);
    } catch (error) {
      return inventoryError(context, error);
    }
  });

  app.put('/api/network-devices/:id', requirePermission('edit_assets'), async context => {
    const body = await readJsonObject(context);
    if (!body) return context.json({ error: 'Thông tin thiết bị mạng không hợp lệ' }, 400);
    try {
      const record = await new InventoryRepository(context.get('database'), currentWorkspaceId(context))
        .updateNetworkDevice(context.req.param('id'), body);
      if (!record) return context.json({ error: 'Không tìm thấy Thiết bị mạng để cập nhật' }, 404);
      await writeAuditLog(context, {
        action: 'UPDATE',
        tableName: 'network_devices',
        recordId: record.deviceCode || record.id,
        details: `Cập nhật thiết bị mạng ${record.deviceName || record.deviceCode} (${record.deviceCode})`
      });
      return context.json(record);
    } catch (error) {
      return inventoryError(context, error);
    }
  });

  app.delete('/api/network-devices/:id', requirePermission('delete_assets'), async context => {
    const repository = new InventoryRepository(context.get('database'), currentWorkspaceId(context));
    const id = context.req.param('id');
    const existing = await repository.getNetworkDevice(id);
    const deleted = await repository.deleteNetworkDevice(id);
    if (!deleted) return context.json({ error: 'Không tìm thấy Thiết bị mạng' }, 404);
    await writeAuditLog(context, {
      action: 'DELETE',
      tableName: 'network_devices',
      recordId: existing?.deviceCode || id,
      details: existing
        ? `Xóa thiết bị mạng ${existing.deviceName || existing.deviceCode} (${existing.deviceCode})`
        : 'Xóa thiết bị mạng'
    });
    return context.json({ success: true, message: 'Đã xóa thiết bị mạng thành công' });
  });

  app.get('/api/licenses', requirePermission('view_services'), async context => {
    const records = await new InventoryRepository(context.get('database'), currentWorkspaceId(context))
      .listSoftwareLicenses(inventoryFilter(context));
    return context.json(records);
  });

  app.get('/api/licenses/:id', requirePermission('view_services'), async context => {
    const record = await new InventoryRepository(context.get('database'), currentWorkspaceId(context))
      .getSoftwareLicense(context.req.param('id'));
    if (!record) return context.json({ error: 'Không tìm thấy Bản quyền phần mềm' }, 404);
    return context.json(record);
  });

  app.post('/api/licenses', requirePermission('edit_services'), async context => {
    const body = await readJsonObject(context);
    if (!body) return context.json({ error: 'Thông tin bản quyền phần mềm không hợp lệ' }, 400);
    const quotaResponse = await enforceQuota(context, 'licenses');
    if (quotaResponse) return quotaResponse;
    try {
      const inventoryRepo = new InventoryRepository(context.get('database'), currentWorkspaceId(context));
      const record = await inventoryRepo.createSoftwareLicense(body);
      await new AssetHistoryRepository(context.get('database'), currentWorkspaceId(context))
        .syncLicenseAssignmentHistory(record.id, '', record.assignedTo, {
          companyId: record.companyId,
          siteId: record.siteId
        }, inventoryRepo);
      await writeAuditLog(context, {
        action: 'CREATE',
        tableName: 'software_licenses',
        recordId: record.id,
        details: `Thêm bản quyền ${record.softwareName}`
      });
      return context.json(record, 201);
    } catch (error) {
      return inventoryError(context, error);
    }
  });

  app.put('/api/licenses/:id', requirePermission('edit_services'), async context => {
    const body = await readJsonObject(context);
    if (!body) return context.json({ error: 'Thông tin bản quyền phần mềm không hợp lệ' }, 400);
    try {
      const id = context.req.param('id');
      const inventoryRepo = new InventoryRepository(context.get('database'), currentWorkspaceId(context));
      const previous = await inventoryRepo.getSoftwareLicense(id);
      if (!previous) return context.json({ error: 'Không tìm thấy Bản quyền phần mềm để cập nhật' }, 404);
      const record = await inventoryRepo.updateSoftwareLicense(id, body);
      if (!record) return context.json({ error: 'Không tìm thấy Bản quyền phần mềm để cập nhật' }, 404);
      await new AssetHistoryRepository(context.get('database'), currentWorkspaceId(context))
        .syncLicenseAssignmentHistory(record.id, previous.assignedTo, record.assignedTo, {
          companyId: record.companyId,
          siteId: record.siteId
        }, inventoryRepo);
      await writeAuditLog(context, {
        action: 'UPDATE',
        tableName: 'software_licenses',
        recordId: record.id,
        details: `Cập nhật bản quyền ${record.softwareName}`
      });
      return context.json(record);
    } catch (error) {
      return inventoryError(context, error);
    }
  });

  app.get('/api/licenses/:id/assignment-history', requirePermission('view_assets'), async context => {
    const history = await new AssetHistoryRepository(context.get('database'), currentWorkspaceId(context))
      .getLicenseAssignmentHistory(context.req.param('id'));
    return context.json(history);
  });

  app.get('/api/reports/licenses/assignments', requirePermission('view_assets'), async context => {
    try {
      const rows = await new AssetHistoryRepository(context.get('database'), currentWorkspaceId(context))
        .getLicenseAssignmentsAtDate(
          String(context.req.query('asOf') || ''),
          context.req.query('department') || undefined,
          new InventoryRepository(context.get('database'), currentWorkspaceId(context))
        );
      return context.json(rows);
    } catch (error) {
      return context.json({ error: error instanceof Error ? error.message : 'Không thể tải báo cáo license' }, 400);
    }
  });

  app.delete('/api/licenses/:id', requirePermission('delete_services'), async context => {
    const deleted = await new InventoryRepository(context.get('database'), currentWorkspaceId(context))
      .deleteSoftwareLicense(context.req.param('id'));
    if (!deleted) return context.json({ error: 'Không tìm thấy Bản quyền phần mềm' }, 404);
    return context.json({ success: true, message: 'Đã xóa bản quyền phần mềm thành công' });
  });

  app.get('/api/vendors', requirePermission('view_vendors'), async context => {
    const records = await new InventoryRepository(context.get('database'), currentWorkspaceId(context))
      .listVendors(inventoryFilter(context));
    return context.json(records);
  });

  app.get('/api/vendors/:id', requirePermission('view_vendors'), async context => {
    const record = await new InventoryRepository(context.get('database'), currentWorkspaceId(context))
      .getVendor(context.req.param('id'));
    if (!record) return context.json({ error: 'Không tìm thấy Đối tác' }, 404);
    return context.json(record);
  });

  app.post('/api/vendors', requirePermission('edit_services'), async context => {
    const body = await readJsonObject(context);
    if (!body) return context.json({ error: 'Thông tin đối tác không hợp lệ' }, 400);
    try {
      const record = await new InventoryRepository(context.get('database'), currentWorkspaceId(context))
        .createVendor(body);
      await writeAuditLog(context, {
        action: 'CREATE',
        tableName: 'third_party_vendors',
        recordId: record.vendorCode || record.id,
        details: `Thêm đối tác ${record.name || record.vendorCode} (${record.vendorCode})`
      });
      return context.json(record, 201);
    } catch (error) {
      return inventoryError(context, error);
    }
  });

  app.put('/api/vendors/:id', requirePermission('edit_services'), async context => {
    const body = await readJsonObject(context);
    if (!body) return context.json({ error: 'Thông tin đối tác không hợp lệ' }, 400);
    try {
      const record = await new InventoryRepository(context.get('database'), currentWorkspaceId(context))
        .updateVendor(context.req.param('id'), body);
      if (!record) return context.json({ error: 'Không tìm thấy Đối tác để cập nhật' }, 404);
      await writeAuditLog(context, {
        action: 'UPDATE',
        tableName: 'third_party_vendors',
        recordId: record.vendorCode || record.id,
        details: `Cập nhật đối tác ${record.name || record.vendorCode} (${record.vendorCode})`
      });
      return context.json(record);
    } catch (error) {
      return inventoryError(context, error);
    }
  });

  app.delete('/api/vendors/:id', requirePermission('delete_services'), async context => {
    const repository = new InventoryRepository(context.get('database'), currentWorkspaceId(context));
    const id = context.req.param('id');
    const existing = await repository.getVendor(id);
    const deleted = await repository.deleteVendor(id);
    if (!deleted) return context.json({ error: 'Không tìm thấy Đối tác' }, 404);
    await writeAuditLog(context, {
      action: 'DELETE',
      tableName: 'third_party_vendors',
      recordId: existing?.vendorCode || id,
      details: existing
        ? `Xóa đối tác ${existing.name || existing.vendorCode} (${existing.vendorCode})`
        : 'Xóa đối tác'
    });
    return context.json({ success: true, message: 'Đã xóa đối tác thành công' });
  });

  app.get('/api/credentials', requirePermission('view_services'), async context => {
    const records = await new CredentialRepository(
      context.get('database'),
      currentWorkspaceId(context),
      context.get('credentialEncryptionKey')
    ).list({
      search: context.req.query('search'),
      category: context.req.query('category'),
      securityLevel: context.req.query('securityLevel')
    });
    return context.json(records);
  });

  app.get('/api/credentials/:id', requirePermission('view_services'), async context => {
    const record = await new CredentialRepository(
      context.get('database'),
      currentWorkspaceId(context),
      context.get('credentialEncryptionKey')
    ).get(context.req.param('id'));
    if (!record) return context.json({ error: 'Không tìm thấy Thông tin đăng nhập' }, 404);
    return context.json(record);
  });

  app.post('/api/credentials', requirePermission('edit_services'), async context => {
    const body = await readJsonObject(context);
    if (!body) return context.json({ error: 'Thông tin credential không hợp lệ' }, 400);
    try {
      const record = await new CredentialRepository(
        context.get('database'),
        currentWorkspaceId(context),
        context.get('credentialEncryptionKey')
      ).create(body);
      await writeAuditLog(context, {
        action: 'CREATE',
        tableName: 'password_credentials',
        recordId: record.title,
        details: `Thêm thông tin đăng nhập ${record.title}`
      });
      return context.json(record, 201);
    } catch (error) {
      return credentialError(context, error);
    }
  });

  app.put('/api/credentials/:id', requirePermission('edit_services'), async context => {
    const body = await readJsonObject(context);
    if (!body) return context.json({ error: 'Thông tin credential không hợp lệ' }, 400);
    try {
      const record = await new CredentialRepository(
        context.get('database'),
        currentWorkspaceId(context),
        context.get('credentialEncryptionKey')
      ).update(context.req.param('id'), body);
      if (!record) return context.json({ error: 'Không tìm thấy Thông tin đăng nhập để cập nhật' }, 404);
      await writeAuditLog(context, {
        action: 'UPDATE',
        tableName: 'password_credentials',
        recordId: record.title,
        details: `Cập nhật thông tin đăng nhập ${record.title}`
      });
      return context.json(record);
    } catch (error) {
      return credentialError(context, error);
    }
  });

  app.delete('/api/credentials/:id', requirePermission('delete_services'), async context => {
    const credRepo = new CredentialRepository(
      context.get('database'),
      currentWorkspaceId(context),
      context.get('credentialEncryptionKey')
    );
    const id = context.req.param('id');
    const existing = await credRepo.get(id);
    const deleted = await credRepo.delete(id);
    if (!deleted) return context.json({ error: 'Không tìm thấy Thông tin đăng nhập' }, 404);
    await writeAuditLog(context, {
      action: 'DELETE',
      tableName: 'password_credentials',
      recordId: existing?.title || id,
      details: existing ? `Xóa thông tin đăng nhập ${existing.title}` : 'Xóa thông tin đăng nhập'
    });
    return context.json({ success: true, message: 'Đã xóa thông tin đăng nhập thành công' });
  });

  app.get('/api/archive', requirePermission('view_archive'), async context => {
    try {
      const records = await new ArchiveRepository(
        context.get('database'),
        currentWorkspaceId(context)
      ).list(context.req.query('sourceTable'));
      return context.json(records);
    } catch (error) {
      return archiveError(context, error);
    }
  });

  app.post('/api/archive/:id/restore', requirePermission('delete_assets'), async context => {
    try {
      const id = context.req.param('id');
      const restored = await new ArchiveRepository(
        context.get('database'),
        currentWorkspaceId(context)
      ).restore(id);
      if (!restored) return context.json({ error: 'Không tìm thấy bản ghi lưu trữ' }, 404);
      await writeAuditLog(context, {
        action: 'RESTORE',
        tableName: String(restored.sourceTable || 'archive'),
        recordId: id,
        details: `Khôi phục bản ghi lưu trữ ${id}`
      });
      return context.json(restored);
    } catch (error) {
      return archiveError(context, error);
    }
  });

  app.post('/api/archive/:sourceTable/:id', requirePermission('delete_assets'), async context => {
    const body = await readJsonObject(context);
    const reason = body?.reason;
    if (reason !== undefined && reason !== null && typeof reason !== 'string') {
      return context.json({ error: 'Lý do lưu trữ không hợp lệ' }, 400);
    }
    const tableName = context.req.param('sourceTable');
    const deviceTypeByTable: Record<string, TicketDeviceType> = {
      laptops: 'laptop',
      desktop_pcs: 'pc',
      monitors: 'monitor',
      desk_phones: 'desk_phone'
    };
    const deviceType = deviceTypeByTable[tableName];
    if (deviceType) {
      const lock = await findTicketDeviceLock(context, deviceType, context.req.param('id'));
      if (lock) return ticketDeviceLockedResponse(context, lock);
    }
    try {
      const recordId = context.req.param('id');
      const archiveId = await new ArchiveRepository(
        context.get('database'),
        currentWorkspaceId(context)
      ).archive(
        tableName,
        recordId,
        typeof reason === 'string' ? reason : undefined,
        context.get('account').username
      );
      if (!archiveId) return context.json({ error: 'Không tìm thấy bản ghi để lưu trữ' }, 404);
      await writeAuditLog(context, {
        action: 'ARCHIVE',
        tableName,
        recordId,
        details: `Lưu trữ bản ghi ${tableName} (${recordId})${typeof reason === 'string' && reason.trim() ? `: ${reason.trim()}` : ''}`
      });
      return context.json({ success: true, archiveId, message: 'Đã chuyển bản ghi vào kho lưu trữ' });
    } catch (error) {
      return archiveError(context, error);
    }
  });

  app.delete('/api/archive/:id/permanent', requirePermission('delete_assets'), async context => {
    try {
      const deleted = await new ArchiveRepository(
        context.get('database'),
        currentWorkspaceId(context)
      ).permanentlyDelete(context.req.param('id'));
      if (!deleted) return context.json({ error: 'Không tìm thấy bản ghi lưu trữ' }, 404);
      return context.json({ success: true, message: 'Đã xóa vĩnh viễn bản ghi' });
    } catch (error) {
      return archiveError(context, error);
    }
  });

  app.get('/api/stats', requirePermission('view_assets'), async context => {
    const workspaceId = currentWorkspaceId(context);
    const forceRefresh = context.req.query('refresh') === '1';
    const nowMs = Date.now();
    const cached = !forceRefresh ? statsCache.get(workspaceId) : undefined;
    if (cached && cached.expiresAt > nowMs) {
      return context.json(cached.value);
    }
    const repository = new InventoryRepository(context.get('database'), workspaceId);
    const [laptops, pcs, monitors, deskPhones, users, networkDevices, licenses, vendors, credentialCount, overdueTickets] = await Promise.all([
      repository.listLaptops(),
      repository.listDesktopPCs(),
      repository.listMonitors(),
      repository.listDeskPhones(),
      repository.listUsers(),
      repository.listNetworkDevices(),
      repository.listSoftwareLicenses(),
      repository.listVendors(),
      context.get('database').first<{ count: number }>(
        'SELECT COUNT(*) AS count FROM password_credentials WHERE workspace_id = ?',
        [workspaceId]
      ),
      context.get('database').first<{ count: number }>(
        `SELECT COUNT(*) AS count FROM it_tickets
         WHERE workspace_id = ? AND due_date < CURRENT_TIMESTAMP
           AND status NOT IN ('COMPLETED', 'ARCHIVED')`,
        [workspaceId]
      )
    ]);
    const now = new Date();
    const within30Days = (value: string | undefined) => {
      if (!value) return false;
      const date = new Date(value);
      return Number.isFinite(date.getTime()) && date >= now
        && date <= new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
    };
    const assets = [...laptops, ...pcs, ...monitors, ...deskPhones, ...networkDevices];
    const departments = [...new Set([
      ...users.map(user => user.department),
      ...laptops.map(item => item.department),
      ...pcs.map(item => item.department),
      ...monitors.map(item => item.department),
      ...deskPhones.map(item => item.department)
    ].filter((department): department is string => Boolean(department)))];
    const isActiveRental = (laptop: typeof laptops[number]) =>
      laptop.ownershipType === 'RENTED'
      && laptop.status !== 'DISPOSED'
      && (!laptop.rentalEndDate || new Date(laptop.rentalEndDate) >= now);
    const totalLicenseCost = licenses.reduce((sum, license) => sum + Number(license.price || 0), 0);
    const activeLicenses = licenses.filter(license => {
      const status = license.status.toUpperCase();
      return status !== 'CANCELLED' && status !== 'EXPIRED'
        && (!license.expirationDate || new Date(license.expirationDate) >= now);
    });
    const departmentDistribution = departments.map(department => ({
      department,
      laptopCount: laptops.filter(item => item.department === department).length,
      pcCount: pcs.filter(item => item.department === department).length,
      monitorCount: monitors.filter(item => item.department === department).length,
      deskPhoneCount: deskPhones.filter(item => item.department === department).length,
      userCount: users.filter(item => item.department === department && item.status === 'ACTIVE').length,
      monthlyRentalCost: laptops.filter(item =>
        (item.department || 'Admin') === department && isActiveRental(item)
      ).reduce((sum, laptop) => sum + Number(laptop.monthlyRentalCost || 0), 0),
      ...activeLicenses.reduce((costs, license) => {
        const assignedTo = String(license.assignedTo || '').split(',').map(id => id.trim()).filter(Boolean);
        const matchingUsers = users.filter(user =>
          assignedTo.includes(user.employeeId) && user.department === department
        );
        const assignedPeople = matchingUsers.length
          || (!assignedTo.length && department === 'Administration' ? 1 : 0);
        if (!assignedPeople) return costs;
        const unitPrice = Number(license.unitPrice || 0);
        const quantity = Number(license.quantity || license.seatsTotal || 1);
        const totalCost = license.pricingModel && license.pricingModel !== 'TOTAL_PACKAGE' && unitPrice
          ? unitPrice * quantity
          : Number(license.price || 0);
        const assignedCost = license.pricingModel === 'PER_USER' || license.pricingModel === 'PER_UNIT'
          ? unitPrice
          : Number(license.seatsTotal || 0) > 0
            ? totalCost / Number(license.seatsTotal)
            : 0;
        const totalAssignedCost = assignedCost * assignedPeople;
        const cycle = license.licenseType === 'PERPETUAL'
          ? 'ONE_TIME'
          : license.billingCycle || 'ONE_TIME';
        if (cycle === 'MONTHLY') costs.monthlyLicenseCost += totalAssignedCost;
        else if (cycle === 'ANNUAL') costs.monthlyLicenseCost += totalAssignedCost / 12;
        else costs.oneTimeLicenseCost += totalAssignedCost;
        return costs;
      }, { monthlyLicenseCost: 0, oneTimeLicenseCost: 0 })
    }));
    const statusDistribution = ['IN_USE', 'IN_STOCK', 'MAINTENANCE', 'BROKEN', 'DISPOSED'].map(status => ({
      status,
      label: status,
      count: assets.filter(item => item.status === status).length,
      color: status === 'BROKEN' ? '#F43F5E' : '#3B82F6'
    }));
    const stats: SystemStats & { recentLogs: unknown[] } = {
      totalLaptops: laptops.length,
      totalPcs: pcs.length,
      totalMonitors: monitors.length,
      totalUsers: users.filter(user => user.status === 'ACTIVE').length,
      laptopsInUse: laptops.filter(item => item.status === 'IN_USE').length,
      pcsInUse: pcs.filter(item => item.status === 'IN_USE').length,
      monitorsInUse: monitors.filter(item => item.status === 'IN_USE').length,
      activeUsers: users.filter(user => user.status === 'ACTIVE').length,
      expiringWarrantiesCount: [...laptops, ...pcs, ...monitors, ...networkDevices]
        .filter(item => within30Days(item.warrantyUntil)).length,
      departmentDistribution,
      statusDistribution,
      totalNetworkDevices: networkDevices.length,
      networkDevicesInUse: networkDevices.filter(item => item.status === 'IN_USE').length,
      totalLicenses: licenses.length,
      totalLicenseCost,
      expiringLicensesCount: licenses.filter(license => within30Days(license.expirationDate)).length,
      overdueTicketsCount: Number(overdueTickets?.count ?? 0),
      totalVendors: vendors.length,
      totalCredentials: Number(credentialCount?.count ?? 0),
      abnormalAssetAlerts: [
        ...laptops.filter(item => ['MAINTENANCE', 'BROKEN'].includes(item.status))
          .map(item => ({ id: item.id, label: `Laptop ${item.serialNumber}`, status: item.status, tab: 'laptops' as const })),
        ...pcs.filter(item => ['MAINTENANCE', 'BROKEN'].includes(item.status))
          .map(item => ({ id: item.id, label: `PC ${item.pcNumber}`, status: item.status, tab: 'pcs' as const })),
        ...monitors.filter(item => ['MAINTENANCE', 'BROKEN'].includes(item.status))
          .map(item => ({ id: item.id, label: `Màn hình ${item.monitorNumber}`, status: item.status, tab: 'monitors' as const })),
        ...deskPhones.filter(item => ['MAINTENANCE', 'BROKEN'].includes(item.status))
          .map(item => ({ id: item.id, label: `Điện thoại ${item.deviceCode}`, status: item.status, tab: 'desk-phones' as const })),
        ...networkDevices.filter(item => ['MAINTENANCE', 'BROKEN'].includes(item.status))
          .map(item => ({ id: item.id, label: `Thiết bị mạng ${item.deviceCode}`, status: item.status, tab: 'network' as const }))
      ],
      warrantyAlerts: [
        ...networkDevices.filter(item => within30Days(item.warrantyUntil))
          .map(item => ({ label: item.deviceCode, warrantyUntil: item.warrantyUntil!, tab: 'network' })),
        ...laptops.filter(item => within30Days(item.warrantyUntil))
          .map(item => ({ label: item.serialNumber, warrantyUntil: item.warrantyUntil, tab: 'laptops' })),
        ...pcs.filter(item => within30Days(item.warrantyUntil))
          .map(item => ({ label: item.pcNumber, warrantyUntil: item.warrantyUntil, tab: 'pcs' })),
        ...monitors.filter(item => within30Days(item.warrantyUntil))
          .map(item => ({ label: item.monitorNumber, warrantyUntil: item.warrantyUntil, tab: 'monitors' }))
      ],
      recentLogs: []
    };
    statsCache.set(workspaceId, { value: stats, expiresAt: Date.now() + 30_000 });
    return context.json(stats);
  });

  app.get('/api/laptops', requirePermission('view_assets'), async context => {
    const laptops = await new InventoryRepository(context.get('database'), currentWorkspaceId(context)).listLaptops(inventoryFilter(context));
    return context.json(laptops);
  });

  app.get('/api/laptops/:id', requirePermission('view_assets'), async context => {
    const laptop = await new InventoryRepository(context.get('database'), currentWorkspaceId(context)).getLaptop(context.req.param('id'));
    if (!laptop) return context.json({ error: 'Không tìm thấy Laptop' }, 404);
    return context.json(laptop);
  });

  app.post('/api/laptops', requirePermission('edit_assets'), async context => {
    const body = await readJsonObject(context);
    if (!body) return context.json({ error: 'Thông tin Laptop không hợp lệ' }, 400);
    const quotaResponse = await enforceQuota(context, 'assets');
    if (quotaResponse) return quotaResponse;
    if (body.status === 'IN_USE' && body.returnDate) {
      return context.json({ error: 'Laptop đang cấp phát không được có ngày thu hồi' }, 400);
    }
    try {
      const payload = await normalizeInventoryPayload(context, body, 'laptops');
      if (payload.rentalContractId) {
        return context.json({
          error: 'Hãy gán Laptop vào Contract No từ màn hình quản lý hợp đồng'
        }, 400);
      }
      if (
        ['RENTED', 'RENT', 'RENTAL', 'LEASE', 'LEASED', 'THUÊ', 'THUE', 'ĐANG THUÊ', 'DANG THUE']
          .includes(String(payload.ownershipType || '').trim().toUpperCase())
        && String(payload.contractNo || '').trim()
      ) {
        return context.json({
          error: 'Contract No thuê chưa được tạo trong màn hình quản lý hợp đồng'
        }, 400);
      }
      const created = await new InventoryRepository(context.get('database'), currentWorkspaceId(context))
        .createLaptop(payload as LaptopInput);
      const actor = context.get('account').fullName || context.get('account').username;
      const historyRepo = new AssetHistoryRepository(context.get('database'), currentWorkspaceId(context));
      await historyRepo.recordAssetChange({
        assetType: 'laptop',
        assetId: created.id,
        previousValues: null,
        newValues: created as unknown as Record<string, unknown>,
        source: 'create',
        performedBy: actor,
        force: true
      });
      await historyRepo.recordLifecycleEvent({
        assetType: 'laptop',
        assetId: created.id,
        eventType: 'CREATE',
        toStatus: created.status,
        details: { serialNumber: created.serialNumber, employeeName: created.employeeName },
        performedBy: actor
      });
      await writeAuditLog(context, {
        action: 'CREATE',
        tableName: 'laptops',
        recordId: created.id,
        details: `Thêm Laptop ${created.serialNumber}`
      });
      return context.json(created, 201);
    } catch (error) {
      return inventoryError(context, error);
    }
  });

  app.put('/api/laptops/:id', requirePermission('edit_assets'), async context => {
    const body = await readJsonObject(context);
    if (!body) return context.json({ error: 'Thông tin Laptop không hợp lệ' }, 400);
    if (body.status === 'IN_USE' && body.returnDate) {
      return context.json({ error: 'Laptop đang cấp phát không được có ngày thu hồi' }, 400);
    }
    try {
      const repository = new InventoryRepository(context.get('database'), currentWorkspaceId(context));
      const id = context.req.param('id');
      const current = await repository.getLaptop(id);
      if (!current) return context.json({ error: 'Không tìm thấy Laptop để cập nhật' }, 404);
      const lock = await findTicketDeviceLock(context, 'laptop', id);
      if (lock) return ticketDeviceLockedResponse(context, lock);
      const payload = await normalizeInventoryPayload(
        context,
        { ...current, ...body },
        'laptops'
      );
      if (payload.status === 'IN_USE' && payload.returnDate) {
        return context.json({ error: 'Laptop đang cấp phát không được có ngày thu hồi' }, 400);
      }
      if (current.ownershipType !== 'RENTED' && payload.ownershipType === 'RENTED') {
        return context.json({
          error: 'Hãy tạo Contract No và gán Laptop từ màn hình quản lý hợp đồng'
        }, 400);
      }
      if (
        current.rentalContractId
        && ['contractNo', 'rentalContractId', 'ownershipType', 'purchaseDate',
          'monthlyRentalCost', 'rentalPriceOverride', 'rentalEndDate'].some(key =>
          key in payload && String(payload[key] ?? '') !== String(current[key] ?? '')
        )
      ) {
        return context.json({
          error: 'Thông tin Contract No, giá thuê và kỳ thuê chỉ được thay đổi tại màn hình quản lý hợp đồng'
        }, 400);
      }
      if (
        payload.rentalContractId
        && payload.rentalContractId !== current.rentalContractId
      ) {
        return context.json({ error: 'Hãy chuyển Contract No từ màn hình quản lý hợp đồng' }, 400);
      }
      const updated = await repository.updateLaptop(id, payload as Partial<LaptopInput>);
      if (updated) {
        const actor = context.get('account').fullName || context.get('account').username;
        const historyRepo = new AssetHistoryRepository(context.get('database'), currentWorkspaceId(context));
        await historyRepo.recordAssetChange({
          assetType: 'laptop',
          assetId: id,
          previousValues: current as unknown as Record<string, unknown>,
          newValues: updated as unknown as Record<string, unknown>,
          source: 'update',
          performedBy: actor
        });
        if (current.status !== updated.status) {
          await historyRepo.recordLifecycleEvent({
            assetType: 'laptop',
            assetId: id,
            eventType: updated.status === 'IN_USE' ? 'HANDOVER' : updated.status === 'IN_STOCK' ? 'RETURN' : 'STATUS_CHANGE',
            fromStatus: current.status,
            toStatus: updated.status,
            details: { employeeName: updated.employeeName, department: updated.department },
            performedBy: actor
          });
        }
        await writeAuditLog(context, {
          action: 'UPDATE',
          tableName: 'laptops',
          recordId: id,
          details: `Cập nhật Laptop ${updated.serialNumber}`
        });
      }
      return context.json(updated);
    } catch (error) {
      return inventoryError(context, error);
    }
  });

  app.delete('/api/laptops/:id', requirePermission('delete_assets'), async context => {
    try {
      const id = context.req.param('id');
      const lock = await findTicketDeviceLock(context, 'laptop', id);
      if (lock) return ticketDeviceLockedResponse(context, lock);
      const deleted = await new InventoryRepository(context.get('database'), currentWorkspaceId(context)).deleteLaptop(id);
      if (!deleted) return context.json({ error: 'Không tìm thấy Laptop' }, 404);
      return context.json({ success: true, message: 'Đã xóa Laptop thành công' });
    } catch (error) {
      return inventoryError(context, error);
    }
  });

  app.get('/api/pcs', requirePermission('view_assets'), async context => {
    const pcs = await new InventoryRepository(context.get('database'), currentWorkspaceId(context)).listDesktopPCs(inventoryFilter(context));
    return context.json(pcs);
  });

  app.get('/api/pcs/:id', requirePermission('view_assets'), async context => {
    const pc = await new InventoryRepository(context.get('database'), currentWorkspaceId(context)).getDesktopPC(context.req.param('id'));
    if (!pc) return context.json({ error: 'Không tìm thấy PC' }, 404);
    return context.json(pc);
  });

  app.post('/api/pcs', requirePermission('edit_assets'), async context => {
    const body = await readJsonObject(context);
    if (!body) return context.json({ error: 'Thông tin PC không hợp lệ' }, 400);
    const quotaResponse = await enforceQuota(context, 'assets');
    if (quotaResponse) return quotaResponse;
    try {
      const payload = await normalizeInventoryPayload(context, body, 'desktop_pcs');
      const created = await new InventoryRepository(context.get('database'), currentWorkspaceId(context))
        .createDesktopPC(payload as DesktopPCInput);
      const actor = context.get('account').fullName || context.get('account').username;
      const historyRepo = new AssetHistoryRepository(context.get('database'), currentWorkspaceId(context));
      await historyRepo.recordAssetChange({
        assetType: 'pc',
        assetId: created.id,
        previousValues: null,
        newValues: created as unknown as Record<string, unknown>,
        source: 'create',
        performedBy: actor,
        force: true
      });
      await historyRepo.recordLifecycleEvent({
        assetType: 'pc',
        assetId: created.id,
        eventType: 'CREATE',
        toStatus: created.status,
        details: { pcNumber: created.pcNumber, employeeName: created.employeeName },
        performedBy: actor
      });
      await writeAuditLog(context, {
        action: 'CREATE',
        tableName: 'desktop_pcs',
        recordId: created.id,
        details: `Thêm PC ${created.pcNumber}`
      });
      return context.json(created, 201);
    } catch (error) {
      return inventoryError(context, error);
    }
  });

  app.put('/api/pcs/:id', requirePermission('edit_assets'), async context => {
    const body = await readJsonObject(context);
    if (!body) return context.json({ error: 'Thông tin PC không hợp lệ' }, 400);
    try {
      const repository = new InventoryRepository(context.get('database'), currentWorkspaceId(context));
      const id = context.req.param('id');
      const current = await repository.getDesktopPC(id);
      if (!current) return context.json({ error: 'Không tìm thấy PC để cập nhật' }, 404);
      const lock = await findTicketDeviceLock(context, 'pc', id);
      if (lock) return ticketDeviceLockedResponse(context, lock);
      const payload = await normalizeInventoryPayload(context, { ...current, ...body }, 'desktop_pcs');
      const updated = await repository.updateDesktopPC(id, payload);
      if (!updated) return context.json({ error: 'Không tìm thấy PC để cập nhật' }, 404);
      const actor = context.get('account').fullName || context.get('account').username;
      const historyRepo = new AssetHistoryRepository(context.get('database'), currentWorkspaceId(context));
      await historyRepo.recordAssetChange({
        assetType: 'pc',
        assetId: id,
        previousValues: current as unknown as Record<string, unknown>,
        newValues: updated as unknown as Record<string, unknown>,
        source: 'update',
        performedBy: actor
      });
      await writeAuditLog(context, {
        action: 'UPDATE',
        tableName: 'desktop_pcs',
        recordId: id,
        details: `Cập nhật PC ${updated.pcNumber}`
      });
      return context.json(updated);
    } catch (error) {
      return inventoryError(context, error);
    }
  });

  app.delete('/api/pcs/:id', requirePermission('delete_assets'), async context => {
    try {
      const id = context.req.param('id');
      const lock = await findTicketDeviceLock(context, 'pc', id);
      if (lock) return ticketDeviceLockedResponse(context, lock);
      const deleted = await new InventoryRepository(context.get('database'), currentWorkspaceId(context)).deleteDesktopPC(id);
      if (!deleted) return context.json({ error: 'Không tìm thấy PC' }, 404);
      return context.json({ success: true, message: 'Đã xóa PC thành công' });
    } catch (error) {
      return inventoryError(context, error);
    }
  });

  app.get('/api/monitors', requirePermission('view_assets'), async context => {
    const monitors = await new InventoryRepository(context.get('database'), currentWorkspaceId(context)).listMonitors(inventoryFilter(context));
    return context.json(monitors);
  });

  app.get('/api/monitors/:id', requirePermission('view_assets'), async context => {
    const monitor = await new InventoryRepository(context.get('database'), currentWorkspaceId(context)).getMonitor(context.req.param('id'));
    if (!monitor) return context.json({ error: 'Không tìm thấy Màn hình' }, 404);
    return context.json(monitor);
  });

  app.post('/api/monitors', requirePermission('edit_assets'), async context => {
    const body = await readJsonObject(context);
    if (!body) return context.json({ error: 'Thông tin màn hình không hợp lệ' }, 400);
    const quotaResponse = await enforceQuota(context, 'assets');
    if (quotaResponse) return quotaResponse;
    try {
      const payload = await normalizeInventoryPayload(context, body, 'monitors');
      const serialNumber = typeof payload.serialNumber === 'string' ? payload.serialNumber.trim() : '';
      if (!serialNumber) return context.json({ error: 'Vui lòng nhập Số Serial!' }, 400);
      const organization = new OrganizationRepository(context.get('database'), currentWorkspaceId(context));
      const company = (await organization.getCompanies()).find(item => item.id === payload.companyId);
      if (!company) {
        return context.json({ error: 'Vui lòng chọn công ty trước khi tạo màn hình' }, 400);
      }
      payload.serialNumber = serialNumber;
      if (!String(payload.monitorNumber || '').trim()) {
        payload.monitorNumber = await new InventoryRepository(context.get('database'), currentWorkspaceId(context))
          .nextMonitorNumber(company.code);
      }
      const created = await new InventoryRepository(context.get('database'), currentWorkspaceId(context))
        .createMonitor(payload as MonitorInput);
      const actor = context.get('account').fullName || context.get('account').username;
      const historyRepo = new AssetHistoryRepository(context.get('database'), currentWorkspaceId(context));
      await historyRepo.recordAssetChange({
        assetType: 'monitor',
        assetId: created.id,
        previousValues: null,
        newValues: created as unknown as Record<string, unknown>,
        source: 'create',
        performedBy: actor,
        force: true
      });
      await historyRepo.recordLifecycleEvent({
        assetType: 'monitor',
        assetId: created.id,
        eventType: 'CREATE',
        toStatus: created.status,
        details: { monitorNumber: created.monitorNumber, employeeName: created.employeeName },
        performedBy: actor
      });
      await writeAuditLog(context, {
        action: 'CREATE',
        tableName: 'monitors',
        recordId: created.id,
        details: `Thêm Màn hình ${created.monitorNumber}`
      });
      return context.json(created, 201);
    } catch (error) {
      return inventoryError(context, error);
    }
  });

  app.put('/api/monitors/:id', requirePermission('edit_assets'), async context => {
    const body = await readJsonObject(context);
    if (!body) return context.json({ error: 'Thông tin màn hình không hợp lệ' }, 400);
    try {
      const repository = new InventoryRepository(context.get('database'), currentWorkspaceId(context));
      const id = context.req.param('id');
      const current = await repository.getMonitor(id);
      if (!current) return context.json({ error: 'Không tìm thấy Màn hình để cập nhật' }, 404);
      const lock = await findTicketDeviceLock(context, 'monitor', id);
      if (lock) return ticketDeviceLockedResponse(context, lock);
      const payload = await normalizeInventoryPayload(context, { ...current, ...body }, 'monitors');
      const updated = await repository.updateMonitor(id, payload);
      if (!updated) return context.json({ error: 'Không tìm thấy Màn hình để cập nhật' }, 404);
      const actor = context.get('account').fullName || context.get('account').username;
      const historyRepo = new AssetHistoryRepository(context.get('database'), currentWorkspaceId(context));
      await historyRepo.recordAssetChange({
        assetType: 'monitor',
        assetId: id,
        previousValues: current as unknown as Record<string, unknown>,
        newValues: updated as unknown as Record<string, unknown>,
        source: 'update',
        performedBy: actor
      });
      await writeAuditLog(context, {
        action: 'UPDATE',
        tableName: 'monitors',
        recordId: id,
        details: `Cập nhật Màn hình ${updated.monitorNumber}`
      });
      return context.json(updated);
    } catch (error) {
      return inventoryError(context, error);
    }
  });

  app.delete('/api/monitors/:id', requirePermission('delete_assets'), async context => {
    try {
      const id = context.req.param('id');
      const lock = await findTicketDeviceLock(context, 'monitor', id);
      if (lock) return ticketDeviceLockedResponse(context, lock);
      const deleted = await new InventoryRepository(context.get('database'), currentWorkspaceId(context)).deleteMonitor(id);
      if (!deleted) return context.json({ error: 'Không tìm thấy Màn hình' }, 404);
      return context.json({ success: true, message: 'Đã xóa Màn hình thành công' });
    } catch (error) {
      return inventoryError(context, error);
    }
  });

  app.get('/api/desk-phones', requirePermission('view_assets'), async context => {
    const deskPhones = await new InventoryRepository(context.get('database'), currentWorkspaceId(context)).listDeskPhones(inventoryFilter(context));
    return context.json(deskPhones);
  });

  app.get('/api/desk-phones/:id', requirePermission('view_assets'), async context => {
    const deskPhone = await new InventoryRepository(context.get('database'), currentWorkspaceId(context)).getDeskPhone(context.req.param('id'));
    if (!deskPhone) return context.json({ error: 'Không tìm thấy Điện thoại bàn' }, 404);
    return context.json(deskPhone);
  });

  app.post('/api/desk-phones', requirePermission('edit_assets'), async context => {
    const body = await readJsonObject(context);
    if (!body) return context.json({ error: 'Thông tin điện thoại bàn không hợp lệ' }, 400);
    const quotaResponse = await enforceQuota(context, 'assets');
    if (quotaResponse) return quotaResponse;
    try {
      const payload = await normalizeInventoryPayload(context, body, 'desk_phones');
      const organization = new OrganizationRepository(context.get('database'), currentWorkspaceId(context));
      const company = (await organization.getCompanies()).find(item => item.id === payload.companyId);
      if (!company) {
        return context.json({
          error: 'Vui lòng chọn công ty trước khi tạo điện thoại bàn'
        }, 400);
      }
      if (!String(payload.deviceCode || '').trim()) {
        payload.deviceCode = await new InventoryRepository(context.get('database'), currentWorkspaceId(context))
          .nextDeskPhoneCode(company.code);
      }
      const created = await new InventoryRepository(context.get('database'), currentWorkspaceId(context))
        .createDeskPhone(payload as DeskPhoneInput);
      const actor = context.get('account').fullName || context.get('account').username;
      const historyRepo = new AssetHistoryRepository(context.get('database'), currentWorkspaceId(context));
      await historyRepo.recordAssetChange({
        assetType: 'desk_phone',
        assetId: created.id,
        previousValues: null,
        newValues: created as unknown as Record<string, unknown>,
        source: 'create',
        performedBy: actor,
        force: true
      });
      await historyRepo.recordLifecycleEvent({
        assetType: 'desk_phone',
        assetId: created.id,
        eventType: 'CREATE',
        toStatus: created.status,
        details: { deviceCode: created.deviceCode, employeeName: created.employeeName },
        performedBy: actor
      });
      await writeAuditLog(context, {
        action: 'CREATE',
        tableName: 'desk_phones',
        recordId: created.id,
        details: `Thêm Điện thoại bàn ${created.deviceCode}`
      });
      return context.json(created, 201);
    } catch (error) {
      return inventoryError(context, error);
    }
  });

  app.put('/api/desk-phones/:id', requirePermission('edit_assets'), async context => {
    const body = await readJsonObject(context);
    if (!body) return context.json({ error: 'Thông tin điện thoại bàn không hợp lệ' }, 400);
    try {
      const repository = new InventoryRepository(context.get('database'), currentWorkspaceId(context));
      const id = context.req.param('id');
      const current = await repository.getDeskPhone(id);
      if (!current) {
        return context.json({ error: 'Không tìm thấy Điện thoại bàn để cập nhật' }, 404);
      }
      const lock = await findTicketDeviceLock(context, 'desk_phone', id);
      if (lock) return ticketDeviceLockedResponse(context, lock);
      const payload = await normalizeInventoryPayload(context, { ...current, ...body }, 'desk_phones');
      const updated = await repository.updateDeskPhone(id, payload);
      if (!updated) {
        return context.json({ error: 'Không tìm thấy Điện thoại bàn để cập nhật' }, 404);
      }
      const actor = context.get('account').fullName || context.get('account').username;
      const historyRepo = new AssetHistoryRepository(context.get('database'), currentWorkspaceId(context));
      await historyRepo.recordAssetChange({
        assetType: 'desk_phone',
        assetId: id,
        previousValues: current as unknown as Record<string, unknown>,
        newValues: updated as unknown as Record<string, unknown>,
        source: 'update',
        performedBy: actor
      });
      await writeAuditLog(context, {
        action: 'UPDATE',
        tableName: 'desk_phones',
        recordId: id,
        details: `Cập nhật Điện thoại bàn ${updated.deviceCode}`
      });
      return context.json(updated);
    } catch (error) {
      return inventoryError(context, error);
    }
  });

  app.delete('/api/desk-phones/:id', requirePermission('delete_assets'), async context => {
    try {
      const id = context.req.param('id');
      const lock = await findTicketDeviceLock(context, 'desk_phone', id);
      if (lock) return ticketDeviceLockedResponse(context, lock);
      const deleted = await new InventoryRepository(context.get('database'), currentWorkspaceId(context)).deleteDeskPhone(id);
      if (!deleted) return context.json({ error: 'Không tìm thấy Điện thoại bàn' }, 404);
      return context.json({ success: true, message: 'Đã xóa Điện thoại bàn thành công' });
    } catch (error) {
      return inventoryError(context, error);
    }
  });

  // ============================================================================
  // HANDOVER, RETURN, LIFECYCLE, HISTORY & REPORTS
  // ============================================================================
  const lifecycleAssetTypes: readonly LifecycleAssetType[] = ['laptop', 'pc', 'monitor', 'desk_phone'];
  const historyAssetTypes = [
    ...lifecycleAssetTypes,
    'user',
    'network_device',
    'software_license',
    'vendor',
    'credential'
  ] as const;

  const tableNameByAssetType: Record<LifecycleAssetType, string> = {
    laptop: 'laptops',
    pc: 'desktop_pcs',
    monitor: 'monitors',
    desk_phone: 'desk_phones'
  };

  const assignOrReturnAsset = async (
    context: Parameters<MiddlewareHandler<AppEnvironment>>[0],
    mode: 'assign' | 'return',
    body: Record<string, unknown>
  ) => {
    const assetType = String(body.assetType || '') as LifecycleAssetType;
    const assetId = String(body.assetId || '').trim();
    if (!lifecycleAssetTypes.includes(assetType)) {
      return context.json({ error: 'Loại tài sản không hợp lệ' }, 400);
    }
    if (!assetId) {
      return context.json({ error: 'Thiếu mã tài sản (assetId)' }, 400);
    }
    const lock = await findTicketDeviceLock(context, assetType, assetId);
    if (lock) return ticketDeviceLockedResponse(context, lock);

    const workspaceId = currentWorkspaceId(context);
    const database = context.get('database');
    const inventoryRepo = new InventoryRepository(database, workspaceId);
    const historyRepo = new AssetHistoryRepository(database, workspaceId);
    const account = context.get('account');
    const actor = account?.fullName || account?.username || 'SysAdmin';
    const today = new Date().toISOString().slice(0, 10);

    const getAsset = async () => {
      if (assetType === 'laptop') return await inventoryRepo.getLaptop(assetId);
      if (assetType === 'pc') return await inventoryRepo.getDesktopPC(assetId);
      if (assetType === 'monitor') return await inventoryRepo.getMonitor(assetId);
      return await inventoryRepo.getDeskPhone(assetId);
    };
    const current = await getAsset();
    if (!current) {
      return context.json({ error: 'Không tìm thấy thiết bị' }, 404);
    }

    const currentRecord = current as unknown as Record<string, unknown>;
    const hasDates = assetType === 'laptop' || assetType === 'pc';
    const patch: Record<string, unknown> = mode === 'assign'
      ? {
          assignedUserId: body.assignedUserId ? String(body.assignedUserId) : null,
          employeeName: typeof body.employeeName === 'string' ? body.employeeName : String(currentRecord.employeeName || ''),
          department: typeof body.department === 'string' ? body.department : String(currentRecord.department || ''),
          status: 'IN_USE',
          notes: body.notes !== undefined ? String(body.notes ?? '') : String(currentRecord.notes ?? ''),
          ...(hasDates ? {
            hoDate: typeof body.hoDate === 'string' && body.hoDate.trim() ? body.hoDate.slice(0, 10) : today,
            returnDate: ''
          } : {})
        }
      : {
          status: 'IN_STOCK',
          assignedUserId: null,
          employeeName: '',
          department: 'Kho IT (IT Inventory)',
          notes: body.notes !== undefined ? String(body.notes ?? '') : String(currentRecord.notes ?? ''),
          ...(hasDates ? {
            returnDate: typeof body.returnDate === 'string' && body.returnDate.trim() ? body.returnDate.slice(0, 10) : today
          } : {})
        };

    let updated: unknown = null;
    if (assetType === 'laptop') {
      updated = await inventoryRepo.updateLaptop(assetId, patch as Partial<LaptopInput>);
    } else if (assetType === 'pc') {
      updated = await inventoryRepo.updateDesktopPC(assetId, patch as Partial<DesktopPCInput>);
    } else if (assetType === 'monitor') {
      updated = await inventoryRepo.updateMonitor(assetId, patch as Partial<MonitorInput>);
    } else {
      updated = await inventoryRepo.updateDeskPhone(assetId, patch as Partial<DeskPhoneInput>);
    }
    if (!updated) {
      return context.json({ error: mode === 'assign' ? 'Không thể bàn giao thiết bị' : 'Không thể thu hồi thiết bị' }, 400);
    }

    const updatedRecord = updated as Record<string, unknown>;
    const assetCode = String(
      updatedRecord.serialNumber || updatedRecord.pcNumber || updatedRecord.monitorNumber || updatedRecord.deviceCode || assetId
    );
    const effectiveDate = mode === 'assign'
      ? (typeof patch.hoDate === 'string' ? patch.hoDate : today)
      : (typeof patch.returnDate === 'string' ? patch.returnDate : today);

    await historyRepo.recordAssetChange({
      assetType,
      assetId,
      effectiveDate,
      previousValues: currentRecord,
      newValues: updatedRecord,
      source: mode === 'assign' ? 'assign' : 'return',
      performedBy: actor,
      force: true
    });
    await historyRepo.recordLifecycleEvent({
      assetType,
      assetId,
      eventType: mode === 'assign' ? 'HANDOVER' : 'RETURN',
      fromStatus: String(currentRecord.status || ''),
      toStatus: String(updatedRecord.status || ''),
      details: mode === 'assign'
        ? {
            employeeName: updatedRecord.employeeName,
            department: updatedRecord.department,
            assignedUserId: updatedRecord.assignedUserId,
            notes: updatedRecord.notes
          }
        : {
            previousEmployee: currentRecord.employeeName,
            returnDate: effectiveDate,
            notes: updatedRecord.notes
          },
      performedBy: actor
    });
    await writeAuditLog(context, {
      action: mode === 'assign' ? 'HANDOVER' : 'RETURN',
      tableName: tableNameByAssetType[assetType],
      recordId: assetId,
      details: mode === 'assign'
        ? `Cấp phát ${assetCode} cho ${String(updatedRecord.employeeName || 'nhân viên')}`
        : `Thu hồi ${assetCode}${currentRecord.employeeName ? ` từ ${String(currentRecord.employeeName)}` : ''}`
    });

    return context.json({ success: true, data: updated });
  };

  app.post('/api/assign', requirePermission('edit_assets'), async context => {
    const body = await readJsonObject(context);
    if (!body) return context.json({ error: 'Dữ liệu bàn giao không hợp lệ' }, 400);
    try {
      return await assignOrReturnAsset(context, 'assign', body);
    } catch (error) {
      return inventoryError(context, error);
    }
  });

  app.post('/api/return', requirePermission('edit_assets'), async context => {
    const body = await readJsonObject(context);
    if (!body) return context.json({ error: 'Dữ liệu thu hồi không hợp lệ' }, 400);
    try {
      return await assignOrReturnAsset(context, 'return', body);
    } catch (error) {
      return inventoryError(context, error);
    }
  });

  app.get('/api/assets/:assetType/:assetId/lifecycle', requirePermission('view_assets'), async context => {
    const assetType = context.req.param('assetType');
    if (!lifecycleAssetTypes.includes(assetType as LifecycleAssetType)) {
      return context.json({ error: 'Loại tài sản không hợp lệ' }, 400);
    }
    const events = await new AssetHistoryRepository(context.get('database'), currentWorkspaceId(context))
      .getAssetLifecycle(assetType, context.req.param('assetId'));
    return context.json(events);
  });

  app.get('/api/assets/:assetType/:assetId/changes', requirePermission('view_assets'), async context => {
    const assetType = context.req.param('assetType');
    if (!historyAssetTypes.includes(assetType as (typeof historyAssetTypes)[number])) {
      return context.json({ error: 'Loại tài sản không hợp lệ' }, 400);
    }
    const changes = await new AssetHistoryRepository(context.get('database'), currentWorkspaceId(context))
      .getAssetChangeHistory(assetType, context.req.param('assetId'));
    return context.json(changes);
  });

  app.post('/api/assets/:assetType/:assetId/restore', requirePermission('edit_assets'), async context => {
    const assetType = context.req.param('assetType') as LifecycleAssetType;
    if (!lifecycleAssetTypes.includes(assetType)) {
      return context.json({ error: 'Loại tài sản không hợp lệ' }, 400);
    }
    const body = await readJsonObject(context);
    try {
      const setting = await context.get('database').first<{ value: string }>(
        `SELECT setting_value AS value FROM system_settings
         WHERE workspace_id = ? AND setting_key = 'asset_restore_enabled'`,
        [currentWorkspaceId(context)]
      );
      if (setting?.value === 'false') {
        return context.json({ error: 'Chức năng khôi phục trạng thái tài sản đang được tắt trong phần Backup' }, 403);
      }
      const account = context.get('account');
      const actor = account?.fullName || account?.username || 'SysAdmin';
      const restored = await new AssetHistoryRepository(context.get('database'), currentWorkspaceId(context))
        .restoreAssetState(
          assetType,
          context.req.param('assetId'),
          String(body?.historyId || ''),
          String(body?.reason || ''),
          actor,
          new InventoryRepository(context.get('database'), currentWorkspaceId(context))
        );
      await writeAuditLog(context, {
        action: 'RESTORE',
        tableName: tableNameByAssetType[assetType],
        recordId: context.req.param('assetId'),
        details: `Khôi phục trạng thái ${assetType} (${context.req.param('assetId')}): ${String(body?.reason || '').trim()}`
      });
      return context.json(restored);
    } catch (error) {
      return context.json(
        { error: error instanceof Error ? error.message : 'Không thể khôi phục trạng thái tài sản' },
        400
      );
    }
  });

  app.get('/api/entities/:entityType/:entityId/snapshot', requirePermission('view_assets'), async context => {
    try {
      const snapshot = await new AssetHistoryRepository(context.get('database'), currentWorkspaceId(context))
        .getEntitySnapshotAtDate(
          context.req.param('entityType'),
          context.req.param('entityId'),
          String(context.req.query('asOf') || ''),
          new InventoryRepository(context.get('database'), currentWorkspaceId(context))
        );
      if (!snapshot) return context.json({ error: 'Không tìm thấy bản ghi' }, 404);
      return context.json(snapshot);
    } catch (error) {
      return context.json({ error: error instanceof Error ? error.message : 'Không thể tải snapshot' }, 400);
    }
  });

  app.get('/api/reports/laptops/cost', requirePermission('view_assets'), async context => {
    try {
      const report = await new AssetHistoryRepository(context.get('database'), currentWorkspaceId(context))
        .getLaptopCostReport(
          String(context.req.query('month') || ''),
          new InventoryRepository(context.get('database'), currentWorkspaceId(context))
        );
      return context.json(report);
    } catch (error) {
      return context.json({ error: error instanceof Error ? error.message : 'Không thể tải báo cáo chi phí Laptop' }, 400);
    }
  });

  app.get('/api/reports/laptops/assignments', requirePermission('view_assets'), async context => {
    try {
      const rows = await new AssetHistoryRepository(context.get('database'), currentWorkspaceId(context))
        .getLaptopAssignmentReport(
          String(context.req.query('from') || ''),
          String(context.req.query('to') || ''),
          new InventoryRepository(context.get('database'), currentWorkspaceId(context))
        );
      return context.json(rows);
    } catch (error) {
      return context.json({ error: error instanceof Error ? error.message : 'Không thể tải báo cáo cấp phát Laptop' }, 400);
    }
  });

  app.get('/api/reports/laptops/summary', requirePermission('view_assets'), async context => {
    try {
      const summary = await new AssetHistoryRepository(context.get('database'), currentWorkspaceId(context))
        .getLaptopInventorySummary(
          String(context.req.query('asOf') || ''),
          new InventoryRepository(context.get('database'), currentWorkspaceId(context))
        );
      return context.json(summary);
    } catch (error) {
      return context.json({ error: error instanceof Error ? error.message : 'Không thể tải báo cáo tổng hợp Laptop' }, 400);
    }
  });

  app.get('/api/reports/laptops/as-of', requirePermission('view_assets'), async context => {
    try {
      const rows = await new AssetHistoryRepository(context.get('database'), currentWorkspaceId(context))
        .getAssetInventoryAtDate(
          'laptop',
          String(context.req.query('asOf') || ''),
          new InventoryRepository(context.get('database'), currentWorkspaceId(context))
        );
      return context.json(rows);
    } catch (error) {
      return context.json({ error: error instanceof Error ? error.message : 'Không thể tải snapshot Laptop' }, 400);
    }
  });

  app.get('/api/reports/assets/:assetType/as-of', requirePermission('view_assets'), async context => {
    const assetType = context.req.param('assetType');
    if (!['user', 'pc', 'monitor', 'desk_phone', 'laptop'].includes(assetType)) {
      return context.json({ error: 'Loại tài sản không hợp lệ' }, 400);
    }
    try {
      const rows = await new AssetHistoryRepository(context.get('database'), currentWorkspaceId(context))
        .getAssetInventoryAtDate(
          assetType as 'user' | 'pc' | 'monitor' | 'desk_phone' | 'laptop',
          String(context.req.query('asOf') || ''),
          new InventoryRepository(context.get('database'), currentWorkspaceId(context))
        );
      return context.json(rows);
    } catch (error) {
      return context.json({ error: error instanceof Error ? error.message : 'Không thể tải snapshot tài sản' }, 400);
    }
  });

  app.get('/api/tickets/assignees', requirePermission('manage_tickets'), async context => {
    const accounts = await context.get('database').all<{
      id: string;
      username: string;
      fullName: string;
    }>(
      `SELECT id, username, COALESCE(NULLIF(full_name, ''), username) AS "fullName"
       FROM admin_accounts
       WHERE status = 'ACTIVE' AND role IN ('admin', 'super_admin')
       ORDER BY full_name, username`
    );
    return context.json(accounts);
  });

  app.get('/api/tickets/agent/assets', requirePermission('manage_tickets'), async context => {
    const database = context.get('database');
    const workspaceId = currentWorkspaceId(context);
    const inventory = new InventoryRepository(database, workspaceId);
    const inStock = { status: 'IN_STOCK' };
    const [laptops, pcs, monitors, deskPhones, companies, locks] = await Promise.all([
      inventory.listLaptops(inStock),
      inventory.listDesktopPCs(inStock),
      inventory.listMonitors(inStock),
      inventory.listDeskPhones(inStock),
      new OrganizationRepository(database, workspaceId).getCompanies(),
      new TicketRepository(database, workspaceId).getDeviceLocks()
    ]);
    const locksByAsset = new Map(locks.map(lock => [`${lock.assetType}:${lock.assetId}`, lock]));
    const assetFields = (type: TicketDeviceType, asset: { id: string; companyId?: string }) => ({
      id: asset.id,
      companyId: asset.companyId,
      ticketLock: locksByAsset.get(`${type}:${asset.id}`)
    });
    return context.json({
      laptops: laptops.map(asset => ({
        ...assetFields('laptop', asset), code: asset.serialNumber, model: asset.model, brand: asset.brandName
      })),
      pcs: pcs.map(asset => ({
        ...assetFields('pc', asset), code: asset.pcNumber, model: asset.mainboard, brand: asset.type
      })),
      monitors: monitors.map(asset => ({
        ...assetFields('monitor', asset), code: asset.monitorNumber, model: asset.model, brand: asset.brandName
      })),
      deskPhones: deskPhones.map(asset => ({
        ...assetFields('desk_phone', asset),
        code: asset.deviceCode, extension: asset.phoneNumber, model: asset.model, brand: asset.model
      })),
      companies: companies.map(({ id, code, emailDomain }) => ({ id, code, emailDomain }))
    });
  });

  app.get('/api/tickets/agent/employees', requirePermission('manage_tickets'), async context => {
    const keyword = removeVietnameseDiacritics(String(context.req.query('keyword') || '').trim().toLowerCase());
    const workspaceId = currentWorkspaceId(context);
    const inventoryRepo = new InventoryRepository(context.get('database'), workspaceId);
    const [users, laptops, pcs, monitors, deskPhones] = await Promise.all([
      inventoryRepo.listUsers(),
      inventoryRepo.listLaptops(),
      inventoryRepo.listDesktopPCs(),
      inventoryRepo.listMonitors(),
      inventoryRepo.listDeskPhones()
    ]);
    const matched = users
      .filter(user => {
        if (!keyword) return true;
        const haystack = removeVietnameseDiacritics(
          `${user.employeeId || ''} ${user.fullName || ''} ${user.username || ''} ${user.email || ''} ${user.department || ''}`.toLowerCase()
        );
        return haystack.includes(keyword);
      })
      .slice(0, 50)
      .map(user => ({
        ...user,
        devices: [
          ...laptops.filter(l => l.assignedUserId === user.id).map(l => ({ assetType: 'laptop', id: l.id, code: l.serialNumber, label: `${l.brandName || ''} ${l.model || ''}`.trim() })),
          ...pcs.filter(p => p.assignedUserId === user.id).map(p => ({ assetType: 'pc', id: p.id, code: p.pcNumber, label: p.mainboard || p.type || 'PC' })),
          ...monitors.filter(m => m.assignedUserId === user.id).map(m => ({ assetType: 'monitor', id: m.id, code: m.monitorNumber, label: `${m.brandName || ''} ${m.model || ''}`.trim() })),
          ...deskPhones.filter(d => d.assignedUserId === user.id).map(d => ({ assetType: 'desk_phone', id: d.id, code: d.deviceCode, label: d.phoneNumber || d.model || 'Desk Phone' }))
        ]
      }));
    return context.json(matched);
  });

  app.post('/api/tickets/agent/analyze', requirePermission('manage_tickets'), async context => {
    const body = await readJsonObject(context);
    const text = String(body?.prompt || body?.text || body?.message || '').trim();
    if (!text) return context.json({ error: 'Vui lòng nhập nội dung yêu cầu' }, 400);
    const lower = removeVietnameseDiacritics(text.toLowerCase());
    const template = /nghi viec|resign|offboard|thoi viec/.test(lower)
      ? 'RESIGN'
      : /mailing|mail group|nhom email/.test(lower)
        ? 'MAILING'
        : 'ONBOARDING';
    const dateMatch = /(\d{4}-\d{2}-\d{2})/.exec(text);
    const emails = text.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g) || [];
    return context.json({
      template,
      ...(dateMatch ? { startDate: template === 'ONBOARDING' ? dateMatch[1] : undefined, lastWorkingDate: template === 'RESIGN' ? dateMatch[1] : undefined } : {}),
      ...(emails.length ? { mailingEmails: emails } : {}),
      summary: `Phân tích tự động: mẫu ${template}`
    });
  });

  app.post('/api/tickets/agent', requirePermission('manage_tickets'), async context => {
    const body = await readJsonObject(context);
    if (!body || typeof body.template !== 'string') {
      return context.json({ error: 'Thiếu loại ticket (template)' }, 400);
    }
    const quotaResponse = await enforceQuota(context, 'tickets');
    if (quotaResponse) return quotaResponse;

    const workspaceId = currentWorkspaceId(context);
    const database = context.get('database');
    const inventoryRepo = new InventoryRepository(database, workspaceId);
    const organizationRepo = new OrganizationRepository(database, workspaceId);
    const ticketRepo = new TicketRepository(database, workspaceId);
    const account = context.get('account');
    const actor = typeof body.createdBy === 'string' && body.createdBy.trim()
      ? body.createdBy.trim()
      : account?.fullName || account?.username || 'SysAdmin';
    const template = body.template.toUpperCase();
    const fullName = String(body.fullName || '').trim();

    try {
      if (template === 'RESIGN') {
        const users = await inventoryRepo.listUsers();
        let user = body.relatedUserId
          ? users.find(u => u.id === String(body.relatedUserId))
          : undefined;
        if (!user && body.employeeId) {
          user = users.find(u => u.employeeId === String(body.employeeId));
        }
        if (!user && fullName) {
          const normalized = removeVietnameseDiacritics(fullName.toLowerCase());
          const matches = users.filter(u => removeVietnameseDiacritics((u.fullName || '').toLowerCase()) === normalized);
          if (matches.length > 1) {
            return context.json({ error: `Có nhiều nhân viên trùng tên "${fullName}". Vui lòng chọn theo mã nhân viên.` }, 400);
          }
          user = matches[0];
        }
        if (!user) {
          return context.json({ error: `Không tìm thấy nhân viên "${fullName || String(body.employeeId || '')}" trong dữ liệu.` }, 404);
        }

        const lastWorkingDate = typeof body.lastWorkingDate === 'string' && body.lastWorkingDate.trim()
          ? body.lastWorkingDate.trim()
          : undefined;
        const requestedScheduledAt = typeof body.scheduledAt === 'string' && body.scheduledAt.trim()
          ? body.scheduledAt.trim()
          : undefined;
        const { accountDeletionScheduledAt } = getResignationSchedule(lastWorkingDate, requestedScheduledAt);

        const [laptops, pcs, monitors, deskPhones] = await Promise.all([
          inventoryRepo.listLaptops(),
          inventoryRepo.listDesktopPCs(),
          inventoryRepo.listMonitors(),
          inventoryRepo.listDeskPhones()
        ]);
        const userDevices = [
          ...laptops.filter(l => l.assignedUserId === user!.id).map(l => ({ type: 'laptop', assetType: 'laptop', id: l.id, code: l.serialNumber, name: l.model })),
          ...pcs.filter(p => p.assignedUserId === user!.id).map(p => ({ type: 'pc', assetType: 'pc', id: p.id, code: p.pcNumber, name: p.mainboard || p.type })),
          ...monitors.filter(m => m.assignedUserId === user!.id).map(m => ({ type: 'monitor', assetType: 'monitor', id: m.id, code: m.monitorNumber, name: m.model })),
          ...deskPhones.filter(d => d.assignedUserId === user!.id).map(d => ({ type: 'desk_phone', assetType: 'desk_phone', id: d.id, code: d.deviceCode, phoneNumber: d.phoneNumber, name: d.phoneNumber || d.model }))
        ];

        const tasks: Array<Record<string, unknown>> = [];
        if (userDevices.length > 0) {
          tasks.push({
            title: 'Thu hồi thiết bị',
            taskType: 'MANUAL',
            params: { userId: user.id, employeeName: user.fullName, devices: userDevices }
          });
        }
        if (user.email) {
          tasks.push({
            title: `Thu hồi email ${user.email}`,
            taskType: 'AUTO',
            action: 'delete_email',
            params: { email: user.email, userId: user.id },
            scheduledAt: accountDeletionScheduledAt
          });
        }
        tasks.push({
          title: 'Cập nhật trạng thái nhân viên đã nghỉ việc',
          taskType: 'AUTO',
          action: 'update_user_status',
          params: { userId: user.id, status: 'INACTIVE', lastWorkingDate },
          scheduledAt: accountDeletionScheduledAt
        });

        const created = await ticketRepo.createTicket({
          title: `Nghỉ việc: ${user.fullName}`,
          description: typeof body.description === 'string' && body.description.trim()
            ? body.description.trim()
            : `Thu hồi tài sản và khóa tài khoản cho nhân viên ${user.fullName} (${user.employeeId}).`,
          category: 'USER',
          priority: typeof body.priority === 'string' ? body.priority : 'HIGH',
          employeeId: user.employeeId,
          fullName: user.fullName,
          username: user.username,
          email: user.email,
          department: user.department,
          assignedTo: typeof body.assignedTo === 'string' ? body.assignedTo : undefined,
          createdBy: actor,
          relatedUserId: user.id,
          companyId: user.companyId,
          lastWorkingDate,
          dueDate: lastWorkingDate,
          scheduledAt: accountDeletionScheduledAt,
          tasks: tasks as unknown as TicketTask[]
        });
        if (!created) throw new Error('Không thể tạo ticket nghỉ việc');
        await writeAuditLog(context, {
          action: 'CREATE',
          tableName: 'it_tickets',
          recordId: created.id,
          details: `Tạo ticket nghỉ việc ${created.ticketCode} cho ${user.fullName}`
        });
        return context.json(created, 201);
      }

      if (template === 'ONBOARDING') {
        if (!fullName) return context.json({ error: 'Vui lòng nhập họ tên nhân viên' }, 400);
        const companies = await organizationRepo.getCompanies();
        const company = body.companyCode
          ? companies.find(c => c.code === String(body.companyCode))
          : companies[0];
        const domain = (typeof body.emailDomain === 'string' && body.emailDomain.trim())
          ? body.emailDomain.trim().replace(/^@/, '')
          : (company?.emailDomain || 'example.com');
        const username = (typeof body.username === 'string' && body.username.trim())
          ? body.username.trim().toLowerCase()
          : generateUsername(fullName);
        const email = (typeof body.email === 'string' && body.email.trim())
          ? body.email.trim().toLowerCase()
          : generateEmail(fullName, domain);
        const computerType = body.computerType === 'laptop' ? 'laptop' : 'pc';
        const startDate = typeof body.startDate === 'string' ? body.startDate.slice(0, 10) : undefined;

        const tasks: Array<Record<string, unknown>> = [
          {
            title: `Cài đặt máy tính (${computerType === 'pc' ? 'PC' : 'Laptop'})`,
            taskType: 'MANUAL',
            params: { computerType, computerAssetId: body.computerAssetId || null }
          },
          {
            title: 'Cài đặt màn hình',
            taskType: 'MANUAL',
            params: { monitorAssetId: body.monitorAssetId || null }
          },
          ...(body.deskPhoneAssetId ? [{
            title: 'Cài đặt điện thoại bàn',
            taskType: 'MANUAL',
            params: { deskPhoneAssetId: body.deskPhoneAssetId }
          }] : []),
          {
            title: `Tạo email ${email}`,
            taskType: 'AUTO',
            action: 'create_email',
            params: { username, domain, email, companyId: company?.id, fullName, department: body.department }
          },
          {
            title: 'Cập nhật thông tin vào bảng user',
            taskType: 'AUTO',
            action: 'update_user_info',
            params: {
              username,
              email,
              fullName,
              department: body.department,
              nationality: body.nationality || 'VN',
              jobTitle: body.jobTitle,
              phone: body.phone,
              startDate,
              companyId: company?.id
            }
          },
          {
            title: 'Cập nhật thông tin vào bảng thiết bị',
            taskType: 'AUTO',
            action: 'update_device_info',
            params: {
              username,
              email,
              employeeName: fullName,
              department: body.department,
              companyId: company?.id,
              computerType,
              computerAssetId: body.computerAssetId || null,
              monitorAssetId: body.monitorAssetId || null,
              deskPhoneAssetId: body.deskPhoneAssetId || null
            }
          }
        ];

        const created = await ticketRepo.createTicket({
          title: `Onboarding: ${fullName}`,
          description: `Cài đặt thiết bị và tạo tài khoản cho nhân viên mới ${fullName}. Email: ${email}, Username: ${username}`,
          category: 'USER',
          priority: typeof body.priority === 'string' ? body.priority : 'MEDIUM',
          employeeId: typeof body.employeeId === 'string' ? body.employeeId : undefined,
          fullName,
          username,
          email,
          department: typeof body.department === 'string' ? body.department : undefined,
          assignedTo: typeof body.assignedTo === 'string' ? body.assignedTo : undefined,
          createdBy: actor,
          companyId: company?.id,
          dueDate: startDate,
          tasks: tasks as unknown as TicketTask[]
        });
        if (!created) throw new Error('Không thể tạo ticket onboarding');
        await writeAuditLog(context, {
          action: 'CREATE',
          tableName: 'it_tickets',
          recordId: created.id,
          details: `Tạo ticket onboarding ${created.ticketCode} cho ${fullName}`
        });
        return context.json(created, 201);
      }

      if (template === 'MAILING') {
        const mailingOperation = body.mailingOperation === 'REMOVE' ? 'REMOVE' : 'ADD';
        const mailing = Array.isArray(body.mailing) ? body.mailing.map(String) : [];
        const mailingEmails = Array.isArray(body.mailingEmails) ? body.mailingEmails.map(String) : [];
        const created = await ticketRepo.createTicket({
          title: typeof body.title === 'string' && body.title.trim()
            ? body.title.trim()
            : `Mailing list (${mailingOperation}): ${mailing.join(', ') || 'Cập nhật'}`,
          description: typeof body.description === 'string' ? body.description : `Cập nhật thành viên mailing list (${mailingOperation})`,
          category: 'USER',
          priority: typeof body.priority === 'string' ? body.priority : 'MEDIUM',
          createdBy: actor,
          assignedTo: typeof body.assignedTo === 'string' ? body.assignedTo : undefined,
          tasks: [{
            title: `${mailingOperation === 'REMOVE' ? 'Xóa' : 'Thêm'} thành viên mailing list`,
            taskType: 'AUTO',
            action: 'update_mailing_membership',
            params: { operation: mailingOperation, mailing, email: mailingEmails }
          }] as unknown as TicketTask[]
        });
        if (!created) throw new Error('Không thể tạo ticket mailing');
        await writeAuditLog(context, {
          action: 'CREATE',
          tableName: 'it_tickets',
          recordId: created.id,
          details: `Tạo ticket mailing ${created.ticketCode}`
        });
        return context.json(created, 201);
      }

      return context.json({ error: `Loại ticket không được hỗ trợ: ${template}` }, 400);
    } catch (error) {
      return context.json(
        { error: error instanceof Error ? error.message : 'Không thể tạo ticket tự động' },
        400
      );
    }
  });

  app.get('/api/tickets/device-locks', requirePermission('manage_tickets'), async context => {
    const locks = await new TicketRepository(context.get('database'), currentWorkspaceId(context)).getDeviceLocks();
    return context.json(locks);
  });

  app.get('/api/tickets', requirePermission('manage_tickets'), async context => {
    const tickets = await new TicketRepository(context.get('database'), currentWorkspaceId(context)).getTickets({
      status: context.req.query('status'),
      priority: context.req.query('priority'),
      category: context.req.query('category'),
      search: context.req.query('search')
    });
    return context.json(tickets);
  });

  app.get('/api/tickets/summary', requirePermission('manage_tickets'), async context => {
    const summary = await new TicketRepository(context.get('database'), currentWorkspaceId(context)).getSummary();
    return context.json(summary);
  });

  app.get('/api/tickets/archive', requirePermission('manage_tickets'), async context => {
    const archived = await new TicketRepository(context.get('database'), currentWorkspaceId(context)).getArchivedTickets();
    return context.json(archived);
  });

  app.post('/api/tickets/archive/:id/restore', requirePermission('manage_tickets'), async context => {
    const restored = await new TicketRepository(context.get('database'), currentWorkspaceId(context))
      .restoreArchivedTicket(context.req.param('id'));
    if (!restored) return context.json({ error: 'Không tìm thấy ticket lưu trữ' }, 404);
    return context.json({ success: true, message: 'Đã khôi phục ticket' });
  });

  app.delete('/api/tickets/archive/:id/permanent', requirePermission('manage_tickets'), async context => {
    const deleted = await new TicketRepository(context.get('database'), currentWorkspaceId(context))
      .permanentlyDeleteArchivedTicket(context.req.param('id'));
    if (!deleted) return context.json({ error: 'Không tìm thấy ticket lưu trữ' }, 404);
    return context.json({ success: true, message: 'Đã xóa vĩnh viễn ticket' });
  });

  app.get('/api/tickets/:id/audit', requirePermission('manage_tickets'), async context => {
    const offset = Number(context.req.query('offset') ?? 0);
    if (!Number.isSafeInteger(offset) || offset < 0) {
      return context.json({ error: 'Offset lịch sử Ticket không hợp lệ' }, 400);
    }
    const repository = new TicketRepository(context.get('database'), currentWorkspaceId(context));
    const ticketId = context.req.param('id');
    if (!(await repository.getTicket(ticketId))) {
      return context.json({ error: 'Không tìm thấy ticket' }, 404);
    }
    return context.json(await repository.getTicketAuditPage(ticketId, offset, 50));
  });

  app.get('/api/tickets/:id', requirePermission('manage_tickets'), async context => {
    const ticket = await new TicketRepository(context.get('database'), currentWorkspaceId(context))
      .getTicketById(context.req.param('id'), { auditLimit: 50 });
    if (!ticket) return context.json({ error: 'Không tìm thấy ticket' }, 404);
    return context.json(ticket);
  });

  app.post('/api/tickets', requirePermission('manage_tickets'), async context => {
    const body = await readJsonObject(context);
    if (!isTicketInput(body)) return context.json({ error: 'Thông tin ticket không hợp lệ' }, 400);
    const quotaResponse = await enforceQuota(context, 'tickets');
    if (quotaResponse) return quotaResponse;
    try {
      const ticket = await new TicketRepository(context.get('database'), currentWorkspaceId(context)).createTicket(body);
      if (!ticket) throw new Error('Không thể tải ticket vừa tạo');
      return context.json(ticket, 201);
    } catch (error) {
      if (error instanceof Error && /constraint failed/i.test(error.message)) {
        return context.json({ error: error.message }, 400);
      }
      throw error;
    }
  });

  app.put('/api/tickets/:id', requirePermission('manage_tickets'), async context => {
    const body = await readJsonObject(context);
    if (!isTicketInput(body)) return context.json({ error: 'Thông tin ticket không hợp lệ' }, 400);
    if (body.email !== undefined && body.email !== null && String(body.email).trim() !== '') {
      const normalizedEmail = String(body.email).trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
        return context.json({ error: 'Địa chỉ email không hợp lệ' }, 400);
      }
    }
    const repository = new TicketRepository(context.get('database'), currentWorkspaceId(context));
    const ticketId = context.req.param('id');
    const account = context.get('account');
    const performedBy = account?.fullName || account?.username || 'SysAdmin';
    const updated = await repository.updateTicket(ticketId, body, performedBy);
    if (!updated) return context.json({ error: 'Không tìm thấy ticket' }, 404);

    if (typeof body.scheduledAt === 'string' && body.scheduledAt.trim()) {
      const detail = await repository.getTicketById(ticketId, { includeAudit: false });
      const scheduledActions = detail?.title.startsWith('Nghỉ việc:')
        ? ['delete_email', 'delete_username', 'delete_domain_user', 'update_user_status']
        : [];
      const tasks = detail?.tasks.filter(task =>
        (
          scheduledActions.includes(task.action || '')
          || task.action === 'delete_mailing_list'
        ) && ['PENDING', 'SCHEDULED', 'FAILED'].includes(task.status)
      ) ?? [];
      for (const task of tasks) {
        await repository.updateTask(task.id, {
          scheduledAt: body.scheduledAt,
          status: 'SCHEDULED'
        });
      }
    }
    return context.json(updated);
  });

  app.post('/api/tickets/:id/approve', requirePermission('manage_tickets'), async context => {
    const body = await readJsonObject(context);
    if (body && !isOptionalText(body.performedBy)) {
      return context.json({ error: 'Người duyệt ticket không hợp lệ' }, 400);
    }
    const ticket = await new TicketRepository(context.get('database'), currentWorkspaceId(context)).setStatus(
      context.req.param('id'),
      'IN_PROGRESS',
      typeof body?.performedBy === 'string' && body.performedBy.trim()
        ? body.performedBy
        : 'SysAdmin'
    );
    if (!ticket) return context.json({ error: 'Không tìm thấy ticket' }, 404);
    return context.json(ticket);
  });

  const runPortableDeviceUpdateTask = async (
    context: Parameters<MiddlewareHandler<AppEnvironment>>[0],
    ticketId: string,
    task: TicketTask,
    actor: string,
    ticketFallback?: Pick<Ticket, 'fullName' | 'department' | 'username' | 'email'>
  ) => {
    const workspaceId = currentWorkspaceId(context);
    const database = context.get('database');
    const inventoryRepo = new InventoryRepository(database, workspaceId);
    const ticketRepo = new TicketRepository(database, workspaceId);
    const params = (task.params || {}) as Record<string, unknown>;
    const employeeName = String(params.employeeName || ticketFallback?.fullName || '').trim();
    const department = String(params.department || ticketFallback?.department || '').trim();
    const targetEmail = String(params.email || ticketFallback?.email || '').trim().toLowerCase();
    const targetUsername = String(params.username || ticketFallback?.username || '').trim().toLowerCase();
    const users = await inventoryRepo.listUsers();
    const matchedUser = (params.userId ? users.find(u => u.id === String(params.userId)) : undefined)
      || (targetEmail ? users.find(u => (u.email || '').toLowerCase() === targetEmail) : undefined)
      || (targetUsername ? users.find(u => (u.username || '').toLowerCase() === targetUsername) : undefined);
    const assignedUserId = matchedUser?.id || (params.userId ? String(params.userId) : null);
    const today = new Date().toISOString().slice(0, 10);
    const updatedAssets: string[] = [];

    const assignOne = async (type: LifecycleAssetType, idOrCode: unknown) => {
      const token = String(idOrCode || '').trim();
      if (!token) return;
      let target: { id: string } | undefined;
      if (type === 'laptop') {
        target = (await inventoryRepo.listLaptops()).find(l => l.id === token || l.serialNumber === token);
        if (target) {
          await inventoryRepo.updateLaptop(target.id, { assignedUserId, employeeName, department, hoDate: today, returnDate: '', status: 'IN_USE' });
          updatedAssets.push(`laptop:${token}`);
        }
      } else if (type === 'pc') {
        target = (await inventoryRepo.listDesktopPCs()).find(p => p.id === token || p.pcNumber === token);
        if (target) {
          await inventoryRepo.updateDesktopPC(target.id, { assignedUserId, employeeName, department, hoDate: today, returnDate: '', status: 'IN_USE' });
          updatedAssets.push(`pc:${token}`);
        }
      } else if (type === 'monitor') {
        target = (await inventoryRepo.listMonitors()).find(m => m.id === token || m.monitorNumber === token);
        if (target) {
          await inventoryRepo.updateMonitor(target.id, { assignedUserId, employeeName, department, status: 'IN_USE' });
          updatedAssets.push(`monitor:${token}`);
        }
      } else {
        target = (await inventoryRepo.listDeskPhones()).find(d => d.id === token || d.deviceCode === token);
        if (target) {
          await inventoryRepo.updateDeskPhone(target.id, { assignedUserId, employeeName, department, status: 'IN_USE' });
          updatedAssets.push(`desk_phone:${token}`);
        }
      }
    };

    const computerType = params.computerType === 'laptop' ? 'laptop' : 'pc';
    await assignOne(computerType, params.computerAssetId);
    await assignOne('monitor', params.monitorAssetId);
    await assignOne('desk_phone', params.deskPhoneAssetId);

    const updatedTask = await ticketRepo.updateTask(task.id, {
      status: 'DONE',
      result: { updatedAssets, completedBy: actor, completedAt: new Date().toISOString() }
    });
    await writeAuditLog(context, {
      action: 'HANDOVER',
      tableName: 'it_tickets',
      recordId: ticketId,
      details: `Cập nhật thiết bị từ ticket (${updatedAssets.join(', ') || 'không có thiết bị'})`
    });
    return { success: true, task: updatedTask, updatedAssets };
  };

  app.post('/api/tickets/:id/run', requirePermission('manage_tickets'), async context => {
    const workspaceId = currentWorkspaceId(context);
    const database = context.get('database');
    const ticketRepo = new TicketRepository(database, workspaceId);
    const ticketId = context.req.param('id');
    const detail = await ticketRepo.getTicketById(ticketId, { includeAudit: false });
    if (!detail) return context.json({ error: 'Không tìm thấy ticket' }, 404);
    if (detail.status !== 'IN_PROGRESS') {
      return context.json({ error: 'Ticket phải được duyệt trước khi chạy automation' }, 409);
    }
    if (detail.tasks.some(task =>
      ['PENDING', 'SCHEDULED', 'FAILED'].includes(task.status) &&
      !isResignationAccountActionAllowed(detail.title, detail.lastWorkingDate, task.action) &&
      !canFinalizeResignationUserStatus(detail.tasks, task)
    )) {
      return context.json({ error: 'Ticket nghỉ việc thiếu ngày làm việc cuối cùng; chưa thể chạy tác vụ xóa tài khoản' }, 409);
    }
    const account = context.get('account');
    const actor = account?.fullName || account?.username || 'SysAdmin';
    const runnableTasks = detail.tasks.filter(
      task => task.taskType === 'AUTO' && ['PENDING', 'SCHEDULED', 'FAILED'].includes(task.status)
    );
    const inventoryRepo = new InventoryRepository(database, workspaceId);

    for (const task of runnableTasks) {
      const params = (task.params || {}) as Record<string, unknown>;
      try {
        if (task.action === 'update_user_status' && params.userId) {
          await inventoryRepo.updateUser(String(params.userId), { status: 'INACTIVE' });
          await ticketRepo.updateTask(task.id, {
            status: 'DONE',
            result: { completedBy: actor, completedAt: new Date().toISOString() }
          });
        } else if (task.action === 'update_device_info') {
          await runPortableDeviceUpdateTask(context, ticketId, task, actor, detail);
        } else if (task.action === 'update_user_info' && params.userId) {
          const email = params.email || detail.email;
          const username = params.username || detail.username;
          const department = params.department || detail.department;
          await inventoryRepo.updateUser(String(params.userId), {
            ...(email ? { email: String(email) } : {}),
            ...(username ? { username: String(username) } : {}),
            ...(department ? { department: String(department) } : {})
          });
          await ticketRepo.updateTask(task.id, {
            status: 'DONE',
            result: { completedBy: actor, completedAt: new Date().toISOString() }
          });
        } else if (['create_email', 'create_domain_user', 'delete_email', 'delete_domain_user', 'sync_mailing_membership'].includes(task.action || '')) {
          await ticketRepo.updateTask(task.id, {
            status: 'PENDING',
            result: {
              blocked: true,
              message: 'Chưa cấu hình n8n webhook cho tác vụ tự động bên ngoài trên bản Cloudflare D1.'
            }
          });
        }
      } catch (error) {
        await ticketRepo.updateTask(task.id, {
          status: 'FAILED',
          result: { error: error instanceof Error ? error.message : 'Lỗi thực thi task' }
        });
      }
    }

    return context.json({ success: true, started: true, taskCount: runnableTasks.length }, 202);
  });

  app.post('/api/tickets/:id/tasks/:taskId/run-device-update', requirePermission('manage_tickets'), async context => {
    const workspaceId = currentWorkspaceId(context);
    const ticketRepo = new TicketRepository(context.get('database'), workspaceId);
    const ticketId = context.req.param('id');
    const taskId = context.req.param('taskId');
    const detail = await ticketRepo.getTicketById(ticketId, { includeAudit: false });
    if (!detail) return context.json({ error: 'Không tìm thấy ticket' }, 404);
    if (detail.status !== 'IN_PROGRESS') {
      return context.json({ error: 'Ticket phải được duyệt trước khi cập nhật thiết bị' }, 409);
    }
    const task = detail.tasks.find(item => item.id === taskId);
    if (!task || task.action !== 'update_device_info') {
      return context.json({ error: 'Task không phải cập nhật thông tin thiết bị' }, 400);
    }
    const account = context.get('account');
    const actor = account?.fullName || account?.username || 'SysAdmin';
    const result = await runPortableDeviceUpdateTask(context, ticketId, task, actor, detail);
    return context.json(result);
  });

  app.post('/api/tickets/:id/complete', requirePermission('manage_tickets'), async context => {
    const repository = new TicketRepository(context.get('database'), currentWorkspaceId(context));
    const ticketId = context.req.param('id');
    const current = await repository.getTicket(ticketId);
    if (!current) return context.json({ error: 'Không tìm thấy ticket' }, 404);
    try {
      const ticket = await repository.setStatus(
        ticketId,
        'COMPLETED',
        current.assignedTo || 'Chưa phân công'
      );
      if (!ticket) return context.json({ error: 'Không tìm thấy ticket' }, 404);
      return context.json(ticket);
    } catch (error) {
      if (error instanceof TicketCompletionError) {
        return context.json({ error: error.message }, 400);
      }
      throw error;
    }
  });

  app.post('/api/tickets/:id/archive', requirePermission('manage_tickets'), async context => {
    const body = await readJsonObject(context);
    if (
      body
      && (!isOptionalText(body.reason) || !isOptionalText(body.performedBy))
    ) {
      return context.json({ error: 'Thông tin lưu trữ ticket không hợp lệ' }, 400);
    }
    const archived = await new TicketRepository(context.get('database'), currentWorkspaceId(context)).archiveTicket(
      context.req.param('id'),
      typeof body?.reason === 'string' ? body.reason : undefined,
      typeof body?.performedBy === 'string' && body.performedBy.trim()
        ? body.performedBy
        : 'SysAdmin'
    );
    if (!archived) return context.json({ error: 'Không tìm thấy ticket' }, 404);
    return context.json({ success: true, message: 'Đã chuyển ticket vào kho lưu trữ' });
  });

  app.post('/api/tickets/:id/tasks', requirePermission('manage_tickets'), async context => {
    const body = await readJsonObject(context);
    if (!isTicketTaskInput(body)) return context.json({ error: 'Thông tin task không hợp lệ' }, 400);
    const task = await new TicketRepository(context.get('database'), currentWorkspaceId(context))
      .addTask(context.req.param('id'), body);
    if (!task) return context.json({ error: 'Không tìm thấy ticket' }, 404);
    return context.json(task, 201);
  });

  app.put('/api/tickets/:id/tasks/:taskId', requirePermission('manage_tickets'), async context => {
    const body = await readJsonObject(context);
    if (!isTicketTaskInput(body) || Object.keys(body).length === 0) {
      return context.json({ error: 'Thông tin task không hợp lệ' }, 400);
    }
    const repository = new TicketRepository(context.get('database'), currentWorkspaceId(context));
    const ticketId = context.req.param('id');
    const taskId = context.req.param('taskId');
    const previousTask = await repository.getTaskById(taskId);
    if (!previousTask) return context.json({ error: 'Không tìm thấy task' }, 404);
    if (previousTask.ticketId !== ticketId) {
      return context.json({ error: 'Không tìm thấy task trong ticket này' }, 404);
    }
    if (
      (body.taskType !== undefined && body.taskType !== previousTask.taskType)
      || (body.action !== undefined && body.action !== previousTask.action)
    ) {
      return context.json({ error: 'Không thể đổi loại hoặc action của task đã tạo.' }, 400);
    }
    if (
      previousTask.taskType === 'AUTO'
      && body.status !== undefined
      && body.status !== previousTask.status
    ) {
      return context.json({
        error: 'Không thể đổi trạng thái task tự động thủ công; task phải được xử lý qua scheduler.'
      }, 400);
    }
    if (body.status === 'DONE' && previousTask.taskType !== 'AUTO') {
      const ticket = await repository.getTicket(ticketId);
      if (!ticket) return context.json({ error: 'Không tìm thấy ticket' }, 404);
      if (ticket.status !== 'IN_PROGRESS') {
        return context.json({
          error: 'Chỉ được xác nhận hoàn thành công việc sau khi ticket đã được duyệt và bắt đầu xử lý'
        }, 400);
      }
    }
    const updated = await repository.updateTask(taskId, body);
    if (!updated) return context.json({ error: 'Không tìm thấy task' }, 404);
    return context.json(updated);
  });

  app.delete('/api/tickets/:id/tasks/:taskId', requirePermission('manage_tickets'), async context => {
    const repository = new TicketRepository(context.get('database'), currentWorkspaceId(context));
    const ticketId = context.req.param('id');
    const taskId = context.req.param('taskId');
    const task = await repository.getTaskById(taskId);
    if (!task || task.ticketId !== ticketId) {
      return context.json({ error: 'Không tìm thấy task trong ticket này' }, 404);
    }
    const deleted = await repository.deleteTask(taskId);
    if (!deleted) return context.json({ error: 'Không tìm thấy task' }, 404);
    return context.json({ success: true });
  });

  app.post('/api/import', async context => {
    const limited = enforceRateLimit(context, `import:${currentWorkspaceId(context)}`, importRateLimit);
    if (limited) return limited;
    const body = await readJsonObject(context);
    const rawTable = typeof body?.table === 'string' ? body.table.trim() : '';
    const data = body?.data;
    const tableMap: Record<string, 'users' | 'laptops' | 'desktop_pcs' | 'monitors' | 'desk_phones' | 'network_devices' | 'software_licenses' | 'third_party_vendors'> = {
      users: 'users',
      laptops: 'laptops',
      pcs: 'desktop_pcs',
      desktop_pcs: 'desktop_pcs',
      monitors: 'monitors',
      desk_phones: 'desk_phones',
      network_devices: 'network_devices',
      software_licenses: 'software_licenses',
      third_party_vendors: 'third_party_vendors'
    };
    const mapped = tableMap[rawTable];
    if (!mapped || !Array.isArray(data)) {
      return context.json({ error: 'Dữ liệu nhập không hợp lệ' }, 400);
    }

    const requiredPerm: PortablePermission = mapped === 'users'
      ? 'edit_users'
      : (mapped === 'software_licenses' || mapped === 'third_party_vendors')
        ? 'edit_services'
        : 'edit_assets';
    if (!hasPortablePermission(context.get('account').role, requiredPerm)) {
      return context.json({ error: 'Bạn không có quyền import dữ liệu cho bảng này' }, 403);
    }

    const workspaceId = currentWorkspaceId(context);
    const unlimited = await isWorkspaceUnlimitedSaasLimits(context.env || {}, workspaceId);
    const limits = resolveWorkspaceQuotas(context.env || {}, { unlimited });
    if (data.length === 0) {
      return context.json({ success: true, count: 0, errors: [] });
    }
    if (limits.maxImportRows > 0 && data.length > limits.maxImportRows) {
      return context.json({
        error: `Mỗi lần import tối đa ${limits.maxImportRows} dòng trên Free Plan (file hiện có ${data.length} dòng). Vui lòng chia nhỏ file Excel.`,
        errorCode: 'IMPORT_ROW_LIMIT_EXCEEDED',
        limit: limits.maxImportRows
      }, 400);
    }

    const database = context.get('database');
    const organization = new OrganizationRepository(database, workspaceId);
    const inventory = new InventoryRepository(database, workspaceId);

    const quotaResource: WorkspaceQuotaResource | null = mapped === 'users'
      ? 'users'
      : mapped === 'software_licenses'
        ? 'licenses'
        : mapped === 'third_party_vendors'
          ? null
          : 'assets';
    const rawQuotaLimit = quotaResource === 'users'
      ? limits.maxUsers
      : quotaResource === 'licenses'
        ? limits.maxLicenses
        : quotaResource === 'assets'
          ? limits.maxAssets
          : 0;
    const quotaLimit = rawQuotaLimit > 0 ? rawQuotaLimit : Number.POSITIVE_INFINITY;

    const [companies, sites, departments, existingUsers, initialQuotaCount] = await Promise.all([
      organization.getCompanies(),
      organization.getSites(),
      organization.getDepartments(),
      ['laptops', 'desktop_pcs', 'monitors', 'desk_phones'].includes(mapped)
        ? inventory.listUsers({})
        : Promise.resolve([]),
      quotaResource
        ? countWorkspaceResource(database, workspaceId, quotaResource)
        : Promise.resolve(0)
    ]);

    const findCompany = (raw: unknown) => {
      const value = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
      if (!value) return undefined;
      return companies.find(c =>
        c.id.toLowerCase() === value
        || c.code.trim().toLowerCase() === value
        || c.name.trim().toLowerCase() === value
        || (c.shortName && c.shortName.trim().toLowerCase() === value)
      );
    };
    const findSite = (raw: unknown, companyId?: string) => {
      const value = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
      if (!value) return undefined;
      return sites.find(s =>
        (!companyId || s.companyId === companyId)
        && (s.id.toLowerCase() === value || s.code.trim().toLowerCase() === value || s.name.trim().toLowerCase() === value)
      );
    };
    const findDepartment = (raw: unknown, companyId?: string) => {
      const value = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
      if (!value) return undefined;
      return departments.find(d =>
        (!companyId || d.companyId === companyId)
        && (d.id.toLowerCase() === value || d.code.trim().toLowerCase() === value || d.name.trim().toLowerCase() === value)
      );
    };
    const userByEmployeeId = new Map(
      existingUsers.map(u => [u.employeeId.trim().toLowerCase(), u])
    );

    const requiredFields: Record<typeof mapped, string[]> = {
      users: ['employeeId'],
      laptops: ['serialNumber'],
      desktop_pcs: ['pcNumber'],
      monitors: ['monitorNumber'],
      desk_phones: ['deviceCode'],
      network_devices: ['deviceCode'],
      software_licenses: ['softwareName'],
      third_party_vendors: ['vendorCode']
    };
    const fieldLabels: Record<string, string> = {
      employeeId: 'Employee ID',
      serialNumber: 'Serial Number',
      pcNumber: 'Mã PC',
      monitorNumber: 'Mã màn hình',
      deviceCode: 'Mã thiết bị',
      softwareName: 'Tên phần mềm',
      vendorCode: 'Mã đối tác'
    };

    const errors: { row: number; message: string }[] = [];
    let imported = 0;

    for (const [index, rawItem] of data.entries()) {
      const rowNumber = isRecord(rawItem) && typeof rawItem.__excelRow === 'number'
        ? rawItem.__excelRow
        : index + 2;
      try {
        if (!isRecord(rawItem)) throw new Error('Dòng dữ liệu không hợp lệ');
        if (quotaResource && initialQuotaCount + imported >= quotaLimit) {
          throw new Error(`Workspace đã đạt hạn mức Free Plan tối đa ${quotaLimit} bản ghi.`);
        }
        const item: Record<string, unknown> = { ...rawItem };
        delete item.__excelRow;

        // Excel parses numeric-looking cells (phone numbers, employee IDs, serial numbers, extensions) as JS numbers.
        // Coerce finite numbers to strings so text-typed columns (which preserve leading zeros / '+') accept them cleanly.
        for (const textField of [
          'phone', 'phoneNumber', 'employeeId', 'username', 'fullName', 'email',
          'jobTitle', 'department', 'nationality', 'notes', 'serialNumber',
          'pcNumber', 'monitorNumber', 'deviceCode', 'vendorCode', 'model',
          'brandName', 'macAddress', 'contractNo', 'ram', 'storage', 'cpu',
          'mainboard', 'size', 'resolution', 'currentOs', 'officeVer',
          'employeeName', 'sharedName', 'assignedEmployeeId', 'assignedUsername'
        ]) {
          if (typeof item[textField] === 'number' && Number.isFinite(item[textField])) {
            item[textField] = String(item[textField]);
          }
        }

        const missing = requiredFields[mapped].find(field => !String(item[field] ?? '').trim());
        if (missing) {
          throw new Error(`Thiếu ${fieldLabels[missing] || missing}`);
        }

        if (item.companyId !== undefined && String(item.companyId ?? '').trim() !== '') {
          const company = findCompany(item.companyId);
          if (!company) throw new Error(`Không tìm thấy công ty "${String(item.companyId).trim()}"`);
          item.companyId = company.id;
        }
        const resolvedCompanyId = typeof item.companyId === 'string' && item.companyId ? item.companyId : undefined;

        if (item.siteId !== undefined && String(item.siteId ?? '').trim() !== '') {
          const site = findSite(item.siteId, resolvedCompanyId);
          if (!site) throw new Error(`Không tìm thấy chi nhánh "${String(item.siteId).trim()}"`);
          item.siteId = site.id;
          if (!item.companyId) item.companyId = site.companyId;
        }

        const deptLookup = item.departmentId ?? item.department;
        if (deptLookup !== undefined && String(deptLookup ?? '').trim() !== '') {
          const dept = findDepartment(deptLookup, typeof item.companyId === 'string' ? item.companyId : undefined);
          if (dept) {
            item.departmentId = dept.id;
            item.department = dept.name;
            if (!item.companyId) item.companyId = dept.companyId;
            if (!item.siteId) item.siteId = dept.siteId;
          } else if (mapped === 'users') {
            throw new Error(`Không tìm thấy phòng ban "${String(deptLookup).trim()}"`);
          }
        }

        if (['laptops', 'desktop_pcs', 'monitors', 'desk_phones'].includes(mapped)) {
          const empId = String(item.assignedEmployeeId ?? '').trim();
          if (item.status === 'IN_USE' && !empId && !String(item.assignedUserId ?? '').trim()) {
            throw new Error('Trạng thái Đang cấp phát bắt buộc có Employee ID');
          }
          if (empId && !item.assignedUserId) {
            const matchedUser = userByEmployeeId.get(empId.toLowerCase());
            if (!matchedUser) throw new Error(`Không tìm thấy nhân viên có mã "${empId}"`);
            if (matchedUser.status === 'INACTIVE') {
              throw new Error(`Không thể cấp phát cho nhân viên đã nghỉ việc (${empId})`);
            }
            item.assignedUserId = matchedUser.id;
            if (!item.companyId && matchedUser.companyId) item.companyId = matchedUser.companyId;
            if (!item.siteId && matchedUser.siteId) item.siteId = matchedUser.siteId;
          }
        }

        if (mapped === 'users') {
          const payload = await normalizeInventoryPayload(context, item, 'users', true);
          await inventory.createUser(payload as EmployeeInput);
        } else if (mapped === 'laptops') {
          const payload = await normalizeInventoryPayload(context, item, 'laptops');
          await inventory.createLaptop(payload as LaptopInput);
        } else if (mapped === 'desktop_pcs') {
          const payload = await normalizeInventoryPayload(context, item, 'desktop_pcs');
          await inventory.createDesktopPC(payload as DesktopPCInput);
        } else if (mapped === 'monitors') {
          const payload = await normalizeInventoryPayload(context, item, 'monitors');
          await inventory.createMonitor(payload as MonitorInput);
        } else if (mapped === 'desk_phones') {
          const payload = await normalizeInventoryPayload(context, item, 'desk_phones');
          await inventory.createDeskPhone(payload as DeskPhoneInput);
        } else if (mapped === 'network_devices') {
          await inventory.createNetworkDevice(item);
        } else if (mapped === 'software_licenses') {
          await inventory.createSoftwareLicense(item);
        } else if (mapped === 'third_party_vendors') {
          await inventory.createVendor(item);
        }
        imported += 1;
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Lỗi import dữ liệu';
        errors.push({ row: rowNumber, message });
      }
    }

    await writeAuditLog(context, {
      action: 'IMPORT',
      tableName: mapped,
      details: `Import ${imported} dòng dữ liệu vào ${mapped}${errors.length ? ` (${errors.length} lỗi)` : ''}`
    });

    return context.json({
      success: errors.length === 0,
      count: imported,
      errors,
      ...(errors.length > 0 ? { error: `Import hoàn tất ${imported} dòng, có ${errors.length} dòng lỗi.` } : {})
    });
  });

  const backupError = (context: Parameters<MiddlewareHandler<AppEnvironment>>[0], error: unknown) => {
    if (error instanceof WorkspaceBackupError) {
      return context.json({ error: error.message }, error.statusCode as 400 | 403 | 404);
    }
    throw error;
  };

  app.get('/api/backups/audit', requirePermission('manage_settings'), async context => {
    const repo = new WorkspaceBackupRepository(
      context.get('database'),
      currentWorkspaceId(context),
      context.env || {}
    );
    return context.json(await repo.listAudit());
  });

  app.get('/api/backups/files', requirePermission('manage_settings'), async context => {
    const repo = new WorkspaceBackupRepository(
      context.get('database'),
      currentWorkspaceId(context),
      context.env || {}
    );
    return context.json(await repo.listFiles());
  });

  app.post('/api/backups/now', requirePermission('manage_settings'), async context => {
    const limited = enforceRateLimit(context, `backup:${currentWorkspaceId(context)}`, backupRateLimit);
    if (limited) return limited;
    try {
      const account = context.get('account');
      const actor = account.email || account.username || 'super_admin';
      const repo = new WorkspaceBackupRepository(
        context.get('database'),
        currentWorkspaceId(context),
        context.env || {}
      );
      const result = await repo.createBackup(actor);
      return context.json(result, 201);
    } catch (error) {
      return backupError(context, error);
    }
  });

  app.get('/api/backups/files/:name', requirePermission('manage_settings'), async context => {
    const repo = new WorkspaceBackupRepository(
      context.get('database'),
      currentWorkspaceId(context),
      context.env || {}
    );
    const file = await repo.getBackupPayload(context.req.param('name'));
    if (!file) return context.json({ error: 'Không tìm thấy file backup' }, 404);
    return new Response(file.payloadJson, {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': `attachment; filename="${file.name.replace(/[^a-zA-Z0-9._-]/g, '_')}"`
      }
    });
  });

  app.post('/api/backups/restore/:name', requirePermission('manage_settings'), async context => {
    const limited = enforceRateLimit(context, `backup:${currentWorkspaceId(context)}`, backupRateLimit);
    if (limited) return limited;
    try {
      const account = context.get('account');
      const actor = account.email || account.username || 'super_admin';
      const repo = new WorkspaceBackupRepository(
        context.get('database'),
        currentWorkspaceId(context),
        context.env || {}
      );
      const result = await repo.restoreBackupByName(context.req.param('name'), actor);
      return context.json({ success: true, ...result });
    } catch (error) {
      return backupError(context, error);
    }
  });

  app.post('/api/backups/restore-upload', requirePermission('manage_settings'), async context => {
    const limited = enforceRateLimit(context, `backup:${currentWorkspaceId(context)}`, backupRateLimit);
    if (limited) return limited;
    try {
      const account = context.get('account');
      const actor = account.email || account.username || 'super_admin';
      const filename = context.req.query('filename') || 'uploaded-backup.json';
      const rawJson = await context.req.text();
      const repo = new WorkspaceBackupRepository(
        context.get('database'),
        currentWorkspaceId(context),
        context.env || {}
      );
      const result = await repo.restoreFromJson(rawJson, filename, actor);
      return context.json({ success: true, ...result });
    } catch (error) {
      return backupError(context, error);
    }
  });

  // ============================================================================
  // MODULE 1: MAILING LISTS & EXTERNAL EMAILS (Portable D1 / SQLite)
  // ============================================================================
  const mailingError = (
    context: Parameters<MiddlewareHandler<AppEnvironment>>[0],
    error: unknown
  ) => {
    if (error instanceof MailingValidationError) {
      return context.json({ error: error.message }, error.statusCode as 400 | 404 | 409);
    }
    throw error;
  };

  app.get('/api/mailing-lists/search', requirePermission('view_mailing'), async context => {
    const rawType = context.req.query('type');
    const type = rawType === 'EMPLOYEE' || rawType === 'EXTERNAL' ? rawType : undefined;
    const repo = new MailingRepository(context.get('database'), currentWorkspaceId(context));
    return context.json(await repo.searchMailingEmail(context.req.query('email') || '', type));
  });

  app.get('/api/mailing-lists', requirePermission('view_mailing'), async context => {
    const repo = new MailingRepository(context.get('database'), currentWorkspaceId(context));
    return context.json(await repo.listMailingLists());
  });

  app.post('/api/mailing-lists', requirePermission('manage_mailing'), async context => {
    const body = await readJsonObject(context);
    if (!body) return context.json({ error: 'Dữ liệu mailing list không hợp lệ' }, 400);
    try {
      const repo = new MailingRepository(context.get('database'), currentWorkspaceId(context));
      const created = await repo.createMailingList(body);
      await writeAuditLog(context, {
        action: 'CREATE',
        tableName: 'mailing_lists',
        recordId: created.id,
        details: `Tạo mailing list ${created.emailAddress}`
      });
      return context.json(created, 201);
    } catch (error) {
      return mailingError(context, error);
    }
  });

  app.put('/api/mailing-lists/:id', requirePermission('manage_mailing'), async context => {
    const body = await readJsonObject(context);
    if (!body) return context.json({ error: 'Dữ liệu cập nhật mailing list không hợp lệ' }, 400);
    try {
      const repo = new MailingRepository(context.get('database'), currentWorkspaceId(context));
      const updated = await repo.updateMailingList(context.req.param('id'), body);
      if (!updated) return context.json({ error: 'Không tìm thấy mailing list' }, 404);
      return context.json(updated);
    } catch (error) {
      return mailingError(context, error);
    }
  });

  app.post('/api/mailing-lists/:id/delete-ticket', requirePermission('manage_mailing'), async context => {
    const repo = new MailingRepository(context.get('database'), currentWorkspaceId(context));
    const list = await repo.getMailingListById(context.req.param('id'));
    if (!list) return context.json({ error: 'Không tìm thấy mailing list' }, 404);
    const domain = String(list.emailDomain || list.emailAddress.split('@')[1] || '').trim().toLowerCase();
    const account = context.get('account');
    const createdBy = account.fullName || account.username || 'SysAdmin';
    const scheduledAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    const ticketRepo = new TicketRepository(context.get('database'), currentWorkspaceId(context));
    const ticket = await ticketRepo.createTicket({
      title: `Yêu cầu xóa mailing list: ${list.name}`,
      description: `Yêu cầu xóa mailing list ${list.name} (${list.emailAddress}) thuộc công ty ${list.companyName || domain}.`,
      category: 'SYSTEM',
      priority: 'HIGH',
      createdBy,
      scheduledAt,
      tasks: [{
        title: `Xóa mailing list ${list.name}`,
        taskType: 'AUTO',
        action: 'delete_mailing_list',
        scheduledAt,
        params: {
          mailingListId: list.id,
          mailingName: list.name,
          emailAddress: list.emailAddress,
          domain
        }
      }]
    });
    return context.json(ticket, 201);
  });

  app.delete('/api/mailing-lists/:id', requirePermission('manage_mailing'), async context => {
    const repo = new MailingRepository(context.get('database'), currentWorkspaceId(context));
    const deleted = await repo.deleteMailingList(context.req.param('id'));
    if (!deleted) return context.json({ error: 'Không tìm thấy mailing list' }, 404);
    return context.json({ success: true });
  });

  app.get('/api/mailing-lists/:id/members', requirePermission('view_mailing'), async context => {
    const repo = new MailingRepository(context.get('database'), currentWorkspaceId(context));
    return context.json(await repo.getMembers(context.req.param('id')));
  });

  app.post('/api/mailing-lists/:id/members', requirePermission('manage_mailing'), async context => {
    const body = await readJsonObject(context);
    if (!body) return context.json({ error: 'Dữ liệu thành viên không hợp lệ' }, 400);
    const emails = [...new Set(
      String(body.email || '')
        .trim()
        .toLowerCase()
        .split(/[\s,;]+/)
        .filter(Boolean)
    )];
    if (!emails.length) return context.json({ error: 'Nhập ít nhất một địa chỉ email' }, 400);
    if (body.userId && emails.length !== 1) {
      return context.json({ error: 'Chỉ được chọn một nhân viên cho mỗi userId' }, 400);
    }
    try {
      const repo = new MailingRepository(context.get('database'), currentWorkspaceId(context));
      for (const email of emails) {
        await repo.addMember(context.req.param('id'), {
          email,
          userId: typeof body.userId === 'string' ? body.userId : undefined,
          displayName: typeof body.displayName === 'string' ? body.displayName : undefined,
          notes: typeof body.notes === 'string' ? body.notes : undefined
        });
      }
      return context.json(await repo.getMembers(context.req.param('id')), 201);
    } catch (error) {
      return mailingError(context, error);
    }
  });

  app.delete('/api/mailing-lists/:id/members/:memberId', requirePermission('manage_mailing'), async context => {
    const repo = new MailingRepository(context.get('database'), currentWorkspaceId(context));
    const listId = context.req.param('id');
    const memberId = context.req.param('memberId');
    const existing = (await repo.getMembers(listId)).find(item => item.id === memberId);
    const deleted = await repo.removeMember(listId, memberId);
    if (!deleted) return context.json({ error: 'Không tìm thấy thành viên trong mailing list' }, 404);
    await writeAuditLog(context, {
      action: 'DELETE',
      tableName: 'mailing_list_members',
      recordId: existing?.email || memberId,
      details: `Xóa ${existing?.email || existing?.displayName || memberId} khỏi mailing list`
    });
    return context.json({ success: true });
  });

  app.delete('/api/mailing-lists/:id/members/by-email/:email', requirePermission('manage_mailing'), async context => {
    const repo = new MailingRepository(context.get('database'), currentWorkspaceId(context));
    const removed = await repo.removeMemberByEmail(
      context.req.param('id'),
      decodeURIComponent(context.req.param('email'))
    );
    if (!removed) return context.json({ error: 'Không tìm thấy email trong mailing list' }, 404);
    return context.json({ success: true, removed });
  });

  app.post('/api/mailing-lists/sync/preview', requirePermission('manage_mailing'), async context => {
    return context.json(
      { error: 'Đồng bộ Mailman/n8n webhook chưa được cấu hình cho workspace này. Bạn có thể tạo và quản lý Mailing List trực tiếp trên hệ thống.' },
      400
    );
  });

  app.post('/api/mailing-lists/sync/cleanup-missing', requirePermission('manage_mailing'), async context => {
    const body = await readJsonObject(context);
    const id = typeof body?.id === 'string' ? body.id.trim() : '';
    if (!id) return context.json({ error: 'Thiếu mailing list cần dọn khỏi database' }, 400);
    const repo = new MailingRepository(context.get('database'), currentWorkspaceId(context));
    const list = await repo.getMailingListById(id);
    if (!list) return context.json({ error: 'Không tìm thấy mailing list trong database' }, 404);
    await repo.deleteMailingList(id);
    return context.json({ id: list.id, name: list.name, emailAddress: list.emailAddress });
  });

  app.post('/api/mailing-lists/sync/import', requirePermission('manage_mailing'), async context => {
    const body = await readJsonObject(context);
    if (!body) return context.json({ error: 'Dữ liệu mailing list không hợp lệ' }, 400);
    try {
      const repo = new MailingRepository(context.get('database'), currentWorkspaceId(context));
      return context.json(await repo.createMailingList(body), 201);
    } catch (error) {
      return mailingError(context, error);
    }
  });

  app.post('/api/mailing-lists/:id/sync-members/preview', requirePermission('manage_mailing'), async context => {
    return context.json(
      { error: 'Đồng bộ thành viên qua Mailman/n8n webhook chưa được cấu hình cho workspace này.' },
      400
    );
  });

  app.post('/api/mailing-lists/:id/sync-members/confirm', requirePermission('manage_mailing'), async context => {
    const body = await readJsonObject(context);
    if (!Array.isArray(body?.emails) || body.emails.some((e: unknown) => typeof e !== 'string')) {
      return context.json({ error: 'Danh sách email đồng bộ không hợp lệ' }, 400);
    }
    try {
      const repo = new MailingRepository(context.get('database'), currentWorkspaceId(context));
      return context.json(await repo.syncMembersFromList(
        context.req.param('id'),
        body.emails as string[],
        body.removeMissing === true
      ));
    } catch (error) {
      return mailingError(context, error);
    }
  });

  app.get('/api/mailing-external-emails', requirePermission('view_mailing'), async context => {
    const repo = new MailingRepository(context.get('database'), currentWorkspaceId(context));
    return context.json(await repo.listExternalEmails(context.req.query('search') || ''));
  });

  app.post('/api/mailing-external-emails', requirePermission('manage_mailing'), async context => {
    const body = await readJsonObject(context);
    if (!body) return context.json({ error: 'Dữ liệu email ngoài công ty không hợp lệ' }, 400);
    try {
      const repo = new MailingRepository(context.get('database'), currentWorkspaceId(context));
      const created = await repo.saveExternalEmail(body);
      if (!created) return context.json({ error: 'Không thể tạo email ngoài công ty' }, 400);
      return context.json(created, 201);
    } catch (error) {
      return mailingError(context, error);
    }
  });

  app.put('/api/mailing-external-emails/:id', requirePermission('manage_mailing'), async context => {
    const body = await readJsonObject(context);
    if (!body) return context.json({ error: 'Dữ liệu cập nhật không hợp lệ' }, 400);
    try {
      const repo = new MailingRepository(context.get('database'), currentWorkspaceId(context));
      const updated = await repo.saveExternalEmail({ ...body, id: context.req.param('id') });
      if (!updated) return context.json({ error: 'Không tìm thấy email ngoài công ty' }, 404);
      return context.json(updated);
    } catch (error) {
      return mailingError(context, error);
    }
  });

  app.delete('/api/mailing-external-emails/:id', requirePermission('manage_mailing'), async context => {
    const repo = new MailingRepository(context.get('database'), currentWorkspaceId(context));
    const deleted = await repo.deleteExternalEmail(context.req.param('id'));
    if (!deleted) return context.json({ error: 'Không tìm thấy email ngoài công ty' }, 404);
    return context.json({ success: true });
  });

  // ============================================================================
  // MODULE 2: SEAT MAPS (Portable D1 / SQLite)
  // ============================================================================
  const seatMapError = (
    context: Parameters<MiddlewareHandler<AppEnvironment>>[0],
    error: unknown
  ) => {
    if (error instanceof SeatMapError) {
      return context.json({ error: error.message }, error.statusCode as 400 | 404 | 409);
    }
    throw error;
  };

  app.get('/api/seat-maps', requirePermission('view_assets'), async context => {
    const repo = new SeatMapRepository(context.get('database'), currentWorkspaceId(context));
    return context.json(await repo.list());
  });

  app.post('/api/seat-maps', requirePermission('edit_assets'), async context => {
    const body = await readJsonObject(context);
    if (
      !body
      || typeof body.companyId !== 'string'
      || typeof body.floor !== 'string'
      || typeof body.rows !== 'number'
      || typeof body.columns !== 'number'
    ) {
      return context.json({ error: 'Thông tin sơ đồ chỗ ngồi không hợp lệ' }, 400);
    }
    try {
      const repo = new SeatMapRepository(context.get('database'), currentWorkspaceId(context));
      const created = await repo.create({
        companyId: body.companyId,
        floor: body.floor,
        rows: body.rows,
        columns: body.columns
      });
      return context.json(created, 201);
    } catch (error) {
      return seatMapError(context, error);
    }
  });

  app.put('/api/seat-maps', requirePermission('edit_assets'), async context => {
    const body = await readJsonObject(context);
    if (
      !body
      || typeof body.id !== 'string'
      || typeof body.companyId !== 'string'
      || typeof body.floor !== 'string'
      || typeof body.rows !== 'number'
      || typeof body.columns !== 'number'
      || !Array.isArray(body.seatCells)
      || !isRecord(body.assignments)
    ) {
      return context.json({ error: 'Dữ liệu lưu sơ đồ chỗ ngồi không hợp lệ' }, 400);
    }
    try {
      const repo = new SeatMapRepository(context.get('database'), currentWorkspaceId(context));
      const saved = await repo.save({
        id: body.id,
        companyId: body.companyId,
        floor: body.floor,
        rows: body.rows,
        columns: body.columns,
        seatCells: body.seatCells as string[],
        seatSpans: isRecord(body.seatSpans) ? body.seatSpans as Record<string, 'horizontal' | 'vertical'> : {},
        mapLabels: Array.isArray(body.mapLabels) ? body.mapLabels : [],
        assignments: body.assignments as Record<string, string>,
        pcAssignments: isRecord(body.pcAssignments) ? body.pcAssignments as Record<string, string> : {}
      });
      return context.json(saved);
    } catch (error) {
      return seatMapError(context, error);
    }
  });

  app.delete('/api/seat-maps/:id', requirePermission('edit_assets'), async context => {
    const repo = new SeatMapRepository(context.get('database'), currentWorkspaceId(context));
    const deleted = await repo.delete(context.req.param('id'));
    if (!deleted) return context.json({ error: 'Không tìm thấy sơ đồ chỗ ngồi' }, 404);
    return context.json({ success: true });
  });

  // ============================================================================
  // MODULE 3: AUDIT LOGS, NOTIFICATIONS & ALERT EVENTS
  // ============================================================================
  app.get('/api/audit-logs', requirePermission('manage_settings'), async context => {
    const repo = new AuditAndChatRepository(context.get('database'), currentWorkspaceId(context));
    return context.json(await repo.listAuditLogs({
      page: Number(context.req.query('page') || 1),
      limit: Number(context.req.query('limit') || 25),
      search: context.req.query('search') || '',
      action: context.req.query('action') || 'ALL',
      table: context.req.query('table') || 'ALL'
    }));
  });

  app.get('/api/notifications', requirePermission('manage_settings'), async context => {
    const repo = new AuditAndChatRepository(context.get('database'), currentWorkspaceId(context));
    return context.json(await repo.listNotifications(Number(context.req.query('limit') || 100)));
  });

  app.get('/api/alert-events', requirePermission('manage_settings'), async context => {
    const repo = new AuditAndChatRepository(context.get('database'), currentWorkspaceId(context));
    return context.json(await repo.listAlertEvents(Number(context.req.query('limit') || 100)));
  });

  // ============================================================================
  // MODULE 4: AI CHAT SESSIONS, MCP PROTOCOL & AI COPILOT
  // ============================================================================
  app.get('/api/chat-sessions', requirePermission('view_assets'), async context => {
    const repo = new AuditAndChatRepository(context.get('database'), currentWorkspaceId(context));
    return context.json(await repo.listChatSessions());
  });

  app.post('/api/chat-sessions', requirePermission('view_assets'), async context => {
    const body = await readJsonObject(context);
    const account = context.get('account');
    const repo = new AuditAndChatRepository(context.get('database'), currentWorkspaceId(context));
    const created = await repo.createChatSession({
      title: typeof body?.title === 'string' ? body.title : undefined,
      createdBy: typeof body?.createdBy === 'string' ? body.createdBy : (account.fullName || account.username)
    });
    return context.json(created, 201);
  });

  app.get('/api/chat-sessions/:id/messages', requirePermission('view_assets'), async context => {
    const repo = new AuditAndChatRepository(context.get('database'), currentWorkspaceId(context));
    return context.json(await repo.getChatMessages(context.req.param('id')));
  });

  app.post('/api/chat-sessions/:id/messages', requirePermission('view_assets'), async context => {
    const body = await readJsonObject(context);
    if (!body || typeof body.content !== 'string') {
      return context.json({ error: 'Nội dung tin nhắn không hợp lệ' }, 400);
    }
    try {
      const repo = new AuditAndChatRepository(context.get('database'), currentWorkspaceId(context));
      const created = await repo.addChatMessage(context.req.param('id'), {
        role: typeof body.role === 'string' ? body.role : 'user',
        content: body.content,
        toolCalls: body.toolCalls
      });
      return context.json(created, 201);
    } catch (error) {
      return context.json({ error: error instanceof Error ? error.message : 'Không thể lưu tin nhắn' }, 404);
    }
  });

  app.put('/api/chat-sessions/:id', requirePermission('view_assets'), async context => {
    const body = await readJsonObject(context);
    const repo = new AuditAndChatRepository(context.get('database'), currentWorkspaceId(context));
    await repo.updateChatSessionTitle(context.req.param('id'), typeof body?.title === 'string' ? body.title : '');
    return context.json({ success: true });
  });

  app.delete('/api/chat-sessions/:id', requirePermission('view_assets'), async context => {
    const repo = new AuditAndChatRepository(context.get('database'), currentWorkspaceId(context));
    const deleted = await repo.deleteChatSession(context.req.param('id'));
    if (!deleted) return context.json({ error: 'Không tìm thấy cuộc trò chuyện' }, 404);
    return context.json({ success: true, message: 'Đã xóa cuộc trò chuyện' });
  });

  app.get('/api/mcp/tools', requirePermission('view_assets'), context => {
    return context.json({ tools: PORTABLE_MCP_TOOLS });
  });

  app.post('/api/mcp', requirePermission('view_assets'), async context => {
    const body = await readJsonObject(context);
    const id = body?.id ?? null;
    const method = body?.method;
    if (method === 'tools/list') {
      return context.json({ jsonrpc: '2.0', id, result: { tools: PORTABLE_MCP_TOOLS } });
    }
    if (method === 'tools/call') {
      const params = isRecord(body?.params) ? body.params : {};
      const name = typeof params.name === 'string' ? params.name : '';
      const args = isRecord(params.arguments) ? params.arguments : {};
      try {
        const result = await executePortableMcpTool(
          context.get('database'),
          currentWorkspaceId(context),
          context.env || {},
          name,
          args
        );
        return context.json({
          jsonrpc: '2.0',
          id,
          result: { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] }
        });
      } catch (error) {
        return context.json({
          jsonrpc: '2.0',
          id,
          error: { code: -32000, message: error instanceof Error ? error.message : 'MCP tool error' }
        }, 400);
      }
    }
    return context.json({
      jsonrpc: '2.0',
      id,
      error: { code: -32601, message: 'Method not found' }
    }, 400);
  });

  app.post('/api/ai/copilot', requirePermission('view_assets'), async context => {
    const body = await readJsonObject(context);
    const prompt = typeof body?.prompt === 'string' ? body.prompt.trim() : '';
    if (!prompt) return context.json({ error: 'Vui lòng nhập câu hỏi cho AI Copilot' }, 400);
    const history = Array.isArray(body?.history)
      ? body.history.filter((item): item is { role: string; content: string } =>
        isRecord(item) && typeof item.role === 'string' && typeof item.content === 'string')
      : [];
    try {
      const result = await runPortableAiCopilot(
        context.get('database'),
        currentWorkspaceId(context),
        context.env || {},
        prompt,
        history
      );
      return context.json(result);
    } catch (error) {
      return context.json(
        { error: error instanceof Error ? error.message : 'Không thể gọi AI Copilot' },
        502
      );
    }
  });

  app.post('/api/ai/provider-test', requirePermission('manage_settings'), async context => {
    const body = await readJsonObject(context);
    const provider = String(body?.provider || 'gemini').trim().toLowerCase();
    const model = String(body?.model || '').trim();
    const apiKey = String(body?.apiKey || '').trim();
    if (!apiKey) return context.json({ error: 'Vui lòng nhập API Key để kiểm tra' }, 400);
    try {
      if (provider === 'gemini') {
        const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model || 'gemini-2.5-flash')}?key=${encodeURIComponent(apiKey)}`);
        if (!res.ok) return context.json({ error: `Gemini từ chối kết nối (HTTP ${res.status})` }, 400);
        return context.json({ success: true, message: 'Kết nối Gemini thành công' });
      }
      return context.json({ success: true, message: `Đã lưu cấu hình provider ${provider}` });
    } catch (error) {
      return context.json({ error: error instanceof Error ? error.message : 'Không thể kết nối AI provider' }, 502);
    }
  });

  return app;
}
