import React, { useState } from 'react';
import {
  FileSpreadsheet,
  Download,
  UploadCloud,
  CheckCircle2,
  AlertCircle,
  FileText,
  RefreshCw,
  Table
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { api } from '../../../lib/api';
import { parseImportDate } from '../../../lib/date-utils';
import { getUserExcelHeaders } from '../../users/user-excel-columns';
import { useLanguage } from '../../../providers/LanguageProvider';
import { Company, Department } from '../../../types';

interface ExcelHubViewProps {
  onRefreshAll: () => void;
  companies?: Company[];
  departments?: Department[];
  defaultCompanyId?: string;
}

export const ExcelHubView: React.FC<ExcelHubViewProps> = ({
  onRefreshAll,
  companies = [],
  departments = [],
  defaultCompanyId = ''
}) => {
  const { t, language } = useLanguage();
  const locale = language === 'vi' ? 'vi-VN' : 'en-US';
  const [selectedTable, setSelectedTable] = useState<'laptops' | 'pcs' | 'monitors' | 'desk_phones' | 'users'>('laptops');
  const [hasSelectedTable, setHasSelectedTable] = useState(false);
  const [selectedExportTables, setSelectedExportTables] = useState<string[]>(['laptops']);
  const [parsedData, setParsedData] = useState<any[]>([]);
  const [previewColumns, setPreviewColumns] = useState<string[]>([]);
  const [fileName, setFileName] = useState<string>('');
  const [isImporting, setIsImporting] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [exportError, setExportError] = useState('');
  const [importResult, setImportResult] = useState<{ success?: boolean; count?: number; deskPhonesAutoMapped?: number; error?: string; errors?: { row: number; message: string }[] } | null>(null);
  const [costMonth, setCostMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const exportOptions = [
    { id: 'users', label: t('excel.table.users') },
    { id: 'laptops', label: t('excel.table.laptops') },
    { id: 'laptopCost', label: t('excel.table.laptopCost') },
    { id: 'pcs', label: t('excel.table.pcs') },
    { id: 'monitors', label: t('excel.table.monitors') },
    { id: 'networkDevices', label: t('excel.table.networkDevices') },
    { id: 'softwareLicenses', label: 'Licenses & SaaS' },
    { id: 'vendors', label: t('excel.table.vendors') },
    { id: 'credentials', label: t('excel.table.credentials') }
  ];

  // Column header mapping dictionaries
  const columnMapping: Record<string, Record<string, string>> = {
    laptops: {
      'công ty': 'companyId',
      'company': 'companyId',
      'company code': 'companyId',
      'company id': 'companyId',
      'companyid': 'companyId',
      'hình thức sở hữu': 'ownershipType',
      'hình thức thuê': 'ownershipType',
      'ownership': 'ownershipType',
      'ownership type': 'ownershipType',
      'ownershiptype': 'ownershipType',
      'số serial': 'serialNumber',
      'serial number': 'serialNumber',
      'serial': 'serialNumber',
      'số hợp đồng': 'contractNo',
      'contract no': 'contractNo',
      'contract number': 'contractNo',
      'phân loại': 'type',
      'type': 'type',
      'ngày mua': 'purchaseDate',
      'purchase date': 'purchaseDate',
      'giá mua': 'purchaseCost',
      'purchase cost': 'purchaseCost',
      'chi phí thuê tháng': 'monthlyRentalCost',
      'monthly rental cost': 'monthlyRentalCost',
      'ngày kết thúc thuê': 'rentalEndDate',
      'rental end date': 'rentalEndDate',
      'bảo hành đến': 'warrantyUntil',
      'warranty until': 'warrantyUntil',
      'model': 'model',
      'hãng sản xuất': 'brandName',
      'brandname': 'brandName',
      'manufacturer': 'brandName',
      'brand': 'brandName',
      'cpu': 'cpu',
      'ssd-hdd': 'storage',
      'ổ cứng': 'storage',
      'storage': 'storage',
      'ram': 'ram',
      'dung lượng ram': 'ram',
      'địa chỉ mac': 'macAddress',
      'mac address': 'macAddress',
      'mac': 'macAddress',
      'currentos': 'currentOs',
      'hệ điều hành': 'currentOs',
      'current os': 'currentOs',
      'office ver': 'officeVer',
      'officever': 'officeVer',
      'phiên bản office': 'officeVer',
      'ngày bàn giao': 'hoDate',
      'ho date': 'hoDate',
      'ngày thu hồi': 'returnDate',
      'returndate': 'returnDate',
      'return date': 'returnDate',
      'người sử dụng': 'employeeName',
      'employee name': 'employeeName',
      'employeename': 'employeeName',
      'tên nhân viên': 'employeeName',
      'mã nhân viên': 'assignedEmployeeId',
      'employee id': 'assignedEmployeeId',
      'username': 'assignedUsername',
      'phòng ban': 'department',
      'department': 'department',
      'quốc tịch': 'nationality',
      'nationality': 'nationality',
      'trạng thái': 'status',
      'status': 'status',
      'ghi chú': 'notes',
      'notes': 'notes'
    },
    pcs: {
      'công ty': 'companyId',
      'company': 'companyId',
      'company code': 'companyId',
      'company id': 'companyId',
      'companyid': 'companyId',
      'mã pc': 'pcNumber',
      'pc number': 'pcNumber',
      'pc': 'pcNumber',
      'phân loại': 'type',
      'type': 'type',
      'ngày mua': 'purchaseDate',
      'purchase date': 'purchaseDate',
      'bảo hành đến': 'warrantyUntil',
      'warranty until': 'warrantyUntil',
      'bo mạch chủ': 'mainboard',
      'mainboard': 'mainboard',
      'cpu': 'cpu',
      'ssd-hdd': 'storage',
      'ổ cứng': 'storage',
      'ram': 'ram',
      'địa chỉ mac': 'macAddress',
      'mac address': 'macAddress',
      'hệ điều hành': 'currentOs',
      'current os': 'currentOs',
      'currentos': 'currentOs',
      'office ver': 'officeVer',
      'officever': 'officeVer',
      'ngày bàn giao': 'hoDate',
      'ho date': 'hoDate',
      'ngày thu hồi': 'returnDate',
      'return date': 'returnDate',
      'người sử dụng': 'employeeName',
      'employee name': 'employeeName',
      'mã nhân viên': 'assignedEmployeeId',
      'employee id': 'assignedEmployeeId',
      'username': 'assignedUsername',
      'phòng ban': 'department',
      'department': 'department',
      'quốc tịch': 'nationality',
      'nationality': 'nationality',
      'trạng thái': 'status',
      'status': 'status',
      'ghi chú': 'notes',
      'notes': 'notes'
    },
    monitors: {
      'công ty': 'companyId',
      'company': 'companyId',
      'company code': 'companyId',
      'company id': 'companyId',
      'companyid': 'companyId',
      'mã màn hình': 'monitorNumber',
      'monitor number': 'monitorNumber',
      'serial': 'serialNumber',
      'serial number': 'serialNumber',
      'số serial': 'serialNumber',
      'phân loại': 'type',
      'type': 'type',
      'ngày mua': 'purchaseDate',
      'purchase date': 'purchaseDate',
      'bảo hành đến': 'warrantyUntil',
      'warranty until': 'warrantyUntil',
      'ngày bàn giao': 'hoDate',
      'ho date': 'hoDate',
      'ngày thu hồi': 'returnDate',
      'return date': 'returnDate',
      'model': 'model',
      'hãng sản xuất': 'brandName',
      'brandname': 'brandName',
      'manufacturer': 'brandName',
      'kích thước': 'size',
      'size': 'size',
      'độ phân giải': 'resolution',
      'resolution': 'resolution',
      'trạng thái': 'status',
      'status': 'status',
      'người sử dụng': 'employeeName',
      'employee name': 'employeeName',
      'mã nhân viên': 'assignedEmployeeId',
      'employee id': 'assignedEmployeeId',
      'username': 'assignedUsername',
      'phòng ban': 'department',
      'department': 'department',
      'ghi chú': 'notes',
      'notes': 'notes'
    },
    desk_phones: {
      'id': 'deviceCode',
      'ext number': 'phoneNumber',
      'extnumber': 'phoneNumber',
      'extension number': 'phoneNumber',
      'phone number': 'phoneNumber',
      'purchase date': 'purchaseDate',
      'warranty_until': 'warrantyUntil',
      'warranty until': 'warrantyUntil',
      'model': 'model',
      'mac': 'macAddress',
      'mac address': 'macAddress',
      'company': 'companyId',
      'combany': 'companyId',
      'company code': 'companyId',
      'company id': 'companyId',
      'companyid': 'companyId',
      'employee id': 'assignedEmployeeId',
      'mã nhân viên': 'assignedEmployeeId',
      'username': 'assignedUsername',
      'employee name': 'employeeName',
      'shared name': 'sharedName',
      'status': 'status',
      'trạng thái': 'status',
      'notes': 'notes',
      'ghi chú': 'notes'
    },
    users: {
      'mã nhân viên': 'employeeId',
      'mã nv': 'employeeId',
      'mã nhân sự': 'employeeId',
      'employee id': 'employeeId',
      'employee_id': 'employeeId',
      'employeeid': 'employeeId',
      'công ty': 'companyId',
      'company': 'companyId',
      'company code': 'companyId',
      'company id': 'companyId',
      'companyid': 'companyId',
      'tên tài khoản': 'username',
      'username': 'username',
      'họ và tên': 'fullName',
      'họ tên': 'fullName',
      'fullname': 'fullName',
      'full name': 'fullName',
      'email': 'email',
      'số điện thoại': 'phone',
      'phone': 'phone',
      'chức danh': 'jobTitle',
      'job title': 'jobTitle',
      'phòng ban': 'department',
      'department': 'department',
      'quốc tịch': 'nationality',
      'nationality': 'nationality',
      'nationality code': 'nationality',
      'ngày bắt đầu làm việc': 'startDate',
      'start date': 'startDate',
      'startdate': 'startDate',
      'trạng thái': 'status',
      'status': 'status',
      'ghi chú': 'notes',
      'notes': 'notes'
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setFileName(file.name);
    setImportResult(null);

    const reader = new FileReader();
    reader.onload = async evt => {
      try {
        const bstr = evt.target?.result;
        const wb = XLSX.read(bstr, { type: 'binary' });
        const firstSheet = wb.SheetNames[0];
        const ws = wb.Sheets[firstSheet];
        const rawJson: any[] = XLSX.utils.sheet_to_json(ws, { defval: '' });

        if (rawJson.length === 0) {
          setImportResult({ success: false, error: t('excel.error.emptyFile') });
          return;
        }

        const rawCols = Object.keys(rawJson[0]);
        setPreviewColumns(rawCols);

        // Normalize and map columns to internal field names
        const tableMap = columnMapping[selectedTable] || {};
        const normalized = rawJson.map((row, rowIndex) => {
          const item: any = { __excelRow: rowIndex + 2 };
          Object.keys(row).forEach(key => {
            const cleanKey = key.trim().toLowerCase().replace(/\s*\([^)]*\)/g, '').trim();
            const mappedField = tableMap[cleanKey] || key;
            const value = row[key];
            if (String(value ?? '').trim() || !String(item[mappedField] ?? '').trim()) {
              item[mappedField] = value;
            }
          });

          const dateFields = ['purchaseDate', 'warrantyUntil', 'hoDate', 'returnDate', 'rentalEndDate', 'startDate'];
          dateFields.forEach(field => {
            const value = item[field];
            if (typeof value === 'number' && Number.isFinite(value)) {
              const parsed = XLSX.SSF.parse_date_code(value);
              if (parsed) {
                item[field] = `${String(parsed.y).padStart(4, '0')}-${String(parsed.m).padStart(2, '0')}-${String(parsed.d).padStart(2, '0')}`;
              }
            } else if (value) {
              const normalizedDate = parseImportDate(value);
              if (normalizedDate) item[field] = normalizedDate;
            }
          });

          if (typeof item.ownershipType === 'string') {
            const ownership = item.ownershipType.trim().toLowerCase()
              .normalize('NFD')
              .replace(/[\u0300-\u036f]/g, '');
            if (['thue', 'dang thue', 'rent', 'rental', 'rented', 'lease', 'leased'].includes(ownership)) item.ownershipType = 'RENTED';
            if (['mua', 'so huu', 'purchased', 'purchase', 'owned', 'bought'].includes(ownership)) item.ownershipType = 'PURCHASED';
          }
          if (!item.ownershipType && (String(item.monthlyRentalCost ?? '').trim() !== '' || item.rentalEndDate)) {
            item.ownershipType = 'RENTED';
          }

          if (selectedTable === 'users' && typeof item.nationality === 'string' && item.nationality.trim()) {
            const nationality = item.nationality.trim().toUpperCase()
              .normalize('NFD')
              .replace(/[\u0300-\u036f]/g, '');
            if (['VN', 'VIETNAM', 'VIETNAMESE'].includes(nationality)) item.nationality = 'VN';
            else if (['KR', 'KOREA', 'KOREAN', 'SOUTH KOREA', 'REPUBLIC OF KOREA', 'HAN QUOC'].includes(nationality)) item.nationality = 'KR';
            else if (['IN', 'INDIA', 'INDIAN', 'AN DO', 'BHARAT'].includes(nationality)) item.nationality = 'IN';
          }

          // Ensure sensible default values
          const hasExplicitStatus = String(item.status ?? '').trim() !== '';
          if (!item.status) {
            item.status = selectedTable === 'users' ? 'ACTIVE' : 'IN_STOCK';
          }
          item.__hasExplicitStatus = hasExplicitStatus;
          const normalizedStatus = String(item.status)
            .trim()
            .toLowerCase()
            .replace(/đ/g, 'd')
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .replace(/\s+/g, ' ');
          if (normalizedStatus === 'in_use' || normalizedStatus === 'using' || normalizedStatus === 'dang cap phat' || normalizedStatus === 'dang su dung') item.status = 'IN_USE';
          if (normalizedStatus === 'in_stock' || normalizedStatus === 'standby' || normalizedStatus === 'stand by' || normalizedStatus === 'trong kho' || normalizedStatus === 'san sang') item.status = 'IN_STOCK';
          if (normalizedStatus === 'maintenance' || normalizedStatus === 'dang sua chua' || normalizedStatus === 'bao hanh') item.status = 'MAINTENANCE';
          if (normalizedStatus === 'broken' || normalizedStatus === 'hu hong') item.status = 'BROKEN';
          if (normalizedStatus === 'disposed' || normalizedStatus === 'da thanh ly') item.status = 'DISPOSED';
          if (normalizedStatus === 'active' || normalizedStatus === 'dang lam viec') item.status = 'ACTIVE';
          if (normalizedStatus === 'inactive' || normalizedStatus === 'da nghi viec') item.status = 'INACTIVE';

          return item;
        });

        const mappedFieldNames = new Set(Object.values(tableMap));
        const meaningfulRows = normalized.filter(item =>
          Object.entries(item).some(([key, value]) =>
            mappedFieldNames.has(key)
              && (key !== 'status' || item.__hasExplicitStatus)
              && String(value ?? '').trim()
          )
        ).map(({ __hasExplicitStatus, ...item }) => item);

        if (['users', 'laptops', 'pcs', 'monitors', 'desk_phones'].includes(selectedTable)) {
          const [companies, departments] = await Promise.all([
            api.getCompanies(),
            api.getDepartments()
          ]);
          normalized.forEach(item => {
            if (item.companyId) return;

            const departmentName = typeof item.department === 'string' ? item.department.trim().toLowerCase() : '';
            const department = departments.find((entry: any) =>
              departmentName && [entry.name, entry.code].some(value =>
                typeof value === 'string' && value.trim().toLowerCase() === departmentName
              )
            );
            const company = department && companies.find((entry: any) => entry.id === department.companyId);

            if (company) {
              item.companyId = company.code;
              return;
            }

            if (selectedTable === 'users' && typeof item.email === 'string') {
              const emailDomain = item.email.split('@')[1]?.trim().toLowerCase();
              const emailCompany = companies.find((entry: any) =>
                entry.emailDomain && entry.emailDomain.replace(/^@/, '').toLowerCase() === emailDomain
              );
              if (emailCompany) item.companyId = emailCompany.code;
            }
          });
        }

        setParsedData(meaningfulRows);
      } catch (err: any) {
        setImportResult({ success: false, error: 'Lỗi đọc file: ' + err.message });
      }
    };
    reader.readAsBinaryString(file);
  };

  const handleExecuteImport = async () => {
    if (parsedData.length === 0) return;
    setIsImporting(true);
    setImportResult(null);

    const assetTables = ['laptops', 'pcs', 'monitors', 'desk_phones'];
    if (assetTables.includes(selectedTable)) {
      const validationErrors = parsedData.flatMap((item, index) => {
        const row = item.__excelRow || index + 2;
        if (selectedTable === 'laptops') {
          const hasRentalFields = String(item.monthlyRentalCost ?? '').trim() !== '' || Boolean(item.rentalEndDate);
          if (item.ownershipType === 'PURCHASED' && hasRentalFields) {
            return [{ row, message: t('asset.validation.laptop.rentalNotAllowedForPurchased') }];
          }
          if (item.ownershipType === 'RENTED' && (!Number(item.monthlyRentalCost) || !item.rentalEndDate)) {
            return [{ row, message: t('asset.validation.laptop.rentalFieldsRequired') }];
          }
        }
        if (!String(item.pcNumber || '').trim() && selectedTable === 'pcs') {
          return [{ row, message: t('excel.error.missingPc') }];
        }
        if (!String(item.monitorNumber || '').trim() && selectedTable === 'monitors') {
          return [{ row, message: t('excel.error.missingMonitor') }];
        }
        if (!String(item.deviceCode || '').trim() && selectedTable === 'desk_phones') {
          return [{ row, message: t('excel.error.missingDeskPhoneCode') }];
        }
        const hasEmployeeId = String(item.assignedEmployeeId || '').trim();
        const hasEmployeeName = String(item.employeeName || '').trim();
        if (item.status === 'IN_STOCK' && (hasEmployeeId || hasEmployeeName)) {
          return [{ row, message: t('excel.error.stockAssigned') }];
        }
        if (item.status === 'IN_USE' && !hasEmployeeId) {
          return [{ row, message: t('excel.error.assigneeRequired') }];
        }
        return [];
      });
      if (validationErrors.length > 0) {
        setImportResult({ success: false, count: 0, error: t('excel.error.invalidRows').replace('{count}', validationErrors.length.toLocaleString(locale)), errors: validationErrors });
        setIsImporting(false);
        return;
      }
    }

    try {
      const res = await api.importBatch(selectedTable, parsedData);
      setImportResult({ success: res.success, count: res.count, deskPhonesAutoMapped: res.deskPhonesAutoMapped, error: res.error, errors: res.errors });
      onRefreshAll();
    } catch (err: any) {
      setImportResult({ success: false, error: err.message });
    } finally {
      setIsImporting(false);
    }
  };

  // Download Sample Template for chosen table
  const downloadSampleTemplate = () => {
    const header = (vietnamese: string, english: string) => language === 'vi' ? vietnamese : english;
    const activeCompanies = companies.filter(company => company.status !== 'INACTIVE');
    const primaryCompany = activeCompanies.find(company => company.id === defaultCompanyId) || activeCompanies[0] || companies[0];
    const secondaryCompany = activeCompanies.find(company => company.id !== primaryCompany?.id) || primaryCompany;
    const primaryCompanyCode = (primaryCompany?.code || primaryCompany?.shortName || 'ACME').trim();
    const secondaryCompanyCode = (secondaryCompany?.code || secondaryCompany?.shortName || primaryCompanyCode).trim();
    const primaryCompanyDepts = departments.filter(dept => dept.status !== 'INACTIVE' && (!primaryCompany || dept.companyId === primaryCompany.id));
    const sampleDepartment = (primaryCompanyDepts[0]?.name || departments[0]?.name || 'IT').trim();
    const sampleEmailDomain = (primaryCompany?.emailDomain || 'company.vn').trim().replace(/^@/, '').toLowerCase() || 'company.vn';

    let sampleData: any[] = [];
    let sheetName = '';

    if (selectedTable === 'laptops') {
      sheetName = language === 'vi' ? 'Mau_Import_Laptop' : 'Laptop_Import_Template';
      sampleData = [
        {
          [header('Công ty (Company ID)', 'Company ID')]: primaryCompanyCode,
          [header('Số Serial', 'Serial Number')]: '5CD9876ABC',
          [header('Số hợp đồng', 'Contract No')]: 'PO-2024-001',
          [header('Hình thức sở hữu', 'Ownership Type')]: header('Mua', 'Purchased'),
          [header('Phân loại', 'Type')]: 'Ultrabook',
          [header('Ngày mua', 'Purchase Date')]: '2024-01-15',
          [header('Giá mua', 'Purchase Cost')]: 35000000,
          [header('Chi phí thuê tháng', 'Monthly Rental Cost')]: '',
          [header('Ngày kết thúc thuê', 'Rental End Date')]: '',
          [header('Bảo hành đến', 'Warranty Until')]: '2027-01-15',
          'Model': 'Latitude 7440',
          [header('Hãng sản xuất', 'Manufacturer')]: 'Dell',
          'CPU': 'Intel Core i7-1365U',
          'SSD-HDD': '512GB NVMe SSD',
          'RAM': '16GB DDR5',
          [header('Địa chỉ MAC', 'MAC Address')]: '00:1A:2B:3C:4D:5E',
          'Current OS': 'Windows 11 Pro',
          'Office Ver': 'Microsoft 365 E3',
          'HO Date': '2024-01-20',
          'Return Date': '',
          'Employee Name': 'Tran Van Hoang',
          'Employee ID': 'EMP-099',
          'Department': sampleDepartment,
          'Nationality': header('Việt Nam', 'Vietnam'),
          'Status': header('Đang sử dụng', 'Using'),
          'Notes': header('Laptop mua, đang cấp cho nhân viên (bắt buộc có Employee ID)', 'Purchased laptop assigned to an employee (Employee ID required)')
        },
        {
          [header('Công ty (Company ID)', 'Company ID')]: secondaryCompanyCode,
          [header('Số Serial', 'Serial Number')]: '5CD9876ABD',
          [header('Số hợp đồng', 'Contract No')]: 'RENT-2026-001',
          [header('Hình thức sở hữu', 'Ownership Type')]: header('Thuê', 'Rent'),
          [header('Phân loại', 'Type')]: 'Ultrabook',
          [header('Ngày mua', 'Purchase Date')]: '2026-09-10',
          [header('Giá mua', 'Purchase Cost')]: '',
          [header('Chi phí thuê tháng', 'Monthly Rental Cost')]: 1100000,
          [header('Ngày kết thúc thuê', 'Rental End Date')]: '2030-09-09',
          [header('Bảo hành đến', 'Warranty Until')]: '',
          'Model': 'Latitude 7440',
          [header('Hãng sản xuất', 'Manufacturer')]: 'Dell',
          'CPU': 'Intel Core i7-1365U',
          'SSD-HDD': '512GB NVMe SSD',
          'RAM': '16GB DDR5',
          [header('Địa chỉ MAC', 'MAC Address')]: '00:1A:2B:3C:4D:5F',
          'Current OS': 'Windows 11 Pro',
          'Office Ver': 'Microsoft 365 E3',
          'HO Date': '',
          'Return Date': '',
          'Employee Name': '',
          'Employee ID': '',
          'Department': '',
          'Nationality': header('Việt Nam', 'Vietnam'),
          'Status': header('Trong kho', 'Standby'),
          'Notes': header('Ví dụ laptop thuê: cần có giá thuê và ngày kết thúc hợp đồng', 'Rental example: monthly rent and contract end date are required')
        }
      ];
    } else if (selectedTable === 'pcs') {
      sheetName = language === 'vi' ? 'Mau_Import_PC' : 'PC_Import_Template';
      sampleData = [
        {
          [header('Công ty (Company ID)', 'Company ID')]: primaryCompanyCode,
          [header('Mã PC', 'PC Number')]: 'PC-ACC-009',
          [header('Phân loại', 'Type')]: 'SFF',
          [header('Ngày mua', 'Purchase Date')]: '2024-02-10',
          [header('Bảo hành đến', 'Warranty Until')]: '2027-02-10',
          'Mainboard': 'ASUS Prime B760M',
          'CPU': 'Intel Core i5-13400',
          'SSD-HDD': '512GB NVMe',
          'RAM': '16GB DDR4',
          [header('Địa chỉ MAC', 'MAC Address')]: '14:2D:27:88:99:00',
          'Current OS': 'Windows 11 Pro',
          'Office Ver': 'Office 2021 Pro',
          'HO Date': '2024-02-15',
          'Return Date': '',
          'Employee Name': '',
          'Employee ID': '',
          'Department': '',
          'Nationality': header('Việt Nam', 'Vietnam'),
          'Status': header('Trong kho', 'Standby'),
          'Notes': header('Bộ máy tính để bàn kế toán', 'Desktop PC for accounting')
        },
        {
          [header('Công ty (Company ID)', 'Company ID')]: primaryCompanyCode,
          [header('Mã PC', 'PC Number')]: 'PC-IT-010',
          [header('Phân loại', 'Type')]: 'Tower',
          [header('Ngày mua', 'Purchase Date')]: '2024-03-10',
          [header('Bảo hành đến', 'Warranty Until')]: '2027-03-10',
          'Mainboard': 'ASUS Prime B760M',
          'CPU': 'Intel Core i5-13400',
          'SSD-HDD': '512GB NVMe',
          'RAM': '16GB DDR4',
          [header('Địa chỉ MAC', 'MAC Address')]: '14:2D:27:88:99:01',
          'Current OS': 'Windows 11 Pro',
          'Office Ver': 'Office 2021 Pro',
          'HO Date': '2024-03-15',
          'Return Date': '',
          'Employee Name': 'Tran Van Hoang',
          'Employee ID': 'EMP-099',
          'Department': sampleDepartment,
          'Nationality': header('Việt Nam', 'Vietnam'),
          'Status': header('Đang sử dụng', 'Using'),
          'Notes': header('Cấp cho nhân viên, bắt buộc có Employee ID', 'Assigned to an employee; Employee ID is required')
        },
        {
          [header('Công ty (Company ID)', 'Company ID')]: primaryCompanyCode,
          [header('Mã PC', 'PC Number')]: 'PC-IT-011',
          [header('Phân loại', 'Type')]: 'SFF',
          [header('Ngày mua', 'Purchase Date')]: '2024-04-10',
          [header('Bảo hành đến', 'Warranty Until')]: '2027-04-10',
          'Mainboard': 'Dell OEM',
          'CPU': 'Intel Core i5-12500',
          'SSD-HDD': '512GB SSD',
          'RAM': '16GB DDR4',
          [header('Địa chỉ MAC', 'MAC Address')]: '14:2D:27:88:99:02',
          'Current OS': 'Windows 11 Pro',
          'Office Ver': 'Office 2021 Pro',
          'HO Date': '',
          'Return Date': '',
          'Employee Name': '',
          'Employee ID': '',
          'Department': '',
          'Nationality': header('Việt Nam', 'Vietnam'),
          'Status': header('Đang sửa chữa', 'Maintenance'),
          'Notes': header('Đang chờ kiểm tra phần cứng', 'Waiting for hardware inspection')
        },
        {
          [header('Công ty (Company ID)', 'Company ID')]: primaryCompanyCode,
          [header('Mã PC', 'PC Number')]: 'PC-OLD-012',
          [header('Phân loại', 'Type')]: 'Tower',
          [header('Ngày mua', 'Purchase Date')]: '2020-05-10',
          [header('Bảo hành đến', 'Warranty Until')]: '2023-05-10',
          'Mainboard': 'Dell OEM',
          'CPU': 'Intel Core i3',
          'SSD-HDD': '256GB SSD',
          'RAM': '8GB DDR4',
          [header('Địa chỉ MAC', 'MAC Address')]: '14:2D:27:88:99:03',
          'Current OS': 'Windows 10 Pro',
          'Office Ver': 'Office 2019',
          'HO Date': '',
          'Return Date': '2026-01-15',
          'Employee Name': '',
          'Employee ID': '',
          'Department': '',
          'Nationality': header('Việt Nam', 'Vietnam'),
          'Status': header('Đã thanh lý', 'Disposed'),
          'Notes': header('Không còn sử dụng', 'No longer in use')
        }
      ];
    } else if (selectedTable === 'monitors') {
      sheetName = language === 'vi' ? 'Mau_Import_Man_Hinh' : 'Monitor_Import_Template';
      sampleData = [
        {
          [header('Công ty (Company ID)', 'Company ID')]: primaryCompanyCode,
          [header('Mã màn hình', 'Monitor Number')]: 'MON-LG-099',
          [header('Số Serial', 'Serial Number')]: 'CN-0123456789',
          [header('Phân loại', 'Type')]: 'IPS',
          [header('Ngày mua', 'Purchase Date')]: '2024-03-01',
          [header('Bảo hành đến', 'Warranty Until')]: '2027-03-01',
          'Model': '27UP850N',
          [header('Hãng sản xuất', 'Manufacturer')]: 'LG',
          [header('Kích thước', 'Size')]: '27 inch',
          [header('Độ phân giải', 'Resolution')]: '4K UHD (3840 x 2160)',
          'HO Date': '',
          'Return Date': '',
          'Status': header('Trong kho', 'Standby'),
          'Employee Name': '',
          'Employee ID': '',
          'Username': '',
          'Department': '',
          'Notes': header('Cổng Type-C sạc 90W', '90W USB Type-C charging')
        },
        {
          [header('Công ty (Company ID)', 'Company ID')]: primaryCompanyCode,
          [header('Mã màn hình', 'Monitor Number')]: 'MON-LG-100',
          [header('Số Serial', 'Serial Number')]: 'CN-0123456790',
          [header('Phân loại', 'Type')]: 'IPS',
          [header('Ngày mua', 'Purchase Date')]: '2024-03-01',
          [header('Bảo hành đến', 'Warranty Until')]: '2027-03-01',
          'Model': '27UP850N',
          [header('Hãng sản xuất', 'Manufacturer')]: 'LG',
          [header('Kích thước', 'Size')]: '27 inch',
          [header('Độ phân giải', 'Resolution')]: '4K UHD (3840 x 2160)',
          'HO Date': '2024-03-05',
          'Return Date': '',
          'Status': header('Đang sử dụng', 'Using'),
          'Employee Name': 'Tran Van Hoang',
          'Employee ID': 'EMP-099',
          'Username': '',
          'Department': sampleDepartment,
          'Notes': header('Đang cấp cho nhân viên (bắt buộc có Employee ID)', 'Assigned to an employee (Employee ID required)')
        }
      ];
    } else if (selectedTable === 'desk_phones') {
      sheetName = language === 'vi' ? 'Mau_Import_Dien_Thoai_Ban' : 'Desk_Phone_Import_Template';
      sampleData = [
        {
          'ID': `${primaryCompanyCode}-DP.1`,
          'Ext number': '4900',
          'Purchase Date': '2022-06-01',
          'warranty_until': '',
          'Model': 'Yealink T31G (poe)',
          'mac': '80:5e:0c:95:71:4c',
          'Company': primaryCompanyCode,
          'Employee ID': 'EMP-099',
          'Status': header('Đang sử dụng', 'Using'),
          'Notes': header('Cấp cho nhân viên (có Employee ID)', 'Assigned to an employee (Employee ID)')
        },
        {
          'ID': `${primaryCompanyCode}-DP.2`,
          'Ext number': '4901',
          'Purchase Date': '2022-06-01',
          'warranty_until': '',
          'Model': 'Yealink T31G (poe)',
          'mac': '80:5e:0c:95:71:4d',
          'Company': primaryCompanyCode,
          'Employee ID': '',
          'Status': header('Trong kho', 'Standby'),
          'Notes': header('Chưa cấp phát', 'Not assigned')
        }
      ];
    } else if (selectedTable === 'users') {
      sheetName = language === 'vi' ? 'Mau_Import_User' : 'Employee_Import_Template';
      const headers = getUserExcelHeaders(language);
      sampleData = [
        {
          [headers.employeeId]: 'EMP-099',
          [headers.companyId]: primaryCompanyCode,
          [headers.username]: 'tranvanhoang',
          [headers.fullName]: 'Trần Văn Hoàng',
          [headers.email]: `hoang.tran@${sampleEmailDomain}`,
          [headers.phone]: '0988776655',
          [headers.jobTitle]: 'Senior DevOps Engineer',
          [headers.department]: sampleDepartment,
          [headers.nationality]: 'VN',
          [headers.startDate]: '2024-01-08',
          [headers.status]: header('Đang làm việc', 'Active'),
          [headers.notes]: header('Nhân viên mới ký HĐLĐ', 'New employee')
        },
        {
          [headers.employeeId]: 'EMP-100',
          [headers.companyId]: primaryCompanyCode,
          [headers.username]: 'nguyenvana',
          [headers.fullName]: 'Nguyễn Văn A',
          [headers.email]: `a.nguyen@${sampleEmailDomain}`,
          [headers.phone]: '0911222333',
          [headers.jobTitle]: 'Accountant',
          [headers.department]: sampleDepartment,
          [headers.nationality]: 'VN',
          [headers.startDate]: '2022-03-01',
          [headers.status]: header('Đã nghỉ việc', 'Inactive'),
          [headers.notes]: header('Nhân viên đã nghỉ việc', 'Former employee')
        }
      ];
    }

    const ws = XLSX.utils.json_to_sheet(sampleData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, sheetName);

    if (companies.length > 0 || departments.length > 0) {
      const companyMap = new Map(companies.map(company => [company.id, company]));
      const refRows: Array<Record<string, string>> = [];
      for (const company of companies) {
        const companyDepts = departments.filter(dept => dept.companyId === company.id);
        if (companyDepts.length === 0) {
          refRows.push({
            [header('Mã công ty (Company Code)', 'Company Code')]: company.code || company.shortName || '',
            [header('Tên công ty', 'Company Name')]: company.name,
            [header('Phòng ban', 'Department')]: '',
            [header('Domain Email', 'Email Domain')]: company.emailDomain || ''
          });
        } else {
          for (const dept of companyDepts) {
            refRows.push({
              [header('Mã công ty (Company Code)', 'Company Code')]: company.code || company.shortName || '',
              [header('Tên công ty', 'Company Name')]: company.name,
              [header('Phòng ban', 'Department')]: dept.name,
              [header('Domain Email', 'Email Domain')]: company.emailDomain || ''
            });
          }
        }
      }
      if (refRows.length === 0) {
        for (const dept of departments) {
          const company = companyMap.get(dept.companyId);
          refRows.push({
            [header('Mã công ty (Company Code)', 'Company Code')]: company?.code || company?.shortName || '',
            [header('Tên công ty', 'Company Name')]: company?.name || '',
            [header('Phòng ban', 'Department')]: dept.name,
            [header('Domain Email', 'Email Domain')]: company?.emailDomain || ''
          });
        }
      }
      const refSheetName = language === 'vi' ? 'Danh_Muc_Tham_Chieu' : 'Reference_List';
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(refRows), refSheetName);
    }

    XLSX.writeFile(wb, `${sheetName}.xlsx`);
  };

  const handleExportExcel = async () => {
    if (!selectedExportTables.length || isExporting) return;
    setIsExporting(true);
    setExportError('');
    try {
      const wb = XLSX.utils.book_new();
      const [companies, sites, departments, allUsers] = await Promise.all([
        api.getCompanies().catch(() => []),
        api.getSites().catch(() => []),
        api.getDepartments().catch(() => []),
        selectedExportTables.some(t => ['users', 'laptops', 'pcs', 'monitors'].includes(t))
          ? api.getUsers().catch(() => [])
          : Promise.resolve([])
      ]);
      const companyName = (id?: string) => companies.find(c => c.id === id)?.code || '';
      const siteName = (id?: string) => sites.find(s => s.id === id)?.name || '';
      const deptName = (id?: string, fallback?: string) => departments.find(d => d.id === id)?.name || fallback || '';
      const userName = (id?: string) => {
        if (!id) return '';
        const matched = allUsers.find(u => u.id === id);
        return matched ? `${matched.employeeId} - ${matched.fullName}` : '';
      };

      if (selectedExportTables.includes('users')) {
        const rows = allUsers.map(u => ({
          'Employee ID': u.employeeId,
          'Họ và tên': u.fullName,
          Email: u.email || '',
          'Chức danh': u.jobTitle || '',
          'Công ty': companyName(u.companyId),
          'Chi nhánh': siteName(u.siteId),
          'Phòng ban': deptName(u.departmentId, u.department),
          'Quốc tịch': u.nationality || '',
          'Trạng thái': u.status,
          'Ngày vào làm': u.startDate || '',
          'Ghi chú': u.notes || ''
        }));
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'Users');
      }

      let cachedLaptops: any[] | null = null;
      if (selectedExportTables.includes('laptops') || selectedExportTables.includes('laptopCost')) {
        cachedLaptops = await api.getLaptops();
      }
      if (selectedExportTables.includes('laptops') && cachedLaptops) {
        const rows = cachedLaptops.map(l => ({
          'Công ty': companyName(l.companyId),
          'Chi nhánh': siteName(l.siteId),
          'Số Serial': l.serialNumber,
          'Hình thức': l.ownershipType || 'PURCHASED',
          'Số hợp đồng': l.contractNo || '',
          'Hãng': l.brandName || '',
          Model: l.model || '',
          CPU: l.cpu || '',
          RAM: l.ram || '',
          'Ổ cứng': l.storage || '',
          'Trạng thái': l.status,
          'Người dùng': userName(l.assignedUserId),
          'Ngày mua': l.purchaseDate || '',
          'Giá mua': l.purchaseCost ?? '',
          'Giá thuê/tháng': l.monthlyRentalCost ?? '',
          'Hết hạn thuê': l.rentalEndDate || '',
          'Ghi chú': l.notes || ''
        }));
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'Laptops');
      }
      if (selectedExportTables.includes('laptopCost') && cachedLaptops) {
        const rented = cachedLaptops.filter(l => l.ownershipType === 'RENTED');
        const rows = rented.map(l => ({
          'Kỳ báo cáo': costMonth,
          'Công ty': companyName(l.companyId),
          'Số Serial': l.serialNumber,
          'Số hợp đồng': l.contractNo || '',
          Model: l.model || '',
          'Trạng thái': l.status,
          'Chi phí thuê/tháng': Number(l.monthlyRentalCost || 0),
          'Hết hạn thuê': l.rentalEndDate || ''
        }));
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), `Laptop_Cost_${costMonth}`);
      }
      if (selectedExportTables.includes('pcs')) {
        const rows = (await api.getPcs()).map(p => ({
          'Công ty': companyName(p.companyId),
          'Chi nhánh': siteName(p.siteId),
          'Mã PC': p.pcNumber,
          'Phân loại': p.type || '',
          Mainboard: p.mainboard || '',
          CPU: p.cpu || '',
          RAM: p.ram || '',
          'Ổ cứng': p.storage || '',
          'Trạng thái': p.status,
          'Người dùng': userName(p.assignedUserId),
          'Ghi chú': p.notes || ''
        }));
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'Desktop_PCs');
      }
      if (selectedExportTables.includes('monitors')) {
        const rows = (await api.getMonitors()).map(m => ({
          'Công ty': companyName(m.companyId),
          'Chi nhánh': siteName(m.siteId),
          'Mã màn hình': m.monitorNumber,
          'Số Serial': m.serialNumber || '',
          'Hãng': m.brandName || '',
          Model: m.model || '',
          'Kích thước': m.size || '',
          'Trạng thái': m.status,
          'Người dùng': userName(m.assignedUserId),
          'Ghi chú': m.notes || ''
        }));
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'Monitors');
      }
      if (selectedExportTables.includes('networkDevices')) {
        const rows = (await api.getNetworkDevices()).map(n => ({
          'Công ty': companyName(n.companyId),
          'Mã thiết bị': n.deviceCode,
          'Tên thiết bị': n.deviceName,
          'Loại': n.deviceType,
          'Hãng': n.brandName || '',
          Model: n.model || '',
          IP: n.ipAddress || '',
          'Vị trí': n.location || '',
          'Trạng thái': n.status,
          'Ghi chú': n.notes || ''
        }));
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'Network_Devices');
      }
      if (selectedExportTables.includes('softwareLicenses')) {
        const rows = (await api.getSoftwareLicenses()).map(l => ({
          'Công ty': companyName(l.companyId),
          'Phần mềm': l.softwareName,
          'Loại bản quyền': l.licenseType || '',
          'Chu kỳ': l.billingCycle || '',
          'Tổng Seat': l.seatsTotal ?? '',
          'Đã dùng': l.seatsUsed ?? '',
          'Ngày hết hạn': l.expirationDate || '',
          'Chi phí': l.price ?? '',
          'Trạng thái': l.status,
          'Ghi chú': l.notes || ''
        }));
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'Licenses');
      }
      if (selectedExportTables.includes('vendors')) {
        const rows = (await api.getVendors()).map(v => ({
          'Mã đối tác': v.vendorCode,
          'Tên đối tác': v.name,
          'Loại': v.vendorType || '',
          'Liên hệ': v.contactPerson || '',
          'Điện thoại': v.phone || '',
          Email: v.email || '',
          'Trạng thái': v.status,
          'Ghi chú': v.notes || ''
        }));
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'Vendors');
      }
      if (selectedExportTables.includes('credentials')) {
        const rows = (await api.getCredentials()).map(c => ({
          'Tiêu đề': c.title,
          'Danh mục': c.category || '',
          'URL / Hệ thống': c.targetUrl || '',
          Username: c.username || '',
          'Mật khẩu': '•••••••• (Protected in Vault)',
          Port: c.port || '',
          'Mức bảo mật': c.securityLevel || '',
          'Hết hạn': c.expiresAt || '',
          'Ghi chú': c.notes || ''
        }));
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'Credentials_Metadata');
      }

      const stamp = new Date().toISOString().slice(0, 10);
      XLSX.writeFile(wb, `IT_Asset_Report_${stamp}.xlsx`);
    } catch (error: any) {
      setExportError(error?.message || t('common.unknownError'));
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="p-3 bg-emerald-50 rounded-xl text-emerald-600">
            <FileSpreadsheet className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-slate-900">{t('excel.title')}</h2>
            <p className="text-xs text-slate-500">
              {t('excel.description')}
            </p>
          </div>
        </div>
      </div>

      {/* Grid 2 Sections: Export & Import */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* EXPORT SECTION */}
        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2 mb-3">
              <Download className="w-5 h-5 text-emerald-600" />
              <h3 className="text-sm font-bold text-slate-900">{t('excel.export.title')}</h3>
            </div>
            <p className="text-xs text-slate-600 mb-4 leading-relaxed">
              {t('excel.export.description')}
            </p>

            <div className="grid grid-cols-2 gap-2 mb-6 text-xs">
              {exportOptions.map(option => <label key={option.id} className="flex items-center gap-2 p-2.5 rounded-lg border border-slate-200 hover:bg-slate-50 cursor-pointer"><input type="checkbox" checked={selectedExportTables.includes(option.id)} onChange={event => setSelectedExportTables(current => event.target.checked ? [...current, option.id] : current.filter(id => id !== option.id))} className="accent-emerald-600" /><span>{option.label}</span></label>)}
            </div>
            {selectedExportTables.includes('laptopCost') && (
              <div className="mb-6 rounded-lg border border-emerald-100 bg-emerald-50 p-3 text-xs text-slate-700">
                <label className="block font-semibold">{t('excel.export.costMonth')}<input type="month" value={costMonth} onChange={event => setCostMonth(event.target.value)} className="mt-1 w-full rounded border border-slate-300 bg-white p-2 font-normal" /></label>
                <p className="mt-2 leading-relaxed text-slate-600">{t('excel.export.costDescription')}</p>
              </div>
            )}
          </div>

          {exportError && (
            <p className="mb-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {exportError}
            </p>
          )}

          <button
            type="button"
            disabled={!selectedExportTables.length || isExporting}
            onClick={handleExportExcel}
            className={`w-full py-3 px-4 rounded-lg font-bold text-xs flex items-center justify-center gap-2 shadow-md transition-all text-center ${selectedExportTables.length && !isExporting ? 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-emerald-600/20' : 'bg-slate-200 text-slate-400 cursor-not-allowed'}`}
          >
            <Download className="w-4 h-4" />
            <span>{t('excel.export.download').replace('{count}', selectedExportTables.length.toLocaleString(locale))}</span>
          </button>
        </div>

        {/* IMPORT SECTION */}
        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2 mb-3">
              <UploadCloud className="w-5 h-5 text-blue-600" />
              <h3 className="text-sm font-bold text-slate-900">{t('excel.import.title')}</h3>
            </div>

            {/* Select Table to Import */}
            <div className="mb-4">
              <label className="block text-xs font-semibold text-slate-700 mb-1">{t('excel.import.table')}</label>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {[
                  { id: 'users', label: t('excel.table.users') },
                  { id: 'laptops', label: 'Laptop' },
                  { id: 'pcs', label: t('excel.table.pcs') },
                  { id: 'monitors', label: t('excel.table.monitors') },
                  { id: 'desk_phones', label: t('excel.table.deskPhones') },
                ].map(t => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      setSelectedTable(t.id as any);
                      setHasSelectedTable(true);
                      setParsedData([]);
                      setFileName('');
                      setImportResult(null);
                    }}
                    className={`py-1.5 px-2 rounded-lg text-xs font-semibold border transition ${
                      hasSelectedTable && selectedTable === t.id
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Template Download Link */}
            <div className="flex items-center justify-between mb-4 text-xs bg-blue-50 p-2.5 rounded-lg text-blue-700">
              <span className="flex items-center gap-1.5">
                <FileText className="w-4 h-4" /> {t('excel.import.templatePrompt')}
              </span>
              <button
                disabled={!hasSelectedTable}
                onClick={downloadSampleTemplate}
                className="underline font-bold hover:text-blue-900 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {t('excel.import.templateDownload').replace('{table}', t(`excel.table.${selectedTable}`))}
              </button>
            </div>

            {/* Drag and Drop Zone */}
            <div className="border-2 border-dashed border-slate-300 hover:border-blue-500 rounded-xl p-5 text-center bg-slate-50 transition cursor-pointer relative">
              {hasSelectedTable && <input
                type="file"
                accept=".xlsx, .xls, .csv"
                onChange={handleFileUpload}
                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
              />}
              <UploadCloud className="w-8 h-8 text-slate-400 mx-auto mb-1.5" />
              <p className="text-xs font-semibold text-slate-700">
                {!hasSelectedTable
                  ? t('excel.import.selectTableFirst')
                  : fileName ? t('excel.import.chooseFile').replace('{name}', fileName) : t('excel.import.dropFile')}
              </p>
              <p className="text-[11px] text-slate-400 mt-0.5">{t('excel.import.detectHeaders')}</p>
            </div>
          </div>

          {/* Import Execution Button */}
          {parsedData.length > 0 && (
            <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between">
              <span className="text-xs font-medium text-slate-700">
                {t('excel.import.readRows').replace('{count}', parsedData.length.toLocaleString(locale))}
              </span>
              <button
                id="btn-commit-import"
                onClick={handleExecuteImport}
                disabled={isImporting}
                className="px-4 py-2 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-bold rounded-lg shadow-sm transition flex items-center gap-1.5"
              >
                {isImporting ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                <span>{isImporting ? t('excel.import.importing') : t('excel.import.confirm').replace('{count}', parsedData.length.toLocaleString(locale))}</span>
              </button>
            </div>
          )}

          {/* Result Alert */}
          {importResult && (
            <>
              <div className={`mt-3 p-3 rounded-lg text-xs flex items-center gap-2 ${
                importResult.success ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-rose-50 text-rose-800 border border-rose-200'
              }`}>
                {importResult.success ? <CheckCircle2 className="w-4 h-4 text-emerald-600" /> : <AlertCircle className="w-4 h-4 text-rose-600" />}
                <span>
                  {importResult.success
                    ? t('excel.import.success').replace('{count}', Number(importResult.count || 0).toLocaleString(locale)).replace('{table}', selectedTable)
                    : t('excel.import.partialError').replace('{count}', Number(importResult.count || 0).toLocaleString(locale)).replace('{error}', importResult.error || t('excel.import.rowErrors'))}
                </span>
              </div>
              {Number(importResult.deskPhonesAutoMapped || 0) > 0 && (
                <p className="mt-2 text-xs text-emerald-700">
                  {t('excel.import.deskPhonesAutoMapped').replace('{count}', Number(importResult.deskPhonesAutoMapped).toLocaleString(locale))}
                </p>
              )}
              {importResult.errors && importResult.errors.length > 0 && (
                <div className="mt-2 max-h-40 overflow-y-auto rounded border border-rose-200 bg-white p-2 text-[11px] text-rose-800">
                  {importResult.errors.map(item => <div key={item.row}>{t('excel.import.row').replace('{row}', item.row.toLocaleString(locale)).replace('{message}', item.message)}</div>)}
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Preview Table if File Loaded */}
      {parsedData.length > 0 && (
        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <Table className="w-4 h-4 text-blue-600" />
              <h3 className="text-sm font-bold text-slate-900">{t('excel.preview').replace('{count}', parsedData.length.toLocaleString(locale))}</h3>
            </div>
            <span className="text-xs text-slate-400">{t('excel.targetTable')} <strong>{selectedTable}</strong></span>
          </div>

          <div className="max-h-80 overflow-auto scrollbar-thin border border-slate-200 rounded-lg">
            <table className="w-full text-left text-xs border-separate border-spacing-0">
              <thead className="text-slate-700 font-bold whitespace-nowrap">
                <tr>
                  <th className="sticky top-0 z-20 border-b border-r border-slate-200 bg-slate-100 p-2">#</th>
                  {previewColumns.map((col, idx) => (
                    <th key={idx} className="sticky top-0 z-20 border-b border-r border-slate-200 bg-slate-100 p-2">{col}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {parsedData.slice(0, 10).map((row, rIdx) => (
                  <tr key={rIdx} className="hover:bg-slate-50">
                    <td className="p-2 text-slate-400 font-mono text-[11px] border-r border-slate-100">{rIdx + 1}</td>
                    {previewColumns.map((col, cIdx) => (
                      <td key={cIdx} className="p-2 text-slate-700 whitespace-nowrap border-r border-slate-100">
                        {String(row[col] || row[columnMapping[selectedTable]?.[col.trim().toLowerCase().replace(/\s*\([^)]*\)/g, '').trim()] || ''] || '')}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {parsedData.length > 10 && (
            <p className="text-[11px] text-slate-400 mt-2 text-center">
              {t('excel.remainingRows').replace('{count}', (parsedData.length - 10).toLocaleString(locale))}
            </p>
          )}
        </div>
      )}
    </div>
  );
};
