import type {
  AdminAccount,
  ArchivedAsset,
  BackupAudit,
  Company,
  Credential,
  Department,
  DeskPhone,
  DesktopPC,
  Laptop,
  LaptopRentalContract,
  Monitor,
  NetworkDevice,
  Site,
  SoftwareLicense,
  SystemSetting,
  SystemStats,
  TicketAudit,
  TicketDetail,
  TicketSummary,
  UserEmployee,
  Vendor
} from '../types';

const DEMO_STORAGE_KEY = 'it_asset_demo_state_v1';
const DEMO_SESSION_FLAG = 'it_asset_demo_mode';

export const DEMO_ACCOUNT: AdminAccount = {
  id: 'demo-super-admin',
  workspaceId: 'demo',
  username: 'demo_admin',
  fullName: 'CyberSMA Demo Admin',
  email: 'demo@cybersma.org',
  role: 'super_admin',
  status: 'ACTIVE',
  mustChangePassword: false,
  lastLogin: new Date().toISOString(),
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z'
};

export function isDemoMode(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const host = window.location.hostname.toLowerCase();
    if (host.startsWith('asset-demo.') || host.startsWith('demo-asset.')) return true;
    const path = window.location.pathname.toLowerCase();
    const params = new URLSearchParams(window.location.search);
    if (path === '/demo' || path.startsWith('/demo/') || params.get('demo') === '1') {
      sessionStorage.setItem(DEMO_SESSION_FLAG, '1');
      return true;
    }
    return sessionStorage.getItem(DEMO_SESSION_FLAG) === '1';
  } catch {
    return false;
  }
}

export function exitDemoMode(): void {
  if (typeof window === 'undefined') return;
  try {
    sessionStorage.removeItem(DEMO_SESSION_FLAG);
  } catch { /* ignore */ }
}

interface StoredDemoBackup {
  name: string;
  sizeBytes: number;
  modifiedAt: string;
  payloadJson: string;
}

interface DemoState {
  companies: Company[];
  sites: Site[];
  departments: Department[];
  users: UserEmployee[];
  rentalContracts: LaptopRentalContract[];
  laptops: Laptop[];
  pcs: DesktopPC[];
  monitors: Monitor[];
  deskPhones: DeskPhone[];
  networkDevices: NetworkDevice[];
  licenses: SoftwareLicense[];
  vendors: Vendor[];
  credentials: Credential[];
  tickets: TicketDetail[];
  archivedTickets: any[];
  archivedAssets: ArchivedAsset[];
  settings: SystemSetting[];
  backups: StoredDemoBackup[];
  backupAudit: BackupAudit[];
}

function isoDaysFromNow(days: number): string {
  const d = new Date(Date.now() + days * 86_400_000);
  return d.toISOString().slice(0, 10);
}

function createInitialDemoState(): DemoState {
  const now = new Date().toISOString();
  const c1 = 'demo-comp-cyb';
  const c2 = 'demo-comp-nex';
  const s1 = 'demo-site-hcm';
  const s2 = 'demo-site-hn';
  const dIt = 'demo-dept-it';
  const dEng = 'demo-dept-eng';
  const dMkt = 'demo-dept-mkt';
  const dHr = 'demo-dept-hr';
  const u1 = 'demo-user-1';
  const u2 = 'demo-user-2';
  const u3 = 'demo-user-3';
  const u4 = 'demo-user-4';
  const u5 = 'demo-user-5';
  const u6 = 'demo-user-6';
  const rc1 = 'demo-rc-1';

  const companies: Company[] = [
    { id: c1, code: 'CYB', name: 'CyberSMA Technology JSC', shortName: 'CyberSMA', emailDomain: 'cybersma.org', status: 'ACTIVE', createdAt: now, updatedAt: now },
    { id: c2, code: 'NEX', name: 'Nexa Digital Solutions', shortName: 'Nexa', emailDomain: 'nexa.demo', status: 'ACTIVE', createdAt: now, updatedAt: now }
  ];

  const sites: Site[] = [
    { id: s1, companyId: c1, code: 'HCM-HQ', name: 'Văn phòng TP.HCM — Tầng 8', address: 'Quận 1, TP. Hồ Chí Minh', status: 'ACTIVE', createdAt: now, updatedAt: now },
    { id: s2, companyId: c2, code: 'HN-BR', name: 'Chi nhánh Hà Nội', address: 'Cầu Giấy, Hà Nội', status: 'ACTIVE', createdAt: now, updatedAt: now }
  ];

  const departments: Department[] = [
    { id: dIt, companyId: c1, siteId: s1, code: 'IT', name: 'IT Operations', status: 'ACTIVE', createdAt: now, updatedAt: now },
    { id: dEng, companyId: c1, siteId: s1, code: 'ENG', name: 'Engineering', status: 'ACTIVE', createdAt: now, updatedAt: now },
    { id: dMkt, companyId: c1, siteId: s1, code: 'MKT', name: 'Marketing & Growth', status: 'ACTIVE', createdAt: now, updatedAt: now },
    { id: dHr, companyId: c2, siteId: s2, code: 'HR', name: 'Nhân sự & Hành chính', status: 'ACTIVE', createdAt: now, updatedAt: now }
  ];

  const users: UserEmployee[] = [
    { id: u1, employeeId: 'CYB001', username: 'an.nguyen', fullName: 'Nguyễn Minh An', email: 'an.nguyen@cybersma.org', phone: '0901234567', jobTitle: 'IT Manager', department: 'IT Operations', departmentId: dIt, companyId: c1, siteId: s1, nationality: 'VN', startDate: '2024-03-01', status: 'ACTIVE', notes: '', createdAt: now, updatedAt: now },
    { id: u2, employeeId: 'CYB002', username: 'linh.tran', fullName: 'Trần Thảo Linh', email: 'linh.tran@cybersma.org', phone: '0902345678', jobTitle: 'Senior Backend Engineer', department: 'Engineering', departmentId: dEng, companyId: c1, siteId: s1, nationality: 'VN', startDate: '2024-06-15', status: 'ACTIVE', notes: '', createdAt: now, updatedAt: now },
    { id: u3, employeeId: 'CYB003', username: 'huy.le', fullName: 'Lê Quốc Huy', email: 'huy.le@cybersma.org', phone: '0903456789', jobTitle: 'Frontend Lead', department: 'Engineering', departmentId: dEng, companyId: c1, siteId: s1, nationality: 'VN', startDate: '2025-01-10', status: 'ACTIVE', notes: '', createdAt: now, updatedAt: now },
    { id: u4, employeeId: 'CYB004', username: 'mai.pham', fullName: 'Phạm Ngọc Mai', email: 'mai.pham@cybersma.org', phone: '0904567890', jobTitle: 'Performance Marketer', department: 'Marketing & Growth', departmentId: dMkt, companyId: c1, siteId: s1, nationality: 'VN', startDate: '2025-04-01', status: 'ACTIVE', notes: '', createdAt: now, updatedAt: now },
    { id: u5, employeeId: 'NEX001', username: 'tuan.vo', fullName: 'Võ Anh Tuấn', email: 'tuan.vo@nexa.demo', phone: '0905678901', jobTitle: 'HR Generalist', department: 'Nhân sự & Hành chính', departmentId: dHr, companyId: c2, siteId: s2, nationality: 'VN', startDate: '2024-11-01', status: 'ACTIVE', notes: '', createdAt: now, updatedAt: now },
    { id: u6, employeeId: 'CYB005', username: 'khoa.do', fullName: 'Đỗ Đăng Khoa', email: 'khoa.do@cybersma.org', phone: '', jobTitle: 'Former Designer', department: 'Marketing & Growth', departmentId: dMkt, companyId: c1, siteId: s1, nationality: 'VN', startDate: '2023-05-01', status: 'INACTIVE', notes: 'Đã bàn giao đủ thiết bị khi nghỉ việc', createdAt: now, updatedAt: now }
  ];

  const rentalContracts: LaptopRentalContract[] = ([
    {
      id: rc1,
      contractNo: 'HD-THUE-2026-01',
      monthlyRentalCost: 1450000,
      rentalStartDate: '2026-01-01',
      rentalEndDate: isoDaysFromNow(22),
      modelRates: [{ model: 'ThinkPad X1 Carbon Gen 12', monthlyRentalCost: 1450000 }],
      laptopIds: ['demo-lap-4', 'demo-lap-5'],
      createdAt: now,
      updatedAt: now
    }
  ]) as unknown as LaptopRentalContract[];

  const laptops: Laptop[] = ([
    { id: 'demo-lap-1', serialNumber: 'C02YM4K8MD6R', ownershipType: 'PURCHASED', type: 'Laptop', brandName: 'Apple', model: 'MacBook Pro 14 M3 Pro', cpu: 'Apple M3 Pro', ram: '18GB', storage: '512GB SSD', macAddress: 'A4:83:E7:11:22:01', currentOs: 'macOS 15', officeVer: 'Google Workspace', purchaseDate: '2025-02-10', purchaseCost: 48500000, warrantyUntil: '2027-02-10', status: 'IN_USE', companyId: c1, siteId: s1, departmentId: dEng, department: 'Engineering', assignedUserId: u2, employeeName: 'Trần Thảo Linh', hoDate: '2025-02-12', returnDate: '', notes: '', createdAt: now, updatedAt: now },
    { id: 'demo-lap-2', serialNumber: 'DL-XPS-9340-02', ownershipType: 'PURCHASED', type: 'Laptop', brandName: 'Dell', model: 'XPS 13 9340', cpu: 'Core Ultra 7 155H', ram: '32GB', storage: '1TB SSD', macAddress: 'D8:9E:F3:22:33:02', currentOs: 'Windows 11 Pro', officeVer: 'Office 365', purchaseDate: '2025-05-01', purchaseCost: 41000000, warrantyUntil: '2028-05-01', status: 'IN_USE', companyId: c1, siteId: s1, departmentId: dIt, department: 'IT Operations', assignedUserId: u1, employeeName: 'Nguyễn Minh An', hoDate: '2025-05-03', returnDate: '', notes: '', createdAt: now, updatedAt: now },
    { id: 'demo-lap-3', serialNumber: 'AP-MBA-M3-03', ownershipType: 'PURCHASED', type: 'Laptop', brandName: 'Apple', model: 'MacBook Air 13 M3', cpu: 'Apple M3', ram: '16GB', storage: '512GB SSD', macAddress: 'A4:83:E7:33:44:03', currentOs: 'macOS 15', officeVer: '', purchaseDate: '2025-07-15', purchaseCost: 31500000, warrantyUntil: '2027-07-15', status: 'IN_STOCK', companyId: c1, siteId: s1, hoDate: '', returnDate: '', notes: 'Sẵn sàng cấp cho nhân sự mới', createdAt: now, updatedAt: now },
    { id: 'demo-lap-4', serialNumber: 'LN-X1C-RENT-01', ownershipType: 'RENTED', contractNo: 'HD-THUE-2026-01', rentalContractId: rc1, type: 'Laptop', brandName: 'Lenovo', model: 'ThinkPad X1 Carbon Gen 12', cpu: 'Core Ultra 7', ram: '16GB', storage: '512GB SSD', macAddress: '54:E1:AD:44:55:04', currentOs: 'Windows 11 Pro', officeVer: 'Office 365', purchaseDate: '2026-01-01', monthlyRentalCost: 1450000, rentalEndDate: isoDaysFromNow(22), status: 'IN_USE', companyId: c1, siteId: s1, departmentId: dMkt, department: 'Marketing & Growth', assignedUserId: u4, employeeName: 'Phạm Ngọc Mai', hoDate: '2026-01-05', returnDate: '', notes: '', createdAt: now, updatedAt: now },
    { id: 'demo-lap-5', serialNumber: 'LN-X1C-RENT-02', ownershipType: 'RENTED', contractNo: 'HD-THUE-2026-01', rentalContractId: rc1, type: 'Laptop', brandName: 'Lenovo', model: 'ThinkPad X1 Carbon Gen 12', cpu: 'Core Ultra 7', ram: '16GB', storage: '512GB SSD', macAddress: '54:E1:AD:55:66:05', currentOs: 'Windows 11 Pro', officeVer: 'Office 365', purchaseDate: '2026-01-01', monthlyRentalCost: 1450000, rentalEndDate: isoDaysFromNow(22), status: 'IN_USE', companyId: c2, siteId: s2, departmentId: dHr, department: 'Nhân sự & Hành chính', assignedUserId: u5, employeeName: 'Võ Anh Tuấn', hoDate: '2026-01-08', returnDate: '', notes: '', createdAt: now, updatedAt: now },
    { id: 'demo-lap-6', serialNumber: 'DL-LAT-5440-06', ownershipType: 'PURCHASED', type: 'Laptop', brandName: 'Dell', model: 'Latitude 5440', cpu: 'Core i5-1345U', ram: '16GB', storage: '512GB SSD', macAddress: 'D8:9E:F3:66:77:06', currentOs: 'Windows 11 Pro', officeVer: '', purchaseDate: '2024-08-20', purchaseCost: 23500000, warrantyUntil: '2027-08-20', status: 'MAINTENANCE', companyId: c1, siteId: s1, hoDate: '', returnDate: '', notes: 'Đang thay pin tại trung tâm bảo hành Dell', createdAt: now, updatedAt: now }
  ]) as unknown as Laptop[];

  const pcs: DesktopPC[] = ([
    { id: 'demo-pc-1', pcNumber: 'CYB-PC-001', type: 'Workstation', mainboard: 'ASUS ProArt B760', cpu: 'Intel Core i7-14700', ram: '32GB DDR5', storage: '1TB NVMe', macAddress: '04:D4:C4:11:00:01', currentOs: 'Windows 11 Pro', officeVer: 'Office 365', purchaseDate: '2025-01-12', hoDate: '2025-01-15', returnDate: '', status: 'IN_USE', companyId: c1, siteId: s1, departmentId: dEng, department: 'Engineering', assignedUserId: u3, employeeName: 'Lê Quốc Huy', notes: '', createdAt: now, updatedAt: now },
    { id: 'demo-pc-2', pcNumber: 'CYB-PC-002', type: 'Mini PC', mainboard: 'Intel NUC 13 Pro', cpu: 'Intel Core i5-1340P', ram: '16GB', storage: '512GB NVMe', macAddress: '04:D4:C4:11:00:02', currentOs: 'Ubuntu 24.04', officeVer: '', purchaseDate: '2025-03-20', hoDate: '', returnDate: '', status: 'IN_STOCK', companyId: c1, siteId: s1, notes: 'Máy dự phòng phòng họp', createdAt: now, updatedAt: now }
  ]) as unknown as DesktopPC[];

  const monitors: Monitor[] = ([
    { id: 'demo-mon-1', monitorNumber: 'CYB-MON-001', serialNumber: 'CN-0DELL-2723-01', type: 'Monitor', brandName: 'Dell', model: 'UltraSharp U2723QE', size: '27 inch', resolution: '4K UHD', purchaseDate: '2025-02-10', status: 'IN_USE', companyId: c1, siteId: s1, departmentId: dEng, department: 'Engineering', assignedUserId: u2, employeeName: 'Trần Thảo Linh', notes: '', createdAt: now, updatedAt: now },
    { id: 'demo-mon-2', monitorNumber: 'CYB-MON-002', serialNumber: 'CN-0DELL-2723-02', type: 'Monitor', brandName: 'Dell', model: 'UltraSharp U2723QE', size: '27 inch', resolution: '4K UHD', purchaseDate: '2025-01-12', status: 'IN_USE', companyId: c1, siteId: s1, departmentId: dEng, department: 'Engineering', assignedUserId: u3, employeeName: 'Lê Quốc Huy', notes: '', createdAt: now, updatedAt: now },
    { id: 'demo-mon-3', monitorNumber: 'CYB-MON-003', serialNumber: 'LG-27UP850-03', type: 'Monitor', brandName: 'LG', model: '27UP850N-W', size: '27 inch', resolution: '4K UHD', purchaseDate: '2025-06-01', status: 'IN_STOCK', companyId: c1, siteId: s1, notes: '', createdAt: now, updatedAt: now }
  ]) as unknown as Monitor[];

  const deskPhones: DeskPhone[] = ([
    { id: 'demo-dp-1', deviceCode: 'CYB-DP-001', model: 'Yealink SIP-T46U', macAddress: '80:5E:C0:01:01:01', phoneNumber: 'Ext 101', purchaseDate: '2024-05-01', status: 'IN_USE', companyId: c1, siteId: s1, departmentId: dIt, department: 'IT Operations', assignedUserId: u1, employeeName: 'Nguyễn Minh An', notes: '', createdAt: now, updatedAt: now },
    { id: 'demo-dp-2', deviceCode: 'CYB-DP-002', model: 'Yealink SIP-T33G', macAddress: '80:5E:C0:01:01:02', phoneNumber: 'Ext 102', purchaseDate: '2024-05-01', status: 'IN_STOCK', companyId: c1, siteId: s1, notes: '', createdAt: now, updatedAt: now }
  ]) as unknown as DeskPhone[];

  const networkDevices: NetworkDevice[] = [
    { id: 'demo-net-1', deviceCode: 'FW-HCM-01', deviceName: 'Core Firewall HQ', deviceType: 'FIREWALL', brandName: 'Fortinet', model: 'FortiGate 60F', serialNumber: 'FGT60F-DEMO-01', ipAddress: '10.0.0.1', macAddress: '00:09:0F:AA:BB:01', location: 'Server Rack Tầng 8', purchaseDate: '2024-01-15', warrantyUntil: '2027-01-15', price: 24500000, vendorName: 'FPT Telecom Enterprise', status: 'IN_USE', companyId: c1, siteId: s1, notes: '', createdAt: now, updatedAt: now },
    { id: 'demo-net-2', deviceCode: 'SW-HCM-01', deviceName: 'Access Switch 48P PoE', deviceType: 'SWITCH', brandName: 'Ubiquiti', model: 'UniFi Pro 48 PoE', serialNumber: 'USW48-DEMO-02', ipAddress: '10.0.0.10', macAddress: '74:83:C2:CC:DD:02', location: 'Server Rack Tầng 8', purchaseDate: '2024-02-20', warrantyUntil: '2027-02-20', price: 28900000, vendorName: 'Digiworld Rental Services', status: 'IN_USE', companyId: c1, siteId: s1, notes: '', createdAt: now, updatedAt: now }
  ];

  const licenses: SoftwareLicense[] = [
    { id: 'demo-lic-1', softwareName: 'Google Workspace Business Standard', serviceType: 'DIGITAL_SOFTWARE', licenseType: 'SUBSCRIPTION', billingCycle: 'ANNUAL', seatsTotal: 30, seatsUsed: 24, purchaseDate: '2026-01-01', expirationDate: isoDaysFromNow(14), price: 86400000, vendorName: 'Cloud Ace Vietnam', assignedTo: 'Toàn công ty', licenseKey: 'GWS-DEMO-2026', status: 'ACTIVE', companyId: c1, siteId: s1, notes: 'Sắp gia hạn kỳ mới', createdAt: now, updatedAt: now },
    { id: 'demo-lic-2', softwareName: 'Figma Organization', serviceType: 'DIGITAL_SOFTWARE', licenseType: 'SUBSCRIPTION', billingCycle: 'ANNUAL', seatsTotal: 8, seatsUsed: 6, purchaseDate: '2026-03-01', expirationDate: isoDaysFromNow(120), price: 42000000, vendorName: 'Figma Inc.', assignedTo: 'Design & Marketing', licenseKey: 'FIG-DEMO-2026', status: 'ACTIVE', companyId: c1, siteId: s1, notes: '', createdAt: now, updatedAt: now },
    { id: 'demo-lic-3', softwareName: 'JetBrains All Products Pack', serviceType: 'DIGITAL_SOFTWARE', licenseType: 'SUBSCRIPTION', billingCycle: 'ANNUAL', seatsTotal: 10, seatsUsed: 7, purchaseDate: '2026-02-01', expirationDate: isoDaysFromNow(180), price: 54000000, vendorName: 'JetBrains', assignedTo: 'Engineering', licenseKey: 'JB-DEMO-2026', status: 'ACTIVE', companyId: c1, siteId: s1, notes: '', createdAt: now, updatedAt: now }
  ];

  const vendors: Vendor[] = [
    { id: 'demo-vnd-1', vendorCode: 'VND-001', name: 'Digiworld Rental Services', vendorType: 'HARDWARE_SUPPLIER', contactPerson: 'Lê Minh Khôi', phone: '02839991111', email: 'b2b@digiworld.demo', address: 'Quận 3, TP. HCM', taxId: '0301234567', contractNumber: 'HD-THUE-2026-01', servicesProvided: 'Cho thuê Laptop doanh nghiệp & bảo hành tận nơi', supportHotline: '1900-6001', sla: 'Đổi máy dự phòng trong 4 giờ', status: 'ACTIVE', companyId: c1, notes: '', createdAt: now, updatedAt: now },
    { id: 'demo-vnd-2', vendorCode: 'VND-002', name: 'FPT Telecom Enterprise', vendorType: 'ISP_NETWORK', contactPerson: 'Trần Hữu Nghĩa', phone: '02873002222', email: 'enterprise@fpt.demo', address: 'Quận 7, TP. HCM', taxId: '0101778163', contractNumber: 'FPT-LL-2026', servicesProvided: 'Leased Line 500Mbps + IP tĩnh', supportHotline: '1900-6600', sla: '99.95% uptime', status: 'ACTIVE', companyId: c1, notes: '', createdAt: now, updatedAt: now }
  ];

  const credentials: Credential[] = [
    { id: 'demo-cred-1', title: '[DEMO] FortiGate 60F Admin', category: 'NETWORK', targetUrl: 'https://10.0.0.1:8443', username: 'netadmin_demo', password: 'Demo-Only-Not-Real-Password!', port: '8443', associatedDevice: 'FW-HCM-01', securityLevel: 'TOP_SECRET', notes: 'Dữ liệu mẫu trong chế độ Demo (bản thật mã hóa AES-256-GCM)', companyId: c1, siteId: s1, createdAt: now, updatedAt: now },
    { id: 'demo-cred-2', title: '[DEMO] UniFi Controller', category: 'NETWORK', targetUrl: 'https://unifi.demo.internal', username: 'unifi_ops', password: 'Demo-UniFi-Password-2026', port: '443', associatedDevice: 'SW-HCM-01', securityLevel: 'CONFIDENTIAL', notes: 'Tài khoản quản trị Wi-Fi văn phòng mẫu', companyId: c1, siteId: s1, createdAt: now, updatedAt: now }
  ];

  const tickets: TicketDetail[] = [
    {
      id: 'demo-tck-1',
      ticketCode: 'TCK-2026-0001',
      title: 'Onboarding: Chuẩn bị thiết bị cho nhân sự mới',
      description: 'Cấp phát MacBook Air M3 + màn hình LG 27" và tài khoản Google Workspace cho nhân viên Engineering mới.',
      category: 'USER',
      priority: 'HIGH',
      status: 'IN_PROGRESS',
      createdBy: 'HR Team',
      assignedTo: 'Nguyễn Minh An',
      companyId: c1,
      dueDate: isoDaysFromNow(2),
      createdAt: now,
      updatedAt: now,
      tasks: [
        { id: 'demo-task-1', ticketId: 'demo-tck-1', title: 'Cài đặt macOS, VPN và antivirus', taskType: 'MANUAL', status: 'DONE', sortOrder: 1, createdAt: now, updatedAt: now },
        { id: 'demo-task-2', ticketId: 'demo-tck-1', title: 'Gán Laptop AP-MBA-M3-03 và bàn giao', taskType: 'DEVICE', status: 'PENDING', sortOrder: 2, createdAt: now, updatedAt: now }
      ],
      audit: [
        { id: 'demo-aud-1', ticketId: 'demo-tck-1', timestamp: now, action: 'CREATE', performedBy: 'HR Team', details: 'Tạo ticket onboarding nhân sự mới' },
        { id: 'demo-aud-2', ticketId: 'demo-tck-1', timestamp: now, action: 'APPROVE', performedBy: 'Nguyễn Minh An', details: 'Duyệt và bắt đầu xử lý ticket' }
      ],
      auditHasMore: false
    },
    {
      id: 'demo-tck-2',
      ticketCode: 'TCK-2026-0002',
      title: 'Bảo trì pin Dell Latitude 5440',
      description: 'Theo dõi phiếu bảo hành thay pin cho máy DL-LAT-5440-06.',
      category: 'HARDWARE',
      priority: 'MEDIUM',
      status: 'DRAFT',
      createdBy: 'Nguyễn Minh An',
      assignedTo: 'Nguyễn Minh An',
      companyId: c1,
      dueDate: isoDaysFromNow(5),
      createdAt: now,
      updatedAt: now,
      tasks: [
        { id: 'demo-task-3', ticketId: 'demo-tck-2', title: 'Nhận lại máy từ trung tâm bảo hành và kiểm tra', taskType: 'MANUAL', status: 'PENDING', sortOrder: 1, createdAt: now, updatedAt: now }
      ],
      audit: [
        { id: 'demo-aud-3', ticketId: 'demo-tck-2', timestamp: now, action: 'CREATE', performedBy: 'Nguyễn Minh An', details: 'Mở phiếu theo dõi bảo trì' }
      ],
      auditHasMore: false
    }
  ];

  const settings: SystemSetting[] = [
    { id: 'demo-set-1', settingKey: 'company_name', settingValue: 'CyberSMA Demo Workspace', category: 'GENERAL', label: 'Tên tổ chức', description: 'Tên hiển thị trong workspace Demo', updatedAt: now },
    { id: 'demo-set-2', settingKey: 'session_timeout_minutes', settingValue: '60', category: 'SECURITY', label: 'Thời gian hết phiên (phút)', description: 'Tự đăng xuất sau thời gian không hoạt động', updatedAt: now },
    { id: 'demo-set-3', settingKey: 'backup_frequency', settingValue: 'daily', category: 'BACKUP', label: 'Tần suất sao lưu', description: 'Tần suất snapshot workspace', updatedAt: now },
    { id: 'demo-set-4', settingKey: 'backup_time', settingValue: '22:00', category: 'BACKUP', label: 'Giờ sao lưu', description: 'Khung giờ tạo snapshot', updatedAt: now }
  ];

  return {
    companies,
    sites,
    departments,
    users,
    rentalContracts,
    laptops,
    pcs,
    monitors,
    deskPhones,
    networkDevices,
    licenses,
    vendors,
    credentials,
    tickets,
    archivedTickets: [],
    archivedAssets: [],
    settings,
    backups: [],
    backupAudit: []
  };
}

function loadDemoState(): DemoState {
  try {
    const raw = localStorage.getItem(DEMO_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<DemoState>;
      if (parsed && Array.isArray(parsed.companies) && Array.isArray(parsed.laptops)) {
        return { ...createInitialDemoState(), ...parsed };
      }
    }
  } catch { /* fallback to seed */ }
  const initial = createInitialDemoState();
  saveDemoState(initial);
  return initial;
}

function saveDemoState(state: DemoState): void {
  try {
    localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(state));
  } catch { /* ignore storage quota errors */ }
}

export function resetDemoData(): void {
  const fresh = createInitialDemoState();
  saveDemoState(fresh);
}

function jsonRes(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' }
  });
}

function computeStats(state: DemoState): SystemStats {
  const now = Date.now();
  const in30Days = now + 30 * 86_400_000;
  const expiringLicenses = state.licenses.filter(l => {
    if (!l.expirationDate || l.status !== 'ACTIVE') return false;
    const t = new Date(l.expirationDate).getTime();
    return Number.isFinite(t) && t <= in30Days;
  }).length;
  const maintenanceCount = [...state.laptops, ...state.pcs, ...state.monitors, ...state.deskPhones, ...state.networkDevices]
    .filter(item => item.status === 'MAINTENANCE').length;
  const rentedLaptops = state.laptops.filter(l => l.ownershipType === 'RENTED');
  const monthlyRentalTotal = rentedLaptops.reduce((sum, l) => sum + Number(l.monthlyRentalCost || 0), 0);

  return {
    laptops: {
      total: state.laptops.length,
      inUse: state.laptops.filter(l => l.status === 'IN_USE').length,
      inStock: state.laptops.filter(l => l.status === 'IN_STOCK').length,
      maintenance: state.laptops.filter(l => l.status === 'MAINTENANCE').length,
      purchased: state.laptops.filter(l => l.ownershipType !== 'RENTED').length,
      rented: rentedLaptops.length,
      monthlyRentalCost: monthlyRentalTotal
    },
    pcs: {
      total: state.pcs.length,
      inUse: state.pcs.filter(p => p.status === 'IN_USE').length,
      inStock: state.pcs.filter(p => p.status === 'IN_STOCK').length
    },
    monitors: {
      total: state.monitors.length,
      inUse: state.monitors.filter(m => m.status === 'IN_USE').length,
      inStock: state.monitors.filter(m => m.status === 'IN_STOCK').length
    },
    deskPhones: {
      total: state.deskPhones.length,
      inUse: state.deskPhones.filter(d => d.status === 'IN_USE').length,
      inStock: state.deskPhones.filter(d => d.status === 'IN_STOCK').length
    },
    users: {
      total: state.users.length,
      active: state.users.filter(u => u.status === 'ACTIVE').length,
      inactive: state.users.filter(u => u.status === 'INACTIVE').length
    },
    networkDevices: {
      total: state.networkDevices.length,
      inUse: state.networkDevices.filter(n => n.status === 'IN_USE').length
    },
    licenses: {
      total: state.licenses.length,
      active: state.licenses.filter(l => l.status === 'ACTIVE').length,
      expiringSoon: expiringLicenses
    },
    vendors: { total: state.vendors.length },
    credentials: { total: state.credentials.length },
    alerts: {
      expiringLicenses,
      maintenanceDevices: maintenanceCount,
      overdueTickets: 0
    },
    recentLogs: []
  } as unknown as SystemStats;
}

function computeTicketSummary(state: DemoState): TicketSummary {
  const active = state.tickets.filter(t => t.status !== 'ARCHIVED');
  const countBy = <T extends string>(items: T[]) => {
    const map = new Map<T, number>();
    for (const item of items) map.set(item, (map.get(item) || 0) + 1);
    return [...map.entries()];
  };
  return {
    total: active.length,
    byStatus: countBy(active.map(t => t.status)).map(([status, count]) => ({ status, count })),
    byCategory: countBy(active.map(t => t.category)).map(([category, count]) => ({ category, count })),
    byPriority: countBy(active.map(t => t.priority)).map(([priority, count]) => ({ priority, count })),
    byAssignee: countBy(active.map(t => t.assignedTo || 'Chưa phân công')).map(([assignee, count]) => ({ assignee, count })),
    completedThisMonth: active.filter(t => t.status === 'COMPLETED').length,
    createdThisMonth: active.length,
    overdue: 0
  };
}

function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

async function parseBody(init?: RequestInit): Promise<any> {
  if (!init?.body) return {};
  if (typeof init.body === 'string') {
    try { return JSON.parse(init.body); } catch { return init.body; }
  }
  if (init.body instanceof Blob) {
    const text = await init.body.text();
    try { return JSON.parse(text); } catch { return text; }
  }
  return {};
}

export async function handleDemoApiRequest(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const rawUrl = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
  const url = new URL(rawUrl, window.location.origin);
  const path = url.pathname;
  const method = (init.method || 'GET').toUpperCase();
  const state = loadDemoState();
  const now = new Date().toISOString();

  // Health & Auth & Quota
  if (path === '/api/health') {
    return jsonRes({ status: 'ok', product: 'it-asset', contractVersion: '1', deploymentStatus: 'active', timestamp: now, db: 'Demo Sandbox (Browser)' });
  }
  if (path === '/api/auth/mode') return jsonRes({ mode: 'local' });
  if (path === '/api/auth/me') return jsonRes(DEMO_ACCOUNT);
  if (path === '/api/auth/logout') return jsonRes({ success: true });
  if (path === '/api/workspace/quota') {
    return jsonRes({
      workspaceId: 'demo',
      limits: { maxAssets: 200, maxUsers: 100, maxLicenses: 50, maxTickets: 200, maxImportRows: 100 },
      usage: {
        assets: state.laptops.length + state.pcs.length + state.monitors.length + state.deskPhones.length + state.networkDevices.length,
        users: state.users.length,
        licenses: state.licenses.length,
        tickets: state.tickets.filter(t => t.status !== 'ARCHIVED').length
      }
    });
  }
  if (path === '/api/stats') return jsonRes(computeStats(state));

  // Generic CRUD helper for collections
  const handleCollection = <T extends { id: string }>(
    base: string,
    key: keyof DemoState,
    prefix: string,
    extraTransform?: (body: any) => Partial<T>
  ): Response | null => {
    const list = state[key] as unknown as T[];
    if (path === base && method === 'GET') return jsonRes(list);
    if (path === base && method === 'POST') {
      return null; // handled asynchronously below
    }
    const idMatch = path.match(new RegExp(`^${base.replace(/\//g, '\\/')}/([^/]+)$`));
    if (idMatch && method === 'GET') {
      const found = list.find(item => item.id === idMatch[1]);
      return found ? jsonRes(found) : jsonRes({ error: 'Không tìm thấy bản ghi' }, 404);
    }
    void extraTransform;
    return null;
  };

  const crudMap: Array<{ base: string; key: keyof DemoState; prefix: string }> = [
    { base: '/api/companies', key: 'companies', prefix: 'demo-comp' },
    { base: '/api/sites', key: 'sites', prefix: 'demo-site' },
    { base: '/api/departments', key: 'departments', prefix: 'demo-dept' },
    { base: '/api/users', key: 'users', prefix: 'demo-user' },
    { base: '/api/laptops', key: 'laptops', prefix: 'demo-lap' },
    { base: '/api/laptop-rental-contracts', key: 'rentalContracts', prefix: 'demo-rc' },
    { base: '/api/pcs', key: 'pcs', prefix: 'demo-pc' },
    { base: '/api/monitors', key: 'monitors', prefix: 'demo-mon' },
    { base: '/api/desk-phones', key: 'deskPhones', prefix: 'demo-dp' },
    { base: '/api/network-devices', key: 'networkDevices', prefix: 'demo-net' },
    { base: '/api/licenses', key: 'licenses', prefix: 'demo-lic' },
    { base: '/api/vendors', key: 'vendors', prefix: 'demo-vnd' },
    { base: '/api/credentials', key: 'credentials', prefix: 'demo-cred' }
  ];

  for (const entry of crudMap) {
    const readRes = handleCollection(entry.base, entry.key, entry.prefix);
    if (readRes) return readRes;

    const list = state[entry.key] as any[];
    if (path === entry.base && method === 'POST') {
      const body = await parseBody(init);
      const created = { id: uid(entry.prefix), ...body, createdAt: now, updatedAt: now };
      list.unshift(created);
      saveDemoState(state);
      return jsonRes(created, 201);
    }
    const idMatch = path.match(new RegExp(`^${entry.base.replace(/\//g, '\\/')}/([^/]+)$`));
    if (idMatch) {
      const id = decodeURIComponent(idMatch[1]);
      const index = list.findIndex(item => item.id === id);
      if (method === 'PUT') {
        if (index < 0) return jsonRes({ error: 'Không tìm thấy bản ghi' }, 404);
        const body = await parseBody(init);
        list[index] = { ...list[index], ...body, id, updatedAt: now };
        saveDemoState(state);
        return jsonRes(list[index]);
      }
      if (method === 'DELETE') {
        if (index < 0) return jsonRes({ error: 'Không tìm thấy bản ghi' }, 404);
        list.splice(index, 1);
        saveDemoState(state);
        return jsonRes({ success: true });
      }
    }
  }

  // Handover & Return (Demo parity)
  if ((path === '/api/assign' || path === '/api/return') && method === 'POST') {
    const body = await parseBody(init);
    const keyMap: Record<string, keyof DemoState> = {
      laptop: 'laptops',
      pc: 'pcs',
      monitor: 'monitors',
      desk_phone: 'deskPhones'
    };
    const collectionKey = keyMap[String(body.assetType || '')];
    if (!collectionKey) return jsonRes({ error: 'Loại tài sản không hợp lệ' }, 400);
    const list = state[collectionKey] as any[];
    const idx = list.findIndex(item => item.id === body.assetId);
    if (idx < 0) return jsonRes({ error: 'Không tìm thấy thiết bị' }, 404);
    const today = now.slice(0, 10);
    const hasDates = body.assetType === 'laptop' || body.assetType === 'pc';
    list[idx] = path === '/api/assign'
      ? {
          ...list[idx],
          assignedUserId: body.assignedUserId || null,
          employeeName: body.employeeName || '',
          department: body.department || '',
          status: 'IN_USE',
          ...(body.notes !== undefined ? { notes: body.notes } : {}),
          ...(hasDates ? { hoDate: body.hoDate || today, returnDate: '' } : {}),
          updatedAt: now
        }
      : {
          ...list[idx],
          assignedUserId: null,
          employeeName: '',
          department: 'Kho IT (IT Inventory)',
          status: 'IN_STOCK',
          ...(body.notes !== undefined ? { notes: body.notes } : {}),
          ...(hasDates ? { returnDate: body.returnDate || today } : {}),
          updatedAt: now
        };
    saveDemoState(state);
    return jsonRes({ success: true, data: list[idx] });
  }

  // Lifecycle, changes & reports (Demo parity)
  if (/^\/api\/assets\/[^/]+\/[^/]+\/(lifecycle|changes)$/.test(path) && method === 'GET') {
    return jsonRes([]);
  }
  if (path === '/api/reports/laptops/cost' && method === 'GET') {
    const month = url.searchParams.get('month') || now.slice(0, 7);
    return jsonRes({ month, daysInMonth: 30, coveredDays: 0, totalCost: 0, rows: [], departmentRows: [] });
  }
  const reportAsOfMatch = path.match(/^\/api\/reports\/assets\/([^/]+)\/as-of$/);
  if (reportAsOfMatch && method === 'GET') {
    const keyMap: Record<string, keyof DemoState> = { user: 'users', pc: 'pcs', monitor: 'monitors', desk_phone: 'deskPhones', laptop: 'laptops' };
    const list = (state[keyMap[reportAsOfMatch[1]]] as any[]) || [];
    return jsonRes(list.map(item => ({ ...item, assetId: item.id, snapshotDataAvailable: false })));
  }

  // Tickets
  if (path === '/api/tickets/summary') return jsonRes(computeTicketSummary(state));
  if (path === '/api/tickets/assignees') {
    return jsonRes([{ id: DEMO_ACCOUNT.id, username: DEMO_ACCOUNT.username, fullName: DEMO_ACCOUNT.fullName }]);
  }
  if (path === '/api/tickets/device-locks') return jsonRes([]);
  if (path === '/api/tickets/archive') return jsonRes(state.archivedTickets);
  if (path === '/api/tickets/agent/employees' && method === 'GET') {
    const kw = (url.searchParams.get('keyword') || '').toLowerCase();
    return jsonRes(state.users.filter(u => !kw || `${u.employeeId} ${u.fullName} ${u.email}`.toLowerCase().includes(kw)));
  }
  if (path === '/api/tickets/agent' && method === 'POST') {
    const body = await parseBody(init);
    const id = uid('demo-tck');
    const code = `TCK-2026-${String(state.tickets.length + 1).padStart(4, '0')}`;
    const created: TicketDetail = {
      id,
      ticketCode: code,
      title: body.template === 'RESIGN' ? `Nghỉ việc: ${body.fullName || ''}` : `Onboarding: ${body.fullName || ''}`,
      description: body.description || 'Ticket tự động (Demo)',
      category: 'USER',
      priority: body.priority || 'MEDIUM',
      status: 'DRAFT',
      createdBy: body.createdBy || DEMO_ACCOUNT.fullName,
      assignedTo: DEMO_ACCOUNT.fullName,
      createdAt: now,
      updatedAt: now,
      tasks: [],
      audit: [{ id: uid('demo-aud'), ticketId: id, timestamp: now, action: 'CREATE', performedBy: DEMO_ACCOUNT.fullName, details: 'Tạo ticket tự động trong Demo' }],
      auditHasMore: false
    };
    state.tickets.unshift(created);
    saveDemoState(state);
    return jsonRes(created, 201);
  }
  if (path === '/api/tickets/agent/assets') {
    return jsonRes({
      laptops: state.laptops.filter(l => l.status === 'IN_STOCK').map(l => ({ id: l.id, code: l.serialNumber, model: l.model, brand: l.brandName, companyId: l.companyId })),
      pcs: state.pcs.filter(p => p.status === 'IN_STOCK').map(p => ({ id: p.id, code: p.pcNumber, model: p.mainboard, brand: p.type, companyId: p.companyId })),
      monitors: state.monitors.filter(m => m.status === 'IN_STOCK').map(m => ({ id: m.id, code: m.monitorNumber, model: m.model, brand: m.brandName, companyId: m.companyId })),
      deskPhones: state.deskPhones.filter(d => d.status === 'IN_STOCK').map(d => ({ id: d.id, code: d.deviceCode, extension: d.phoneNumber, model: d.model, brand: d.model, companyId: d.companyId })),
      companies: state.companies.map(({ id, code, emailDomain }) => ({ id, code, emailDomain }))
    });
  }
  if (path === '/api/tickets' && method === 'GET') {
    return jsonRes(state.tickets.filter(t => t.status !== 'ARCHIVED'));
  }
  if (path === '/api/tickets' && method === 'POST') {
    const body = await parseBody(init);
    const id = uid('demo-tck');
    const code = `TCK-2026-${String(state.tickets.length + 1).padStart(4, '0')}`;
    const created: TicketDetail = {
      id,
      ticketCode: code,
      title: body.title || 'Ticket mới',
      description: body.description || '',
      category: body.category || 'OTHER',
      priority: body.priority || 'MEDIUM',
      status: body.status || 'DRAFT',
      createdBy: body.createdBy || DEMO_ACCOUNT.fullName,
      assignedTo: body.assignedTo || DEMO_ACCOUNT.fullName,
      companyId: body.companyId || state.companies[0]?.id,
      createdAt: now,
      updatedAt: now,
      tasks: (Array.isArray(body.tasks) ? body.tasks : []).map((task: any, idx: number) => ({
        id: uid('demo-task'),
        ticketId: id,
        title: task.title || 'Công việc',
        taskType: task.taskType || 'MANUAL',
        status: 'PENDING',
        sortOrder: idx + 1,
        createdAt: now,
        updatedAt: now
      })),
      audit: [{ id: uid('demo-aud'), ticketId: id, timestamp: now, action: 'CREATE', performedBy: DEMO_ACCOUNT.fullName, details: 'Tạo ticket trong chế độ Demo' }],
      auditHasMore: false
    };
    state.tickets.unshift(created);
    saveDemoState(state);
    return jsonRes(created, 201);
  }
  const ticketAuditMatch = path.match(/^\/api\/tickets\/([^/]+)\/audit$/);
  if (ticketAuditMatch && method === 'GET') {
    const ticket = state.tickets.find(t => t.id === ticketAuditMatch[1]);
    if (!ticket) return jsonRes({ error: 'Không tìm thấy ticket' }, 404);
    const offset = Number(url.searchParams.get('offset') ?? 0);
    const items: TicketAudit[] = ticket.audit.slice(offset, offset + 50);
    return jsonRes({ items, hasMore: offset + 50 < ticket.audit.length });
  }
  const ticketActionMatch = path.match(/^\/api\/tickets\/([^/]+)\/(approve|complete|archive)$/);
  if (ticketActionMatch && method === 'POST') {
    const ticket = state.tickets.find(t => t.id === ticketActionMatch[1]);
    if (!ticket) return jsonRes({ error: 'Không tìm thấy ticket' }, 404);
    const action = ticketActionMatch[2];
    ticket.status = action === 'approve' ? 'IN_PROGRESS' : action === 'complete' ? 'COMPLETED' : 'ARCHIVED';
    ticket.updatedAt = now;
    ticket.audit.push({ id: uid('demo-aud'), ticketId: ticket.id, timestamp: now, action: action.toUpperCase(), performedBy: DEMO_ACCOUNT.fullName, details: `Chuyển trạng thái sang ${ticket.status}` });
    saveDemoState(state);
    return jsonRes(action === 'archive' ? { success: true, message: 'Đã lưu trữ ticket' } : ticket);
  }
  const ticketIdMatch = path.match(/^\/api\/tickets\/([^/]+)$/);
  if (ticketIdMatch) {
    const ticket = state.tickets.find(t => t.id === ticketIdMatch[1]);
    if (!ticket) return jsonRes({ error: 'Không tìm thấy ticket' }, 404);
    if (method === 'GET') return jsonRes(ticket);
    if (method === 'PUT') {
      const body = await parseBody(init);
      Object.assign(ticket, body, { updatedAt: now });
      saveDemoState(state);
      return jsonRes(ticket);
    }
  }

  // Excel Batch Import
  if (path === '/api/import' && method === 'POST') {
    const body = await parseBody(init);
    const tableKeyMap: Record<string, keyof DemoState> = {
      users: 'users',
      laptops: 'laptops',
      pcs: 'pcs',
      desktop_pcs: 'pcs',
      monitors: 'monitors',
      desk_phones: 'deskPhones'
    };
    const targetKey = tableKeyMap[String(body.table || '')];
    if (!targetKey || !Array.isArray(body.data)) {
      return jsonRes({ error: 'Dữ liệu nhập không hợp lệ' }, 400);
    }
    const targetList = state[targetKey] as any[];
    for (const row of body.data) {
      targetList.unshift({ id: uid('demo-imp'), ...row, createdAt: now, updatedAt: now });
    }
    saveDemoState(state);
    return jsonRes({ success: true, count: body.data.length, errors: [] });
  }

  // Demo Backups (in-browser JSON snapshots)
  if (path === '/api/backups/files' && method === 'GET') {
    return jsonRes(state.backups.map(({ name, sizeBytes, modifiedAt }) => ({ name, sizeBytes, modifiedAt })));
  }
  if (path === '/api/backups/audit' && method === 'GET') {
    return jsonRes(state.backupAudit);
  }
  if (path === '/api/backups/now' && method === 'POST') {
    const name = `it-asset-demo-${now.replace(/[-:]/g, '').slice(0, 15)}Z.json`;
    const snapshot = {
      format: 'cybersma-it-asset-workspace-backup',
      formatVersion: 1,
      product: 'it-asset',
      workspaceId: 'demo',
      exportedAt: now,
      exportedBy: DEMO_ACCOUNT.email,
      tables: {
        companies: state.companies,
        sites: state.sites,
        departments: state.departments,
        users: state.users,
        laptops: state.laptops,
        desktop_pcs: state.pcs,
        monitors: state.monitors,
        desk_phones: state.deskPhones,
        network_devices: state.networkDevices,
        software_licenses: state.licenses,
        third_party_vendors: state.vendors
      }
    };
    const payloadJson = JSON.stringify(snapshot, null, 2);
    const sizeBytes = new TextEncoder().encode(payloadJson).byteLength;
    state.backups.unshift({ name, sizeBytes, modifiedAt: now, payloadJson });
    state.backups = state.backups.slice(0, 3);
    state.backupAudit.unshift({ id: uid('demo-bka'), backupFile: name, status: 'SUCCESS', triggeredBy: DEMO_ACCOUNT.email || 'demo', sizeBytes, startedAt: now, completedAt: now });
    saveDemoState(state);
    return jsonRes({ name, sizeBytes }, 201);
  }
  const backupFileMatch = path.match(/^\/api\/backups\/files\/([^/]+)$/);
  if (backupFileMatch && method === 'GET') {
    const file = state.backups.find(b => b.name === decodeURIComponent(backupFileMatch[1]));
    if (!file) return jsonRes({ error: 'Không tìm thấy file backup' }, 404);
    return new Response(file.payloadJson, {
      status: 200,
      headers: { 'Content-Type': 'application/json; charset=utf-8' }
    });
  }
  const backupRestoreMatch = path.match(/^\/api\/backups\/restore\/([^/]+)$/);
  if (backupRestoreMatch && method === 'POST') {
    const file = state.backups.find(b => b.name === decodeURIComponent(backupRestoreMatch[1]));
    if (!file) return jsonRes({ error: 'Không tìm thấy file backup' }, 404);
    const parsed = JSON.parse(file.payloadJson);
    if (parsed.tables) {
      state.companies = parsed.tables.companies || state.companies;
      state.sites = parsed.tables.sites || state.sites;
      state.departments = parsed.tables.departments || state.departments;
      state.users = parsed.tables.users || state.users;
      state.laptops = parsed.tables.laptops || state.laptops;
      state.pcs = parsed.tables.desktop_pcs || state.pcs;
      state.monitors = parsed.tables.monitors || state.monitors;
      state.deskPhones = parsed.tables.desk_phones || state.deskPhones;
      state.networkDevices = parsed.tables.network_devices || state.networkDevices;
      state.licenses = parsed.tables.software_licenses || state.licenses;
      state.vendors = parsed.tables.third_party_vendors || state.vendors;
    }
    state.backupAudit.unshift({ id: uid('demo-bka'), backupFile: file.name, status: 'RESTORED', triggeredBy: DEMO_ACCOUNT.email || 'demo', sizeBytes: file.sizeBytes, startedAt: now, completedAt: now });
    saveDemoState(state);
    return jsonRes({ success: true, message: `Đã khôi phục bản backup Demo ${file.name}` });
  }

  // Settings, Accounts, Archive, Misc read endpoints
  if (path === '/api/settings' && method === 'GET') return jsonRes(state.settings);
  if (path === '/api/settings' && method === 'PUT') {
    const body = await parseBody(init);
    if (Array.isArray(body.settings)) {
      for (const item of body.settings) {
        const existing = state.settings.find(s => s.settingKey === item.settingKey);
        if (existing) { existing.settingValue = String(item.settingValue); existing.updatedAt = now; }
      }
      saveDemoState(state);
    }
    return jsonRes(state.settings);
  }
  if (path === '/api/admin/accounts' && method === 'GET') return jsonRes([DEMO_ACCOUNT]);
  if (path === '/api/archive' && method === 'GET') return jsonRes(state.archivedAssets);
  if (path === '/api/audit-logs' && method === 'GET') {
    return jsonRes({ items: [], total: 0, page: 1, limit: 25 });
  }
  if (path === '/api/notifications' || path === '/api/alerts' || path === '/api/alert-events' || path === '/api/mailing-lists' || path === '/api/mailing-lists/search' || path === '/api/mailing-external-emails' || path === '/api/seat-maps' || path === '/api/chat-sessions') {
    return jsonRes([]);
  }
  if (path === '/api/mcp/tools' && method === 'GET') {
    return jsonRes({ tools: [{ name: 'get_workspace_overview', description: 'Demo workspace overview', inputSchema: { type: 'object', properties: {} } }] });
  }
  if (path === '/api/ai/copilot' && method === 'POST') {
    return jsonRes({
      reply: `**Demo AI Copilot:** Workspace demo hiện có **${state.laptops.length} laptop**, **${state.pcs.length} PC**, **${state.monitors.length} màn hình**, **${state.users.length} nhân sự** và **${state.tickets.length} ticket**.`,
      toolCallsExecuted: [{ tool: 'get_workspace_overview', summary: 'Demo sandbox snapshot' }]
    });
  }

  // Safe default fallback for any secondary endpoint in Demo mode
  return jsonRes(method === 'GET' ? [] : { success: true });
}
