export type AssetStatus = 'IN_USE' | 'IN_STOCK' | 'MAINTENANCE' | 'BROKEN' | 'DISPOSED';
export type UserStatus = 'ACTIVE' | 'INACTIVE' | 'ON_LEAVE';
export type LaptopOwnershipType = 'PURCHASED' | 'RENTED';
export type TicketDeviceType = 'laptop' | 'pc' | 'monitor' | 'desk_phone';

export interface TicketDeviceLock {
  assetType: TicketDeviceType;
  assetId: string;
  ticketId: string;
  taskId: string;
  ticketCode: string;
  ticketTitle: string;
  taskTitle: string;
}

export interface Laptop {
  id: string;
  ticketLock?: TicketDeviceLock;
  companyId?: string;
  siteId?: string;
  assignedUserId?: string;
  serialNumber: string; // Số Serial
  contractNo?: string;
  rentalContractId?: string;
  type: string; // Phân loại (Ultrabook, Workstation, Business, Standard...)
  ownershipType?: LaptopOwnershipType; // Hình thức sở hữu: mua hoặc thuê
  purchaseDate: string; // Ngày mua (YYYY-MM-DD)
  purchaseCost?: number; // Nguyên giá mua
  monthlyRentalCost?: number; // Chi phí thuê hàng tháng
  rentalPriceOverride?: boolean;
  rentalEndDate?: string; // Ngày kết thúc hợp đồng thuê (YYYY-MM-DD)
  warrantyUntil: string; // Bảo hành đến (YYYY-MM-DD)
  model: string; // Model máy
  brandName: string; // Hãng sản xuất
  cpu: string; // CPU
  storage: string; // SSD-HDD
  ram: string; // RAM
  macAddress: string; // Địa chỉ MAC
  currentOs: string; // Hệ điều hành hiện tại
  officeVer: string; // Phiên bản Office
  hoDate: string; // Ngày bàn giao (HO Date)
  returnDate: string; // Ngày thu hồi (Return Date)
  employeeName: string; // Tên nhân viên sử dụng
  department: string; // Phòng ban
  status: AssetStatus; // Trạng thái
  notes: string; // Ghi chú
  createdAt: string;
  updatedAt: string;
}

export interface LaptopRentalModelRate {
  model: string;
  monthlyRentalCost: number;
}

export interface LaptopRentalPriceOverride {
  laptopId: string;
  monthlyRentalCost: number | null;
}

export interface LaptopRentalContract {
  id: string;
  contractNo: string;
  monthlyRentalCost: number;
  rentalStartDate: string;
  rentalEndDate: string;
  modelRates: LaptopRentalModelRate[];
  laptops: Array<Pick<Laptop, 'id' | 'serialNumber' | 'model' | 'monthlyRentalCost' | 'rentalPriceOverride' | 'purchaseDate' | 'rentalEndDate'>>;
  hasInconsistentLaptopTerms: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface DesktopPC {
  id: string;
  ticketLock?: TicketDeviceLock;
  companyId?: string;
  siteId?: string;
  assignedUserId?: string;
  departmentId?: string;
  pcNumber: string; // PC number (Mã máy tính để bàn)
  type: string; // Phân loại (Tower, Workstation, Mini PC, SFF...)
  purchaseDate: string; // Ngày mua
  warrantyUntil: string; // Bảo hành đến
  mainboard: string; // Bo mạch chủ (Mainboard)
  cpu: string; // CPU
  storage: string; // SSD-HDD
  ram: string; // RAM
  macAddress: string; // Địa chỉ MAC
  currentOs: string; // Hệ điều hành hiện tại
  officeVer: string; // Phiên bản Office
  hoDate: string; // Ngày bàn giao
  returnDate: string; // Ngày thu hồi
  employeeName: string; // Tên nhân viên sử dụng
  sharedName?: string; // Tên nhận diện PC dùng chung, không liên kết với user
  department: string; // Phòng ban
  status: AssetStatus; // Trạng thái
  notes: string; // Ghi chú
  createdAt: string;
  updatedAt: string;
}

export interface Monitor {
  id: string;
  ticketLock?: TicketDeviceLock;
  companyId?: string;
  siteId?: string;
  assignedUserId?: string;
  departmentId?: string;
  monitorNumber: string; // Mã màn hình (Monitor number)
  serialNumber?: string; // Số Serial
  type?: string; // Legacy database field; not managed in the monitor UI
  purchaseDate: string; // Ngày mua
  warrantyUntil: string; // Bảo hành đến
  model: string; // Model
  brandName: string; // Hãng sản xuất
  size: string; // Kích thước (24 inch, 27 inch, 32 inch...)
  resolution: string; // Độ phân giải (Full HD 1080p, 2K QHD, 4K UHD...)
  status: AssetStatus; // Trạng thái
  employeeName?: string; // Tên nhân viên sử dụng (nếu có)
  sharedName?: string; // Tên nhận diện màn hình dùng chung, không liên kết với user
  department?: string; // Phòng ban sử dụng
  departmentManaged?: boolean;
  notes?: string; // Ghi chú
  createdAt: string;
  updatedAt: string;
}

export interface DeskPhone {
  id: string;
  ticketLock?: TicketDeviceLock;
  companyId?: string;
  siteId?: string;
  assignedUserId?: string;
  departmentId?: string;
  deviceCode: string;
  model: string;
  purchaseDate: string;
  warrantyUntil: string;
  macAddress: string;
  phoneNumber: string;
  employeeName?: string;
  sharedName?: string;
  department?: string;
  departmentManaged?: boolean;
  status: AssetStatus;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface UserEmployee {
  id: string;
  companyId?: string;
  siteId?: string;
  departmentId?: string;
  employeeId: string; // Mã nhân viên (EmployeeID)
  username: string; // Tên tài khoản (Username)
  fullName: string; // Họ và tên
  email: string; // Email công ty
  phone: string; // Số điện thoại
  jobTitle: string; // Chức danh (Job Title)
  department: string; // Phòng ban (Department)
  nationality?: string; // Quốc tịch
  startDate?: string; // Ngày bắt đầu làm việc
  status: UserStatus; // Trạng thái làm việc
  notes: string; // Ghi chú
  createdAt: string;
  updatedAt: string;
}

export interface SeatMap {
  id: string;
  companyId: string;
  floor: string;
  rows: number;
  columns: number;
  seatCells: string[];
  seatSpans: Record<string, 'horizontal' | 'vertical'>;
  mapLabels: SeatMapLabel[];
  assignments: Record<string, string>;
  pcAssignments: Record<string, string>;
  createdAt: string;
  updatedAt: string;
}

export interface SeatMapLabel {
  id: string;
  row: number;
  column: number;
  rows: number;
  columns: number;
  text: string;
}

export interface AuditLog {
  id: string;
  timestamp: string;
  action: 'CREATE' | 'UPDATE' | 'DELETE' | 'HANDOVER' | 'RETURN' | 'IMPORT' | 'EXPORT' | 'AI_AGENT';
  tableName: 'laptops' | 'pcs' | 'monitors' | 'desk_phones' | 'users' | 'network_devices' | 'licenses' | 'vendors' | 'credentials' | 'system';
  recordId?: string;
  details: string;
  performedBy: string;
}

export interface ArchivedAsset {
  id: string;
  sourceTable: string;
  sourceRecordId: string;
  assetType: string;
  assetCode: string;
  snapshotData: Record<string, any>;
  archiveReason?: string;
  archivedAt: string;
  archivedBy: string;
  restoredAt?: string;
  restoredBy?: string;
}

export type NetworkDeviceType = 'ROUTER' | 'FIREWALL' | 'SWITCH' | 'PRINTER' | 'ACCESS_POINT' | 'SERVER' | 'OTHER';

export interface NetworkDevice {
  id: string;
  companyId?: string;
  siteId?: string;
  deviceCode: string; // Mã thiết bị (FW-01, RT-01, PRN-01...)
  deviceName: string; // Tên thiết bị
  deviceType: NetworkDeviceType | string; // Phân loại
  brandName: string; // Hãng sản xuất
  model: string; // Model
  serialNumber: string; // Số Serial
  ipAddress: string; // Địa chỉ IP quản trị
  macAddress: string; // Địa chỉ MAC
  location: string; // Vị trí đặt
  purchaseDate: string; // Ngày mua
  warrantyUntil: string; // Hạn bảo hành
  price: number | string; // Giá mua (VND)
  vendorName: string; // Đơn vị cung cấp
  status: AssetStatus; // Trạng thái
  managementUrl?: string; // Link Web GUI quản trị
  notes: string; // Ghi chú
  createdAt: string;
  updatedAt: string;
}

export type LicenseStatus = 'ACTIVE' | 'EXPIRING_SOON' | 'EXPIRED' | 'CANCELLED';

export interface SoftwareLicense {
  id: string;
  companyId?: string;
  siteId?: string;
  softwareName: string; // Tên phần mềm / dịch vụ (ChatGPT, Adobe, Kaspersky...)
  serviceType?: 'DIGITAL_SOFTWARE' | 'INFRASTRUCTURE' | 'SUPPORT' | 'OTHER' | string;
  pricingModel?: 'TOTAL_PACKAGE' | 'PER_USER' | 'PER_UNIT' | string;
  serviceDescription?: string;
  unitPrice?: number | string;
  quantity?: number | string;
  contractNumber?: string;
  licenseType: 'SUBSCRIPTION' | 'PERPETUAL' | 'OEM' | 'VOLUME' | string; // Loại license
  billingCycle: 'MONTHLY' | 'ANNUAL' | 'ONE_TIME' | string; // Chu kỳ thanh toán
  seatsTotal: number; // Tổng số seat/slot
  seatsUsed: number; // Số seat đã cấp phát
  purchaseDate: string; // Ngày kích hoạt
  expirationDate: string; // Ngày hết hạn / gia hạn
  price: number | string; // Chi phí theo chu kỳ
  vendorName: string; // Nhà cung cấp / đại lý
  assignedTo: string; // Danh sách/phòng ban được cấp
  licenseKey: string; // Khóa bản quyền / Contract code
  status: LicenseStatus | string; // Trạng thái
  notes: string; // Ghi chú
  createdAt: string;
  updatedAt: string;
}

export interface LicenseAssignmentHistory {
  id: string;
  licenseId: string;
  employeeId: string;
  action: 'ASSIGNED' | 'REVOKED' | string;
  occurredAt: string;
  startedAt: string;
  endedAt?: string;
  departmentId?: string;
  departmentName?: string;
  companyId?: string;
  siteId?: string;
  source: string;
}

export interface LicenseAssignmentReportRow {
  id: string;
  licenseId: string;
  softwareName: string;
  employeeId: string;
  departmentId?: string;
  departmentName?: string;
  companyId?: string;
  siteId?: string;
  startedAt: string;
  endedAt?: string;
  source: string;
}

export type VendorType = 'ISP_NETWORK' | 'HARDWARE_SUPPLIER' | 'SOFTWARE_SAAS' | 'MAINTENANCE_SERVICE' | 'CLOUD_HOSTING' | 'OTHER';

export interface Vendor {
  id: string;
  companyId?: string;
  vendorCode: string; // Mã đối tác (VND-FPT, VND-PACISOFT...)
  name: string; // Tên công ty/đơn vị
  vendorType: VendorType | string; // Phân loại đối tác
  contactPerson: string; // Đầu mối liên hệ
  phone: string; // Số điện thoại
  email: string; // Email
  address: string; // Địa chỉ
  taxId: string; // Mã số thuế
  contractNumber: string; // Số hợp đồng / Mã khách hàng
  servicesProvided: string; // Chi tiết dịch vụ / Gói cước mạng
  supportHotline: string; // Hotline 24/7 khẩn cấp
  sla: string; // Cam kết chất lượng dịch vụ (SLA)
  status: 'ACTIVE' | 'INACTIVE' | string; // Trạng thái
  notes: string; // Ghi chú
  createdAt: string;
  updatedAt: string;
}

export type CredentialCategory = 'NETWORK_EQUIPMENT' | 'SERVER_INFRA' | 'WIFI_NETWORK' | 'SAAS_WEB_PORTAL' | 'DATABASE' | 'EMAIL_SYSTEM' | 'OTHER';
export type SecurityLevel = 'CONFIDENTIAL' | 'RESTRICTED' | 'INTERNAL';

export interface Credential {
  id: string;
  companyId?: string;
  siteId?: string;
  title: string; // Tiêu đề (Firewall FortiGate, Router Cisco, WiFi Staff...)
  category: CredentialCategory | string; // Phân loại
  targetUrl: string; // Link/IP quản trị
  username: string; // Tên đăng nhập
  password: string; // Mật khẩu quản trị
  port: string; // Cổng kết nối (22, 443, 8443, 3389...)
  associatedDevice: string; // Thiết bị hoặc đối tác liên kết
  securityLevel: SecurityLevel | string; // Mức độ bảo mật
  expiresAt?: string; // Ngày hết hạn credential
  notes: string; // Ghi chú bảo mật, 2FA
  createdAt: string;
  updatedAt: string;
}

export interface SystemStats {
  totalLaptops: number;
  totalPcs: number;
  totalMonitors: number;
  totalUsers: number;
  laptopsInUse: number;
  pcsInUse: number;
  monitorsInUse: number;
  activeUsers: number;
  expiringWarrantiesCount: number; // Trong vòng 30 ngày
  departmentDistribution: { department: string; laptopCount: number; pcCount: number; monitorCount: number; deskPhoneCount?: number; userCount: number; monthlyRentalCost: number; monthlyLicenseCost: number; oneTimeLicenseCost: number }[];
  statusDistribution: { status: string; label: string; count: number; color: string }[];
  // New Stats
  totalNetworkDevices?: number;
  networkDevicesInUse?: number;
  totalLicenses?: number;
  totalLicenseCost?: number;
  expiringLicensesCount?: number;
  overdueTicketsCount?: number;
  backupFailuresCount?: number;
  totalVendors?: number;
  totalCredentials?: number;
  abnormalAssetAlerts?: { id: string; label: string; status: string; tab: 'laptops' | 'pcs' | 'monitors' | 'desk-phones' | 'network' }[];
  warrantyAlerts?: { label: string; warrantyUntil: string; tab: string }[];
  backupAlerts?: { startedAt: string; errorMessage?: string }[];
  systemAlerts?: { alertType?: string; label: string; detail: string; tab: string }[];
}

export interface McpToolDeclaration {
  name: string;
  description: string;
  inputSchema: Record<string, any>;
}

// ============================================================================
// TICKET (TICKET) MODULE
// ============================================================================
export type TicketCategory = 'USER' | 'SYSTEM' | 'DEVICE' | 'NETWORK' | 'SOFTWARE' | 'OTHER';
export type TicketPriority = 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
export type TicketStatus = 'DRAFT' | 'APPROVED' | 'IN_PROGRESS' | 'COMPLETED' | 'ARCHIVED';
export type TicketTaskType = 'MANUAL' | 'AUTO' | 'DEVICE';
export type TicketTaskStatus = 'PENDING' | 'SCHEDULED' | 'RUNNING' | 'DONE' | 'FAILED' | 'SKIPPED';

export interface Ticket {
  id: string;
  ticketCode: string; // Mã ticket (TCK-2026-0001)
  title: string;
  description?: string;
  category: TicketCategory | string;
  priority: TicketPriority | string;
  status: TicketStatus | string;
  failedTaskCount?: number;
  createdBy?: string; // Ai tạo ticket
  assignedTo?: string; // IT nào nhận job
  relatedUserId?: string; // Liên kết nhân viên (onboarding)
  employeeId?: string; // Mã nhân viên (Employee ID)
  fullName?: string; // Họ và tên nhân viên liên quan
  username?: string; // Username / ID đăng nhập (liên quan email)
  email?: string; // Email nhân viên
  department?: string; // Phòng ban (Department)
  companyId?: string; // Công ty liên quan (nếu có)
  lastWorkingDate?: string; // Ngày làm việc cuối cùng (offboarding)
  dueDate?: string; // Hạn hoàn thành
  scheduledAt?: string; // Giờ chạy tự động
  startedAt?: string;
  completedAt?: string;
  archivedAt?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface TicketTask {
  id: string;
  ticketId: string;
  title: string;
  taskType: TicketTaskType | string;
  status: TicketTaskStatus | string;
  action?: string; // Action n8n
  params?: Record<string, any>;
  result?: Record<string, any>;
  scheduledAt?: string;
  executedAt?: string;
  executedBy?: string;
  sortOrder?: number;
  createdAt: string;
  updatedAt: string;
}

export interface TicketAudit {
  id: string;
  ticketId: string;
  timestamp: string;
  action: string;
  performedBy?: string;
  details?: string;
}

export interface TicketDetail extends Ticket {
  tasks: TicketTask[];
  audit: TicketAudit[];
  auditHasMore?: boolean;
}

export interface TicketSummary {
  total: number;
  byStatus: { status: string; count: number }[];
  byCategory: { category: string; count: number }[];
  byPriority: { priority: string; count: number }[];
  byAssignee: { assignee: string; count: number }[];
  completedThisMonth: number;
  createdThisMonth: number;
  overdue: number;
}

// ============================================================================
// SETTINGS & ADMIN ACCOUNTS MODULE
// ============================================================================
export type AdminRole = 'user' | 'admin' | 'super_admin';
export type AdminStatus = 'ACTIVE' | 'INACTIVE';

export interface AdminAccount {
  id: string;
  workspaceId?: string;
  companyId?: string;
  username: string; // Tên đăng nhập
  fullName: string; // Họ và tên
  email: string; // Email
  phone?: string; // Số điện thoại
  role: AdminRole; // Cấp độ: user / admin / super_admin
  status: AdminStatus; // Trạng thái tài khoản
  mustChangePassword?: boolean;
  lastLogin?: string; // Lần đăng nhập cuối
  notes?: string; // Ghi chú
  createdAt: string;
  updatedAt: string;
}

export interface AuthSession {
  token: string;
  account: AdminAccount;
}

export interface SystemSetting {
  id: string;
  settingKey: string; // Khóa cài đặt
  settingValue: string; // Giá trị
  category: string; // Nhóm (GENERAL, SECURITY, NOTIFICATION, BACKUP)
  label: string; // Nhãn hiển thị
  description?: string; // Mô tả
  updatedAt: string;
}

export interface NotificationEvent {
  id: string;
  fingerprint: string;
  notificationType: string;
  payload: {
    title?: string;
    message?: string;
    severity?: string;
    source?: string;
    data?: Record<string, unknown>;
  };
  deliveredAt: string;
}

export interface AlertEvent {
  id: string;
  fingerprint: string;
  category: string;
  alertType: string;
  severity: string;
  title: string;
  message: string;
  source: string;
  status: 'OPEN' | 'RESOLVED' | string;
  payload?: Record<string, unknown>;
  detectedAt: string;
  lastSeenAt: string;
  resolvedAt?: string;
}

export interface BackupAudit {
  id: string;
  status: 'RUNNING' | 'SUCCESS' | 'FAILED' | 'RESTORED';
  backupFile?: string;
  sizeBytes?: number;
  startedAt: string;
  completedAt?: string;
  triggeredBy: string;
  errorMessage?: string;
}

export interface BackupFile {
  name: string;
  sizeBytes: number;
  modifiedAt: string;
}

export type OrganizationStatus = 'ACTIVE' | 'INACTIVE';

export interface Company {
  id: string;
  code: string;
  name: string;
  shortName: string;
  emailDomain: string;
  status: OrganizationStatus;
  createdAt: string;
  updatedAt: string;
}

export interface Site {
  id: string;
  companyId: string;
  code: string;
  name: string;
  address: string;
  status: OrganizationStatus;
  createdAt: string;
  updatedAt: string;
}

export interface Department {
  id: string;
  companyId: string;
  siteId?: string;
  code: string;
  name: string;
  status: OrganizationStatus;
  createdAt: string;
  updatedAt: string;
}

export type MailingListScope = 'COMPANY' | 'DEPARTMENT';

export interface MailingList {
  id: string;
  companyId: string;
  companyName?: string;
  name: string;
  emailAddress: string;
  scope: MailingListScope;
  departmentId?: string;
  departmentName?: string;
  memberCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface MailingListMember {
  id: string;
  mailingListId: string;
  userId?: string;
  externalEmailId?: string;
  email: string;
  displayName: string;
  department?: string;
  status: UserStatus | 'EXTERNAL';
  notes?: string;
  addedAt: string;
}

export interface MailingExternalEmail {
  id: string;
  email: string;
  displayName: string;
  notes: string;
  mailingLists: string[];
  mailingListIds: string[];
  createdAt: string;
  updatedAt: string;
}

export interface MailingEmailSearchResult {
  id: string;
  email: string;
  displayName: string;
  type: 'EMPLOYEE' | 'EXTERNAL';
  employeeId?: string;
  department?: string;
  status?: UserStatus | 'EXTERNAL';
  notes?: string;
  mailingLists: Pick<MailingList, 'id' | 'name' | 'emailAddress' | 'scope' | 'departmentName'>[];
}

// ============================================================================
// AI CHAT HISTORY (Audit lịch sử trò chuyện)
// ============================================================================
export interface ChatSession {
  id: string;
  sessionCode: string; // Mã phiên (CHAT-2026-0001)
  title: string; // Tiêu đề cuộc trò chuyện
  createdBy: string; // Người tạo
  messageCount: number; // Số tin nhắn
  createdAt: string;
  updatedAt: string;
}

export interface ChatMessage {
  id: string;
  sessionId: string;
  role: 'user' | 'assistant';
  content: string;
  toolCalls?: any;
  createdAt: string;
}

export interface WorkspaceQuotaStatus {
  workspaceId: string;
  limits: {
    maxAssets: number;
    maxUsers: number;
    maxLicenses: number;
    maxTickets: number;
    maxImportRows: number;
  };
  usage: {
    assets: number;
    users: number;
    licenses: number;
    tickets: number;
  };
}
