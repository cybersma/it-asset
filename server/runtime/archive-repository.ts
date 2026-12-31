import type { ArchivedAsset } from '../../src/types.js';
import type { SqlDatabase, SqlStatement } from './sql-database.js';

type ArchiveTable = {
  assetType: string;
  codeField: string;
  fields: Record<string, string>;
};

const archiveTables: Record<string, ArchiveTable> = {
  laptops: {
    assetType: 'laptops',
    codeField: 'serialNumber',
    fields: {
      id: 'id', companyId: 'company_id', siteId: 'site_id', departmentId: 'department_id',
      assignedUserId: 'assigned_user_id', serialNumber: 'serial_number', contractNo: 'contract_no',
      rentalContractId: 'rental_contract_id', type: 'asset_type', ownershipType: 'ownership_type',
      purchaseDate: 'purchase_date', purchaseCost: 'purchase_cost', monthlyRentalCost: 'monthly_rental_cost',
      rentalPriceOverride: 'rental_price_override', rentalEndDate: 'rental_end_date', warrantyUntil: 'warranty_until',
      model: 'model', brandName: 'brand_name', cpu: 'cpu', storage: 'storage', ram: 'ram',
      macAddress: 'mac_address', currentOs: 'current_os', officeVer: 'office_ver', hoDate: 'ho_date',
      returnDate: 'return_date', employeeName: 'employee_name', department: 'department',
      status: 'status', notes: 'notes', createdAt: 'created_at', updatedAt: 'updated_at'
    }
  },
  desktop_pcs: {
    assetType: 'pcs',
    codeField: 'pcNumber',
    fields: {
      id: 'id', companyId: 'company_id', siteId: 'site_id', departmentId: 'department_id',
      assignedUserId: 'assigned_user_id', pcNumber: 'pc_number', type: 'asset_type',
      purchaseDate: 'purchase_date', warrantyUntil: 'warranty_until', mainboard: 'mainboard',
      cpu: 'cpu', storage: 'storage', ram: 'ram', macAddress: 'mac_address', currentOs: 'current_os',
      officeVer: 'office_ver', hoDate: 'ho_date', returnDate: 'return_date', employeeName: 'employee_name',
      sharedName: 'shared_name', department: 'department', status: 'status', notes: 'notes',
      createdAt: 'created_at', updatedAt: 'updated_at'
    }
  },
  monitors: {
    assetType: 'monitors',
    codeField: 'monitorNumber',
    fields: {
      id: 'id', companyId: 'company_id', siteId: 'site_id', departmentId: 'department_id',
      assignedUserId: 'assigned_user_id', monitorNumber: 'monitor_number', serialNumber: 'serial_number',
      type: 'asset_type', purchaseDate: 'purchase_date', warrantyUntil: 'warranty_until', model: 'model',
      brandName: 'brand_name', size: 'size', resolution: 'resolution', status: 'status',
      employeeName: 'employee_name', sharedName: 'shared_name', department: 'department',
      departmentManaged: 'department_managed', notes: 'notes', createdAt: 'created_at', updatedAt: 'updated_at'
    }
  },
  desk_phones: {
    assetType: 'desk_phones',
    codeField: 'deviceCode',
    fields: {
      id: 'id', companyId: 'company_id', siteId: 'site_id', departmentId: 'department_id',
      assignedUserId: 'assigned_user_id', deviceCode: 'device_code', model: 'model',
      purchaseDate: 'purchase_date', warrantyUntil: 'warranty_until', macAddress: 'mac_address',
      phoneNumber: 'phone_number', employeeName: 'employee_name', sharedName: 'shared_name',
      department: 'department', departmentManaged: 'department_managed', status: 'status',
      notes: 'notes', createdAt: 'created_at', updatedAt: 'updated_at'
    }
  },
  users: {
    assetType: 'users',
    codeField: 'employeeId',
    fields: {
      id: 'id', companyId: 'company_id', siteId: 'site_id', departmentId: 'department_id',
      employeeId: 'employee_id', username: 'username', fullName: 'full_name', email: 'email',
      phone: 'phone', jobTitle: 'job_title', department: 'department', nationality: 'nationality',
      startDate: 'start_date', status: 'status', notes: 'notes', createdAt: 'created_at', updatedAt: 'updated_at'
    }
  },
  network_devices: {
    assetType: 'network',
    codeField: 'deviceCode',
    fields: {
      id: 'id', companyId: 'company_id', siteId: 'site_id', deviceCode: 'device_code',
      deviceName: 'device_name', deviceType: 'device_type', brandName: 'brand_name', model: 'model',
      serialNumber: 'serial_number', ipAddress: 'ip_address', macAddress: 'mac_address',
      location: 'location', purchaseDate: 'purchase_date', warrantyUntil: 'warranty_until',
      price: 'price', vendorName: 'vendor_name', status: 'status', managementUrl: 'management_url',
      notes: 'notes', createdAt: 'created_at', updatedAt: 'updated_at'
    }
  },
  software_licenses: {
    assetType: 'license',
    codeField: 'softwareName',
    fields: {
      id: 'id', companyId: 'company_id', siteId: 'site_id', softwareName: 'software_name',
      serviceType: 'service_type', pricingModel: 'pricing_model', serviceDescription: 'service_description',
      unitPrice: 'unit_price', quantity: 'quantity', contractNumber: 'contract_number',
      licenseType: 'license_type', billingCycle: 'billing_cycle', seatsTotal: 'seats_total',
      seatsUsed: 'seats_used', purchaseDate: 'purchase_date', expirationDate: 'expiration_date',
      price: 'price', vendorName: 'vendor_name', assignedTo: 'assigned_to', licenseKey: 'license_key',
      status: 'status', notes: 'notes', createdAt: 'created_at', updatedAt: 'updated_at'
    }
  },
  third_party_vendors: {
    assetType: 'third_party_vendors',
    codeField: 'vendorCode',
    fields: {
      id: 'id', companyId: 'company_id', vendorCode: 'vendor_code', name: 'name',
      vendorType: 'vendor_type', contactPerson: 'contact_person', phone: 'phone', email: 'email',
      address: 'address', taxId: 'tax_id', contractNumber: 'contract_number',
      servicesProvided: 'services_provided', supportHotline: 'support_hotline', sla: 'sla',
      status: 'status', notes: 'notes', createdAt: 'created_at', updatedAt: 'updated_at'
    }
  },
  password_credentials: {
    assetType: 'password_credentials',
    codeField: 'title',
    fields: {
      id: 'id', companyId: 'company_id', siteId: 'site_id', title: 'title', category: 'category',
      targetUrl: 'target_url', username: 'username', password: 'password', port: 'port',
      associatedDevice: 'associated_device', securityLevel: 'security_level', expiresAt: 'expires_at',
      notes: 'notes', createdAt: 'created_at', updatedAt: 'updated_at'
    }
  }
};

export class ArchiveError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 404 | 409 = 400
  ) {
    super(message);
    this.name = 'ArchiveError';
  }
}

export class ArchiveRepository {
  constructor(private readonly database: SqlDatabase, private readonly workspaceId = 'legacy') {}

  async list(sourceTable?: string): Promise<ArchivedAsset[]> {
    if (sourceTable && !Object.hasOwn(archiveTables, sourceTable)) {
      throw new ArchiveError('Loại bản ghi lưu trữ không hợp lệ');
    }
    const rows = await this.database.all<{
      id: string;
      sourceTable: string;
      sourceRecordId: string;
      assetType: string;
      assetCode: string;
      snapshotData: string;
      archiveReason: string | null;
      archivedAt: string;
      archivedBy: string;
      restoredAt: string | null;
      restoredBy: string | null;
    }>(
      `SELECT id, source_table AS sourceTable, source_record_id AS sourceRecordId,
              asset_type AS assetType, asset_code AS assetCode, snapshot_data AS snapshotData,
              archive_reason AS archiveReason, archived_at AS archivedAt,
              archived_by AS archivedBy, restored_at AS restoredAt, restored_by AS restoredBy
       FROM it_asset_archive
       WHERE workspace_id = ? ${sourceTable ? 'AND source_table = ?' : ''}
       ORDER BY archived_at DESC`,
      sourceTable ? [this.workspaceId, sourceTable] : [this.workspaceId]
    );
    return rows.map(row => ({
      ...row,
      snapshotData: JSON.parse(row.snapshotData) as Record<string, unknown>
    }));
  }

  async archive(sourceTable: string, recordId: string, reason: string | undefined, archivedBy: string) {
    if (!Object.hasOwn(archiveTables, sourceTable)) {
      throw new ArchiveError('Loại bản ghi không hợp lệ');
    }
    const table = archiveTables[sourceTable];
    const record = await this.database.first<Record<string, unknown>>(
      `SELECT ${Object.entries(table.fields).map(([key, column]) => `${column} AS "${key}"`).join(', ')}
       FROM ${sourceTable} WHERE id = ? AND workspace_id = ?`,
      [recordId, this.workspaceId]
    );
    if (!record) return null;
    const snapshot = JSON.stringify(record);
    const archiveId = crypto.randomUUID();
    const now = new Date().toISOString();
    try {
      await this.database.batch([
        {
          sql: `INSERT INTO it_asset_archive
                  (id, source_table, source_record_id, asset_type, asset_code,
                   snapshot_data, archive_reason, archived_at, archived_by, workspace_id)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          values: [
            archiveId, sourceTable, recordId, table.assetType,
            String(record[table.codeField] || record.id), snapshot, reason?.trim() || null,
            now, archivedBy, this.workspaceId
          ]
        },
        {
          sql: `DELETE FROM ${sourceTable} WHERE id = ? AND workspace_id = ?`,
          values: [recordId, this.workspaceId]
        }
      ]);
    } catch (error) {
      if (error instanceof Error && /UNIQUE constraint failed/i.test(error.message)) {
        throw new ArchiveError('Bản ghi đã được lưu trữ trước đó', 409);
      }
      throw error;
    }
    return archiveId;
  }

  async restore(archiveId: string): Promise<Record<string, unknown> | null> {
    const archived = await this.database.first<{
      sourceTable: string;
      snapshotData: string;
    }>(
      `SELECT source_table AS sourceTable, snapshot_data AS snapshotData
       FROM it_asset_archive WHERE id = ? AND workspace_id = ?`,
      [archiveId, this.workspaceId]
    );
    if (!archived) return null;
    if (!Object.hasOwn(archiveTables, archived.sourceTable)) {
      throw new ArchiveError('Loại bản ghi lưu trữ không hợp lệ');
    }
    const table = archiveTables[archived.sourceTable];
    const snapshot = JSON.parse(archived.snapshotData) as Record<string, unknown>;
    const entries = Object.entries(table.fields)
      .filter(([key]) => Object.hasOwn(snapshot, key));
    if (!entries.some(([key]) => key === 'id')) {
      throw new ArchiveError('Dữ liệu lưu trữ không hợp lệ');
    }
    const insert: SqlStatement = {
      sql: `INSERT INTO ${archived.sourceTable}
              (workspace_id, ${entries.map(([, column]) => column).join(', ')})
            VALUES (?, ${entries.map(() => '?').join(', ')})`,
      values: [this.workspaceId, ...entries.map(([key]) => snapshot[key] as string | number | null)]
    };
    const remove: SqlStatement = {
      sql: 'DELETE FROM it_asset_archive WHERE id = ? AND workspace_id = ?',
      values: [archiveId, this.workspaceId]
    };
    try {
      await this.database.batch([insert, remove]);
    } catch (error) {
      if (error instanceof Error && /UNIQUE constraint failed/i.test(error.message)) {
        throw new ArchiveError('Không thể khôi phục vì mã bản ghi đã tồn tại', 409);
      }
      throw error;
    }
    return snapshot;
  }

  async permanentlyDelete(archiveId: string): Promise<boolean> {
    const result = await this.database.run(
      'DELETE FROM it_asset_archive WHERE id = ? AND workspace_id = ?',
      [archiveId, this.workspaceId]
    );
    return result.changes > 0;
  }
}
