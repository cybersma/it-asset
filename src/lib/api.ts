import { Laptop, LaptopRentalContract, DesktopPC, Monitor, DeskPhone, UserEmployee, SystemStats, NetworkDevice, SoftwareLicense, Vendor, Credential, ArchivedAsset, Ticket, TicketDetail, TicketTask, TicketSummary, AdminAccount, SystemSetting, BackupAudit, BackupFile, ChatSession, ChatMessage, AuthSession, NotificationEvent, AlertEvent, LicenseAssignmentHistory, LicenseAssignmentReportRow, MailingList, MailingListMember, MailingExternalEmail, MailingEmailSearchResult, SeatMap, TicketDeviceLock, TicketAudit, WorkspaceQuotaStatus } from '../types';
import { translateForLanguage } from '../providers/LanguageProvider';
import { translateKnownError } from './localized-errors';
import { handleDemoApiRequest, isDemoMode } from './demo-store';

export class ApiError extends Error {
  constructor(message: string, readonly code?: string, readonly details?: string) {
    super(message);
    this.name = 'ApiError';
  }
}

export const AUTH_EXPIRED_EVENT = 'it-asset-auth-expired';

type ApiLanguage = 'vi' | 'en';

function getApiLanguage(): ApiLanguage {
  try {
    return localStorage.getItem('it-asset-language') === 'en' ? 'en' : 'vi';
  } catch {
    return 'vi';
  }
}

function getHttpErrorCode(status: number): string {
  if (status === 401 || status === 419) return 'UNAUTHORIZED';
  if (status === 403) return 'FORBIDDEN';
  if (status === 404) return 'NOT_FOUND';
  if (status === 409) return 'CONFLICT';
  if (status === 400 || status === 422) return 'VALIDATION';
  if (status >= 500) return 'SERVER';
  return 'UNKNOWN';
}

function getLocalizedApiError(code: string, status: number, language: ApiLanguage): string {
  if (code === 'COMPANY_IN_USE') {
    return translateForLanguage(language, 'organization.error.companyInUse');
  }
  const keys: Record<string, string> = {
    UNAUTHORIZED: 'api.error.unauthorized',
    FORBIDDEN: 'api.error.forbidden',
    NOT_FOUND: 'api.error.notFound',
    CONFLICT: 'api.error.conflict',
    VALIDATION: 'api.error.validation',
    SERVER: 'api.error.server',
    NETWORK: 'api.error.network'
  };
  const key = keys[code] || (status >= 500 ? 'api.error.server' : 'api.error.unknown');
  return translateForLanguage(language, key);
}

/** Token phiên đăng nhập hiện tại (lưu trong localStorage). */
export function getAuthToken(): string | null {
  try { return localStorage.getItem('it_asset_token'); } catch { return null; }
}
export function setAuthToken(token: string | null) {
  try {
    if (token) localStorage.setItem('it_asset_token', token);
    else localStorage.removeItem('it_asset_token');
  } catch { /* ignore */ }
}
function authHeaders(): Record<string, string> {
  const token = getAuthToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

type AgentAssets = {
  laptops: any[];
  pcs: any[];
  monitors: any[];
  deskPhones: any[];
  companies: { id: string; code?: string; emailDomain?: string }[];
};
let agentAssetsCache: { token: string | null; value: AgentAssets; expiresAt: number } | null = null;
let agentAssetsRequest: { token: string | null; promise: Promise<AgentAssets> } | null = null;

function apiFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  if (isDemoMode()) {
    return handleDemoApiRequest(input, init);
  }
  return fetch(input, {
    ...init,
    headers: { ...authHeaders(), ...(init.headers || {}) }
  }).catch(error => {
    const detail = error instanceof Error ? error.message : String(error);
    throw new ApiError(getLocalizedApiError('NETWORK', 0, getApiLanguage()), 'NETWORK', detail);
  }).then(async response => {
    if (response.ok) return response;

    const rawBody = await response.clone().text();
    let payload: Record<string, unknown> = {};
    try {
      const parsed: unknown = JSON.parse(rawBody);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        payload = parsed as Record<string, unknown>;
      }
    } catch {
      payload = {};
    }

    const code = typeof payload.errorCode === 'string'
      ? payload.errorCode
      : getHttpErrorCode(response.status);
    if (code === 'UNAUTHORIZED' && getAuthToken()) {
      window.dispatchEvent(new CustomEvent(AUTH_EXPIRED_EVENT));
    }
    const details = typeof payload.details === 'string'
      ? payload.details
      : typeof payload.error === 'string'
        ? payload.error
        : typeof payload.message === 'string'
          ? payload.message
          : rawBody;
    const localizedKnownError = translateKnownError(
      typeof payload.error === 'string' ? payload.error : '',
      key => translateForLanguage(getApiLanguage(), key)
    );
    const localizedDetails = translateKnownError(
      details,
      key => translateForLanguage(getApiLanguage(), key)
    );
    const headers = new Headers(response.headers);
    headers.set('Content-Type', 'application/json; charset=utf-8');
    return new Response(JSON.stringify({
      ...payload,
      errorCode: code,
      error: localizedKnownError || getLocalizedApiError(code, response.status, getApiLanguage()),
      details: localizedDetails || details
    }), {
      status: response.status,
      statusText: response.statusText,
      headers
    });
  });
}

async function responseJson<T>(res: Response, message: string, includeDetails = false): Promise<T> {
  const result = await res.json().catch(() => ({}));
  if (!res.ok) {
    const error = typeof result.error === 'string' ? result.error : `${message} (HTTP ${res.status})`;
    const details = typeof result.details === 'string' && result.details !== error
      ? result.details
      : undefined;
    const errorMessage = includeDetails && details ? `${error}: ${details}` : error;
    throw new ApiError(errorMessage, result.errorCode, details);
  }
  return result as T;
}

async function responseOk(res: Response, message: string, includeDetails = false): Promise<boolean> {
  if (!res.ok) {
    const result = await res.json().catch(() => ({}));
    const error = typeof result.error === 'string' ? result.error : `${message} (HTTP ${res.status})`;
    const details = typeof result.details === 'string' && result.details !== error
      ? result.details
      : undefined;
    throw new ApiError(includeDetails && details ? `${error}: ${details}` : error, result.errorCode, details);
  }
  return true;
}

export const api = {
  async getHealth(): Promise<{ status: string; timestamp: string; db: string }> {
    const res = await apiFetch('/api/health');
    if (!res.ok) throw new Error('Không thể kiểm tra sức khỏe hệ thống');
    return res.json();
  },
  async getWorkspaceQuota(): Promise<WorkspaceQuotaStatus> {
    const res = await apiFetch('/api/workspace/quota');
    if (!res.ok) throw new Error('Không thể tải thông tin hạn mức workspace');
    return res.json();
  },
  async getArchivedAssets(sourceTable?: string): Promise<ArchivedAsset[]> {
    const query = sourceTable ? `?sourceTable=${encodeURIComponent(sourceTable)}` : '';
    const res = await apiFetch(`/api/archive${query}`);
    return res.json();
  },
  async archiveAsset(sourceTable: string, id: string, reason?: string): Promise<boolean> {
    const res = await apiFetch(`/api/archive/${sourceTable}/${id}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason })
    });
    if (!res.ok) {
      const error = await res.json().catch(() => ({}));
      throw new Error(error.error || 'Không thể chuyển bản ghi vào kho lưu trữ');
    }
    return res.ok;
  },
  async restoreArchivedAsset(id: string): Promise<any> {
    const res = await apiFetch(`/api/archive/${id}/restore`, { method: 'POST' });
    if (!res.ok) throw new Error((await res.json()).error || 'Không thể khôi phục bản ghi');
    return res.json();
  },
  async permanentlyDeleteArchivedAsset(id: string): Promise<boolean> {
    const res = await apiFetch(`/api/archive/${id}/permanent`, { method: 'DELETE' });
    if (!res.ok) {
      const error = await res.json().catch(() => ({}));
      throw new Error(error.error || 'Không thể xóa bản ghi khỏi kho lưu trữ');
    }
    return res.ok;
  },
  async getStats(): Promise<SystemStats & { recentLogs: any[] }> {
    const res = await apiFetch('/api/stats');
    return res.json();
  },
  async getAuditLogs(params: { page?: number; limit?: number; search?: string; action?: string; table?: string } = {}) {
    const query = new URLSearchParams(Object.entries(params).filter(([, value]) => value !== undefined && value !== '') as [string, string][]).toString();
    const res = await apiFetch(`/api/audit-logs?${query}`);
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'Không thể tải nhật ký hệ thống');
    return res.json();
  },
  async getNotifications(limit = 100): Promise<NotificationEvent[]> {
    const res = await apiFetch(`/api/notifications?limit=${limit}`);
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'Không thể tải lịch sử thông báo');
    return res.json();
  },
  async getAlertEvents(limit = 100): Promise<AlertEvent[]> {
    const res = await apiFetch(`/api/alert-events?limit=${limit}`);
    if (!res.ok) throw new Error((await res.json()).error || 'Could not load alert history');
    return res.json();
  },
  async getLicenseAssignmentHistory(id: string): Promise<LicenseAssignmentHistory[]> {
    const res = await apiFetch(`/api/licenses/${id}/assignment-history`);
    if (!res.ok) throw new Error((await res.json()).error || 'Could not load license assignment history');
    return res.json();
  },
  async getLicenseAssignmentsAtDate(asOf: string, department?: string): Promise<LicenseAssignmentReportRow[]> {
    const query = new URLSearchParams({ asOf, ...(department ? { department } : {}) }).toString();
    const res = await apiFetch(`/api/reports/licenses/assignments?${query}`);
    return responseJson<LicenseAssignmentReportRow[]>(res, 'Không thể tải báo cáo phân bổ license');
  },

  // Laptops
  async getLaptops(params?: { search?: string; status?: string; department?: string; brand?: string }): Promise<Laptop[]> {
    const query = new URLSearchParams(params as any).toString();
    const res = await apiFetch(`/api/laptops?${query}`);
    return res.json();
  },
  async createLaptop(data: Partial<Laptop>): Promise<Laptop> {
    const res = await apiFetch('/api/laptops', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    return responseJson<Laptop>(res, 'Không thể tạo laptop');
  },
  async updateLaptop(id: string, data: Partial<Laptop>): Promise<Laptop> {
    const res = await apiFetch(`/api/laptops/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    return responseJson<Laptop>(res, 'Không thể cập nhật laptop', true);
  },
  async deleteLaptop(id: string): Promise<boolean> {
    const res = await apiFetch(`/api/laptops/${id}`, { method: 'DELETE' });
    return responseOk(res, 'Không thể xóa laptop');
  },
  async getLaptopRentalContracts(): Promise<LaptopRentalContract[]> {
    const res = await apiFetch('/api/laptop-rental-contracts');
    return responseJson<LaptopRentalContract[]>(res, 'Không thể tải hợp đồng thuê Laptop');
  },
  async createLaptopRentalContract(data: Pick<LaptopRentalContract, 'contractNo' | 'monthlyRentalCost' | 'rentalStartDate' | 'rentalEndDate'> & {
    laptopIds: string[];
    modelRates?: LaptopRentalContract['modelRates'];
    laptopPriceOverrides?: Array<{ laptopId: string; monthlyRentalCost: number | null }>;
  }): Promise<LaptopRentalContract> {
    const res = await apiFetch('/api/laptop-rental-contracts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    return responseJson<LaptopRentalContract>(res, 'Không thể tạo hợp đồng thuê Laptop', true);
  },
  async updateLaptopRentalContract(id: string, data: Pick<LaptopRentalContract, 'monthlyRentalCost' | 'rentalStartDate' | 'rentalEndDate'> & {
    modelRates: LaptopRentalContract['modelRates'];
    laptopPriceOverrides: Array<{ laptopId: string; monthlyRentalCost: number | null }>;
    addLaptopIds: string[];
    removeLaptopIds: string[];
  }): Promise<LaptopRentalContract> {
    const res = await apiFetch(`/api/laptop-rental-contracts/${encodeURIComponent(id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    return responseJson<LaptopRentalContract>(res, 'Không thể cập nhật hợp đồng thuê Laptop', true);
  },

  // PCs
  async getPcs(params?: { search?: string; status?: string; department?: string }): Promise<DesktopPC[]> {
    const query = new URLSearchParams(params as any).toString();
    const res = await apiFetch(`/api/pcs?${query}`);
    return res.json();
  },
  async createPc(data: Partial<DesktopPC>): Promise<DesktopPC> {
    const res = await apiFetch('/api/pcs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    return responseJson<DesktopPC>(res, 'Không thể tạo PC');
  },
  async updatePc(id: string, data: Partial<DesktopPC>): Promise<DesktopPC> {
    const res = await apiFetch(`/api/pcs/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    return responseJson<DesktopPC>(res, 'Không thể cập nhật PC');
  },
  async deletePc(id: string): Promise<boolean> {
    const res = await apiFetch(`/api/pcs/${id}`, { method: 'DELETE' });
    return responseOk(res, 'Không thể xóa PC');
  },

  // Monitors
  async getMonitors(params?: { search?: string; status?: string; brand?: string }): Promise<Monitor[]> {
    const query = new URLSearchParams(params as any).toString();
    const res = await apiFetch(`/api/monitors?${query}`);
    return res.json();
  },
  async createMonitor(data: Partial<Monitor>): Promise<Monitor> {
    const res = await apiFetch('/api/monitors', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    return responseJson<Monitor>(res, 'Không thể tạo màn hình');
  },
  async updateMonitor(id: string, data: Partial<Monitor>): Promise<Monitor> {
    const res = await apiFetch(`/api/monitors/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    return responseJson<Monitor>(res, 'Không thể cập nhật màn hình');
  },
  async deleteMonitor(id: string): Promise<boolean> {
    const res = await apiFetch(`/api/monitors/${id}`, { method: 'DELETE' });
    return responseOk(res, 'Không thể xóa màn hình');
  },

  // Desk phones
  async getDeskPhones(params?: { search?: string; status?: string; companyId?: string; siteId?: string }): Promise<DeskPhone[]> {
    const query = new URLSearchParams(params as any).toString();
    const res = await apiFetch(`/api/desk-phones?${query}`);
    return responseJson<DeskPhone[]>(res, 'Không thể tải danh sách điện thoại bàn');
  },
  async createDeskPhone(data: Partial<DeskPhone>): Promise<DeskPhone> {
    const res = await apiFetch('/api/desk-phones', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    return responseJson<DeskPhone>(res, 'Không thể tạo điện thoại bàn', true);
  },
  async updateDeskPhone(id: string, data: Partial<DeskPhone>): Promise<DeskPhone> {
    const res = await apiFetch(`/api/desk-phones/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    return responseJson<DeskPhone>(res, 'Không thể cập nhật điện thoại bàn', true);
  },

  // Users
  async getUsers(params?: { search?: string; status?: string; department?: string }): Promise<UserEmployee[]> {
    const query = new URLSearchParams(params as any).toString();
    const res = await apiFetch(`/api/users?${query}`);
    return res.json();
  },
  async getSeatMaps(): Promise<SeatMap[]> {
    const res = await apiFetch('/api/seat-maps');
    return responseJson<SeatMap[]>(res, 'Không thể tải sơ đồ chỗ ngồi');
  },
  async createSeatMap(data: Pick<SeatMap, 'companyId' | 'floor' | 'rows' | 'columns'>): Promise<SeatMap> {
    const res = await apiFetch('/api/seat-maps', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    return responseJson<SeatMap>(res, 'Không thể tạo sơ đồ chỗ ngồi', true);
  },
  async deleteSeatMap(id: string): Promise<void> {
    const res = await apiFetch(`/api/seat-maps/${encodeURIComponent(id)}`, { method: 'DELETE' });
    await responseJson<{ success: boolean }>(res, 'Không thể xóa sơ đồ chỗ ngồi', true);
  },
  async saveSeatMap(data: Pick<SeatMap, 'id' | 'companyId' | 'floor' | 'rows' | 'columns' | 'seatCells' | 'seatSpans' | 'mapLabels' | 'assignments' | 'pcAssignments'>): Promise<SeatMap> {
    const res = await apiFetch('/api/seat-maps', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    return responseJson<SeatMap>(res, 'Không thể lưu sơ đồ chỗ ngồi', true);
  },
  async createUser(data: Partial<UserEmployee>): Promise<UserEmployee> {
    const res = await apiFetch('/api/users', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    return responseJson<UserEmployee>(res, 'Không thể tạo nhân viên');
  },
  async updateUser(id: string, data: Partial<UserEmployee>): Promise<UserEmployee> {
    const res = await apiFetch(`/api/users/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    return responseJson<UserEmployee>(res, 'Không thể cập nhật nhân viên');
  },
  async deleteUser(id: string): Promise<boolean> {
    const res = await apiFetch(`/api/users/${id}`, { method: 'DELETE' });
    return responseOk(res, 'Không thể xóa nhân viên');
  },

  async getMailingLists(): Promise<MailingList[]> {
    const res = await apiFetch('/api/mailing-lists');
    return responseJson<MailingList[]>(res, 'Không thể tải mailing list');
  },
  async previewMailingListSync(companyId: string): Promise<{
    remoteMailings: Array<{ name: string; domain: string }>;
    newMailings: Array<{ name: string; domain: string; emailAddress: string }>;
    missingMailings: Array<{ id: string; name: string; emailAddress: string; domain: string }>;
  }> {
    const res = await apiFetch('/api/mailing-lists/sync/preview', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ companyId })
    });
    return responseJson(res, 'Không thể lấy danh sách mailing từ webhook');
  },
  async cleanupMissingMailingList(id: string): Promise<{ id: string; name: string; emailAddress: string }> {
    const res = await apiFetch('/api/mailing-lists/sync/cleanup-missing', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id })
    });
    return responseJson(res, 'Không thể dọn mailing list không còn trên server');
  },
  async importMailingList(data: {
    name: string;
    emailAddress: string;
    scope: 'COMPANY' | 'DEPARTMENT';
    companyId: string;
    departmentId?: string;
  }): Promise<MailingList> {
    const res = await apiFetch('/api/mailing-lists/sync/import', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    return responseJson(res, 'Không thể thêm mailing list từ webhook', true);
  },
  async createMailingList(data: Partial<MailingList>): Promise<MailingList> {
    const res = await apiFetch('/api/mailing-lists', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    return responseJson<MailingList>(res, 'Không thể tạo mailing list', true);
  },
  async updateMailingList(id: string, data: Partial<MailingList>): Promise<MailingList> {
    const res = await apiFetch(`/api/mailing-lists/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    return responseJson<MailingList>(res, 'Không thể cập nhật mailing list', true);
  },
  async createMailingListDeletionTicket(id: string): Promise<{ id: string; ticketCode: string }> {
    const res = await apiFetch(`/api/mailing-lists/${id}/delete-ticket`, { method: 'POST' });
    return responseJson<{ id: string; ticketCode: string }>(res, 'Không thể tạo Ticket xóa mailing list');
  },
  async getMailingListMembers(id: string): Promise<MailingListMember[]> {
    const res = await apiFetch(`/api/mailing-lists/${id}/members`);
    return responseJson<MailingListMember[]>(res, 'Không thể tải thành viên mailing list');
  },
  async previewMailingListMemberSync(id: string): Promise<{
    mailingListId: string;
    mailingAddress: string;
    emails: string[];
    databaseEmails: string[];
  }> {
    const res = await apiFetch(`/api/mailing-lists/${id}/sync-members/preview`, { method: 'POST' });
    return responseJson<{
      mailingListId: string;
      mailingAddress: string;
      emails: string[];
      databaseEmails: string[];
    }>(res, 'Không thể lấy thành viên từ webhook');
  },
  async confirmMailingListMemberSync(id: string, emails: string[], removeMissing = false): Promise<{
    mailingListId: string;
    mailing: string;
    emails: string[];
    previousCount: number;
    syncedCount: number;
    addedCount: number;
    removedCount: number;
  }> {
    const res = await apiFetch(`/api/mailing-lists/${id}/sync-members/confirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ emails, removeMissing })
    });
    return responseJson(res, 'Không thể đồng bộ thành viên mailing list');
  },
  async addMailingListMember(id: string, data: { email: string; userId?: string; displayName?: string; notes?: string }): Promise<MailingListMember[]> {
    const res = await apiFetch(`/api/mailing-lists/${id}/members`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    return responseJson<MailingListMember[]>(res, 'Không thể thêm thành viên mailing list');
  },
  async removeMailingListMember(listId: string, memberId: string): Promise<boolean> {
    const res = await apiFetch(`/api/mailing-lists/${listId}/members/${memberId}`, { method: 'DELETE' });
    return responseOk(res, 'Không thể xóa thành viên mailing list', true);
  },
  async removeMailingListMemberByEmail(listId: string, email: string): Promise<boolean> {
    const res = await apiFetch(`/api/mailing-lists/${listId}/members/by-email/${encodeURIComponent(email)}`, { method: 'DELETE' });
    return responseOk(res, 'Không thể xóa thành viên mailing list', true);
  },
  async searchMailingEmail(email: string, type: 'EMPLOYEE' | 'EXTERNAL' | 'ALL'): Promise<MailingEmailSearchResult[]> {
    const query = new URLSearchParams({ email, type }).toString();
    const res = await apiFetch(`/api/mailing-lists/search?${query}`);
    return responseJson<MailingEmailSearchResult[]>(res, 'Không thể tìm email');
  },
  async getMailingExternalEmails(search = ''): Promise<MailingExternalEmail[]> {
    const query = new URLSearchParams({ search }).toString();
    const res = await apiFetch(`/api/mailing-external-emails?${query}`);
    return responseJson<MailingExternalEmail[]>(res, 'Không thể tải email ngoài công ty');
  },
  async saveMailingExternalEmail(data: Partial<MailingExternalEmail>): Promise<MailingExternalEmail> {
    const isUpdate = Boolean(data.id);
    const res = await apiFetch(isUpdate ? `/api/mailing-external-emails/${data.id}` : '/api/mailing-external-emails', {
      method: isUpdate ? 'PUT' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    return responseJson<MailingExternalEmail>(res, 'Không thể lưu email ngoài công ty');
  },
  async deleteMailingExternalEmail(id: string): Promise<boolean> {
    const res = await apiFetch(`/api/mailing-external-emails/${id}`, { method: 'DELETE' });
    return responseOk(res, 'Không thể xóa email ngoài công ty', true);
  },

  // Handover / Return
  async assignAsset(params: {
    assetType: 'laptop' | 'pc' | 'monitor' | 'desk_phone';
    assetId: string;
    assignedUserId?: string;
    employeeName: string;
    department: string;
    hoDate: string;
    notes?: string;
  }) {
    const res = await apiFetch('/api/assign', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params)
    });
    return responseJson<{ success: boolean; data: unknown }>(res, 'Không thể bàn giao thiết bị');
  },

  async returnAsset(params: {
    assetType: 'laptop' | 'pc' | 'monitor' | 'desk_phone';
    assetId: string;
    returnDate: string;
    notes?: string;
  }) {
    const res = await apiFetch('/api/return', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params)
    });
    return responseJson<{ success: boolean; data: unknown }>(res, 'Không thể thu hồi thiết bị');
  },

  async getAssetLifecycle(assetType: 'laptop' | 'pc' | 'monitor' | 'desk_phone', assetId: string) {
    const res = await apiFetch(`/api/assets/${assetType}/${assetId}/lifecycle`);
    return res.json();
  },

  async getAssetChangeHistory(assetType: 'laptop' | 'pc' | 'monitor' | 'desk_phone' | 'user' | 'network_device' | 'software_license' | 'vendor' | 'credential', assetId: string) {
    const res = await apiFetch(`/api/assets/${assetType}/${assetId}/changes`);
    return res.json();
  },

  async restoreAssetState(assetType: 'laptop' | 'pc' | 'monitor' | 'desk_phone', assetId: string, historyId: string, reason: string) {
    const res = await apiFetch(`/api/assets/${assetType}/${assetId}/restore`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ historyId, reason })
    });
    return responseJson<Record<string, unknown>>(res, 'Không thể khôi phục trạng thái tài sản', true);
  },

  async getEntitySnapshot(entityType: string, entityId: string, asOf: string) {
    const query = new URLSearchParams({ asOf }).toString();
    const res = await apiFetch(`/api/entities/${entityType}/${entityId}/snapshot?${query}`);
    return responseJson<Record<string, any>>(res, 'Không thể tải snapshot dữ liệu');
  },

  async getLaptopAssignmentReport(from: string, to: string) {
    const query = new URLSearchParams({ from, to }).toString();
    const res = await apiFetch(`/api/reports/laptops/assignments?${query}`);
    return responseJson<any[]>(res, 'Không thể tải báo cáo phân bổ Laptop');
  },

  async getLaptopInventorySummary(asOf: string) {
    const query = new URLSearchParams({ asOf }).toString();
    const res = await apiFetch(`/api/reports/laptops/summary?${query}`);
    return responseJson<Record<string, any>>(res, 'Không thể tải tổng quan Laptop');
  },

  async getLaptopInventoryAtDate(asOf: string) {
    const query = new URLSearchParams({ asOf }).toString();
    const res = await apiFetch(`/api/reports/laptops/as-of?${query}`);
    return responseJson<any[]>(res, 'Không thể tải chi tiết Laptop tại ngày chốt');
  },

  async getAssetInventoryAtDate(assetType: 'user' | 'pc' | 'monitor' | 'desk_phone', asOf: string) {
    const query = new URLSearchParams({ asOf }).toString();
    const res = await apiFetch(`/api/reports/assets/${assetType}/as-of?${query}`);
    return responseJson<any[]>(res, 'Không thể tải snapshot tài sản tại ngày chốt');
  },

  async getLaptopCostReport(month: string) {
    const query = new URLSearchParams({ month }).toString();
    const res = await apiFetch(`/api/reports/laptops/cost?${query}`);
    return responseJson<Record<string, any>>(res, 'Không thể tải chi phí Laptop theo tháng');
  },

  // Network Devices
  async getNetworkDevices(params?: { search?: string; status?: string; deviceType?: string; brand?: string }): Promise<NetworkDevice[]> {
    const query = new URLSearchParams(params as any).toString();
    const res = await apiFetch(`/api/network-devices?${query}`);
    return res.json();
  },
  async createNetworkDevice(data: Partial<NetworkDevice>): Promise<NetworkDevice> {
    const res = await apiFetch('/api/network-devices', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    return responseJson<NetworkDevice>(res, 'Không thể tạo thiết bị mạng', true);
  },
  async updateNetworkDevice(id: string, data: Partial<NetworkDevice>): Promise<NetworkDevice> {
    const res = await apiFetch(`/api/network-devices/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    return responseJson<NetworkDevice>(res, 'Không thể cập nhật thiết bị mạng', true);
  },
  async deleteNetworkDevice(id: string): Promise<boolean> {
    const res = await apiFetch(`/api/network-devices/${id}`, { method: 'DELETE' });
    return responseOk(res, 'Không thể xóa thiết bị mạng');
  },

  // Software Licenses
  async getSoftwareLicenses(params?: { search?: string; status?: string }): Promise<SoftwareLicense[]> {
    const query = new URLSearchParams(params as any).toString();
    const res = await apiFetch(`/api/licenses?${query}`);
    return responseJson<SoftwareLicense[]>(res, 'Không thể tải danh sách license');
  },
  async createSoftwareLicense(data: Partial<SoftwareLicense>): Promise<SoftwareLicense> {
    const res = await apiFetch('/api/licenses', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    return responseJson<SoftwareLicense>(res, 'Không thể tạo license');
  },
  async updateSoftwareLicense(id: string, data: Partial<SoftwareLicense>): Promise<SoftwareLicense> {
    const res = await apiFetch(`/api/licenses/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    return responseJson<SoftwareLicense>(res, 'Không thể cập nhật license');
  },
  async deleteSoftwareLicense(id: string): Promise<boolean> {
    const res = await apiFetch(`/api/licenses/${id}`, { method: 'DELETE' });
    return responseOk(res, 'Không thể xóa license');
  },

  // Third-party Vendors
  async getVendors(params?: { search?: string; status?: string; vendorType?: string }): Promise<Vendor[]> {
    const query = new URLSearchParams(params as any).toString();
    const res = await apiFetch(`/api/vendors?${query}`);
    return responseJson<Vendor[]>(res, 'Không thể tải danh sách đối tác');
  },
  async createVendor(data: Partial<Vendor>): Promise<Vendor> {
    const res = await apiFetch('/api/vendors', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    return responseJson<Vendor>(res, 'Không thể tạo đối tác');
  },
  async updateVendor(id: string, data: Partial<Vendor>): Promise<Vendor> {
    const res = await apiFetch(`/api/vendors/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    return responseJson<Vendor>(res, 'Không thể cập nhật đối tác');
  },
  async deleteVendor(id: string): Promise<boolean> {
    const res = await apiFetch(`/api/vendors/${id}`, { method: 'DELETE' });
    return responseOk(res, 'Không thể xóa đối tác');
  },

  // Password Credentials
  async getCredentials(params?: { search?: string; category?: string; securityLevel?: string }): Promise<Credential[]> {
    const query = new URLSearchParams(params as any).toString();
    const res = await apiFetch(`/api/credentials?${query}`);
    return responseJson<Credential[]>(res, 'Không thể tải danh sách credential');
  },
  async createCredential(data: Partial<Credential>): Promise<Credential> {
    const res = await apiFetch('/api/credentials', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    return responseJson<Credential>(res, 'Không thể tạo credential');
  },
  async updateCredential(id: string, data: Partial<Credential>): Promise<Credential> {
    const res = await apiFetch(`/api/credentials/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    return responseJson<Credential>(res, 'Không thể cập nhật credential');
  },
  async deleteCredential(id: string): Promise<boolean> {
    const res = await apiFetch(`/api/credentials/${id}`, { method: 'DELETE' });
    return responseOk(res, 'Không thể xóa credential');
  },

  // SQL Execution
  async executeSql(query: string) {
    const res = await apiFetch('/api/sql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query })
    });
    return res.json();
  },

  // Batch Import
  async importBatch(table: 'laptops' | 'pcs' | 'monitors' | 'desk_phones' | 'users', data: any[]) {
    const res = await apiFetch('/api/import', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ table, data })
    });
    const result = await res.json();
    if (!res.ok) {
      throw new Error(result.error || `Import thất bại (HTTP ${res.status})`);
    }
    return result;
  },
  async importLaptopAssignmentHistory(data: any[]) {
    const res = await apiFetch('/api/import/laptop-assignment-history', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ data })
    });
    const result = await res.json();
    if (!res.ok) throw new Error(result.error || 'Nhập lịch sử phân bổ thất bại');
    return result;
  },

  // AI Copilot
  async askAiCopilot(prompt: string, history?: Array<{role: string; content: string}>) {
    const res = await apiFetch('/api/ai/copilot', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt, history })
    });
    const result = await res.json();
    if (!res.ok) throw new Error(result.details || result.error || 'Không thể gọi AI Copilot');
    return result;
  },

  // ===== TICKET (TICKET) =====
  async createAgentTicket(data: any): Promise<TicketDetail> {
    const res = await apiFetch('/api/tickets/agent', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    return responseJson<TicketDetail>(res, 'Không thể tạo Ticket', true);
  },
  // Agent: phân tích yêu cầu tự nhiên → trích xuất thông tin điền form
  async analyzeTicketRequest(text: string, language: 'vi' | 'en' = 'vi'): Promise<any> {
    const res = await apiFetch('/api/tickets/agent/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, language })
    });
    return res.json();
  },
  // Webhook: tạo Ticket từ yêu cầu tự nhiên (Slack / n8n / hệ thống ngoài)
  async createTicketFromWebhook(data: { text: string; source?: string; createdBy?: string; assignedTo?: string; priority?: string }): Promise<any> {
    const res = await apiFetch('/api/webhooks/ticket', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    return res.json();
  },
  // Webhook: kiểm tra trạng thái Ticket
  async checkTicketStatusWebhook(data: { ticketCode?: string; id?: string; search?: string }): Promise<any> {
    const res = await apiFetch('/api/webhooks/ticket/status', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    return res.json();
  },
  async getAgentAssets(): Promise<AgentAssets> {
    const token = getAuthToken();
    if (agentAssetsCache?.token === token && agentAssetsCache.expiresAt > Date.now()) {
      return agentAssetsCache.value;
    }
    if (agentAssetsRequest?.token === token) return agentAssetsRequest.promise;
    const promise = apiFetch('/api/tickets/agent/assets')
      .then(res => responseJson<AgentAssets>(res, 'Không thể tải thiết bị'))
      .then(value => {
        if (getAuthToken() === token) {
          agentAssetsCache = { token, value, expiresAt: Date.now() + 10_000 };
        }
        return value;
      })
      .finally(() => {
        if (agentAssetsRequest?.promise === promise) agentAssetsRequest = null;
      });
    agentAssetsRequest = { token, promise };
    return promise;
  },
  async getTicketDeviceLocks(): Promise<TicketDeviceLock[]> {
    const res = await apiFetch('/api/tickets/device-locks');
    return responseJson<TicketDeviceLock[]>(res, 'Không thể tải thiết bị đang được Ticket xử lý');
  },
  async searchAgentEmployees(keyword: string): Promise<any[]> {
    const res = await apiFetch(`/api/tickets/agent/employees?keyword=${encodeURIComponent(keyword)}`);
    return res.json();
  },
  async getTickets(params?: { status?: string; priority?: string; category?: string; search?: string }): Promise<Ticket[]> {
    const query = new URLSearchParams(params as any).toString();
    const res = await apiFetch(`/api/tickets?${query}`);
    const result = await res.json();
    if (!res.ok) throw new Error(result.error || `Không thể tải danh sách Ticket (HTTP ${res.status})`);
    return Array.isArray(result) ? result : [];
  },
  async getTicketDetail(id: string): Promise<TicketDetail> {
    const res = await apiFetch(`/api/tickets/${id}`);
    return res.json();
  },
  async getTicketAudit(ticketId: string, offset: number): Promise<{ items: TicketAudit[]; hasMore: boolean }> {
    const res = await apiFetch(`/api/tickets/${ticketId}/audit?offset=${offset}`);
    return responseJson<{ items: TicketAudit[]; hasMore: boolean }>(res, 'Không thể tải lịch sử Ticket');
  },
  async revealTicketMailCredential(ticketId: string, credentialId: string): Promise<{ email: string; password: string }> {
    const res = await apiFetch(`/api/tickets/${ticketId}/mail-credentials/${credentialId}/reveal`, { method: 'POST' });
    const result = await res.json();
    if (!res.ok) throw new Error(result.error || 'Không thể lấy thông tin mailbox');
    return result;
  },
  async createTicket(data: Partial<Ticket> & { tasks?: Partial<TicketTask>[] }): Promise<TicketDetail> {
    const res = await apiFetch('/api/tickets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    return responseJson<TicketDetail>(res, 'Không thể tạo Ticket', true);
  },
  async updateTicket(id: string, data: Partial<Ticket>): Promise<Ticket> {
    const res = await apiFetch(`/api/tickets/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    return responseJson<Ticket>(res, 'Không thể cập nhật Ticket');
  },
  async approveTicket(id: string, performedBy?: string): Promise<Ticket> {
    const res = await apiFetch(`/api/tickets/${id}/approve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ performedBy })
    });
    return responseJson<Ticket>(res, 'Không thể duyệt Ticket');
  },
  async runTicket(id: string, performedBy?: string): Promise<any> {
    const res = await apiFetch(`/api/tickets/${id}/run`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ performedBy })
    });
    return responseJson<any>(res, 'Không thể chạy Ticket');
  },
  async verifyMailbox(ticketId: string, taskId: string, performedBy?: string): Promise<any> {
    const res = await apiFetch(`/api/tickets/${ticketId}/tasks/${taskId}/verify-mailbox`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ performedBy })
    });
    const result = await res.json();
    if (!res.ok) throw new Error(result.error || 'Không thể xác thực mailbox');
    return result;
  },
  async runDeviceUpdate(ticketId: string, taskId: string, performedBy?: string): Promise<any> {
    const res = await apiFetch(`/api/tickets/${ticketId}/tasks/${taskId}/run-device-update`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ performedBy })
    });
    const result = await res.json();
    if (!res.ok) throw new Error(result.error || 'Không thể cập nhật bảng thiết bị');
    return result;
  },
  async completeTicket(id: string, performedBy?: string): Promise<Ticket> {
    const res = await apiFetch(`/api/tickets/${id}/complete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ performedBy })
    });
    return responseJson<Ticket>(res, 'Không thể hoàn tất Ticket');
  },
  async archiveTicket(id: string, reason?: string, performedBy?: string): Promise<any> {
    const res = await apiFetch(`/api/tickets/${id}/archive`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason, performedBy })
    });
    return responseJson<any>(res, 'Không thể lưu trữ Ticket');
  },
  async addTicketTask(ticketId: string, data: Partial<TicketTask>): Promise<TicketTask> {
    const res = await apiFetch(`/api/tickets/${ticketId}/tasks`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    return responseJson<TicketTask>(res, 'Không thể thêm công việc');
  },
  async updateTicketTask(ticketId: string, taskId: string, data: Partial<TicketTask>): Promise<TicketTask> {
    const res = await apiFetch(`/api/tickets/${ticketId}/tasks/${taskId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    return responseJson<TicketTask>(res, 'Không thể cập nhật công việc');
  },
  async deleteTicketTask(ticketId: string, taskId: string): Promise<boolean> {
    const res = await apiFetch(`/api/tickets/${ticketId}/tasks/${taskId}`, { method: 'DELETE' });
    return responseOk(res, 'Không thể xóa công việc');
  },
  async getTicketSummary(): Promise<TicketSummary> {
    const res = await apiFetch('/api/tickets/summary');
    const result = await res.json();
    if (!res.ok) throw new Error(result.error || `Không thể tải tổng hợp Ticket (HTTP ${res.status})`);
    return result;
  },
  async getArchivedTickets(): Promise<any[]> {
    const res = await apiFetch('/api/tickets/archive');
    const result = await res.json();
    if (!res.ok) throw new Error(result.error || `Không thể tải Ticket lưu trữ (HTTP ${res.status})`);
    return Array.isArray(result) ? result : [];
  },
  async restoreArchivedTicket(id: string): Promise<any> {
    const res = await apiFetch(`/api/tickets/archive/${id}/restore`, { method: 'POST' });
    return res.json();
  },
  async permanentlyDeleteArchivedTicket(id: string): Promise<boolean> {
    const res = await apiFetch(`/api/tickets/archive/${id}/permanent`, { method: 'DELETE' });
    return res.ok;
  },

  // MCP Direct Tool Call
  async callMcpTool(name: string, args: any) {
    const res = await apiFetch('/api/mcp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 'req-' + Date.now(),
        method: 'tools/call',
        params: {
          name,
          arguments: args
        }
      })
    });
    return res.json();
  },

  // ===== ADMIN ACCOUNTS =====
  async getAdminAccounts(): Promise<AdminAccount[]> {
    const res = await apiFetch('/api/admin-accounts');
    return responseJson<AdminAccount[]>(res, 'Không thể tải danh sách tài khoản');
  },
  async getTicketAssignees(): Promise<Pick<AdminAccount, 'id' | 'username' | 'fullName'>[]> {
    const res = await apiFetch('/api/tickets/assignees');
    return res.json();
  },
  async createAdminAccount(data: Partial<AdminAccount>): Promise<AdminAccount> {
    const res = await apiFetch('/api/admin-accounts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    const result = await res.json();
    if (!res.ok) throw new Error(result.error || 'Không thể tạo tài khoản');
    return result;
  },
  async updateAdminAccount(id: string, data: Partial<AdminAccount>): Promise<AdminAccount> {
    const res = await apiFetch(`/api/admin-accounts/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    const result = await res.json();
    if (!res.ok) throw new Error(result.error || 'Không thể cập nhật tài khoản');
    return result;
  },
  async updateAdminAccountPermissions(
    id: string,
    data: { role?: AdminAccount['role']; companyId?: string | null; status?: AdminAccount['status']; notes?: string; syncFromPortal?: boolean }
  ): Promise<AdminAccount> {
    const res = await apiFetch(`/api/admin-accounts/${id}/permissions`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    const result = await res.json();
    if (!res.ok) throw new Error(result.error || 'Không thể cập nhật phân quyền tài khoản');
    return result;
  },
  async deleteAdminAccount(id: string): Promise<boolean> {
    const res = await apiFetch(`/api/admin-accounts/${id}`, { method: 'DELETE' });
    return responseOk(res, 'Không thể xóa tài khoản');
  },

  // ===== SYSTEM SETTINGS =====
  async getSystemSettings(): Promise<SystemSetting[]> {
    const res = await apiFetch('/api/settings');
    return responseJson<SystemSetting[]>(res, 'Không thể tải cài đặt hệ thống');
  },
  async updateSystemSettings(settings: Array<{ settingKey: string; settingValue: string }>): Promise<SystemSetting[]> {
    const res = await apiFetch('/api/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ settings })
    });
    const result = await res.json();
    if (!res.ok) throw new Error(result.error || 'Không thể lưu cài đặt');
    return result;
  },
  async testAiProviderConnection(agent: 'asset' | 'ticket'): Promise<{ success: boolean; provider: string; model: string }> {
    const res = await apiFetch('/api/ai/provider-test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ agent })
    });
    return responseJson(res, 'Không thể kiểm tra kết nối AI provider');
  },
  async getExternalApiStatus(): Promise<{ enabled: boolean; keyConfigured: boolean }> {
    const res = await apiFetch('/api/external-api/status');
    return responseJson(res, 'Không thể tải trạng thái API bên ngoài');
  },
  async setExternalApiEnabled(enabled: boolean): Promise<{ enabled: boolean }> {
    const res = await apiFetch('/api/external-api/enabled', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled })
    });
    return responseJson(res, 'Không thể cập nhật trạng thái API bên ngoài');
  },
  async getBackupAudit(): Promise<BackupAudit[]> {
    const res = await apiFetch('/api/backups/audit');
    const result = await res.json();
    if (!res.ok) throw new Error(result.error || 'Không thể tải lịch sử backup');
    return result;
  },
  async getBackupFiles(): Promise<BackupFile[]> {
    const res = await apiFetch('/api/backups/files');
    const result = await res.json();
    if (!res.ok) throw new Error(result.error || 'Không thể tải danh sách file backup');
    return result;
  },
  async downloadBackupFile(name: string): Promise<void> {
    const res = await apiFetch(`/api/backups/files/${encodeURIComponent(name)}`);
    if (!res.ok) {
      const result = await res.json().catch(() => ({}));
      throw new Error(result.error || 'Không thể tải file backup');
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    link.click();
    URL.revokeObjectURL(url);
  },
  async createBackupNow(): Promise<{ name: string; sizeBytes: number }> {
    const res = await apiFetch('/api/backups/now', { method: 'POST' });
    const result = await res.json();
    if (!res.ok) throw new Error(result.error || 'Không thể tạo backup');
    return result;
  },
  async restoreBackupFile(name: string): Promise<{ success: boolean; message: string }> {
    const res = await apiFetch(`/api/backups/restore/${encodeURIComponent(name)}`, { method: 'POST' });
    return responseJson(res, 'Không thể restore backup', true);
  },
  async restoreUploadedBackup(file: File): Promise<{ success: boolean; message: string }> {
    const res = await apiFetch(`/api/backups/restore-upload?filename=${encodeURIComponent(file.name)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream' },
      body: file
    });
    return responseJson(res, 'Không thể restore file backup đã tải lên', true);
  },
  // Organization master data
  async getCompanies() {
    const res = await apiFetch('/api/companies');
    return res.json();
  },
  async createCompany(data: any) {
    const res = await apiFetch('/api/companies', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
    const result = await res.json();
    if (!res.ok) throw new Error(result.error || 'Không thể tạo công ty');
    return result;
  },
  async updateCompany(id: string, data: any) {
    const res = await apiFetch(`/api/companies/${id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
    const result = await res.json();
    if (!res.ok) throw new Error(result.error || 'Không thể cập nhật công ty');
    return result;
  },
  async deleteCompany(id: string) {
    const res = await apiFetch(`/api/companies/${id}`, { method: 'DELETE' });
    const result = await res.json();
    if (!res.ok) {
      if (result.errorCode) throw new ApiError(result.error || '', result.errorCode, result.details);
      throw new Error(result.error || 'Không thể xóa công ty');
    }
    return result;
  },
  async getSites(companyId?: string) {
    const query = companyId ? `?companyId=${encodeURIComponent(companyId)}` : '';
    const res = await apiFetch(`/api/sites${query}`);
    return res.json();
  },
  async createSite(data: any) {
    const res = await apiFetch('/api/sites', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
    const result = await res.json();
    if (!res.ok) throw new Error(result.error || 'Không thể tạo chi nhánh');
    return result;
  },
  async updateSite(id: string, data: any) {
    const res = await apiFetch(`/api/sites/${id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
    const result = await res.json();
    if (!res.ok) throw new Error(result.error || 'Không thể cập nhật chi nhánh');
    return result;
  },
  async deleteSite(id: string) {
    const res = await apiFetch(`/api/sites/${id}`, { method: 'DELETE' });
    const result = await res.json();
    if (!res.ok) throw new Error(result.error || 'Không thể xóa chi nhánh');
    return result;
  },
  async getDepartments(params?: { companyId?: string; siteId?: string }) {
    const query = new URLSearchParams(params as any).toString();
    const res = await apiFetch(`/api/departments?${query}`);
    return res.json();
  },
  async createDepartment(data: any) {
    const res = await apiFetch('/api/departments', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
    const result = await res.json();
    if (!res.ok) throw new Error(result.error || 'Không thể tạo bộ phận');
    return result;
  },
  async updateDepartment(id: string, data: any) {
    const res = await apiFetch(`/api/departments/${id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
    const result = await res.json();
    if (!res.ok) throw new Error(result.error || 'Không thể cập nhật bộ phận');
    return result;
  },
  async deleteDepartment(id: string) {
    const res = await apiFetch(`/api/departments/${id}`, { method: 'DELETE' });
    const result = await res.json();
    if (!res.ok) throw new Error(result.error || 'Không thể xóa bộ phận');
    return result;
  },

  // ===== AI CHAT HISTORY =====
  async getChatSessions(): Promise<ChatSession[]> {
    const res = await apiFetch('/api/chat-sessions');
    return responseJson<ChatSession[]>(res, 'Không thể tải danh sách phiên trò chuyện');
  },
  async getChatSessionMessages(sessionId: string): Promise<ChatMessage[]> {
    const res = await apiFetch(`/api/chat-sessions/${sessionId}/messages`);
    return responseJson<ChatMessage[]>(res, 'Không thể tải tin nhắn trò chuyện');
  },
  async createChatSession(data: { title?: string; createdBy?: string }): Promise<ChatSession> {
    const res = await apiFetch('/api/chat-sessions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    const result = await res.json();
    if (!res.ok) throw new Error(result.error || 'Không thể tạo cuộc trò chuyện');
    return result;
  },
  async addChatMessage(sessionId: string, data: { role: string; content: string; toolCalls?: any }): Promise<ChatMessage> {
    const res = await apiFetch(`/api/chat-sessions/${sessionId}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    const result = await res.json();
    if (!res.ok) throw new Error(result.error || 'Không thể lưu tin nhắn');
    return result;
  },
  async updateChatSessionTitle(sessionId: string, title: string): Promise<boolean> {
    const res = await apiFetch(`/api/chat-sessions/${sessionId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title })
    });
    return res.ok;
  },
  async deleteChatSession(sessionId: string): Promise<boolean> {
    const res = await apiFetch(`/api/chat-sessions/${sessionId}`, { method: 'DELETE' });
    return res.ok;
  },

  // ===== AUTHENTICATION =====
  async login(username: string, password: string): Promise<AuthSession> {
    const res = await apiFetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password })
    });
    const result = await res.json();
    if (!res.ok) throw new Error(result.error || 'Đăng nhập thất bại');
    return result;
  },
  async getMe(): Promise<AdminAccount> {
    const res = await apiFetch('/api/auth/me', { headers: authHeaders() });
    const result = await res.json();
    if (!res.ok) throw new Error(result.error || 'Phiên đăng nhập đã hết hạn');
    return result;
  },
  async logout(): Promise<void> {
    await apiFetch('/api/auth/logout', { method: 'POST', headers: authHeaders() });
    setAuthToken(null);
  },
  async changePassword(currentPassword: string, newPassword: string): Promise<void> {
    const res = await apiFetch('/api/auth/change-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({ currentPassword, newPassword })
    });
    const result = await res.json();
    if (!res.ok) throw new Error(result.error || 'Không thể đổi mật khẩu');
  },
  async updateAccountCompany(companyId: string | null): Promise<string | null> {
    const res = await apiFetch('/api/auth/company', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({ companyId })
    });
    const result = await res.json();
    if (!res.ok) throw new Error(result.error || 'Không thể cập nhật công ty mặc định');
    return result.companyId || null;
  },
  async resetAdminPassword(id: string, newPassword: string): Promise<void> {
    const res = await apiFetch(`/api/admin-accounts/${id}/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ newPassword })
    });
    const result = await res.json();
    if (!res.ok) throw new Error(result.error || 'Không thể đặt lại mật khẩu');
  }
};
