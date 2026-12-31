import type {
  DeskPhone,
  DesktopPC,
  Laptop,
  Monitor,
  UserEmployee,
  NetworkDevice,
  SoftwareLicense,
  Vendor
} from '../../src/types.js';
import type { SqlDatabase, SqlValue } from './sql-database.js';

export type PortableLaptop = Laptop & { departmentId?: string };

type TimestampInput<T> = Omit<Partial<T>, 'ticketLock'> & {
  id?: string;
  createdAt?: string;
  updatedAt?: string;
};

export type EmployeeInput = TimestampInput<UserEmployee> & Pick<UserEmployee, 'employeeId'>;
export type LaptopInput = TimestampInput<PortableLaptop> & Pick<Laptop, 'serialNumber'>;
export type DesktopPCInput = TimestampInput<DesktopPC> & Pick<DesktopPC, 'pcNumber'>;
export type MonitorInput = TimestampInput<Monitor> & Pick<Monitor, 'monitorNumber'>;
export type DeskPhoneInput = TimestampInput<DeskPhone> & Pick<DeskPhone, 'deviceCode'>;

export interface InventoryFilter {
  search?: string;
  status?: string;
  department?: string;
  brand?: string;
  companyId?: string;
  siteId?: string;
  departmentId?: string;
  assignedUserId?: string;
  deviceType?: string;
  vendorType?: string;
  category?: string;
  securityLevel?: string;
}

export class InventoryValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InventoryValidationError';
  }
}

export class InventoryDuplicateError extends Error {
  constructor(readonly field: string) {
    super(`${field} already exists`);
    this.name = 'InventoryDuplicateError';
  }
}

type FieldKind = 'text' | 'date' | 'number' | 'boolean' | 'enum' | 'timestamp';

interface Field {
  key: string;
  column: string;
  kind: FieldKind;
  notNull?: boolean;
  requiredOutput?: boolean;
  enumValues?: readonly string[];
  minimum?: number;
  maxLength?: number;
}

interface Entity {
  table: string;
  businessKey: string;
  defaultStatus?: string;
  defaults?: Record<string, unknown>;
  fields: readonly Field[];
}

const userStatuses = ['ACTIVE', 'INACTIVE', 'ON_LEAVE'] as const;
const assetStatuses = ['IN_USE', 'IN_STOCK', 'MAINTENANCE', 'BROKEN', 'DISPOSED'] as const;
const ownershipTypes = ['PURCHASED', 'RENTED'] as const;

const field = (
  key: string,
  column: string,
  kind: FieldKind = 'text',
  options: Omit<Field, 'key' | 'column' | 'kind'> = {}
): Field => ({ key, column, kind, ...options });

const commonFields = [
  field('id', 'id', 'text', { notNull: true, requiredOutput: true }),
  field('companyId', 'company_id'),
  field('siteId', 'site_id'),
  field('createdAt', 'created_at', 'timestamp', { notNull: true, requiredOutput: true }),
  field('updatedAt', 'updated_at', 'timestamp', { notNull: true, requiredOutput: true })
] as const;

const userEntity: Entity = {
  table: 'users',
  businessKey: 'employeeId',
  defaultStatus: 'ACTIVE',
  fields: [
    ...commonFields.slice(0, 3),
    field('departmentId', 'department_id'),
    field('employeeId', 'employee_id', 'text', { notNull: true, requiredOutput: true }),
    field('username', 'username', 'text', { requiredOutput: true }),
    field('fullName', 'full_name', 'text', { requiredOutput: true }),
    field('email', 'email', 'text', { requiredOutput: true }),
    field('phone', 'phone', 'text', { requiredOutput: true }),
    field('jobTitle', 'job_title', 'text', { requiredOutput: true }),
    field('department', 'department', 'text', { requiredOutput: true }),
    field('nationality', 'nationality', 'text', { maxLength: 64 }),
    field('startDate', 'start_date', 'date'),
    field('status', 'status', 'enum', { notNull: true, requiredOutput: true, enumValues: userStatuses }),
    field('notes', 'notes', 'text', { requiredOutput: true }),
    ...commonFields.slice(3)
  ]
};

const laptopEntity: Entity = {
  table: 'laptops',
  businessKey: 'serialNumber',
  defaultStatus: 'IN_STOCK',
  defaults: { ownershipType: 'PURCHASED', rentalPriceOverride: false },
  fields: [
    ...commonFields.slice(0, 3),
    field('departmentId', 'department_id'),
    field('assignedUserId', 'assigned_user_id'),
    field('serialNumber', 'serial_number', 'text', { requiredOutput: true }),
    field('contractNo', 'contract_no'),
    field('rentalContractId', 'rental_contract_id'),
    field('type', 'asset_type', 'text', { requiredOutput: true }),
    field('ownershipType', 'ownership_type', 'enum', { notNull: true, enumValues: ownershipTypes }),
    field('purchaseDate', 'purchase_date', 'date', { requiredOutput: true }),
    field('purchaseCost', 'purchase_cost', 'number', { minimum: 0 }),
    field('monthlyRentalCost', 'monthly_rental_cost', 'number', { minimum: 0 }),
    field('rentalPriceOverride', 'rental_price_override', 'boolean', { notNull: true }),
    field('rentalEndDate', 'rental_end_date', 'date'),
    field('warrantyUntil', 'warranty_until', 'date', { requiredOutput: true }),
    field('model', 'model', 'text', { requiredOutput: true }),
    field('brandName', 'brand_name', 'text', { requiredOutput: true }),
    field('cpu', 'cpu', 'text', { requiredOutput: true }),
    field('storage', 'storage', 'text', { requiredOutput: true }),
    field('ram', 'ram', 'text', { requiredOutput: true }),
    field('macAddress', 'mac_address', 'text', { requiredOutput: true }),
    field('currentOs', 'current_os', 'text', { requiredOutput: true }),
    field('officeVer', 'office_ver', 'text', { requiredOutput: true }),
    field('hoDate', 'ho_date', 'date', { requiredOutput: true }),
    field('returnDate', 'return_date', 'date', { requiredOutput: true }),
    field('employeeName', 'employee_name', 'text', { requiredOutput: true }),
    field('department', 'department', 'text', { requiredOutput: true }),
    field('status', 'status', 'enum', { notNull: true, requiredOutput: true, enumValues: assetStatuses }),
    field('notes', 'notes', 'text', { requiredOutput: true }),
    ...commonFields.slice(3)
  ]
};

const desktopPcEntity: Entity = {
  table: 'desktop_pcs',
  businessKey: 'pcNumber',
  defaultStatus: 'IN_STOCK',
  fields: [
    ...commonFields.slice(0, 3),
    field('departmentId', 'department_id'),
    field('assignedUserId', 'assigned_user_id'),
    field('pcNumber', 'pc_number', 'text', { notNull: true, requiredOutput: true }),
    field('type', 'asset_type', 'text', { requiredOutput: true }),
    field('purchaseDate', 'purchase_date', 'date', { requiredOutput: true }),
    field('warrantyUntil', 'warranty_until', 'date', { requiredOutput: true }),
    field('mainboard', 'mainboard', 'text', { requiredOutput: true }),
    field('cpu', 'cpu', 'text', { requiredOutput: true }),
    field('storage', 'storage', 'text', { requiredOutput: true }),
    field('ram', 'ram', 'text', { requiredOutput: true }),
    field('macAddress', 'mac_address', 'text', { requiredOutput: true }),
    field('currentOs', 'current_os', 'text', { requiredOutput: true }),
    field('officeVer', 'office_ver', 'text', { requiredOutput: true }),
    field('hoDate', 'ho_date', 'date', { requiredOutput: true }),
    field('returnDate', 'return_date', 'date', { requiredOutput: true }),
    field('employeeName', 'employee_name', 'text', { requiredOutput: true }),
    field('sharedName', 'shared_name'),
    field('department', 'department', 'text', { requiredOutput: true }),
    field('status', 'status', 'enum', { notNull: true, requiredOutput: true, enumValues: assetStatuses }),
    field('notes', 'notes', 'text', { requiredOutput: true }),
    ...commonFields.slice(3)
  ]
};

const monitorEntity: Entity = {
  table: 'monitors',
  businessKey: 'monitorNumber',
  defaultStatus: 'IN_STOCK',
  defaults: { departmentManaged: false },
  fields: [
    ...commonFields.slice(0, 3),
    field('departmentId', 'department_id'),
    field('assignedUserId', 'assigned_user_id'),
    field('monitorNumber', 'monitor_number', 'text', { notNull: true, requiredOutput: true }),
    field('serialNumber', 'serial_number'),
    field('type', 'asset_type'),
    field('purchaseDate', 'purchase_date', 'date', { requiredOutput: true }),
    field('warrantyUntil', 'warranty_until', 'date', { requiredOutput: true }),
    field('model', 'model', 'text', { requiredOutput: true }),
    field('brandName', 'brand_name', 'text', { requiredOutput: true }),
    field('size', 'size', 'text', { requiredOutput: true }),
    field('resolution', 'resolution', 'text', { requiredOutput: true }),
    field('status', 'status', 'enum', { notNull: true, requiredOutput: true, enumValues: assetStatuses }),
    field('employeeName', 'employee_name'),
    field('sharedName', 'shared_name'),
    field('department', 'department'),
    field('departmentManaged', 'department_managed', 'boolean', { notNull: true }),
    field('notes', 'notes'),
    ...commonFields.slice(3)
  ]
};

const deskPhoneEntity: Entity = {
  table: 'desk_phones',
  businessKey: 'deviceCode',
  defaultStatus: 'IN_STOCK',
  defaults: { departmentManaged: false },
  fields: [
    ...commonFields.slice(0, 3),
    field('departmentId', 'department_id'),
    field('assignedUserId', 'assigned_user_id'),
    field('deviceCode', 'device_code', 'text', { notNull: true, requiredOutput: true }),
    field('model', 'model', 'text', { requiredOutput: true }),
    field('purchaseDate', 'purchase_date', 'date', { requiredOutput: true }),
    field('warrantyUntil', 'warranty_until', 'date', { requiredOutput: true }),
    field('macAddress', 'mac_address', 'text', { requiredOutput: true }),
    field('phoneNumber', 'phone_number', 'text', { requiredOutput: true }),
    field('employeeName', 'employee_name'),
    field('sharedName', 'shared_name'),
    field('department', 'department'),
    field('departmentManaged', 'department_managed', 'boolean', { notNull: true }),
    field('status', 'status', 'enum', { notNull: true, requiredOutput: true, enumValues: assetStatuses }),
    field('notes', 'notes'),
    ...commonFields.slice(3)
  ]
};

const networkDeviceEntity: Entity = {
  table: 'network_devices',
  businessKey: 'deviceCode',
  defaultStatus: 'IN_USE',
  defaults: { price: 0 },
  fields: [
    ...commonFields.slice(0, 3),
    field('deviceCode', 'device_code', 'text', { notNull: true, requiredOutput: true }),
    field('deviceName', 'device_name', 'text', { notNull: true, requiredOutput: true }),
    field('deviceType', 'device_type', 'text', { notNull: true, requiredOutput: true }),
    field('brandName', 'brand_name', 'text', { requiredOutput: true }),
    field('model', 'model', 'text', { requiredOutput: true }),
    field('serialNumber', 'serial_number', 'text', { requiredOutput: true }),
    field('ipAddress', 'ip_address', 'text', { requiredOutput: true }),
    field('macAddress', 'mac_address', 'text', { requiredOutput: true }),
    field('location', 'location', 'text', { requiredOutput: true }),
    field('purchaseDate', 'purchase_date', 'date'),
    field('warrantyUntil', 'warranty_until', 'date'),
    field('price', 'price', 'number', { notNull: true, minimum: 0 }),
    field('vendorName', 'vendor_name', 'text', { requiredOutput: true }),
    field('status', 'status', 'enum', { notNull: true, requiredOutput: true, enumValues: assetStatuses }),
    field('managementUrl', 'management_url'),
    field('notes', 'notes'),
    ...commonFields.slice(3)
  ]
};

const softwareLicenseEntity: Entity = {
  table: 'software_licenses',
  businessKey: 'softwareName',
  defaultStatus: 'ACTIVE',
  defaults: {
    licenseType: 'SUBSCRIPTION',
    billingCycle: 'ANNUAL',
    seatsTotal: 1,
    seatsUsed: 0,
    price: 0
  },
  fields: [
    ...commonFields.slice(0, 3),
    field('softwareName', 'software_name', 'text', { notNull: true, requiredOutput: true }),
    field('serviceType', 'service_type'),
    field('pricingModel', 'pricing_model'),
    field('serviceDescription', 'service_description'),
    field('unitPrice', 'unit_price', 'number', { minimum: 0 }),
    field('quantity', 'quantity', 'number', { minimum: 0 }),
    field('contractNumber', 'contract_number'),
    field('licenseType', 'license_type', 'text', { notNull: true, requiredOutput: true }),
    field('billingCycle', 'billing_cycle', 'text', { notNull: true, requiredOutput: true }),
    field('seatsTotal', 'seats_total', 'number', { notNull: true, minimum: 0 }),
    field('seatsUsed', 'seats_used', 'number', { notNull: true, minimum: 0 }),
    field('purchaseDate', 'purchase_date', 'date'),
    field('expirationDate', 'expiration_date', 'date'),
    field('price', 'price', 'number', { notNull: true, minimum: 0 }),
    field('vendorName', 'vendor_name'),
    field('assignedTo', 'assigned_to'),
    field('licenseKey', 'license_key'),
    field('status', 'status', 'text', { notNull: true, requiredOutput: true }),
    field('notes', 'notes'),
    ...commonFields.slice(3)
  ]
};

const vendorEntity: Entity = {
  table: 'third_party_vendors',
  businessKey: 'vendorCode',
  defaultStatus: 'ACTIVE',
  fields: [
    ...commonFields.slice(0, 2),
    field('vendorCode', 'vendor_code', 'text', { notNull: true, requiredOutput: true }),
    field('name', 'name', 'text', { notNull: true, requiredOutput: true }),
    field('vendorType', 'vendor_type', 'text', { notNull: true, requiredOutput: true }),
    field('contactPerson', 'contact_person', 'text', { requiredOutput: true }),
    field('phone', 'phone', 'text', { requiredOutput: true }),
    field('email', 'email', 'text', { requiredOutput: true }),
    field('address', 'address', 'text', { requiredOutput: true }),
    field('taxId', 'tax_id', 'text', { requiredOutput: true }),
    field('contractNumber', 'contract_number', 'text', { requiredOutput: true }),
    field('servicesProvided', 'services_provided', 'text', { requiredOutput: true }),
    field('supportHotline', 'support_hotline', 'text', { requiredOutput: true }),
    field('sla', 'sla', 'text', { requiredOutput: true }),
    field('status', 'status', 'text', { notNull: true, requiredOutput: true }),
    field('notes', 'notes', 'text', { requiredOutput: true }),
    ...commonFields.slice(3)
  ]
};

const entities = {
  users: userEntity,
  laptops: laptopEntity,
  desktop_pcs: desktopPcEntity,
  monitors: monitorEntity,
  desk_phones: deskPhoneEntity,
  network_devices: networkDeviceEntity,
  software_licenses: softwareLicenseEntity,
  third_party_vendors: vendorEntity
} as const;

type EntityName = keyof typeof entities;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function validDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return date.toISOString().slice(0, 10) === value;
}

function normalizeValue(spec: Field, value: unknown): SqlValue {
  if (value == null || value === '') {
    if (spec.notNull) {
      throw new InventoryValidationError(`${spec.key} is required`);
    }
    return null;
  }
  if (spec.kind === 'text') {
    if (typeof value !== 'string') {
      throw new InventoryValidationError(`${spec.key} must be text`);
    }
    const text = value.trim();
    if (!text && spec.requiredOutput) {
      throw new InventoryValidationError(`${spec.key} is required`);
    }
    if (spec.maxLength !== undefined && (text.length > spec.maxLength || /[\u0000-\u001F\u007F]/.test(text))) {
      throw new InventoryValidationError(`${spec.key} has an invalid value`);
    }
    return text || null;
  }
  if (spec.kind === 'date') {
    if (typeof value !== 'string' || !validDate(value)) {
      throw new InventoryValidationError(`${spec.key} must be a valid YYYY-MM-DD date`);
    }
    return value;
  }
  if (spec.kind === 'timestamp') {
    if (typeof value !== 'string' || !value.trim() || !Number.isFinite(Date.parse(value))) {
      throw new InventoryValidationError(`${spec.key} must be a valid timestamp`);
    }
    return value;
  }
  if (spec.kind === 'number') {
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      throw new InventoryValidationError(`${spec.key} must be a finite number`);
    }
    if (spec.minimum !== undefined && value < spec.minimum) {
      throw new InventoryValidationError(`${spec.key} must be at least ${spec.minimum}`);
    }
    return value;
  }
  if (spec.kind === 'boolean') {
    if (typeof value !== 'boolean') {
      throw new InventoryValidationError(`${spec.key} must be a boolean`);
    }
    return value ? 1 : 0;
  }
  if (typeof value !== 'string' || !spec.enumValues?.includes(value)) {
    throw new InventoryValidationError(`${spec.key} has an invalid value`);
  }
  return value;
}

function outputRecord<T>(entity: Entity, row: Record<string, unknown>): T {
  const record: Record<string, unknown> = {};
  for (const spec of entity.fields) {
    const value = row[spec.key];
    if (value == null) {
      if (spec.requiredOutput) record[spec.key] = '';
      continue;
    }
    record[spec.key] = spec.kind === 'boolean' ? Boolean(value) : value;
  }
  return record as T;
}

function uniqueField(entity: Entity, message: string): string | null {
  if (!/unique constraint failed|is not unique|already exists/i.test(message)) return null;
  const match = /(?:\w+\.)?(\w+)\s*$/.exec(message);
  const column = match?.[1];
  if (column === 'id') return 'id';
  return entity.fields.find(spec => spec.column === column)?.key ?? entity.businessKey;
}

export class InventoryRepository {
  constructor(private readonly database: SqlDatabase, private readonly workspaceId = 'legacy') {}

  listUsers(filter: InventoryFilter = {}): Promise<UserEmployee[]> {
    return this.list('users', filter);
  }

  getUser(id: string): Promise<UserEmployee | null> {
    return this.get('users', id);
  }

  createUser(input: EmployeeInput): Promise<UserEmployee> {
    return this.create('users', input);
  }

  updateUser(id: string, input: Partial<EmployeeInput>): Promise<UserEmployee | null> {
    return this.update('users', id, input);
  }

  deleteUser(id: string): Promise<boolean> {
    return this.remove('users', id);
  }

  listLaptops(filter: InventoryFilter = {}): Promise<PortableLaptop[]> {
    return this.list('laptops', filter);
  }

  getLaptop(id: string): Promise<PortableLaptop | null> {
    return this.get('laptops', id);
  }

  createLaptop(input: LaptopInput): Promise<PortableLaptop> {
    return this.create('laptops', input);
  }

  updateLaptop(id: string, input: Partial<LaptopInput>): Promise<PortableLaptop | null> {
    return this.update('laptops', id, input);
  }

  deleteLaptop(id: string): Promise<boolean> {
    return this.remove('laptops', id);
  }

  listDesktopPCs(filter: InventoryFilter = {}): Promise<DesktopPC[]> {
    return this.list('desktop_pcs', filter);
  }

  getDesktopPC(id: string): Promise<DesktopPC | null> {
    return this.get('desktop_pcs', id);
  }

  createDesktopPC(input: DesktopPCInput): Promise<DesktopPC> {
    return this.create('desktop_pcs', input);
  }

  updateDesktopPC(id: string, input: Partial<DesktopPCInput>): Promise<DesktopPC | null> {
    return this.update('desktop_pcs', id, input);
  }

  deleteDesktopPC(id: string): Promise<boolean> {
    return this.remove('desktop_pcs', id);
  }

  listMonitors(filter: InventoryFilter = {}): Promise<Monitor[]> {
    return this.list('monitors', filter);
  }

  getMonitor(id: string): Promise<Monitor | null> {
    return this.get('monitors', id);
  }

  createMonitor(input: MonitorInput): Promise<Monitor> {
    return this.create('monitors', input);
  }

  updateMonitor(id: string, input: Partial<MonitorInput>): Promise<Monitor | null> {
    return this.update('monitors', id, input);
  }

  deleteMonitor(id: string): Promise<boolean> {
    return this.remove('monitors', id);
  }

  async nextMonitorNumber(companyCode: string): Promise<string> {
    const prefix = this.identifierPrefix(companyCode, 'monitor');
    const number = await this.reserveIdentifierNumber(
      'monitor_id_sequences',
      'monitors',
      'monitor_number',
      prefix,
      '_MNT.'
    );
    return `${prefix}_MNT.${String(number).padStart(3, '0')}`;
  }

  listDeskPhones(filter: InventoryFilter = {}): Promise<DeskPhone[]> {
    return this.list('desk_phones', filter);
  }

  getDeskPhone(id: string): Promise<DeskPhone | null> {
    return this.get('desk_phones', id);
  }

  createDeskPhone(input: DeskPhoneInput): Promise<DeskPhone> {
    return this.create('desk_phones', input);
  }

  updateDeskPhone(id: string, input: Partial<DeskPhoneInput>): Promise<DeskPhone | null> {
    return this.update('desk_phones', id, input);
  }

  deleteDeskPhone(id: string): Promise<boolean> {
    return this.remove('desk_phones', id);
  }

  async nextDeskPhoneCode(companyCode: string): Promise<string> {
    const prefix = this.identifierPrefix(companyCode, 'desk phone');
    const number = await this.reserveIdentifierNumber(
      'desk_phone_id_sequences',
      'desk_phones',
      'device_code',
      prefix,
      '-DP.'
    );
    return `${prefix}-DP.${number}`;
  }

  listNetworkDevices(filter: InventoryFilter = {}): Promise<NetworkDevice[]> {
    return this.list('network_devices', filter);
  }

  getNetworkDevice(id: string): Promise<NetworkDevice | null> {
    return this.get('network_devices', id);
  }

  createNetworkDevice(input: Record<string, unknown>): Promise<NetworkDevice> {
    return this.create('network_devices', input);
  }

  updateNetworkDevice(id: string, input: Record<string, unknown>): Promise<NetworkDevice | null> {
    return this.update('network_devices', id, input);
  }

  deleteNetworkDevice(id: string): Promise<boolean> {
    return this.remove('network_devices', id);
  }

  listSoftwareLicenses(filter: InventoryFilter = {}): Promise<SoftwareLicense[]> {
    return this.list('software_licenses', filter);
  }

  getSoftwareLicense(id: string): Promise<SoftwareLicense | null> {
    return this.get('software_licenses', id);
  }

  createSoftwareLicense(input: Record<string, unknown>): Promise<SoftwareLicense> {
    return this.create('software_licenses', input);
  }

  updateSoftwareLicense(id: string, input: Record<string, unknown>): Promise<SoftwareLicense | null> {
    return this.update('software_licenses', id, input);
  }

  deleteSoftwareLicense(id: string): Promise<boolean> {
    return this.remove('software_licenses', id);
  }

  listVendors(filter: InventoryFilter = {}): Promise<Vendor[]> {
    return this.list('third_party_vendors', filter);
  }

  getVendor(id: string): Promise<Vendor | null> {
    return this.get('third_party_vendors', id);
  }

  createVendor(input: Record<string, unknown>): Promise<Vendor> {
    return this.create('third_party_vendors', input);
  }

  updateVendor(id: string, input: Record<string, unknown>): Promise<Vendor | null> {
    return this.update('third_party_vendors', id, input);
  }

  deleteVendor(id: string): Promise<boolean> {
    return this.remove('third_party_vendors', id);
  }

  private select(entity: Entity): string {
    return entity.fields.map(spec => `${spec.column} AS "${spec.key}"`).join(', ');
  }

  private async list<T>(name: EntityName, filter: InventoryFilter): Promise<T[]> {
    const entity = entities[name];
    const conditions: string[] = ['workspace_id = ?'];
    const values: SqlValue[] = [this.workspaceId];
    const searchableColumns: Partial<Record<EntityName, readonly string[]>> = {
      users: ['employee_id', 'username', 'full_name', 'email', 'phone', 'job_title', 'department'],
      laptops: ['serial_number', 'model', 'brand_name', 'employee_name', 'cpu', 'storage', 'ram', 'mac_address', 'department'],
      desktop_pcs: ['pc_number', 'mainboard', 'cpu', 'storage', 'ram', 'employee_name', 'shared_name', 'department', 'mac_address'],
      monitors: ['monitor_number', 'model', 'brand_name', 'employee_name', 'shared_name', 'resolution'],
      desk_phones: ['device_code', 'model', 'mac_address', 'phone_number', 'employee_name', 'shared_name'],
      network_devices: ['device_code', 'device_name', 'brand_name', 'model', 'serial_number', 'ip_address', 'location', 'vendor_name'],
      software_licenses: ['software_name', 'service_description', 'contract_number', 'vendor_name', 'assigned_to', 'license_key'],
      third_party_vendors: ['vendor_code', 'name', 'contact_person', 'email', 'phone', 'services_provided']
    };
    if (filter.search) {
      const search = filter.search.trim();
      if (search) {
        const searchable = searchableColumns[name] ?? [];
        const searchConditions = searchable.map(column => `LOWER(${column}) LIKE LOWER(?)`);
        values.push(`%${search}%`);
        for (let index = 1; index < searchable.length; index += 1) {
          values.push(`%${search}%`);
        }
        if (
          ['laptops', 'desktop_pcs'].includes(name)
          && /^(?:1\s*tb|1024\s*gb)$/i.test(search)
        ) {
          searchConditions.push(
            "REPLACE(LOWER(storage), ' ', '') LIKE '%1tb%'",
            "REPLACE(LOWER(storage), ' ', '') LIKE '%1024gb%'"
          );
        }
        if (searchConditions.length) conditions.push(`(${searchConditions.join(' OR ')})`);
      }
    }

    const filterKeys = [
      ['status', 'status', false],
      ['department', 'department', false],
      ['companyId', 'company_id', false],
      ['siteId', 'site_id', false],
      ['departmentId', 'department_id', false],
      ['brand', 'brand_name', true],
      ['assignedUserId', 'assigned_user_id', false],
      ['deviceType', 'device_type', false],
      ['vendorType', 'vendor_type', false],
      ['category', 'category', false],
      ['securityLevel', 'security_level', false]
    ] as const;
    for (const [key, column, caseInsensitive] of filterKeys) {
      const value = filter[key];
      if (!value || value === 'ALL') continue;
      if (!entity.fields.some(spec => spec.column === column)) continue;
      conditions.push(
        caseInsensitive ? `LOWER(${column}) = LOWER(?)` : `${column} = ?`
      );
      values.push(value);
    }
    const rows = await this.database.all<Record<string, unknown>>(
      `SELECT ${this.select(entity)} FROM ${entity.table}
       WHERE ${conditions.join(' AND ')}
       ORDER BY created_at DESC`,
      values
    );
    return rows.map(row => outputRecord<T>(entity, row));
  }

  private async get<T>(name: EntityName, id: string): Promise<T | null> {
    const entity = entities[name];
    const row = await this.database.first<Record<string, unknown>>(
      `SELECT ${this.select(entity)} FROM ${entity.table} WHERE id = ? AND workspace_id = ?`,
      [requiredId(id), this.workspaceId]
    );
    return row ? outputRecord<T>(entity, row) : null;
  }

  private async create<T>(
    name: EntityName,
    input: Record<string, unknown>
  ): Promise<T> {
    const entity = entities[name];
    const id = input.id === undefined ? crypto.randomUUID() : requiredId(input.id);
    const timestamp = new Date().toISOString();
    const createdAt = input.createdAt === undefined ? timestamp : input.createdAt;
    const updatedAt = input.updatedAt === undefined
      ? input.createdAt === undefined ? timestamp : input.createdAt
      : input.updatedAt;
    const prepared: Record<string, unknown> = {
      ...entity.defaults,
      ...input,
      id,
      status: input.status === undefined ? entity.defaultStatus : input.status,
      createdAt,
      updatedAt
    };
    const businessValue = normalizeValue(
      entity.fields.find(spec => spec.key === entity.businessKey)!,
      prepared[entity.businessKey]
    );
    if (businessValue === null) {
      throw new InventoryValidationError(`${entity.businessKey} is required`);
    }
    const values = entity.fields.map(spec =>
      normalizeValue(spec, prepared[spec.key])
    );
    await this.validateRelations(name, prepared);
    try {
      await this.database.run(
        `INSERT INTO ${entity.table}
         (workspace_id, ${entity.fields.map(spec => spec.column).join(', ')})
         VALUES (?, ${entity.fields.map(() => '?').join(', ')})`,
        [this.workspaceId, ...values]
      );
    } catch (error) {
      const duplicate = uniqueField(entity, error instanceof Error ? error.message : '');
      if (duplicate) throw new InventoryDuplicateError(duplicate);
      throw error;
    }
    const created = await this.get<T>(name, id);
    if (!created) throw new Error(`Created ${entity.table} record could not be loaded`);
    return created;
  }

  private async update<T>(
    name: EntityName,
    id: string,
    input: Record<string, unknown>
  ): Promise<T | null> {
    const entity = entities[name];
    const current = await this.get<Record<string, unknown>>(name, id);
    if (!current) return null;
    const prepared: Record<string, unknown> = { ...current, ...input, id };
    await this.validateRelations(name, prepared);

    const requested = entity.fields.filter(spec =>
      spec.key !== 'id' && spec.key !== 'createdAt' && spec.key !== 'updatedAt' &&
      Object.hasOwn(input, spec.key)
    );
    if (!requested.length) return current as T;
    prepared.updatedAt = new Date().toISOString();
    const changed = [...requested, entity.fields.find(spec => spec.key === 'updatedAt')!];
    const values = changed.map(spec =>
      normalizeValue(spec, prepared[spec.key])
    );
    values.push(id);
    try {
      await this.database.run(
        `UPDATE ${entity.table} SET ${changed.map(spec => `${spec.column} = ?`).join(', ')} WHERE id = ? AND workspace_id = ?`,
        [...values, this.workspaceId]
      );
    } catch (error) {
      const duplicate = uniqueField(entity, error instanceof Error ? error.message : '');
      if (duplicate) throw new InventoryDuplicateError(duplicate);
      throw error;
    }
    return this.get<T>(name, id);
  }

  private async remove(name: EntityName, id: string): Promise<boolean> {
    const entity = entities[name];
    const result = await this.database.run(`DELETE FROM ${entity.table} WHERE id = ? AND workspace_id = ?`, [requiredId(id), this.workspaceId]);
    return result.changes > 0;
  }

  private identifierPrefix(value: string, type: string): string {
    const prefix = typeof value === 'string' ? value.trim().toUpperCase() : '';
    if (!/^[A-Z0-9]{2,20}$/.test(prefix)) {
      throw new InventoryValidationError(`Mã công ty không hợp lệ để tạo mã ${type}`);
    }
    return prefix;
  }

  private async reserveIdentifierNumber(
    sequenceTable: 'monitor_id_sequences' | 'desk_phone_id_sequences',
    recordTable: 'monitors' | 'desk_phones',
    identifierColumn: 'monitor_number' | 'device_code',
    prefix: string,
    marker: '_MNT.' | '-DP.'
  ): Promise<number> {
    const existing = await this.database.first<{ maxNumber: number }>(
      `SELECT COALESCE(MAX(CAST(substr(${identifierColumn}, length(?) + ?) AS INTEGER)), 0)
         AS "maxNumber"
       FROM ${recordTable}
       WHERE workspace_id = ? AND substr(${identifierColumn}, 1, length(?) + ?) = ? || ?`,
      [this.workspaceId, prefix, marker.length + 1, prefix, marker.length, prefix, marker]
    );
    const nextCandidate = Number(existing?.maxNumber ?? 0) + 1;
    const reserved = await this.database.first<{ lastNumber: number }>(
      `INSERT INTO ${sequenceTable} (workspace_id, prefix, last_number) VALUES (?, ?, ?)
       ON CONFLICT(workspace_id, prefix) DO UPDATE SET last_number = last_number + 1
       RETURNING last_number AS "lastNumber"`,
      [this.workspaceId, prefix, nextCandidate]
    );
    if (!reserved || !Number.isInteger(Number(reserved.lastNumber)) || Number(reserved.lastNumber) < 1) {
      throw new Error(`Could not reserve ${recordTable} identifier`);
    }
    return Number(reserved.lastNumber);
  }

  private async validateRelations(
    name: EntityName,
    record: Record<string, unknown>
  ): Promise<void> {
    const companyId = optionalId(record.companyId, 'companyId');
    const siteId = optionalId(record.siteId, 'siteId');
    const departmentId = optionalId(record.departmentId, 'departmentId');
    const assignedUserId = name === 'users'
      ? null
      : optionalId(record.assignedUserId, 'assignedUserId');

    if (companyId) {
      const company = await this.database.first<{ id: string }>(
        'SELECT id FROM companies WHERE id = ? AND workspace_id = ?',
        [companyId, this.workspaceId]
      );
      if (!company) {
        throw new InventoryValidationError('companyId does not reference an existing company');
      }
    }
    if (siteId) {
      const site = await this.database.first<{ companyId: string }>(
        'SELECT company_id AS "companyId" FROM sites WHERE id = ? AND workspace_id = ?',
        [siteId, this.workspaceId]
      );
      if (!site) throw new InventoryValidationError('siteId does not reference an existing site');
      if (companyId && site.companyId !== companyId) {
        throw new InventoryValidationError('siteId must belong to companyId');
      }
    }
    if (departmentId) {
      const department = await this.database.first<{ companyId: string; siteId: string | null }>(
        'SELECT company_id AS "companyId", site_id AS "siteId" FROM departments WHERE id = ? AND workspace_id = ?',
        [departmentId, this.workspaceId]
      );
      if (!department) {
        throw new InventoryValidationError('departmentId does not reference an existing department');
      }
      if (companyId && department.companyId !== companyId) {
        throw new InventoryValidationError('departmentId must belong to companyId');
      }
      if (siteId && department.siteId && department.siteId !== siteId) {
        throw new InventoryValidationError('departmentId must belong to siteId');
      }
    }
    if (assignedUserId) {
      const user = await this.database.first<{
        companyId: string | null;
        siteId: string | null;
        departmentId: string | null;
      }>(
        `SELECT company_id AS "companyId", site_id AS "siteId", department_id AS "departmentId"
         FROM users WHERE id = ? AND workspace_id = ?`,
        [assignedUserId, this.workspaceId]
      );
      if (!user) {
        throw new InventoryValidationError('assignedUserId does not reference an existing user');
      }
      if (companyId && user.companyId && companyId !== user.companyId) {
        throw new InventoryValidationError('assignedUserId must belong to companyId');
      }
      if (siteId && user.siteId && siteId !== user.siteId) {
        throw new InventoryValidationError('assignedUserId must belong to siteId');
      }
      if (departmentId && user.departmentId && departmentId !== user.departmentId) {
        throw new InventoryValidationError('assignedUserId must belong to departmentId');
      }
    }
  }
}

function requiredId(value: unknown): string {
  if (typeof value !== 'string' || !value.trim()) {
    throw new InventoryValidationError('id is required');
  }
  return value.trim();
}

function optionalId(value: unknown, key: string): string | null {
  if (value == null || value === '') return null;
  if (typeof value !== 'string' || !value.trim()) {
    throw new InventoryValidationError(`${key} must be text`);
  }
  return value.trim();
}
