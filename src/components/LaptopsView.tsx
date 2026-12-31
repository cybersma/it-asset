import React, { useDeferredValue, useMemo, useState, useEffect } from 'react';
import {
  Laptop as LaptopIcon,
  Plus,
  Search,
  Filter,
  Download,
  UserCheck,
  FileText,
  CheckCircle2,
  AlertCircle,
  LoaderCircle,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  X,
  LockKeyhole,
  FileSignature,
} from 'lucide-react';
import { Company, Department, Laptop, LaptopRentalContract, Site, AssetStatus, UserEmployee } from '../types';
import * as XLSX from 'xlsx';
import { organizationNames } from '../lib/organization';
import { RowActions } from './RowActions';
import { DetailModal } from './DetailModal';
import { formatDateForLocale } from '../lib/date-utils';
import { useSystemSettings } from '../providers/SystemSettingsProvider';
import { matchesSearch, normalizeSearchText } from '../lib/search-utils';
import { api } from '../lib/api';
import { SnapshotCalendar } from './SnapshotCalendar';
import { useLanguage } from '../providers/LanguageProvider';
import { LaptopRentalContractsView } from '../features/assets/components/LaptopRentalContractsView';

const formatCurrency = (value: number | string | undefined, language: 'vi' | 'en' = 'vi') => {
  if (value === undefined || value === null || value === '') return '--';
  const amount = Number(value);
  return Number.isFinite(amount) ? `${amount.toLocaleString(language === 'vi' ? 'vi-VN' : 'en-US')} ${language === 'vi' ? 'đ' : 'VND'}` : '--';
};

interface LaptopsViewProps {
  laptops: Laptop[];
  rentalContracts: LaptopRentalContract[];
  companies: Company[];
  sites: Site[];
  departments: Department[];
  users: UserEmployee[];
  initialSearch?: string;
  detailId?: string | null;
  onOpenDetail?: (id: string) => void;
  onCloseDetail?: () => void;
  onAddLaptop: (companyId: string) => void;
  onCompanyFilterChange?: (companyId: string) => void;
  onEditLaptop: (laptop: Laptop) => void;
  onHandover: (laptop: Laptop) => void;
  onPrintHandoverDoc: (laptop: Laptop) => void;
  canEdit?: boolean;
  canManageRentalContracts?: boolean;
  onCreateRentalContract: (data: Parameters<typeof api.createLaptopRentalContract>[0]) => Promise<void>;
  onUpdateRentalContract: (id: string, data: Parameters<typeof api.updateLaptopRentalContract>[1]) => Promise<void>;
}

export const LaptopsView: React.FC<LaptopsViewProps> = ({
  laptops,
  rentalContracts,
  companies,
  sites,
  users,
  initialSearch = '',
  detailId,
  onOpenDetail,
  onCloseDetail,
  onAddLaptop,
  onCompanyFilterChange,
  onEditLaptop,
  onHandover,
  onPrintHandoverDoc,
  canEdit = true,
  canManageRentalContracts = false,
  onCreateRentalContract,
  onUpdateRentalContract
}) => {
  const { t, language } = useLanguage();
  const formatDate = (value?: string | Date | null) => formatDateForLocale(value, language === 'vi' ? 'vi-VN' : 'en-US');
  const formatCostPeriodEnd = (value: string) => {
    const date = new Date(`${value}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() - 1);
    return formatDate(date.toISOString().slice(0, 10));
  };
  const { companySelectorEnabled, branchSelectorEnabled, defaultFilterCompanyId, purchasedOwnershipEnabled, rentedOwnershipEnabled } = useSystemSettings();
  const names = organizationNames(companies, sites);
  const usersById = useMemo(() => new Map(users.map(user => [user.id, user])), [users]);
  const [search, setSearch] = useState(initialSearch);
  const deferredSearch = useDeferredValue(search);
  const [selectedStatus, setSelectedStatus] = useState<string>('ALL');
  const [selectedModel, setSelectedModel] = useState<string>('ALL');
  const [selectedDept, setSelectedDept] = useState<string>('ALL');
  const [selectedCompany, setSelectedCompany] = useState<string>(() => defaultFilterCompanyId || 'ALL');
  const [selectedOwnership, setSelectedOwnership] = useState<string>('ALL');
  const [selectedRam, setSelectedRam] = useState<string>('ALL');
  const [selectedStorage, setSelectedStorage] = useState<string>('ALL');
  const [selectedContract, setSelectedContract] = useState('');
  const [viewTarget, setViewTarget] = useState<Laptop | null>(null);
  const [snapshotDate, setSnapshotDate] = useState('');
  const [snapshotRows, setSnapshotRows] = useState<any[] | null>(null);
  const [snapshotLoading, setSnapshotLoading] = useState(false);
  const [snapshotError, setSnapshotError] = useState('');
  const [isSnapshotPickerOpen, setIsSnapshotPickerOpen] = useState(false);
  const [pickerMonth, setPickerMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [costReport, setCostReport] = useState<any | null>(null);
  const [costReportMonth, setCostReportMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [costReportLoading, setCostReportLoading] = useState(false);
  const [costReportError, setCostReportError] = useState('');
  const [costReportSearch, setCostReportSearch] = useState('');
  const [costReportDepartment, setCostReportDepartment] = useState('ALL');
  const [isRentalContractsOpen, setIsRentalContractsOpen] = useState(false);
  const rentalContractLaptops = useMemo(
    () => !companySelectorEnabled || selectedCompany === 'ALL'
      ? laptops
      : laptops.filter(laptop => laptop.companyId === selectedCompany),
    [laptops, companySelectorEnabled, selectedCompany]
  );
  const rentalContractLaptopIds = useMemo(
    () => new Set(rentalContractLaptops.map(laptop => laptop.id)),
    [rentalContractLaptops]
  );
  const visibleRentalContracts = useMemo(
    () => !companySelectorEnabled || selectedCompany === 'ALL'
      ? rentalContracts
      : rentalContracts.flatMap(contract => {
        const companyLaptops = contract.laptops.filter(laptop => rentalContractLaptopIds.has(laptop.id));
        return companyLaptops.length ? [{ ...contract, laptops: companyLaptops }] : [];
      }),
    [rentalContracts, rentalContractLaptopIds, companySelectorEnabled, selectedCompany]
  );
  const normalizeFilterValue = (value?: string | null) => String(value || '').trim().replace(/\s+/g, ' ');
  const departmentFor = (item: Laptop) => {
    if (!item.assignedUserId) return '';
    const employee = usersById.get(item.assignedUserId);
    if (!employee || (item.companyId && employee.companyId && item.companyId !== employee.companyId)) return '';
    return employee.department?.trim() || '';
  };

  const openDetail = (laptop: Laptop) => {
    setViewTarget(laptop);
    onOpenDetail?.(laptop.id);
  };
  const closeDetail = () => {
    setViewTarget(null);
    onCloseDetail?.();
  };

  useEffect(() => {
    if (!detailId) {
      setViewTarget(null);
      return;
    }
    const laptop = laptops.find(item => item.id === detailId);
    if (laptop) setViewTarget(laptop);
    else onCloseDetail?.();
  }, [detailId, laptops]);

  const monthDate = new Date(`${pickerMonth}-01T00:00:00Z`);
  const daysInPickerMonth = new Date(Date.UTC(monthDate.getUTCFullYear(), monthDate.getUTCMonth() + 1, 0)).getUTCDate();
  const firstDayOffset = (monthDate.getUTCDay() + 6) % 7;
  const pickerDays = Array.from({ length: firstDayOffset + daysInPickerMonth }, (_, index) => index < firstDayOffset ? null : index - firstDayOffset + 1);
  const pickerYear = monthDate.getUTCFullYear();
  const pickerMonthNumber = monthDate.getUTCMonth();
  const pickerYears = Array.from({ length: 31 }, (_, index) => new Date().getFullYear() - 15 + index);
  const pickerMonths = Array.from({ length: 12 }, (_, month) =>
    new Intl.DateTimeFormat(language === 'vi' ? 'vi-VN' : 'en-US', { month: 'long', timeZone: 'UTC' })
      .format(new Date(Date.UTC(2020, month, 1)))
  );

  const movePickerMonth = (offset: number) => {
    const next = new Date(Date.UTC(monthDate.getUTCFullYear(), monthDate.getUTCMonth() + offset, 1));
    setPickerMonth(next.toISOString().slice(0, 7));
  };

  const chooseSnapshotDay = (day: number) => {
    setSnapshotDate(`${pickerMonth}-${String(day).padStart(2, '0')}`);
    setIsSnapshotPickerOpen(false);
  };

  useEffect(() => {
    let isRequestActive = true;
    if (!snapshotDate) {
      setSnapshotRows(null);
      setSnapshotError('');
      setSnapshotLoading(false);
      return;
    }
    setSnapshotLoading(true);
    setSnapshotError('');
    api.getLaptopInventoryAtDate(snapshotDate)
      .then(rows => {
        if (isRequestActive) setSnapshotRows(rows);
      })
      .catch(error => {
        if (isRequestActive) {
          setSnapshotRows([]);
          setSnapshotError(error.message || t('asset.snapshotLoadFailed'));
        }
      })
      .finally(() => {
        if (isRequestActive) setSnapshotLoading(false);
      });
    return () => {
      isRequestActive = false;
    };
  }, [snapshotDate]);

  useEffect(() => {
    if (initialSearch !== undefined) {
      setSearch(initialSearch);
    }
  }, [initialSearch]);

  const displayedLaptops: Laptop[] = useMemo(() => {
    if (snapshotRows === null) return laptops;

    const laptopsById = new Map<string, Laptop>(laptops.map(item => [item.id, item]));
    const laptopsBySerial = new Map<string, Laptop>(laptops.map(item => [item.serialNumber, item]));
    return (snapshotRows as any[]).map((row: any) => {
      const current = (row.id ? laptopsById.get(row.id) : undefined)
        || (row.assetId ? laptopsById.get(row.assetId) : undefined)
        || (row.serialNumber ? laptopsBySerial.get(row.serialNumber) : undefined);
      if (!current) return row as Laptop;
      const snapshotStatus = row.locationType === 'USER'
        ? 'IN_USE'
        : row.locationType === 'IT_INVENTORY'
        ? 'IN_STOCK'
        : row.locationType || current.status;
      return {
        ...current,
        ...row,
        serialNumber: row.serialNumber || current.serialNumber,
        model: row.model || current.model,
        status: snapshotStatus,
        employeeName: row.employeeName ?? current.employeeName,
        department: row.department ?? current.department
      } as Laptop;
    });
  }, [snapshotRows, laptops]);

  const companyLaptops = useMemo(() => displayedLaptops.filter(laptop =>
    !companySelectorEnabled || selectedCompany === 'ALL' || laptop.companyId === selectedCompany
  ), [displayedLaptops, companySelectorEnabled, selectedCompany]);

  const {
    filtered,
    statusOptions,
    models,
    departments,
    companyOptions,
    ownershipOptions,
    ramOptions,
    storageOptions,
    contractOptions,
    hasMissingContract
  } = useMemo(() => {
    const filtered: Laptop[] = [];
    const statusOptions = new Set<AssetStatus>();
    const models = new Set<string>();
    const departments = new Set<string>();
    const companyOptions = new Set<string>();
    const ownershipOptions = new Set<string>();
    const ramOptions = new Set<string>();
    const storageOptions = new Set<string>();
    const contractOptions = new Set<string>();
    const searchTerms = normalizeSearchText(deferredSearch).trim().split(/\s+/).filter(Boolean);
    let hasMissingContract = false;

    for (const item of displayedLaptops) {
      const department = departmentFor(item);
      const model = normalizeFilterValue(item.model);
      const ram = normalizeFilterValue(item.ram);
      const storage = normalizeFilterValue(item.storage);
      const contractNo = normalizeFilterValue(item.contractNo);
      const ownership = item.ownershipType || 'PURCHASED';
      const searchableText = normalizeSearchText([
        item.serialNumber, item.model, item.brandName, item.employeeName,
        item.cpu, item.ram, item.storage, item.macAddress, department, item.contractNo
      ].join(' '));
      const matchSearch = searchTerms.every(term => searchableText.includes(term));
      const matchStatus = selectedStatus === 'ALL' || item.status === selectedStatus;
      const matchModel = selectedModel === 'ALL' || model.toLowerCase() === selectedModel.toLowerCase();
      const matchDept = selectedDept === 'ALL' || department === selectedDept;
      const matchCompany = !companySelectorEnabled || selectedCompany === 'ALL' || item.companyId === selectedCompany;
      const matchOwnership = selectedOwnership === 'ALL' || ownership === selectedOwnership;
      const matchRam = selectedRam === 'ALL' || ram === selectedRam;
      const matchStorage = selectedStorage === 'ALL' || storage === selectedStorage;
      const matchContract = !selectedContract || selectedContract === `contract:${contractNo}`;

      if (matchSearch && matchStatus && matchModel && matchDept && matchCompany && matchOwnership && matchRam && matchStorage && matchContract) {
        filtered.push(item);
      }
      if (matchSearch && matchModel && matchDept && matchCompany && matchOwnership && matchRam && matchStorage && matchContract) {
        statusOptions.add(item.status);
      }
      if (matchSearch && matchStatus && matchDept && matchCompany && matchOwnership && matchRam && matchStorage && matchContract && model) {
        models.add(model);
      }
      if (matchSearch && matchStatus && matchModel && matchCompany && matchOwnership && matchRam && matchStorage && matchContract) {
        const normalizedDepartment = normalizeFilterValue(department);
        if (normalizedDepartment) departments.add(normalizedDepartment);
      }
      if (matchSearch && matchStatus && matchModel && matchDept && matchOwnership && matchRam && matchStorage && matchContract && item.companyId) {
        companyOptions.add(item.companyId);
      }
      if (matchSearch && matchStatus && matchModel && matchDept && matchCompany && matchRam && matchStorage && matchContract) {
        ownershipOptions.add(ownership);
      }
      if (matchSearch && matchStatus && matchModel && matchDept && matchCompany && matchOwnership && matchStorage && matchContract && ram) {
        ramOptions.add(ram);
      }
      if (matchSearch && matchStatus && matchModel && matchDept && matchCompany && matchOwnership && matchRam && matchContract && storage) {
        storageOptions.add(storage);
      }
      if (matchSearch && matchStatus && matchModel && matchDept && matchCompany && matchOwnership && matchRam && matchStorage) {
        if (contractNo) contractOptions.add(contractNo);
        else hasMissingContract = true;
      }
    }

    return {
      filtered,
      statusOptions: Array.from(statusOptions),
      models: Array.from(models),
      departments: Array.from(departments),
      companyOptions,
      ownershipOptions,
      ramOptions: Array.from(ramOptions),
      storageOptions: Array.from(storageOptions),
      contractOptions: Array.from(contractOptions).sort((a, b) => a.localeCompare(b)),
      hasMissingContract
    };
  }, [
    displayedLaptops,
    users,
    deferredSearch,
    selectedStatus,
    selectedModel,
    selectedDept,
    selectedCompany,
    selectedOwnership,
    selectedRam,
    selectedStorage,
    selectedContract,
    companySelectorEnabled
  ]);

  useEffect(() => {
    if (selectedStatus !== 'ALL' && !statusOptions.includes(selectedStatus as AssetStatus)) setSelectedStatus('ALL');
    if (selectedModel !== 'ALL' && !models.some(model => model.toLowerCase() === selectedModel.toLowerCase())) setSelectedModel('ALL');
    if (selectedDept !== 'ALL' && !departments.includes(selectedDept)) setSelectedDept('ALL');
    if (
      companySelectorEnabled &&
      companies.length > 0 &&
      selectedCompany !== 'ALL' &&
      !companies.some(company => company.id === selectedCompany)
    ) {
      setSelectedCompany('ALL');
    }
    if (selectedOwnership !== 'ALL' && !ownershipOptions.has(selectedOwnership)) setSelectedOwnership('ALL');
    if (selectedRam !== 'ALL' && !ramOptions.includes(selectedRam)) setSelectedRam('ALL');
    if (selectedStorage !== 'ALL' && !storageOptions.includes(selectedStorage)) setSelectedStorage('ALL');
    if (selectedContract === 'contract:' && !hasMissingContract) setSelectedContract('');
    if (selectedContract && selectedContract !== 'contract:' && !contractOptions.some(contract => selectedContract === `contract:${contract}`)) {
      setSelectedContract('');
    }
  }, [
    selectedStatus,
    selectedModel,
    selectedDept,
    selectedCompany,
    selectedOwnership,
    selectedRam,
    selectedStorage,
    selectedContract,
    statusOptions.join('|'),
    models.join('|'),
    departments.join('|'),
    companies,
    [...companyOptions].join('|'),
    [...ownershipOptions].join('|'),
    ramOptions.join('|'),
    storageOptions.join('|'),
    contractOptions.join('|'),
    hasMissingContract
  ]);

  const inUseCount = companyLaptops.filter(l => l.status === 'IN_USE').length;
  const inStockCount = companyLaptops.filter(l => l.status === 'IN_STOCK').length;
  const rentedLaptops = companyLaptops.filter(l => (l.ownershipType || 'PURCHASED') === 'RENTED');
  const monthlyRentalTotal = rentedLaptops.reduce((total, laptop) => total + Number(laptop.monthlyRentalCost || 0), 0);
  const rentalExpiringCount = rentedLaptops.filter(laptop => {
    if (!laptop.rentalEndDate) return false;
    const end = new Date(`${laptop.rentalEndDate}T00:00:00`);
    const today = new Date();
    const inThirtyDays = new Date(today);
    inThirtyDays.setDate(today.getDate() + 30);
    return end >= today && end <= inThirtyDays;
  }).length;

  const openCostReport = async (month = costReportMonth) => {
    setCostReport(current => current || { month, rows: [], departmentRows: [], totalCost: 0 });
    setCostReportLoading(true);
    setCostReportError('');
    try {
      setCostReport(await api.getLaptopCostReport(month));
    } catch (error: any) {
      setCostReportError(error?.message || 'Không thể tải chi tiết chi phí Laptop');
    } finally {
      setCostReportLoading(false);
    }
  };

  const costReportCompanyRows = (costReport?.rows || []).filter((row: any) =>
    !companySelectorEnabled || selectedCompany === 'ALL' || row.companyId === selectedCompany
  );
  const costReportDepartmentsByName = new Map<string, { key: string; department: string; laptopCount: number; totalCost: number; assets: Set<string> }>();
  for (const row of costReportCompanyRows) {
    const department = row.department || '—';
    const summary = costReportDepartmentsByName.get(department) || {
      key: department,
      department,
      laptopCount: 0,
      totalCost: 0,
      assets: new Set<string>()
    };
    summary.totalCost += Number(row.totalCost || 0);
    summary.assets.add(row.assetId);
    costReportDepartmentsByName.set(department, summary);
  }
  const costReportDepartmentRows = [...costReportDepartmentsByName.values()]
    .map(({ assets, ...row }) => ({ ...row, laptopCount: assets.size }))
    .sort((left, right) => right.totalCost - left.totalCost);
  const costReportCompanyTotal = costReportCompanyRows.reduce((total: number, row: any) => total + Number(row.totalCost || 0), 0);
  const changedCostAssetIds = new Set(
    [...costReportCompanyRows.reduce((groups: Map<string, Set<string>>, row: any) => {
      const group = groups.get(row.assetId) || new Set<string>();
      group.add(`${row.department}|${row.employeeName || ''}`);
      groups.set(row.assetId, group);
      return groups;
    }, new Map<string, Set<string>>())]
      .filter(([, groups]) => groups.size > 1)
      .map(([assetId]) => assetId)
  );
  const costReportDepartments = Array.from(new Set(costReportCompanyRows.map((row: any) => row.department).filter(Boolean))).sort();
  const filteredCostReportRows = costReportCompanyRows.filter((row: any) => {
    const matchesCostReportSearch = matchesSearch(
      [row.serialNumber, row.model, row.employeeName, row.department].join(' '),
      costReportSearch
    );
    return matchesCostReportSearch && (costReportDepartment === 'ALL' || row.department === costReportDepartment);
  });

  const exportCostReportExcel = () => {
    if (!costReport) return;
    const departmentData = costReportDepartmentRows.map((row, index) => ({
      [t('export.column.rowNumber')]: index + 1,
      [t('export.column.department')]: row.department,
      [t('export.column.laptopCount')]: row.laptopCount,
      [t('export.column.cost')]: row.totalCost,
      [t('export.column.month')]: costReport.month
    }));
    const detailData = filteredCostReportRows.map((row: any, index: number) => ({
      [t('export.column.rowNumber')]: index + 1,
      [t('export.column.serial')]: row.serialNumber,
      [t('export.column.employeeId')]: row.employeeId || '',
      [t('export.column.employee')]: row.employeeName || row.department,
      [t('export.column.department')]: row.department,
      [t('export.column.periodStart')]: formatDate(row.periodStart),
      [t('export.column.periodEnd')]: formatCostPeriodEnd(row.periodEnd),
      [t('export.column.days')]: row.assetDays,
      [t('export.column.cost')]: row.totalCost,
      [t('export.column.monthlyRent')]: row.monthlyRentalCost,
      [t('export.column.month')]: costReport.month,
      [t('export.column.contractNo')]: row.contractNo || ''
    }));
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(departmentData), t('excel.export.departmentCostsSheet'));
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(detailData), t('excel.export.laptopDetailsSheet'));
    XLSX.writeFile(workbook, `${t('excel.export.laptopCostFile')}_${costReport.month}.xlsx`);
  };

  const exportLaptopExcel = () => {
    const exportData = filtered.map((l, index) => ({
      [t('export.column.rowNumber')]: index + 1,
      [t('export.column.serial')]: l.serialNumber,
      [t('export.column.assetType')]: l.type,
      [t('export.column.ownership')]: t(l.ownershipType === 'RENTED' ? 'export.value.rented' : 'export.value.purchased'),
      [t('export.column.rentalPeriod')]: formatDate(l.purchaseDate),
      [t('export.column.rentalEndDate')]: formatDate(l.rentalEndDate),
      [t('export.column.purchaseCostVnd')]: l.purchaseCost || '',
      [t('export.column.monthlyRentalCostVnd')]: l.monthlyRentalCost || '',
      [t('export.column.warrantyUntil')]: formatDate(l.warrantyUntil),
      [t('export.column.model')]: l.model,
      [t('export.column.brand')]: l.brandName,
      [t('export.column.processor')]: l.cpu,
      [t('export.column.storage')]: l.storage,
      [t('export.column.ram')]: l.ram,
      [t('export.column.macAddress')]: l.macAddress,
      [t('export.column.operatingSystem')]: l.currentOs,
      [t('export.column.officeVersion')]: l.officeVer,
      [t('export.column.handoverDate')]: formatDate(l.hoDate),
      [t('export.column.returnDate')]: formatDate(l.returnDate),
      [t('export.column.employee')]: l.employeeName,
      [t('export.column.department')]: departmentFor(l),
      [t('export.column.status')]: t(`export.status.${l.status}`, t(`status.${l.status}`)),
      [t('export.column.notes')]: l.notes,
      [t('export.column.contractNo')]: l.contractNo || ''
    }));

    const ws = XLSX.utils.json_to_sheet(exportData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, t('export.sheet.laptops'));
    XLSX.writeFile(wb, `${t('export.file.laptopReport')}_${new Date().toISOString().split('T')[0]}.xlsx`);
  };

  const getStatusBadge = (status: AssetStatus) => {
    switch (status) {
      case 'IN_USE':
        return (
          <span className="inline-flex items-center px-2 py-1 rounded-full text-[10px] font-semibold bg-emerald-100 text-emerald-700">
            {t('status.IN_USE')}
          </span>
        );
      case 'IN_STOCK':
        return (
          <span className="inline-flex items-center px-2 py-1 rounded-full text-[10px] font-semibold bg-blue-100 text-blue-700">
            {t('status.IN_STOCK')}
          </span>
        );
      case 'MAINTENANCE':
        return (
          <span className="inline-flex items-center px-2 py-1 rounded-full text-[10px] font-semibold bg-amber-100 text-amber-700">
            {t('status.MAINTENANCE')}
          </span>
        );
      case 'DISPOSED':
        return (
          <span className="inline-flex items-center px-2 py-1 rounded-full text-[10px] font-semibold bg-slate-100 text-slate-700">
            {t('status.DISPOSED')}
          </span>
        );
      default:
        return <span className="inline-flex items-center px-2 py-1 rounded-full text-[10px] bg-rose-100 text-rose-800">{status}</span>;
    }
  };

  return (
    <div className="table-page">
      {/* Header & Controls Bar */}
      <div className="bg-white p-4 sm:p-5 rounded-xl border border-slate-200 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 bg-blue-50 rounded-lg text-blue-600 flex items-center justify-center">
              <LaptopIcon className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-800">{t('asset.laptopListTitle')}</h2>
              <p className="text-xs text-slate-500">{t('asset.laptopListDescription')}</p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
          <div className="flex flex-wrap gap-2">
            <span className="px-2.5 py-1 bg-blue-50 text-blue-700 text-[10px] font-bold rounded uppercase border border-blue-100">
              {t('asset.ready')}: {inStockCount}
            </span>
            <span className="px-2.5 py-1 bg-slate-50 text-slate-700 text-[10px] font-bold rounded uppercase border border-slate-100">
              {t('asset.handedOver')}: {inUseCount}
            </span>
            <span className="px-2.5 py-1 bg-violet-50 text-violet-700 text-[10px] font-bold rounded uppercase border border-violet-100">
              {t('asset.rented')}: {rentedLaptops.length} | {formatCurrency(monthlyRentalTotal, language)}/{language === 'vi' ? 'tháng' : 'month'}
            </span>
            {rentedLaptops.length > 0 && (
              <button
                onClick={() => openCostReport()}
                className="px-2.5 py-1 bg-white text-violet-700 text-[10px] font-bold rounded uppercase border border-violet-200 hover:bg-violet-50 transition"
              >
                {t('asset.monthlyCostDetails')}
              </button>
            )}
            <button
              onClick={() => setIsRentalContractsOpen(true)}
              className="flex items-center gap-1.5 px-2.5 py-1 bg-white text-blue-700 text-[10px] font-bold rounded uppercase border border-blue-200 hover:bg-blue-50 transition"
            >
              <FileSignature className="h-3.5 w-3.5" />
              {t('asset.form.contractNo')}
            </button>
            {rentalExpiringCount > 0 && (
              <span className="px-2.5 py-1 bg-amber-50 text-amber-700 text-[10px] font-bold rounded uppercase border border-amber-100">
                {t('asset.rentalExpiring')}: {rentalExpiringCount}
              </span>
            )}
          </div>

          <button
            id="btn-export-laptops-xlsx"
            onClick={exportLaptopExcel}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-medium transition"
          >
            <Download className="w-4 h-4 text-slate-500" />
            <span>{t('asset.exportExcel')} ({filtered.length})</span>
          </button>
          {canEdit && (
            <button
              id="btn-add-laptop"
              onClick={() => onAddLaptop(selectedCompany)}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium shadow-sm shadow-blue-200 transition"
            >
              <Plus className="w-4 h-4" />
              <span>{t('asset.addLaptop')}</span>
            </button>
          )}
        </div>
      </div>

      {/* Filter Bar */}
      <div className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-sm grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        {/* Search Input */}
        <div className="relative flex items-center gap-2">
          <div className="relative min-w-0 flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder={t('asset.searchLaptop')}
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="w-full pl-9 pr-3 py-1.5 text-xs bg-slate-100 border-none rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-slate-800 placeholder-slate-400"
            />
          </div>
          <button
            type="button"
            title={t('asset.snapshot')}
            aria-label={t('asset.snapshot')}
            onClick={() => setIsSnapshotPickerOpen(current => !current)}
            className={`relative shrink-0 cursor-pointer rounded-lg border p-1.5 transition ${snapshotDate ? 'border-blue-300 bg-blue-50 text-blue-700' : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-50'}`}
          >
            <CalendarDays className="h-4 w-4" />
          </button>
          {isSnapshotPickerOpen && (
            <div className="absolute right-0 top-10 z-20 w-64 rounded-xl border border-slate-200 bg-white p-3 shadow-xl">
              <div className="mb-2 flex items-center justify-between">
                <button type="button" onClick={() => movePickerMonth(-1)} className="rounded p-1 text-slate-500 hover:bg-slate-100" title={language === 'vi' ? 'Tháng trước' : 'Previous month'}><ChevronLeft className="h-4 w-4" /></button>
                <div className="flex items-center gap-1">
                  <select
                    aria-label={language === 'vi' ? 'Chọn tháng' : 'Select month'}
                    value={pickerMonthNumber}
                    onChange={event => setPickerMonth(`${pickerYear}-${String(Number(event.target.value) + 1).padStart(2, '0')}`)}
                    className="rounded border border-slate-200 bg-white px-1 py-1 text-[11px] font-semibold text-slate-700"
                  >
                    {pickerMonths.map((label, index) => <option key={label} value={index}>{label}</option>)}
                  </select>
                  <select
                    aria-label={language === 'vi' ? 'Chọn năm' : 'Select year'}
                    value={pickerYear}
                    onChange={event => setPickerMonth(`${event.target.value}-${String(pickerMonthNumber + 1).padStart(2, '0')}`)}
                    className="rounded border border-slate-200 bg-white px-1 py-1 text-[11px] font-semibold text-slate-700"
                  >
                    {pickerYears.map(year => <option key={year} value={year}>{year}</option>)}
                  </select>
                </div>
                <div className="flex items-center gap-1">
                  <button type="button" onClick={() => movePickerMonth(1)} className="rounded p-1 text-slate-500 hover:bg-slate-100" title={language === 'vi' ? 'Tháng sau' : 'Next month'}><ChevronRight className="h-4 w-4" /></button>
                  <button type="button" onClick={() => setIsSnapshotPickerOpen(false)} className="rounded p-1 text-slate-400 hover:bg-slate-100" title={language === 'vi' ? 'Đóng' : 'Close'}><X className="h-3.5 w-3.5" /></button>
                </div>
              </div>
              <div className="mb-1 grid grid-cols-7 text-center text-[10px] font-semibold text-slate-400">
                {(language === 'vi' ? ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'] : ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su']).map(day => <span key={day}>{day}</span>)}
              </div>
              <div className="grid grid-cols-7 gap-1">
                {pickerDays.map((day, index) => day === null ? <span key={`empty-${index}`} /> : (
                  <button
                    key={day}
                    type="button"
                    onClick={() => chooseSnapshotDay(day)}
                    className={`rounded py-1.5 text-[11px] ${snapshotDate === `${pickerMonth}-${String(day).padStart(2, '0')}` ? 'bg-blue-600 font-bold text-white' : 'text-slate-700 hover:bg-blue-50 hover:text-blue-700'}`}
                  >
                    {day}
                  </button>
                ))}
              </div>
            </div>
          )}
          {snapshotDate && <button type="button" onClick={() => setSnapshotDate('')} className="text-[10px] font-semibold text-blue-600 hover:text-blue-800">{t('asset.current')}</button>}
        </div>

        {/* Status Filter */}
        <div className="flex items-center gap-2">
          <Filter className="w-4 h-4 text-slate-400 shrink-0" />
          <select
            value={selectedStatus}
            onChange={e => setSelectedStatus(e.target.value)}
            className="w-full py-1.5 px-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-slate-700"
          >
            <option value="ALL">{t('asset.allStatuses')}</option>
            {statusOptions.map(status => <option key={status} value={status}>{t(`status.${status}`)}</option>)}
          </select>
        </div>

        {/* Model Filter */}
        <div>
          <select
            aria-label={t('asset.model')}
            value={selectedModel}
            onChange={e => setSelectedModel(e.target.value)}
            className="w-full py-1.5 px-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-slate-700"
          >
            <option value="ALL">{t('asset.allModels')}</option>
            {models.map(model => (
              <option key={model} value={model}>{model}</option>
            ))}
          </select>
        </div>

        {/* Department Filter */}
        <div>
          <select
            value={selectedDept}
            onChange={e => setSelectedDept(e.target.value)}
            className="w-full py-1.5 px-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-slate-700"
          >
            <option value="ALL">{t('asset.allDepartments')}</option>
            {departments.map(d => (
              <option key={d} value={d}>{d}</option>
            ))}
          </select>
        </div>

        <div>
          <select
            value={selectedRam}
            onChange={e => setSelectedRam(e.target.value)}
            className="w-full py-1.5 px-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-slate-700"
          >
            <option value="ALL">{t('asset.allRam')}</option>
            {ramOptions.map(ram => <option key={ram} value={ram}>{ram}</option>)}
          </select>
        </div>

        <div>
          <select
            value={selectedStorage}
            onChange={e => setSelectedStorage(e.target.value)}
            className="w-full py-1.5 px-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-slate-700"
          >
            <option value="ALL">{t('asset.allStorage')}</option>
            {storageOptions.map(storage => <option key={storage} value={storage}>{storage}</option>)}
          </select>
        </div>

        <div>
          <select
            aria-label={t('asset.form.contractNo')}
            value={selectedContract}
            onChange={e => setSelectedContract(e.target.value)}
            className="w-full py-1.5 px-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-slate-700"
          >
            <option value="">{t('asset.allContracts')}</option>
            {hasMissingContract && <option value="contract:">{t('asset.noContract')}</option>}
            {contractOptions.map(contract => <option key={contract} value={`contract:${contract}`}>{contract}</option>)}
          </select>
        </div>

        {purchasedOwnershipEnabled && rentedOwnershipEnabled && <div>
          <select
            value={selectedOwnership}
            onChange={e => setSelectedOwnership(e.target.value)}
            className="w-full py-1.5 px-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-slate-700"
          >
            <option value="ALL">{t('asset.allOwnership')}</option>
            {(['PURCHASED', 'RENTED'] as const).filter(ownership => ownershipOptions.has(ownership)).map(ownership => (
              <option key={ownership} value={ownership}>{ownership === 'RENTED' ? t('asset.rent') : t('asset.purchased')}</option>
            ))}
          </select>
        </div>}

        {companySelectorEnabled && <div>
          <select
            value={selectedCompany}
            onChange={e => {
              setSelectedCompany(e.target.value);
              onCompanyFilterChange?.(e.target.value);
            }}
            className="w-full py-1.5 px-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-slate-700"
          >
            <option value="ALL">{t('asset.allCompanies')}</option>
            {companies.filter(company => company.id === selectedCompany || companyOptions.has(company.id)).map(company => (
              <option key={company.id} value={company.id}>{company.name}</option>
            ))}
          </select>
        </div>}
      </div>

      {snapshotDate && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-800">
          <div className="flex items-center gap-2">
            {snapshotLoading && <LoaderCircle className="h-4 w-4 animate-spin" />}
            <span><strong>{t('asset.snapshot')}:</strong> {t('asset.laptopSnapshot').replace('{date}', formatDate(snapshotDate))}</span>
          </div>
          {snapshotError && <span className="text-rose-600">{snapshotError}</span>}
          {!snapshotLoading && !snapshotError && <span className="font-semibold">{t('asset.historicalDevices').replace('{count}', String(displayedLaptops.length))}</span>}
        </div>
      )}

      {/* Main Data Table (19 Columns Responsive View) */}
      <div className="table-page-panel bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden flex flex-col">
        <div className="max-h-[600px] overflow-auto scrollbar-thin">
          <table className="w-full text-left border-separate border-spacing-0 min-w-[1300px]">
            <thead>
              <tr className="text-[11px] uppercase font-bold text-slate-500">
                <th className="sticky top-0 z-20 border-b border-slate-200 bg-slate-50 px-4 py-3">{t('asset.serial')}</th>
                <th className="sticky top-0 z-20 border-b border-slate-200 bg-slate-50 px-4 py-3">{t('asset.status')}</th>
                <th className="sticky top-0 z-20 border-b border-slate-200 bg-slate-50 px-4 py-3">{t('asset.user')}</th>
                {branchSelectorEnabled && <th className="sticky top-0 z-20 border-b border-slate-200 bg-slate-50 px-4 py-3">{t('asset.branch')}</th>}
                <th className="sticky top-0 z-20 border-b border-slate-200 bg-slate-50 px-4 py-3">{t('asset.department')}</th>
                <th className="sticky top-0 z-20 border-b border-slate-200 bg-slate-50 px-4 py-3">{t('asset.brand')}</th>
                <th className="sticky top-0 z-20 border-b border-slate-200 bg-slate-50 px-4 py-3">{t('asset.model')}</th>
                <th className="sticky top-0 z-20 border-b border-slate-200 bg-slate-50 px-4 py-3">{t('asset.configuration')}</th>
                <th className="sticky top-0 z-20 border-b border-slate-200 bg-slate-50 px-4 py-3">{t('asset.mac')}</th>
                <th className="sticky top-0 z-20 border-b border-slate-200 bg-slate-50 px-4 py-3">{t('asset.os')}</th>
                <th className="sticky top-0 z-20 border-b border-slate-200 bg-slate-50 px-4 py-3">{t('asset.office')}</th>
                {purchasedOwnershipEnabled && rentedOwnershipEnabled && <th className="sticky top-0 z-20 border-b border-slate-200 bg-slate-50 px-4 py-3">{t('asset.ownership')}</th>}
                <th className="sticky top-0 z-20 border-b border-slate-200 bg-slate-50 px-4 py-3">{t('asset.purchaseOrRentalDate')}</th>
                <th className="sticky top-0 z-20 border-b border-slate-200 bg-slate-50 px-4 py-3">{t('asset.costOrRental')}</th>
                <th className="sticky top-0 z-20 border-b border-slate-200 bg-slate-50 px-4 py-3">{t('asset.rentalEnd')}</th>
                <th className="sticky top-0 z-20 border-b border-slate-200 bg-slate-50 px-4 py-3">{t('asset.warrantyUntil')}</th>
                <th className="sticky top-0 z-20 border-b border-slate-200 bg-slate-50 px-4 py-3">{t('asset.handover')}</th>
                <th className="sticky top-0 z-20 border-b border-slate-200 bg-slate-50 px-4 py-3">{t('asset.return')}</th>
                <th className="sticky top-0 z-20 border-b border-slate-200 bg-slate-50 px-4 py-3">{t('asset.notes')}</th>
                <th className="sticky top-0 z-20 border-b border-slate-200 bg-slate-50 px-4 py-3">{t('asset.form.contractNo')}</th>
                <th className="sticky right-0 top-0 z-30 border-b border-l border-slate-200 bg-slate-50 px-4 py-3 text-right">{t('asset.actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filtered.length > 0 ? (
                filtered.map(laptop => (
                  <tr key={laptop.id} className="group hover:bg-slate-50">
                    {/* Columns */}
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-900 whitespace-nowrap">
                      {laptop.serialNumber}
                      {laptop.ticketLock && (
                        <>
                          <LockKeyhole className="ml-1 inline h-3.5 w-3.5 text-amber-600" aria-label={t('ticket.deviceLockedNotice').replace('{code}', laptop.ticketLock.ticketCode).replace('{task}', laptop.ticketLock.taskTitle)} />
                        </>
                      )}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {getStatusBadge(laptop.status)}
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-800 whitespace-nowrap">
                      {laptop.employeeName || <span className="text-slate-400 italic font-normal">--</span>}
                    </td>
                    {branchSelectorEnabled && <td className="px-4 py-3 text-slate-600 whitespace-nowrap">{names.site(laptop.siteId)}</td>}
                    <td className="px-4 py-3 text-slate-600 whitespace-nowrap">
                      {departmentFor(laptop) || <span className="text-slate-400">{t('asset.itStock')}</span>}
                    </td>
                    <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                      {laptop.brandName}
                    </td>
                    <td className="px-4 py-3 text-slate-800 font-medium whitespace-nowrap">
                      {laptop.model}
                    </td>
                    <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                      <div className="text-xs">{laptop.cpu} / {laptop.ram} / {laptop.storage}</div>
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                      {laptop.macAddress}
                    </td>
                    <td className="px-4 py-3 text-slate-600 whitespace-nowrap">
                      {laptop.currentOs}
                    </td>
                    <td className="px-4 py-3 text-slate-600 whitespace-nowrap">
                      {laptop.officeVer}
                    </td>
                    {purchasedOwnershipEnabled && rentedOwnershipEnabled && <td className="px-4 py-3 text-slate-600 whitespace-nowrap text-xs">
                      {laptop.ownershipType === 'RENTED' ? t('asset.rent') : t('asset.purchased')}
                    </td>}
                    <td className="px-4 py-3 text-slate-600 whitespace-nowrap text-xs">
                      {formatDate(laptop.purchaseDate)}
                    </td>
                    <td className="px-4 py-3 text-slate-600 whitespace-nowrap text-xs">
                      {laptop.ownershipType === 'RENTED'
                        ? laptop.monthlyRentalCost ? `${formatCurrency(laptop.monthlyRentalCost, language)}/${language === 'vi' ? 'tháng' : 'month'}` : '--'
                        : formatCurrency(laptop.purchaseCost, language)}
                    </td>
                    <td className="px-4 py-3 text-slate-600 whitespace-nowrap text-xs">
                      {formatDate(laptop.rentalEndDate)}
                    </td>
                    <td className="px-4 py-3 text-slate-600 whitespace-nowrap text-xs">
                      {laptop.warrantyUntil ? (
                        new Date(laptop.warrantyUntil) < new Date() ? (
                          <span className="text-red-500 font-medium italic">{t('asset.warrantyExpired')}</span>
                        ) : (
                          formatDate(laptop.warrantyUntil)
                        )
                      ) : (
                        '--'
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-600 whitespace-nowrap text-xs">
                      {formatDate(laptop.hoDate)}
                    </td>
                    <td className="px-4 py-3 text-slate-600 whitespace-nowrap text-xs">
                      {formatDate(laptop.returnDate)}
                    </td>
                    <td className="px-4 py-3 text-slate-500 text-xs max-w-xs truncate">
                      {laptop.notes || '--'}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600 whitespace-nowrap">
                      {laptop.contractNo || '--'}
                    </td>

                    {/* Action buttons (Right side) */}
                    <td className="px-4 py-3 whitespace-nowrap bg-white group-hover:bg-slate-50 sticky right-0 z-10 border-l border-slate-100 text-right">
                      <div className="flex items-center justify-end gap-1">
                        {canEdit && (laptop.status === 'IN_STOCK' ? (
                          <button
                            onClick={() => onHandover(laptop)}
                            disabled={!!laptop.ticketLock}
                            title={laptop.ticketLock
                              ? t('ticket.deviceLockedNotice').replace('{code}', laptop.ticketLock.ticketCode).replace('{task}', laptop.ticketLock.taskTitle)
                              : t('asset.handover')}
                            className="p-1 text-slate-400 hover:text-emerald-600 disabled:cursor-not-allowed disabled:text-amber-600 rounded transition-colors"
                          >
                            {laptop.ticketLock ? <LockKeyhole className="w-3.5 h-3.5" /> : <UserCheck className="w-3.5 h-3.5" />}
                          </button>
                        ) : null)}
                        <button
                          onClick={() => onPrintHandoverDoc(laptop)}
                          title={t('asset.printHandover')}
                          className="p-1 text-slate-400 hover:text-indigo-600 rounded transition-colors"
                        >
                          <FileText className="w-3.5 h-3.5" />
                        </button>
                        <RowActions onView={() => openDetail(laptop)} />
                      </div>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={21} className="py-10 text-center text-slate-400">
                    {t('asset.noLaptopMatch')}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Footer info */}
        <div className="px-6 py-3 border-t border-slate-100 bg-slate-50 flex items-center justify-between text-xs text-slate-500">
          <div>{t('asset.showing')} <strong>{filtered.length}</strong> {t('asset.of')} <strong>{displayedLaptops.length}</strong> {t('asset.devices')}</div>
          <div className="text-slate-400 font-mono">public.laptops</div>
        </div>
      </div>

      {isRentalContractsOpen && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/50 p-3 sm:p-6" role="dialog" aria-modal="true" aria-label={t('rentalContract.title')}>
          <div className="flex max-h-[94vh] w-full max-w-7xl flex-col overflow-hidden rounded-xl bg-slate-50 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 bg-white px-5 py-3">
              <h2 className="text-sm font-bold text-slate-900">{t('rentalContract.title')}</h2>
              <button
                type="button"
                onClick={() => setIsRentalContractsOpen(false)}
                className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                title={language === 'vi' ? 'Đóng' : 'Close'}
                aria-label={language === 'vi' ? 'Đóng' : 'Close'}
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="overflow-y-auto p-4 sm:p-5">
              <LaptopRentalContractsView
                contracts={visibleRentalContracts}
                laptops={rentalContractLaptops}
                canEdit={canManageRentalContracts}
                onCreate={onCreateRentalContract}
                onUpdate={onUpdateRentalContract}
              />
            </div>
          </div>
        </div>
      )}

      {costReport && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4" role="dialog" aria-modal="true" aria-label={t('asset.costReportTitle')}>
          <div className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <div>
                <h3 className="text-base font-bold text-slate-900">{t('asset.costReportTitle')}</h3>
                <p className="mt-1 text-xs text-slate-500">{t('asset.costReportDescription')}</p>
              </div>
              <button onClick={() => setCostReport(null)} className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700" title={language === 'vi' ? 'Đóng' : 'Close'} aria-label={language === 'vi' ? 'Đóng' : 'Close'}>
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="overflow-y-auto p-5">
              <div className="mb-5 flex flex-wrap items-end gap-3">
                <label className="text-xs font-semibold text-slate-700">{t('asset.reportMonth')}
                  <input type="month" value={costReportMonth} onChange={event => { setCostReportMonth(event.target.value); if (event.target.value) openCostReport(event.target.value); }} className="mt-1 block rounded border border-slate-300 p-2 font-normal" />
                </label>
                <label className="text-xs font-semibold text-slate-700">{t('asset.searchLaptopEmployee')}
                  <input value={costReportSearch} onChange={event => setCostReportSearch(event.target.value)} placeholder={t('asset.serialModelName')} className="mt-1 block w-56 rounded border border-slate-300 p-2 font-normal" />
                </label>
                <label className="text-xs font-semibold text-slate-700">{t('asset.department')}
                  <select value={costReportDepartment} onChange={event => setCostReportDepartment(event.target.value)} className="mt-1 block rounded border border-slate-300 bg-white p-2 font-normal">
                    <option value="ALL">{t('asset.allDepartments')}</option>
                    {costReportDepartments.map(department => <option key={department} value={department}>{department}</option>)}
                  </select>
                </label>
                {costReportLoading && <LoaderCircle className="h-5 w-5 animate-spin text-violet-600" aria-label={t('asset.loadingReport')} />}
                <button onClick={exportCostReportExcel} className="flex items-center gap-2 rounded border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-100">
                  <Download className="h-4 w-4" />
                  {t('asset.exportExcel')}
                </button>
                {costReportError && <span className="text-xs text-rose-600">{costReportError}</span>}
              </div>

              <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3"><div className="text-[11px] text-slate-500">{t('asset.totalCost')}</div><div className="mt-1 text-lg font-bold text-slate-900">{formatCurrency(costReportCompanyTotal, language)}</div></div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3"><div className="text-[11px] text-slate-500">{t('asset.laptopCount')}</div><div className="mt-1 text-lg font-bold text-slate-900">{new Set(costReportCompanyRows.map((row: any) => row.assetId)).size}</div></div>
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-3"><div className="text-[11px] text-amber-700">{t('asset.reallocatedLaptops')}</div><div className="mt-1 text-lg font-bold text-amber-900">{changedCostAssetIds.size}</div></div>
              </div>

                <h4 className="mb-2 text-sm font-bold text-slate-800">{t('asset.departmentSummaryTitle')}</h4>
              <div className="mb-6 overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full text-left text-xs"><thead className="bg-slate-50 text-slate-500"><tr><th className="px-3 py-2">{t('asset.department')}</th><th className="px-3 py-2">{t('asset.laptopCount')}</th><th className="px-3 py-2 text-right">{t('asset.totalCost')}</th></tr></thead><tbody className="divide-y divide-slate-100">{costReportDepartmentRows.map(row => <tr key={row.key}><td className="px-3 py-2 font-medium text-slate-700">{row.department}</td><td className="px-3 py-2 text-slate-600">{row.laptopCount}</td><td className="px-3 py-2 text-right font-semibold text-slate-800">{formatCurrency(row.totalCost, language)}</td></tr>)}</tbody></table>
              </div>

              <h4 className="mb-2 text-sm font-bold text-slate-800">{t('asset.laptopDepartmentDetails')}</h4>
              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <div className="border-b border-slate-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-800">{t('asset.changedAllocationLegend')}</div>
                <table className="w-full min-w-[860px] text-left text-xs"><thead className="bg-slate-50 text-slate-500"><tr><th className="px-3 py-2">{t('asset.serial')}</th><th className="px-3 py-2">{t('asset.employee')}</th><th className="px-3 py-2">{t('asset.department')}</th><th className="px-3 py-2">{t('asset.fromDate')}</th><th className="px-3 py-2">{t('asset.toDate')}</th><th className="px-3 py-2">{t('asset.days')}</th><th className="px-3 py-2 text-right">{t('asset.totalCost')}</th></tr></thead><tbody className="divide-y divide-slate-100">{filteredCostReportRows.map((row: any, index: number) => <tr key={`${row.assetId}-${row.periodStart}-${index}`} className={changedCostAssetIds.has(row.assetId) ? 'bg-amber-50' : ''}><td className="px-3 py-2 font-mono text-slate-700">{row.serialNumber}</td><td className="px-3 py-2 text-slate-600">{row.employeeName || row.department}</td><td className="px-3 py-2 font-medium text-slate-700">{row.department}</td><td className="px-3 py-2 text-slate-600">{formatDate(row.periodStart)}</td><td className="px-3 py-2 text-slate-600">{formatCostPeriodEnd(row.periodEnd)}</td><td className="px-3 py-2 text-slate-600">{row.assetDays}</td><td className="px-3 py-2 text-right font-semibold text-slate-800">{formatCurrency(row.totalCost, language)}</td></tr>)}</tbody></table>
              </div>
            </div>
          </div>
        </div>
      )}

      <DetailModal isOpen={!!viewTarget} onClose={closeDetail} title={viewTarget?.model || ''} subtitle={viewTarget?.serialNumber} icon={<LaptopIcon className="w-5 h-5 text-blue-600" />} fields={[
        ...(companySelectorEnabled ? [        { label: t('asset.company'), value: names.company(viewTarget?.companyId) }] : []),
        ...(branchSelectorEnabled ? [{ label: t('asset.branch'), value: names.site(viewTarget?.siteId) }] : []),
        { label: t('asset.vendor'), value: viewTarget?.brandName || '--' },
        { label: t('asset.model'), value: viewTarget?.model || '--' },
        { label: t('asset.status'), value: viewTarget?.status ? t(`status.${viewTarget.status}`, viewTarget.status) : '--' },
        { label: t('asset.ownership'), value: viewTarget?.ownershipType === 'RENTED' ? t('asset.rent') : t('asset.purchased') },
        { label: t('asset.employee'), value: viewTarget?.employeeName || '--' },
        { label: t('asset.department'), value: viewTarget ? departmentFor(viewTarget) || '--' : '--' },
        { label: 'CPU', value: viewTarget?.cpu || '--' },
        { label: 'RAM', value: viewTarget?.ram || '--' },
        { label: t('asset.storageLabel'), value: viewTarget?.storage || '--' },
        { label: t('asset.mac'), value: viewTarget?.macAddress || '--' },
        { label: t('asset.purchaseOrRentalDate'), value: formatDate(viewTarget?.purchaseDate) },
        { label: t('asset.form.rentalEndDate'), value: formatDate(viewTarget?.rentalEndDate) },
        { label: t('asset.form.contractNo'), value: viewTarget?.contractNo || '--' },
        { label: language === 'vi' ? 'Chi phí mua' : 'Purchase cost', value: formatCurrency(viewTarget?.purchaseCost, language) },
        { label: language === 'vi' ? 'Giá thuê hàng tháng' : 'Monthly rent', value: viewTarget?.monthlyRentalCost ? `${formatCurrency(viewTarget.monthlyRentalCost, language)}/${language === 'vi' ? 'tháng' : 'month'}` : '--' },
        { label: t('asset.warranty'), value: formatDate(viewTarget?.warrantyUntil) },
        { label: t('detail.field.handoverDate'), value: formatDate(viewTarget?.hoDate) },
        { label: t('detail.field.returnDate'), value: formatDate(viewTarget?.returnDate) },
        { label: t('asset.notes'), value: viewTarget?.notes || '--', span: true }
      ]} lifecycleAsset={viewTarget ? { type: 'laptop', id: viewTarget.id } : undefined} ticketLock={viewTarget?.ticketLock} onEdit={viewTarget ? () => onEditLaptop(viewTarget) : undefined} canEdit={canEdit} />
    </div>
  );
};
