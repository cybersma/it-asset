import React, { useState, useEffect, useId, useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  Users,
  Plus,
  Search,
  Filter,
  Download,
  Edit2,
  Trash2,
  Mail,
  Phone,
  Laptop,
  HardDrive,
  Monitor,
  PhoneCall,
  CheckCircle2,
  UserX,
  RotateCcw,
  ShieldAlert,
  ArrowRight,
  ArrowDown,
  ArrowDownUp,
  ArrowUp,
  KeyRound,
  Eye,
  X,
  LockKeyhole,
  type LucideIcon
} from 'lucide-react';
import { Company, Department, UserEmployee, Laptop as LaptopType, DesktopPC, Monitor as MonitorType, DeskPhone, Site, SoftwareLicense, TicketDeviceLock } from '../../../types';
import * as XLSX from 'xlsx';
import { organizationNames } from '../../../lib/organization';
import { useLanguage } from '../../../providers/LanguageProvider';
import { useSystemSettings } from '../../../providers/SystemSettingsProvider';
import { normalizeSearchText } from '../../../lib/search-utils';
import { formatDateForLocale } from '../../../lib/date-utils';
import { normalizeMonitorSize } from '../../../lib/monitor-size';
import { api } from '../../../lib/api';
import { SnapshotCalendar } from '../../../components/SnapshotCalendar';
import { getUserExcelHeaders } from '../user-excel-columns';

interface AssetBadgeDetails {
  key: string;
  label: string;
  title: string;
  icon: LucideIcon;
  tone: string;
  lock?: TicketDeviceLock;
  fields: [label: string, value: string | undefined][];
}

interface AssetPreviewSelection {
  asset: AssetBadgeDetails;
  trigger: HTMLButtonElement;
}

interface UsersViewProps {
  users: UserEmployee[];
  companies: Company[];
  sites: Site[];
  departments: Department[];
  laptops: LaptopType[];
  pcs: DesktopPC[];
  monitors: MonitorType[];
  deskPhones: DeskPhone[];
  licenses: SoftwareLicense[];
  initialSearch?: string;
  detailId?: string | null;
  onOpenDetail?: (id: string) => void;
  onCloseDetail?: () => void;
  onAddUser: () => void;
  onEditUser: (user: UserEmployee) => void;
  onToggleStatus?: (
    user: UserEmployee,
    targetStatus: 'ACTIVE' | 'INACTIVE',
    autoReturnAssets?: boolean,
    offboardReason?: string,
    lastWorkingDate?: string
  ) => void;
  onReturnAssets?: (
    user: UserEmployee,
    selections: { assetType: 'laptop' | 'pc' | 'monitor' | 'desk_phone' | 'license'; assetId: string }[],
    returnDate: string,
    notes?: string
  ) => void;
  returnAssetsRequestId?: string | null;
  onReturnAssetsRequestHandled?: () => void;
  offboardRequestId?: string | null;
  onOffboardRequestHandled?: () => void;
  canEdit?: boolean;
}

const getDefaultLastWorkingDateTime = () => {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}T17:00`;
};

export const UsersView: React.FC<UsersViewProps> = ({
  users,
  companies,
  sites,
  departments: organizationDepartments,
  laptops,
  pcs,
  monitors,
  deskPhones,
  licenses = [],
  initialSearch = '',
  detailId,
  onOpenDetail,
  onCloseDetail,
  onAddUser,
  onEditUser,
  onToggleStatus,
  onReturnAssets,
  returnAssetsRequestId,
  onReturnAssetsRequestHandled,
  offboardRequestId,
  onOffboardRequestHandled,
  canEdit = true
}) => {
  const { t, language } = useLanguage();
  const formatDate = (value?: string | Date | null) => formatDateForLocale(value, language === 'vi' ? 'vi-VN' : 'en-US');
  const { companySelectorEnabled, branchSelectorEnabled, defaultFilterCompanyId } = useSystemSettings();
  const names = organizationNames(companies, sites);
  // Chỉ hiển thị nhân viên đang làm việc (nhân viên đã nghỉ chuyển sang trang Kho lưu trữ)
  const [search, setSearch] = useState(initialSearch);
  const [selectedDept, setSelectedDept] = useState<string>('ALL');
  const [selectedNationality, setSelectedNationality] = useState<string>('ALL');
  const [selectedCompany, setSelectedCompany] = useState<string>(() => defaultFilterCompanyId || 'ALL');
  const [sortColumn, setSortColumn] = useState<'employeeId' | 'startDate'>('startDate');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('desc');
  
  // Offboard confirmation modal state
  const [offboardTarget, setOffboardTarget] = useState<UserEmployee | null>(null);
  const [autoReturnAssets, setAutoReturnAssets] = useState(true);
  const [offboardReason, setOffboardReason] = useState('');
  const [offboardLastWorkingDate, setOffboardLastWorkingDate] = useState('');
  const [offboardError, setOffboardError] = useState('');
  const [viewTarget, setViewTarget] = useState<UserEmployee | null>(null);
  const [assetPreview, setAssetPreview] = useState<AssetPreviewSelection | null>(null);
  const assetPreviewId = useId();
  const assetPreviewRef = useRef<HTMLDivElement>(null);
  const assetPreviewCloseRef = useRef<HTMLButtonElement>(null);
  const [snapshotDate, setSnapshotDate] = useState('');
  const [snapshotRows, setSnapshotRows] = useState<any[] | null>(null);
  const [snapshotLoading, setSnapshotLoading] = useState(false);
  const [snapshotError, setSnapshotError] = useState('');

  // Return assets modal state
  const [returnTarget, setReturnTarget] = useState<UserEmployee | null>(null);
  const [returnSelection, setReturnSelection] = useState<Record<string, boolean>>({});
  const [returnDate, setReturnDate] = useState(new Date().toISOString().split('T')[0]);
  const [returnNotes, setReturnNotes] = useState('');

  const closeAssetPreview = () => {
    assetPreview?.trigger.focus({ preventScroll: true });
    setAssetPreview(null);
  };

  useLayoutEffect(() => {
    const card = assetPreviewRef.current;
    if (!assetPreview || !card) return;
    const { trigger } = assetPreview;
    const rect = trigger.getBoundingClientRect();
    const margin = 12;
    const gap = 8;
    const { innerWidth, innerHeight } = window;
    const left = Math.max(margin, Math.min(rect.left, innerWidth - card.offsetWidth - margin));
    const below = rect.bottom + gap;
    const above = rect.top - gap - card.offsetHeight;
    const preferredTop = below + card.offsetHeight <= innerHeight - margin ? below : above;
    const top = Math.max(margin, Math.min(preferredTop, innerHeight - card.offsetHeight - margin));
    card.style.left = `${left}px`;
    card.style.top = `${top}px`;
    assetPreviewCloseRef.current?.focus({ preventScroll: true });

    const dismiss = () => setAssetPreview(null);
    const onPointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !card.contains(event.target) && !trigger.contains(event.target)) {
        dismiss();
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        trigger.focus({ preventScroll: true });
        dismiss();
      }
    };
    const onScroll = (event: Event) => {
      if (event.target instanceof Node && !card.contains(event.target)) dismiss();
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', dismiss);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', dismiss);
    };
  }, [assetPreview]);

  const renderAssetBadge = (asset: AssetBadgeDetails) => {
    const expanded = assetPreview?.asset.key === asset.key;
    const Icon = asset.icon;
    return (
      <button
        key={asset.key}
        type="button"
        aria-label={`${asset.title} ${asset.label}`}
        aria-haspopup="dialog"
        aria-expanded={expanded}
        aria-controls={expanded ? assetPreviewId : undefined}
        title={asset.lock ? t('ticket.deviceLockedNotice').replace('{code}', asset.lock.ticketCode).replace('{task}', asset.lock.taskTitle) : undefined}
        className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 font-mono text-[11px] font-medium hover:shadow-sm focus-visible:outline-2 focus-visible:outline-current ${asset.tone}`}
        onClick={event => setAssetPreview(expanded ? null : { asset, trigger: event.currentTarget })}
      >
        <Icon className="h-3 w-3" aria-hidden="true" />
        {asset.label}
        {asset.lock && <LockKeyhole className="h-3 w-3 text-amber-600" aria-hidden="true" />}
      </button>
    );
  };

  const openDetail = (user: UserEmployee) => {
    setViewTarget(user);
    onOpenDetail?.(user.id);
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
    const user = users.find(item => item.id === detailId);
    if (user) setViewTarget(user);
    else onCloseDetail?.();
  }, [detailId, users]);

  useEffect(() => {
    if (!returnAssetsRequestId) return;
    const user = users.find(item => item.id === returnAssetsRequestId);
    if (user) openReturnModal(user);
    onReturnAssetsRequestHandled?.();
  }, [returnAssetsRequestId, users, onReturnAssetsRequestHandled]);

  const openOffboardModal = (user: UserEmployee) => {
    setOffboardTarget(user);
    setAutoReturnAssets(true);
    setOffboardReason('');
    setOffboardLastWorkingDate(getDefaultLastWorkingDateTime());
    setOffboardError('');
  };

  useEffect(() => {
    if (!offboardRequestId) return;
    const user = users.find(item => item.id === offboardRequestId);
    if (user) openOffboardModal(user);
    onOffboardRequestHandled?.();
  }, [offboardRequestId, users, onOffboardRequestHandled]);

  useEffect(() => {
    if (!snapshotDate) {
      setSnapshotRows(null);
      setSnapshotError('');
      return;
    }
    setSnapshotLoading(true);
    setSnapshotError('');
    api.getAssetInventoryAtDate('user', snapshotDate)
      .then(rows => setSnapshotRows(rows))
      .catch(error => {
        setSnapshotRows([]);
        setSnapshotError(error.message || t('users.snapshotLoadFailed'));
      })
      .finally(() => setSnapshotLoading(false));
  }, [snapshotDate, t]);

  useEffect(() => {
    if (initialSearch !== undefined) {
      setSearch(initialSearch);
    }
  }, [initialSearch]);

  const departments = Array.from(new Set(
    organizationDepartments
      .filter(department => !companySelectorEnabled || selectedCompany === 'ALL' || department.companyId === selectedCompany)
      .map(department => department.name)
  ));

  useEffect(() => {
    if (selectedDept !== 'ALL' && !departments.includes(selectedDept)) {
      setSelectedDept('ALL');
    }
  }, [selectedCompany, selectedDept, departments.join('|')]);

  const displayedUsers = snapshotRows === null
    ? users
    : snapshotRows.map(row => {
      const current = users.find(item => item.id === row.id || item.id === row.assetId);
      return current ? { ...current, ...row, fullName: row.fullName || current.fullName } : row as UserEmployee;
    });
  const employeeRoster = displayedUsers.filter(u => u.status === 'ACTIVE' || u.status === 'ON_LEAVE');

  const filtered = employeeRoster.filter(item => {
    const searchTerms = normalizeSearchText(search).trim().split(/\s+/).filter(Boolean);
    const searchableText = [
      item.employeeId,
      item.username,
      item.fullName,
      item.email,
      item.phone,
      item.jobTitle,
      item.department,
      item.nationality
    ].map(normalizeSearchText).join(' ');
    const matchSearch =
      searchTerms.length === 0 || searchTerms.every(term => searchableText.includes(term));

    const matchDept = selectedDept === 'ALL' || item.department === selectedDept;
    const matchNationality = selectedNationality === 'ALL' || item.nationality === selectedNationality;
    const matchCompany = !companySelectorEnabled || selectedCompany === 'ALL' || item.companyId === selectedCompany;

    return matchSearch && matchDept && matchNationality && matchCompany;
  });
  const sortedEmployees = [...filtered].sort((a, b) => {
    const aValue = String(a[sortColumn] || '').slice(0, 10).trim();
    const bValue = String(b[sortColumn] || '').slice(0, 10).trim();
    if (!aValue || !bValue) {
      if (!aValue && !bValue) return 0;
      return aValue ? -1 : 1;
    }
    const comparison = sortColumn === 'startDate'
      ? aValue.localeCompare(bValue)
      : new Intl.Collator(language === 'vi' ? 'vi-VN' : 'en-US', { numeric: true, sensitivity: 'base' }).compare(aValue, bValue);
    return sortDirection === 'asc' ? comparison : -comparison;
  });
  const toggleEmployeeSort = (column: 'employeeId' | 'startDate') => {
    if (sortColumn === column) {
      setSortDirection(direction => direction === 'asc' ? 'desc' : 'asc');
      return;
    }
    setSortColumn(column);
    setSortDirection(column === 'startDate' ? 'desc' : 'asc');
  };
  const employeeSortHeader = (column: 'employeeId' | 'startDate', label: string) => {
    const isActive = sortColumn === column;
    const SortIcon = isActive ? sortDirection === 'asc' ? ArrowUp : ArrowDown : ArrowDownUp;
    const direction = sortDirection === 'asc' ? t('deskPhone.sortAscending') : t('deskPhone.sortDescending');
    return (
      <button
        type="button"
        onClick={() => toggleEmployeeSort(column)}
        aria-label={`${label}: ${isActive ? direction : t('deskPhone.sortBy')}`}
        title={`${label}: ${isActive ? direction : t('deskPhone.sortBy')}`}
        className={`inline-flex items-center gap-1 text-left hover:text-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${isActive ? 'text-blue-700' : 'text-slate-500'}`}
      >
        {label}<SortIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      </button>
    );
  };

  const getUserDevices = (user: UserEmployee) => {
    const userLaptops = laptops.filter(l => l.assignedUserId === user.id);
    const userPcs = pcs.filter(p => p.assignedUserId === user.id);
    const userMonitors = monitors.filter(m => m.assignedUserId === user.id);
    const userDeskPhones = deskPhones.filter(phone => phone.assignedUserId === user.id);
    const totalCount = userLaptops.length + userPcs.length + userMonitors.length + userDeskPhones.length;
    return { userLaptops, userPcs, userMonitors, userDeskPhones, totalCount };
  };

  const getUserLicenses = (user: UserEmployee) => {
    return licenses.filter(lic => {
      const assigned = (lic.assignedTo || '').split(',').map(id => id.trim()).filter(Boolean);
      return assigned.includes(user.employeeId);
    });
  };

  const exportUserExcel = () => {
    const headers = getUserExcelHeaders(language);
    const exportData = sortedEmployees.map(u => {
      const companyCode = companies.find(company => company.id === u.companyId)?.code || u.companyId || '';
      return {
        [headers.employeeId]: u.employeeId,
        [headers.companyId]: companyCode,
        [headers.username]: u.username,
        [headers.fullName]: u.fullName,
        [headers.email]: u.email,
        [headers.phone]: u.phone,
        [headers.jobTitle]: u.jobTitle,
        [headers.department]: u.department,
        [headers.nationality]: u.nationality,
        [headers.startDate]: u.startDate || '',
        [headers.status]: t(u.status === 'ACTIVE' ? 'users.statusActive' : u.status === 'ON_LEAVE' ? 'users.statusOnLeave' : 'users.statusInactive'),
        [headers.notes]: u.notes
      };
    });

    const ws = XLSX.utils.json_to_sheet(exportData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, t('export.sheet.users'));
    XLSX.writeFile(wb, `${t('export.file.userList')}_${new Date().toISOString().split('T')[0]}.xlsx`);
  };

  const handleConfirmOffboard = () => {
    if (!offboardTarget || !onToggleStatus) return;
    if (!offboardLastWorkingDate || !Number.isFinite(Date.parse(offboardLastWorkingDate))) {
      setOffboardError(t('agent.lastWorkingDateRequired'));
      return;
    }
    onToggleStatus(
      offboardTarget,
      'INACTIVE',
      autoReturnAssets,
      offboardReason.trim(),
      new Date(offboardLastWorkingDate).toISOString()
    );
    setOffboardReason('');
    setOffboardLastWorkingDate('');
    setOffboardError('');
    setOffboardTarget(null);
  };

  // Mở modal "Hoàn trả tài sản" — mặc định chọn tất cả tài sản đang nắm giữ
  const openReturnModal = (user: UserEmployee) => {
    const { userLaptops, userPcs, userMonitors, userDeskPhones } = getUserDevices(user);
    const userLicenses = getUserLicenses(user);
    const initial: Record<string, boolean> = {};
    userLaptops.forEach(l => { initial[`laptop:${l.id}`] = !l.ticketLock; });
    userPcs.forEach(p => { initial[`pc:${p.id}`] = !p.ticketLock; });
    userMonitors.forEach(m => { initial[`monitor:${m.id}`] = !m.ticketLock; });
    userDeskPhones.forEach(phone => { initial[`desk_phone:${phone.id}`] = !phone.ticketLock; });
    userLicenses.forEach(lic => { initial[`license:${lic.id}`] = true; });
    setReturnSelection(initial);
    setReturnDate(new Date().toISOString().split('T')[0]);
    setReturnNotes('');
    setReturnTarget(user);
  };

  const handleConfirmReturnAssets = () => {
    if (!returnTarget || !onReturnAssets) return;
    const selections = Object.entries(returnSelection)
      .filter(([, checked]) => checked)
      .map(([key]) => {
        const [assetType, assetId] = key.split(':');
        return { assetType: assetType as 'laptop' | 'pc' | 'monitor' | 'desk_phone' | 'license', assetId };
      });
    if (selections.length === 0) return;
    onReturnAssets(returnTarget, selections, returnDate, returnNotes);
    setReturnTarget(null);
  };

  return (
    <div className="table-page">
      {/* Header & Main Stats Bar */}
      <div className="bg-white p-4 sm:p-5 rounded-xl border border-slate-200 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-emerald-50 rounded-xl text-emerald-600 flex items-center justify-center border border-emerald-100">
              <Users className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-800">{t('users.title')}</h2>
              <p className="text-xs text-slate-500">{t('users.description')}</p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
          <button
            id="btn-export-users-xlsx"
            onClick={exportUserExcel}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-semibold transition"
          >
            <Download className="w-4 h-4 text-slate-500" />
            <span>{t('users.export')} ({filtered.length})</span>
          </button>
          {canEdit && (
            <button
              id="btn-add-user"
              onClick={onAddUser}
              className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-sm shadow-blue-200 transition"
            >
              <Plus className="w-4 h-4" />
              <span>{t('users.add')}</span>
            </button>
          )}
        </div>
      </div>

      {/* Filter Bar */}
      <div className={`bg-white p-3.5 rounded-xl border border-slate-200 shadow-sm grid grid-cols-1 ${companySelectorEnabled ? 'sm:grid-cols-4' : 'sm:grid-cols-3'} gap-3`}>
        <div className="relative flex items-center gap-2">
          <div className="relative min-w-0 flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder={t('users.search')}
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="w-full pl-9 pr-3 py-1.5 text-xs bg-slate-100 border-none rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-slate-800 placeholder-slate-400"
            />
          </div>
          <SnapshotCalendar value={snapshotDate} onChange={setSnapshotDate} />
        </div>

        <div>
          <select
            value={selectedDept}
            onChange={e => setSelectedDept(e.target.value)}
            className="w-full py-1.5 px-3 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-slate-700 font-medium"
          >
            <option value="ALL">{t('users.allDepartments')} ({departments.length})</option>
            {departments.map(d => (
              <option key={d} value={d}>{d}</option>
            ))}
          </select>
        </div>

        <div>
          <select
            value={selectedNationality}
            onChange={e => setSelectedNationality(e.target.value)}
            className="w-full py-1.5 px-3 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-slate-700 font-medium"
          >
            <option value="ALL">{t('users.allNationalities')}</option>
            <option value="VN">{t('form.nationalityVietnam')}</option>
            <option value="KR">{t('form.nationalityKorea')}</option>
            <option value="IN">{t('form.nationalityIndia')}</option>
            {Array.from(new Set(
              users
                .map(u => u.nationality?.trim())
                .filter((code): code is string => Boolean(code) && !['VN', 'KR', 'IN'].includes(code!))
            )).sort().map(code => (
              <option key={code} value={code}>{code}</option>
            ))}
          </select>
        </div>

        {companySelectorEnabled && <div>
          <select
            value={selectedCompany}
            onChange={e => setSelectedCompany(e.target.value)}
            className="w-full py-1.5 px-3 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-slate-700 font-medium"
          >
            <option value="ALL">{t('users.allCompanies')}</option>
            {companies.map(company => (
              <option key={company.id} value={company.id}>{company.name}</option>
            ))}
          </select>
        </div>}
      </div>

      {snapshotDate && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-800">
          <div className="flex items-center gap-2">
            {snapshotLoading && <span className="h-3 w-3 animate-spin rounded-full border-2 border-blue-300 border-t-blue-700" />}
            <span><strong>{t('asset.snapshot')}:</strong> {t('users.snapshotDescription').replace('{date}', formatDate(snapshotDate))}</span>
          </div>
          {snapshotError && <span className="text-rose-600">{snapshotError}</span>}
          {!snapshotLoading && !snapshotError && <span className="font-semibold">{t('users.snapshotCount').replace('{count}', String(employeeRoster.length))}</span>}
        </div>
      )}

      {/* Main Data Table */}
      <div className="table-page-panel bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden flex flex-col">
        <div className="max-h-[600px] overflow-auto scrollbar-thin">
          <table className="w-full text-left border-separate border-spacing-0 min-w-[1200px]">
            <thead>
              <tr className="text-[11px] uppercase font-bold text-slate-500">
                <th className="sticky top-0 z-20 border-b border-slate-200 bg-slate-50 px-4 py-3">{employeeSortHeader('employeeId', t('users.employeeId'))}</th>
                <th className="sticky top-0 z-20 border-b border-slate-200 bg-slate-50 px-4 py-3">{t('users.fullName')}</th>
                <th className="sticky top-0 z-20 border-b border-slate-200 bg-slate-50 px-4 py-3">{t('users.emailPhone')}</th>
                {branchSelectorEnabled && <th className="sticky top-0 z-20 border-b border-slate-200 bg-slate-50 px-4 py-3">{t('users.site')}</th>}
                <th className="sticky top-0 z-20 border-b border-slate-200 bg-slate-50 px-4 py-3">{t('users.department')}</th>
                <th className="sticky top-0 z-20 border-b border-slate-200 bg-slate-50 px-4 py-3">{t('form.nationality')}</th>
                <th className="sticky top-0 z-20 border-b border-slate-200 bg-slate-50 px-4 py-3">{t('users.jobTitle')}</th>
                <th className="sticky top-0 z-20 border-b border-slate-200 bg-slate-50 px-4 py-3">{employeeSortHeader('startDate', t('users.startDate'))}</th>
                <th className="sticky top-0 z-20 border-b border-slate-200 bg-slate-50 px-4 py-3">{t('users.assets')}</th>
                <th className="sticky top-0 z-20 border-b border-slate-200 bg-slate-50 px-4 py-3">{t('users.notes')}</th>
                <th className="sticky right-0 top-0 z-30 border-b border-l border-slate-200 bg-slate-50 px-4 py-3 text-right">{t('users.actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filtered.length > 0 ? (
                sortedEmployees.map(u => {
                  const { userLaptops, userPcs, userMonitors, userDeskPhones, totalCount } = getUserDevices(u);
                  return (
                    <tr key={u.id} className="hover:bg-slate-50 group transition-colors">
                      {/* 1. Mã NV */}
                      <td className="px-4 py-3 font-mono text-xs font-bold text-slate-900 whitespace-nowrap">
                        {u.employeeId}
                      </td>

                      {/* 2. Họ và tên */}
                      <td className="px-4 py-3 font-semibold text-slate-800 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <span className={u.status === 'ON_LEAVE' ? 'text-red-600' : ''}>{u.fullName}</span>
                          {u.status === 'ON_LEAVE' && (
                            <span className="text-[10px] font-normal px-1.5 py-0.2 bg-rose-50 text-rose-700 rounded">{t('users.statusOnLeave')}</span>
                          )}
                          {u.status === 'INACTIVE' && (
                            <span className="text-[10px] font-normal px-1.5 py-0.2 bg-slate-200 text-slate-600 rounded">{t('users.inactiveBadge')}</span>
                          )}
                        </div>
                      </td>

                      {/* 3. Email & SĐT (Đã đưa sát cạnh Username) */}
                      <td className="px-4 py-3 text-slate-700 whitespace-nowrap text-xs">
                        <div className="flex items-center gap-1 text-slate-700 font-medium">
                          <Mail className="w-3 h-3 text-slate-400" />
                          <span>{u.email}</span>
                        </div>
                        {u.phone && (
                          <div className="flex items-center gap-1 text-slate-500 font-mono text-[11px] mt-0.5">
                            <Phone className="w-3 h-3 text-slate-400" />
                            <span>{u.phone}</span>
                          </div>
                        )}
                      </td>

                      {/* 5. Phòng ban */}
                      {branchSelectorEnabled && <td className="px-4 py-3 text-slate-700 whitespace-nowrap font-medium text-xs">{names.site(u.siteId)}</td>}
                      <td className="px-4 py-3 text-slate-700 whitespace-nowrap font-medium text-xs">
                        {u.department}
                      </td>
                      <td className="px-4 py-3 text-slate-600 whitespace-nowrap text-xs">
                        {u.nationality || '--'}
                      </td>

                      {/* 6. Chức vụ */}
                      <td className="px-4 py-3 text-slate-600 whitespace-nowrap text-xs">
                        {u.jobTitle}
                      </td>

                      {/* 6.5 Ngày bắt đầu */}
                      <td className="px-4 py-3 text-slate-600 whitespace-nowrap text-xs font-mono">
                        {formatDate(u.startDate)}
                      </td>

                      {/* 7. Tài Sản */}
                      <td className="px-4 py-3 max-w-[360px]">
                        <div className="flex items-center gap-1.5 flex-nowrap overflow-x-auto whitespace-nowrap scrollbar-thin max-w-full pb-0.5">
                          {userLaptops.map(l => renderAssetBadge({
                            key: `laptop:${l.id}`, label: l.serialNumber, title: t('asset.type.laptop'),
                            icon: Laptop, lock: l.ticketLock, tone: 'border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100',
                            fields: [
                              [t('asset.model'), l.model], [t('asset.cpu'), l.cpu],
                              [t('form.ram'), l.ram], [t('form.storage'), l.storage]
                            ]
                          }))}
                          {userPcs.map(p => renderAssetBadge({
                            key: `pc:${p.id}`, label: p.pcNumber, title: t('users.assetPc'),
                            icon: HardDrive, lock: p.ticketLock, tone: 'border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100',
                            fields: [
                              [t('asset.mainboard'), p.mainboard], [t('asset.cpu'), p.cpu],
                              [t('form.ram'), p.ram], [t('form.storage'), p.storage]
                            ]
                          }))}
                          {userMonitors.map(m => renderAssetBadge({
                            key: `monitor:${m.id}`, label: m.monitorNumber, title: t('asset.type.monitor'),
                            icon: Monitor, lock: m.ticketLock, tone: 'border-purple-200 bg-purple-50 text-purple-700 hover:bg-purple-100',
                            fields: [[t('asset.brand'), m.brandName], [t('asset.size'), normalizeMonitorSize(m.size)]]
                          }))}
                          {userDeskPhones.map(phone => renderAssetBadge({
                            key: `desk_phone:${phone.id}`, label: phone.phoneNumber || phone.deviceCode, title: t('asset.type.deskPhone'),
                            icon: PhoneCall, lock: phone.ticketLock, tone: 'border-cyan-200 bg-cyan-50 text-cyan-700 hover:bg-cyan-100',
                            fields: [[t('deskPhone.deviceCode'), phone.deviceCode], [t('deskPhone.macAddress'), phone.macAddress]]
                          }))}
                          {getUserLicenses(u).map(lic => (
                            <span key={lic.id} className="inline-flex items-center gap-1 bg-emerald-50 text-emerald-700 border border-emerald-200 px-2 py-0.5 rounded text-[11px] font-medium">
                              <KeyRound className="w-3 h-3" /> {lic.softwareName}
                            </span>
                          ))}
                          {totalCount === 0 && getUserLicenses(u).length === 0 && (
                            <span className="text-slate-400 text-xs italic">{t('users.notAssigned')}</span>
                          )}
                        </div>
                      </td>

                      {/* 8. Ghi chú */}
                      <td className="px-4 py-3 text-slate-500 text-xs max-w-xs truncate">
                        {u.notes || '--'}
                      </td>

                      {/* 9. Action buttons (Sticky Right) */}
                      <td className="px-4 py-3 whitespace-nowrap bg-white group-hover:bg-slate-50 sticky right-0 z-10 border-l border-slate-100 text-right">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            onClick={() => openDetail(u)}
                            title={t('users.viewDetails')}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-slate-500 hover:text-blue-600 hover:bg-blue-50 rounded-lg border border-slate-200 hover:border-blue-200 transition-colors text-[11px] font-semibold"
                          >
                            <Eye className="w-3.5 h-3.5" /> {t('users.view')}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={branchSelectorEnabled ? 12 : 11} className="py-12 text-center text-slate-400">
                    <Users className="w-8 h-8 mx-auto text-slate-300 mb-2" />
                    <p className="font-medium text-xs">
                      {t('users.noMatch')}
                    </p>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Footer info */}
        <div className="px-6 py-3 border-t border-slate-100 bg-slate-50 flex items-center justify-between text-xs text-slate-500">
          <div>
            {t('users.showing')} <strong>{filtered.length}</strong> / <strong>{employeeRoster.length}</strong> {t('users.people')} ({t('users.working')})
          </div>
          <div className="text-slate-400 font-mono">{t('users.databaseTable')}: public.users</div>
        </div>
      </div>

      {assetPreview && createPortal(
        <div
          ref={assetPreviewRef}
          id={assetPreviewId}
          role="dialog"
          aria-labelledby={`${assetPreviewId}-title`}
          className="fixed z-[100] max-h-[calc(100dvh-1.5rem)] w-[min(20rem,calc(100vw-1.5rem))] overflow-y-auto rounded-xl border border-slate-200 bg-white p-4 text-left shadow-2xl"
        >
          <div className="mb-3 flex items-start gap-3">
            <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${assetPreview.asset.tone}`}>
              <assetPreview.asset.icon className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0 flex-1">
              <h3 id={`${assetPreviewId}-title`} className="text-sm font-bold text-slate-900">{assetPreview.asset.title}</h3>
              <p className="mt-0.5 break-all font-mono text-xs text-slate-500">{assetPreview.asset.label}</p>
            </div>
            <button
              ref={assetPreviewCloseRef}
              type="button"
              onClick={closeAssetPreview}
              aria-label={t('common.close')}
              className="shrink-0 rounded-md p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-2"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
          <dl className="grid grid-cols-2 gap-2 border-t border-slate-100 pt-3 text-xs">
            {assetPreview.asset.fields.map(([label, value]) => (
              <div key={label} className="min-w-0 rounded-lg bg-slate-50 px-2.5 py-2">
                <dt className="font-medium text-slate-500">{label}</dt>
                <dd className="mt-0.5 wrap-break-word font-semibold text-slate-800">{value?.trim() || '--'}</dd>
              </div>
            ))}
          </dl>
        </div>,
        document.body
      )}

      {/* MODAL: XEM CHI TIẾT NHÂN VIÊN */}
      {viewTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={event => {
            if (event.target === event.currentTarget) closeDetail();
          }}
        >
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg max-h-[calc(100vh-2rem)] overflow-hidden flex flex-col">
            <div className="flex items-center justify-between p-5 pb-4 shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-blue-50 flex items-center justify-center border border-blue-100">
                  <Users className="w-5 h-5 text-blue-600" />
                </div>
                <div>
                  <h3 className={`font-bold text-sm ${viewTarget.status === 'ON_LEAVE' ? 'text-red-600' : 'text-slate-900'}`}>{viewTarget.fullName}</h3>
                  <p className="text-xs text-slate-500 font-mono">{viewTarget.employeeId}</p>
                </div>
              </div>
              <button onClick={closeDetail} title={t('users.closeDetails')} aria-label={t('users.closeDetails')} className="text-slate-400 hover:text-slate-600 p-1">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto px-5 space-y-4">
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="bg-slate-50 p-3 rounded-lg border border-slate-100">
                <div className="text-slate-400 font-semibold mb-0.5">{t('form.fullName')}</div>
                <div className="font-semibold text-slate-800">{viewTarget.fullName || '--'}</div>
              </div>
              <div className="bg-slate-50 p-3 rounded-lg border border-slate-100">
                <div className="text-slate-400 font-semibold mb-0.5">{t('form.status')}</div>
                <div className={`font-semibold ${viewTarget.status === 'ACTIVE' ? 'text-emerald-600' : viewTarget.status === 'ON_LEAVE' ? 'text-red-600' : 'text-amber-600'}`}>
                  {viewTarget.status === 'ACTIVE' ? t('users.statusActive') : viewTarget.status === 'ON_LEAVE' ? t('users.statusOnLeave') : t('users.statusInactive')}
                </div>
              </div>
              <div className="bg-slate-50 p-3 rounded-lg border border-slate-100">
                <div className="text-slate-400 font-semibold mb-0.5">{t('form.username')}</div>
                <div className="font-semibold text-slate-800 font-mono">{viewTarget.username || '--'}</div>
              </div>
              <div className="bg-slate-50 p-3 rounded-lg border border-slate-100">
                <div className="text-slate-400 font-semibold mb-0.5">{t('form.jobTitle')}</div>
                <div className="font-semibold text-slate-800">{viewTarget.jobTitle || '--'}</div>
              </div>
              {companySelectorEnabled && <div className="bg-slate-50 p-3 rounded-lg border border-slate-100">
                <div className="text-slate-400 font-semibold mb-0.5">{t('form.company')}</div>
                <div className="font-semibold text-slate-800">{names.company(viewTarget.companyId)}</div>
              </div>}
              <div className="bg-slate-50 p-3 rounded-lg border border-slate-100">
                <div className="text-slate-400 font-semibold mb-0.5">{t('form.department')}</div>
                <div className="font-semibold text-slate-800">{viewTarget.department || '--'}</div>
              </div>
              <div className="bg-slate-50 p-3 rounded-lg border border-slate-100">
                <div className="text-slate-400 font-semibold mb-0.5">{t('form.nationality')}</div>
                <div className="font-semibold text-slate-800">{viewTarget.nationality || '--'}</div>
              </div>
              {branchSelectorEnabled && <div className="bg-slate-50 p-3 rounded-lg border border-slate-100">
                <div className="text-slate-400 font-semibold mb-0.5">{t('users.site')}</div>
                <div className="font-semibold text-slate-800">{names.site(viewTarget.siteId)}</div>
              </div>}
              <div className="bg-slate-50 p-3 rounded-lg border border-slate-100">
                <div className="text-slate-400 font-semibold mb-0.5">{t('form.startDate')}</div>
                <div className="font-semibold text-slate-800">{formatDate(viewTarget.startDate)}</div>
              </div>
              <div className="bg-slate-50 p-3 rounded-lg border border-slate-100 col-span-2">
                <div className="text-slate-400 font-semibold mb-0.5">{t('form.email')}</div>
                <div className="font-semibold text-slate-800">{viewTarget.email || '--'}</div>
              </div>
              <div className="bg-slate-50 p-3 rounded-lg border border-slate-100 col-span-2">
                <div className="text-slate-400 font-semibold mb-0.5">{t('form.phone')}</div>
                <div className="font-semibold text-slate-800">{viewTarget.phone || '--'}</div>
              </div>
              <div className="bg-slate-50 p-3 rounded-lg border border-slate-100 col-span-2">
                <div className="text-slate-400 font-semibold mb-0.5">{t('form.notes')}</div>
                <div className="font-semibold text-slate-800">{viewTarget.notes || '--'}</div>
              </div>
              <div className="bg-slate-50 p-3 rounded-lg border border-slate-100 col-span-2">
                <div className="text-slate-400 font-semibold mb-1.5">{t('users.assets')}</div>
                {(() => {
                  const { userLaptops, userPcs, userMonitors, userDeskPhones } = getUserDevices(viewTarget);
                  const userLicenses = getUserLicenses(viewTarget);
                  const hasAny = userLaptops.length + userPcs.length + userMonitors.length + userDeskPhones.length + userLicenses.length > 0;
                  if (!hasAny) return <div className="text-slate-400 italic text-xs">{t('users.notAssigned')}</div>;
                  return <div className="flex flex-wrap gap-1.5">
                    {userLaptops.map(l => <span key={l.id} className="inline-flex items-center gap-1 bg-blue-50 text-blue-700 border border-blue-200 px-2 py-0.5 rounded text-[11px] font-mono"><Laptop className="w-3 h-3" /> {l.serialNumber}</span>)}
                    {userPcs.map(p => <span key={p.id} className="inline-flex items-center gap-1 bg-indigo-50 text-indigo-700 border border-indigo-200 px-2 py-0.5 rounded text-[11px] font-mono"><HardDrive className="w-3 h-3" /> {p.pcNumber}</span>)}
                    {userMonitors.map(m => <span key={m.id} className="inline-flex items-center gap-1 bg-purple-50 text-purple-700 border border-purple-200 px-2 py-0.5 rounded text-[11px] font-mono"><Monitor className="w-3 h-3" /> {m.monitorNumber}</span>)}
                    {userDeskPhones.map(phone => <span key={phone.id} className="inline-flex items-center gap-1 rounded border border-cyan-200 bg-cyan-50 px-2 py-0.5 font-mono text-[11px] text-cyan-700"><PhoneCall className="h-3 w-3" /> {phone.phoneNumber || phone.deviceCode}</span>)}
                    {userLicenses.map(lic => <span key={lic.id} className="inline-flex items-center gap-1 bg-emerald-50 text-emerald-700 border border-emerald-200 px-2 py-0.5 rounded text-[11px]"><KeyRound className="w-3 h-3" /> {lic.softwareName}</span>)}
                  </div>;
                })()}
              </div>
            </div>

            </div>

            <div className="shrink-0 px-5 pt-3 pb-5 border-t border-slate-100 bg-white flex flex-wrap justify-end gap-2">
              {canEdit ? (
                <button
                  onClick={() => {
                    onEditUser(viewTarget);
                  }}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-xs font-bold"
                >
                  {t('users.editEmployee')}
                </button>
              ) : (
                <span className="text-[11px] text-slate-400 italic self-center">{t('users.viewOnly')}</span>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODAL: CHUYỂN NGHỈ VIỆC & THU HỒI TÀI SẢN (OFFBOARDING DIALOG) */}
      {offboardTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md p-5 space-y-4">
            <div className="flex items-center gap-3 text-amber-600">
              <div className="w-10 h-10 rounded-xl bg-amber-50 flex items-center justify-center border border-amber-100">
                <UserX className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-bold text-sm text-slate-900">{t('users.offboardConfirmTitle')}</h3>
                <p className="text-xs text-slate-500">{t('users.offboardConfirmDescription')}</p>
              </div>
            </div>

            <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-100 space-y-1.5 text-xs text-slate-700">
              <div>{t('users.employeeNameLabel')}: <strong className="text-slate-900">{offboardTarget.fullName}</strong></div>
              <div>{t('users.employeeIdLabel')}: <span className="font-mono font-bold text-slate-900">{offboardTarget.employeeId}</span></div>
              <div>{t('users.departmentLabel')}: <span>{offboardTarget.department}</span></div>
            </div>

            {/* Check if holding devices */}
            {(() => {
              const { userLaptops, userPcs, userMonitors, userDeskPhones, totalCount } = getUserDevices(offboardTarget);
              return totalCount > 0 ? (
                <div className="bg-amber-50/80 border border-amber-200 rounded-xl p-3.5 space-y-2">
                  <div className="flex items-center gap-1.5 text-amber-800 text-xs font-bold">
                    <ShieldAlert className="w-4 h-4 text-amber-600" />
                    {t('users.holdingDevices').replace('{count}', String(totalCount))}
                  </div>
                  <ul className="text-xs text-amber-900 pl-4 list-disc space-y-1">
                    {userLaptops.map(l => (
                      <li key={l.id}>Laptop: <strong>{l.model}</strong> (SN: {l.serialNumber})</li>
                    ))}
                    {userPcs.map(p => (
                      <li key={p.id}>{t('users.assetPc')}: <strong>{p.mainboard}</strong> ({t('users.assetCode')}: {p.pcNumber})</li>
                    ))}
                    {userMonitors.map(m => (
                      <li key={m.id}>{t('users.assetMonitor')}: <strong>{m.model}</strong> ({t('users.assetCode')}: {m.monitorNumber})</li>
                    ))}
                    {userDeskPhones.map(phone => (
                      <li key={phone.id}>{t('deskPhone.title')}: <strong>{phone.model}</strong> ({t('deskPhone.phoneNumber')}: {phone.phoneNumber})</li>
                    ))}
                  </ul>

                  <label className="flex items-center gap-2 pt-2 border-t border-amber-200/60 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={autoReturnAssets}
                      onChange={e => setAutoReturnAssets(e.target.checked)}
                      className="w-4 h-4 text-emerald-600 rounded border-amber-300 focus:ring-emerald-500"
                    />
                    <span className="text-xs font-bold text-slate-800">
                      {t('users.autoReturnDevices')}
                    </span>
                  </label>
                </div>
              ) : (
                <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 text-xs text-emerald-800 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>{t('users.noDevicesHeld')}</span>
                </div>
              );
            })()}

            <div className="space-y-1.5">
              <label htmlFor="offboard-last-working-date" className="text-xs font-bold text-slate-700">
                {t('ticket.lastWorkingDate')} <span className="text-rose-600">*</span>
              </label>
              <input
                id="offboard-last-working-date"
                type="datetime-local"
                required
                value={offboardLastWorkingDate}
                onChange={e => {
                  setOffboardLastWorkingDate(e.target.value);
                  if (offboardError) setOffboardError('');
                }}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
              {offboardError && (
                <p className="text-xs text-rose-600">{offboardError}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <label htmlFor="offboard-reason" className="text-xs font-bold text-slate-700">
                {t('users.offboardReason')}
              </label>
              <textarea
                id="offboard-reason"
                value={offboardReason}
                onChange={e => setOffboardReason(e.target.value)}
                rows={3}
                autoFocus
                placeholder={t('users.offboardReasonPlaceholder')}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-amber-500 resize-none"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => {
                  setOffboardReason('');
                  setOffboardLastWorkingDate('');
                  setOffboardError('');
                  setOffboardTarget(null);
                }}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold"
              >
                {t('users.cancel')}
              </button>
              <button
                type="button"
                onClick={handleConfirmOffboard}
                className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-xs font-bold shadow-sm shadow-amber-600/20"
              >
                {t('users.confirmArchive')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: HOÀN TRẢ TÀI SẢN (chọn tài sản hoàn trả) */}
      {returnTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg p-5 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center gap-3 text-amber-600">
              <div className="w-10 h-10 rounded-xl bg-amber-50 flex items-center justify-center border border-amber-100">
                <RotateCcw className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-bold text-sm text-slate-900">{t('users.returnAssetsTitle')}</h3>
                <p className="text-xs text-slate-500">{t('users.returnAssetsDescription')}</p>
              </div>
            </div>

            <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-100 space-y-1.5 text-xs text-slate-700">
              <div>{t('users.employeeNameLabel')}: <strong className="text-slate-900">{returnTarget.fullName}</strong></div>
              <div>{t('users.employeeIdLabel')}: <span className="font-mono font-bold text-slate-900">{returnTarget.employeeId}</span></div>
              <div>{t('users.departmentLabel')}: <span>{returnTarget.department}</span></div>
            </div>

            {/* Danh sách tài sản để chọn hoàn trả */}
            {(() => {
              const { userLaptops, userPcs, userMonitors, userDeskPhones } = getUserDevices(returnTarget);
              const userLicenses = getUserLicenses(returnTarget);
              const hasAny = userLaptops.length + userPcs.length + userMonitors.length + userDeskPhones.length + userLicenses.length > 0;
              if (!hasAny) {
                return (
                  <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 text-xs text-emerald-800 flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>{t('users.noAssetsHeld')}</span>
                  </div>
                );
              }
              const toggle = (key: string) => setReturnSelection(prev => ({ ...prev, [key]: !prev[key] }));
              const row = (key: string, icon: React.ReactNode, label: string, detail: string, ticketLock?: TicketDeviceLock) => (
                <label key={key} title={ticketLock ? t('ticket.deviceLockedNotice').replace('{code}', ticketLock.ticketCode).replace('{task}', ticketLock.taskTitle) : undefined} className={`flex items-center gap-2.5 px-3 py-2 rounded-lg border border-slate-200 ${ticketLock ? 'bg-amber-50/60 cursor-not-allowed' : 'hover:bg-slate-50 cursor-pointer'}`}>
                  <input
                    type="checkbox"
                    checked={!ticketLock && !!returnSelection[key]}
                    onChange={() => toggle(key)}
                    disabled={!!ticketLock}
                    className="w-4 h-4 text-amber-600 rounded border-slate-300 focus:ring-amber-500"
                  />
                  <span className="text-slate-500">{icon}</span>
                  <span className="flex-1 text-xs">
                    <span className="font-semibold text-slate-800">{label}</span>
                    <span className="text-slate-400 font-mono ml-1.5">{detail}</span>
                    {ticketLock && <span className="ml-1 inline-flex items-center gap-1 text-[10px] font-semibold text-amber-700"><LockKeyhole className="h-3 w-3" />{t('ticket.deviceLockedShort').replace('{code}', ticketLock.ticketCode)}</span>}
                  </span>
                </label>
              );
              return (
                <div className="space-y-2">
                  <div className="text-xs font-bold text-slate-700">{t('users.heldAssetsCount').replace('{count}', String(userLaptops.length + userPcs.length + userMonitors.length + userDeskPhones.length + userLicenses.length))}</div>
                  <div className="space-y-1.5">
                    {userLaptops.map(l => row(`laptop:${l.id}`, <Laptop className="w-3.5 h-3.5" />, `Laptop ${l.model || ''}`, l.serialNumber, l.ticketLock))}
                    {userPcs.map(p => row(`pc:${p.id}`, <HardDrive className="w-3.5 h-3.5" />, `${t('users.assetPc')} ${p.mainboard || ''}`, p.pcNumber, p.ticketLock))}
                    {userMonitors.map(m => row(`monitor:${m.id}`, <Monitor className="w-3.5 h-3.5" />, `${t('users.assetMonitor')} ${m.model || ''}`, m.monitorNumber, m.ticketLock))}
                    {userDeskPhones.map(phone => row(`desk_phone:${phone.id}`, <PhoneCall className="h-3.5 w-3.5" />, `${t('deskPhone.title')} ${phone.model || ''}`, phone.phoneNumber || phone.deviceCode, phone.ticketLock))}
                    {userLicenses.map(lic => row(`license:${lic.id}`, <KeyRound className="w-3.5 h-3.5" />, `${t('users.assetLicense')} ${lic.softwareName}`, ''))}
                  </div>
                </div>
              );
            })()}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1 text-xs">{t('users.returnDate')}</label>
                <input
                  type="date"
                  value={returnDate}
                  onChange={e => setReturnDate(e.target.value)}
                  className="w-full p-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-amber-500 text-xs font-bold"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1 text-xs">{t('form.notes')}</label>
                <input
                  type="text"
                  value={returnNotes}
                  onChange={e => setReturnNotes(e.target.value)}
                  placeholder={t('users.returnNotesPlaceholder')}
                  className="w-full p-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-amber-500 text-xs"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setReturnTarget(null)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold"
              >
                {t('users.cancel')}
              </button>
              <button
                type="button"
                onClick={handleConfirmReturnAssets}
                disabled={!Object.values(returnSelection).some(Boolean)}
                className="px-4 py-2 bg-amber-600 hover:bg-amber-700 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-lg text-xs font-bold shadow-sm shadow-amber-600/20"
              >
                {t('users.confirmReturn')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
