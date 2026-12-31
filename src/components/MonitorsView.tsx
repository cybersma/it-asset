import React, { useState, useEffect } from 'react';
import {
  Monitor as MonitorIcon,
  Plus,
  Search,
  Filter,
  Download,
  CheckCircle2,
  AlertCircle,
  ArrowDown,
  ArrowUp,
  LockKeyhole,
} from 'lucide-react';
import { Company, Department, Monitor, Site, AssetStatus, UserEmployee } from '../types';
import * as XLSX from 'xlsx';
import { RowActions } from './RowActions';
import { DetailModal } from './DetailModal';
import { formatDateForLocale } from '../lib/date-utils';
import { useSystemSettings } from '../providers/SystemSettingsProvider';
import { organizationNames } from '../lib/organization';
import { matchesSearch } from '../lib/search-utils';
import { getAssignedEmployeeDepartment } from '../lib/asset-department';
import { normalizeMonitorSize } from '../lib/monitor-size';
import { api } from '../lib/api';
import { SnapshotCalendar } from './SnapshotCalendar';
import { useLanguage } from '../providers/LanguageProvider';

interface MonitorsViewProps {
  monitors: Monitor[];
  companies: Company[];
  sites: Site[];
  departments: Department[];
  users: UserEmployee[];
  initialSearch?: string;
  detailId?: string | null;
  onOpenDetail?: (id: string) => void;
  onCloseDetail?: () => void;
  onAddMonitor: (companyId: string) => void;
  onCompanyFilterChange?: (companyId: string) => void;
  onEditMonitor: (mon: Monitor) => void;
  canEdit?: boolean;
}

export const MonitorsView: React.FC<MonitorsViewProps> = ({
  monitors,
  companies,
  sites,
  departments: organizationDepartments,
  users,
  initialSearch = '',
  detailId,
  onOpenDetail,
  onCloseDetail,
  onAddMonitor,
  onCompanyFilterChange,
  onEditMonitor,
  canEdit = true
}) => {
  const { t, language } = useLanguage();
  const formatDate = (value?: string | Date | null) => formatDateForLocale(value, language === 'vi' ? 'vi-VN' : 'en-US');
  const { companySelectorEnabled, branchSelectorEnabled, defaultFilterCompanyId } = useSystemSettings();
  const names = organizationNames(companies, sites);
  const [search, setSearch] = useState(initialSearch);
  const [selectedStatus, setSelectedStatus] = useState<string>('ALL');
  const [selectedBrand, setSelectedBrand] = useState<string>('ALL');
  const [selectedSize, setSelectedSize] = useState<string>('ALL');
  const [selectedDept, setSelectedDept] = useState<string>('ALL');
  const [selectedCompany, setSelectedCompany] = useState<string>(() => defaultFilterCompanyId || 'ALL');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('desc');
  const [viewTarget, setViewTarget] = useState<Monitor | null>(null);
  const [snapshotDate, setSnapshotDate] = useState('');
  const [snapshotRows, setSnapshotRows] = useState<any[] | null>(null);
  const [snapshotLoading, setSnapshotLoading] = useState(false);
  const [snapshotError, setSnapshotError] = useState('');
  const departmentFor = (item: Monitor) => getAssignedEmployeeDepartment(item, users);

  const openDetail = (monitor: Monitor) => {
    setViewTarget(monitor);
    onOpenDetail?.(monitor.id);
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
    const monitor = monitors.find(item => item.id === detailId);
    if (monitor) setViewTarget(monitor);
    else onCloseDetail?.();
  }, [detailId, monitors]);

  useEffect(() => {
    if (!snapshotDate) {
      setSnapshotRows(null);
      setSnapshotError('');
      return;
    }
    setSnapshotLoading(true);
    setSnapshotError('');
    api.getAssetInventoryAtDate('monitor', snapshotDate)
      .then(rows => setSnapshotRows(rows))
      .catch(error => {
        setSnapshotRows([]);
        setSnapshotError(error.message || t('asset.snapshotLoadFailed'));
      })
      .finally(() => setSnapshotLoading(false));
  }, [snapshotDate]);

  useEffect(() => {
    if (initialSearch !== undefined) {
      setSearch(initialSearch);
    }
  }, [initialSearch]);

  const displayedMonitors = snapshotRows === null
    ? monitors
    : snapshotRows.map(row => {
      const current = monitors.find(item => item.id === row.id || item.id === row.assetId);
      return current ? { ...current, ...row, monitorNumber: row.monitorNumber || current.monitorNumber } : row as Monitor;
    });

  const filtered = displayedMonitors.filter(item => {
    const matchSearch = matchesSearch([
      item.monitorNumber, item.model, item.brandName,
      item.sharedName, item.employeeName, item.resolution, item.serialNumber
    ].join(' '), search);

    const matchStatus = selectedStatus === 'ALL' || item.status === selectedStatus;
    const matchBrand = selectedBrand === 'ALL' || String(item.brandName || '').toLowerCase() === selectedBrand.toLowerCase();
    const matchSize = selectedSize === 'ALL' || normalizeMonitorSize(item.size) === selectedSize;
    const matchDept = selectedDept === 'ALL' || departmentFor(item) === selectedDept;
    const matchCompany = !companySelectorEnabled || selectedCompany === 'ALL' || item.companyId === selectedCompany;

    return matchSearch && matchStatus && matchBrand && matchSize && matchDept && matchCompany;
  });
  const monitorNumberCollator = new Intl.Collator(language === 'vi' ? 'vi-VN' : 'en-US', {
    numeric: true,
    sensitivity: 'base'
  });
  const sortedMonitors = [...filtered].sort((a, b) => {
    const comparison = monitorNumberCollator.compare(String(a.monitorNumber || ''), String(b.monitorNumber || ''));
    return sortDirection === 'asc' ? comparison : -comparison;
  });
  const toggleMonitorSort = () => setSortDirection(direction => direction === 'asc' ? 'desc' : 'asc');
  const MonitorSortIcon = sortDirection === 'asc' ? ArrowUp : ArrowDown;

  const brands = Array.from(new Set(displayedMonitors.map(m => m.brandName).filter(Boolean)));
  const sizes = Array.from(new Set<string>(displayedMonitors.map(m => normalizeMonitorSize(m.size)).filter(Boolean)))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }));
  const departments = Array.from(new Set(
    organizationDepartments
      .filter(department => !companySelectorEnabled || selectedCompany === 'ALL' || department.companyId === selectedCompany)
      .map(department => department.name)
  ));

  useEffect(() => {
    if (selectedDept !== 'ALL' && !departments.includes(selectedDept)) setSelectedDept('ALL');
  }, [selectedCompany, selectedDept, departments.join('|')]);
  const companyMonitors = displayedMonitors.filter(monitor =>
    !companySelectorEnabled || selectedCompany === 'ALL' || monitor.companyId === selectedCompany
  );
  const inUseCount = companyMonitors.filter(m => m.status === 'IN_USE').length;
  const inStockCount = companyMonitors.filter(m => m.status === 'IN_STOCK').length;

  const exportMonExcel = () => {
    const exportData = sortedMonitors.map((m, idx) => ({
      [t('export.column.rowNumber')]: idx + 1,
      [t('export.column.serial')]: m.serialNumber || '',
      [t('export.column.monitorNumber')]: m.monitorNumber,
      [t('export.column.purchaseDate')]: formatDate(m.purchaseDate),
      [t('export.column.warrantyUntil')]: formatDate(m.warrantyUntil),
      [t('export.column.model')]: m.model,
      [t('export.column.brand')]: m.brandName,
      [t('export.column.size')]: normalizeMonitorSize(m.size),
      [t('export.column.resolution')]: m.resolution,
      [t('export.column.status')]: t(`export.status.${m.status}`, t(`status.${m.status}`)),
      [t('export.column.employee')]: m.sharedName || m.employeeName || '',
      [t('export.column.department')]: departmentFor(m),
      [t('export.column.notes')]: m.notes || ''
    }));

    const ws = XLSX.utils.json_to_sheet(exportData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, t('export.sheet.monitors'));
    XLSX.writeFile(wb, `${t('export.file.monitorReport')}_${new Date().toISOString().split('T')[0]}.xlsx`);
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
      case 'BROKEN':
        return (
          <span className="inline-flex items-center px-2 py-1 rounded-full text-[10px] font-semibold bg-rose-100 text-rose-700">
            {t('status.BROKEN')}
          </span>
        );
      default:
        return <span className="inline-flex items-center px-2 py-1 rounded-full text-[10px] bg-slate-100 text-slate-700">{status}</span>;
    }
  };

  return (
    <div className="table-page">
      {/* Header & Controls */}
      <div className="bg-white p-4 sm:p-5 rounded-xl border border-slate-200 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 bg-purple-50 rounded-lg text-purple-600 flex items-center justify-center">
              <MonitorIcon className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-800">{t('asset.monitorListTitle')}</h2>
              <p className="text-xs text-slate-500">{t('asset.monitorListDescription')}</p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
          <div className="flex gap-2">
            <span className="px-2.5 py-1 bg-blue-50 text-blue-700 text-[10px] font-bold rounded uppercase border border-blue-100">
              {t('asset.ready')}: {inStockCount}
            </span>
            <span className="px-2.5 py-1 bg-slate-50 text-slate-700 text-[10px] font-bold rounded uppercase border border-slate-100">
              {t('asset.assigned')}: {inUseCount}
            </span>
          </div>

          <button
            id="btn-export-monitors-xlsx"
            onClick={exportMonExcel}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-medium transition"
          >
            <Download className="w-4 h-4 text-slate-500" />
            <span>{t('asset.exportExcel')} ({filtered.length})</span>
          </button>
          {canEdit && (
            <button
              id="btn-add-monitor"
              onClick={() => onAddMonitor(selectedCompany)}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium shadow-sm shadow-blue-200 transition"
            >
              <Plus className="w-4 h-4" />
              <span>{t('asset.addMonitor')}</span>
            </button>
          )}
        </div>
      </div>

      {/* Filter Bar */}
      <div className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-sm grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="relative flex items-center gap-2">
          <div className="relative min-w-0 flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder={t('asset.searchMonitor')}
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="w-full pl-9 pr-3 py-1.5 text-xs bg-slate-100 border-none rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-slate-800 placeholder-slate-400"
            />
          </div>
          <SnapshotCalendar value={snapshotDate} onChange={setSnapshotDate} />
        </div>

        <div className="flex items-center gap-2">
          <Filter className="w-4 h-4 text-slate-400 shrink-0" />
          <select
            value={selectedStatus}
            onChange={e => setSelectedStatus(e.target.value)}
            className="w-full py-1.5 px-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-slate-700"
          >
            <option value="ALL">{t('asset.allStatuses')}</option>
            <option value="IN_USE">{t('form.inUse')}</option>
            <option value="IN_STOCK">{t('form.inStock')}</option>
            <option value="MAINTENANCE">{t('form.maintenance')}</option>
            <option value="BROKEN">{t('status.BROKEN')}</option>
          </select>
        </div>

        <div>
          <select
            value={selectedBrand}
            onChange={e => setSelectedBrand(e.target.value)}
            className="w-full py-1.5 px-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-slate-700"
          >
            <option value="ALL">{t('asset.allBrands')}</option>
            {brands.map(b => (
              <option key={b} value={b}>{b}</option>
            ))}
          </select>
        </div>

        <div>
          <select
            value={selectedSize}
            onChange={e => setSelectedSize(e.target.value)}
            className="w-full py-1.5 px-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-slate-700"
          >
            <option value="ALL">{t('asset.allSizes')}</option>
            {sizes.map(size => (
              <option key={size} value={size}>{size}</option>
            ))}
          </select>
        </div>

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
            <span><strong>{t('asset.snapshot')}:</strong> {t('asset.monitorSnapshot').replace('{date}', formatDate(snapshotDate))}</span>
          </div>
          {snapshotError && <span className="text-rose-600">{snapshotError}</span>}
          {!snapshotLoading && !snapshotError && <span className="font-semibold">{t('asset.snapshotDevices').replace('{count}', String(displayedMonitors.length))}</span>}
        </div>
      )}

      {/* Main Data Table */}
      <div className="table-page-panel bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden flex flex-col">
        <div className="max-h-[600px] overflow-auto scrollbar-thin">
          <table className="w-full text-left border-separate border-spacing-0 min-w-[1000px]">
            <thead>
              <tr className="text-[11px] uppercase font-bold text-slate-500">
                <th className="sticky top-0 z-20 border-b border-slate-200 bg-slate-50 px-4 py-3">
                  <button type="button" onClick={toggleMonitorSort} aria-label={`${t('asset.monitorNumber')}: ${t(sortDirection === 'asc' ? 'deskPhone.sortAscending' : 'deskPhone.sortDescending')}`} className={`inline-flex items-center gap-1 text-left hover:text-blue-700 ${sortDirection ? 'text-blue-700' : 'text-slate-500'}`}>
                    {t('asset.monitorNumber')}<MonitorSortIcon className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </th>
                <th className="sticky top-0 z-20 border-b border-slate-200 bg-slate-50 px-4 py-3">{t('asset.status')}</th>
                <th className="sticky top-0 z-20 border-b border-slate-200 bg-slate-50 px-4 py-3">{t('asset.user')}</th>
                {branchSelectorEnabled && <th className="sticky top-0 z-20 border-b border-slate-200 bg-slate-50 px-4 py-3">{t('asset.branch')}</th>}
                <th className="sticky top-0 z-20 border-b border-slate-200 bg-slate-50 px-4 py-3">{t('asset.department')}</th>
                <th className="sticky top-0 z-20 border-b border-slate-200 bg-slate-50 px-4 py-3">{t('asset.vendor')}</th>
                <th className="sticky top-0 z-20 border-b border-slate-200 bg-slate-50 px-4 py-3">{t('asset.model')}</th>
                <th className="sticky top-0 z-20 border-b border-slate-200 bg-slate-50 px-4 py-3">{t('asset.size')}</th>
                <th className="sticky top-0 z-20 border-b border-slate-200 bg-slate-50 px-4 py-3">{t('asset.resolution')}</th>
                <th className="sticky top-0 z-20 border-b border-slate-200 bg-slate-50 px-4 py-3">{t('asset.purchaseDate')}</th>
                <th className="sticky top-0 z-20 border-b border-slate-200 bg-slate-50 px-4 py-3">{t('asset.warrantyUntil')}</th>
                <th className="sticky top-0 z-20 border-b border-slate-200 bg-slate-50 px-4 py-3">{t('asset.notes')}</th>
                <th className="sticky right-0 top-0 z-30 border-b border-l border-slate-200 bg-slate-50 px-4 py-3 text-right">{t('asset.actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filtered.length > 0 ? (
                sortedMonitors.map(m => (
                  <tr key={m.id} className="group hover:bg-slate-50">
                    {/* Columns */}
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-900 whitespace-nowrap">
                      {m.monitorNumber}
                      {m.ticketLock && (
                        <>
                          <LockKeyhole className="ml-1 inline h-3.5 w-3.5 text-amber-600" aria-label={t('ticket.deviceLockedNotice').replace('{code}', m.ticketLock.ticketCode).replace('{task}', m.ticketLock.taskTitle)} />
                        </>
                      )}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {getStatusBadge(m.status)}
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-800 whitespace-nowrap">
                      {m.sharedName || m.employeeName || <span className="text-slate-400 italic font-normal">--</span>}
                    </td>
                    {branchSelectorEnabled && <td className="px-4 py-3 text-slate-600 whitespace-nowrap">{names.site(m.siteId)}</td>}
                    <td className="px-4 py-3 text-slate-600 whitespace-nowrap">
                      {departmentFor(m) || <span className="text-slate-400">{t('asset.itStock')}</span>}
                    </td>
                    <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                      {m.brandName}
                    </td>
                    <td className="px-4 py-3 text-slate-800 font-medium whitespace-nowrap">
                      {m.model}
                    </td>
                    <td className="px-4 py-3 text-slate-800 whitespace-nowrap font-medium">
                      {normalizeMonitorSize(m.size)}
                    </td>
                    <td className="px-4 py-3 text-slate-600 whitespace-nowrap">
                      {m.resolution}
                    </td>
                    <td className="px-4 py-3 text-slate-600 whitespace-nowrap text-xs">
                      {formatDate(m.purchaseDate)}
                    </td>
                    <td className="px-4 py-3 text-slate-600 whitespace-nowrap text-xs">
                      {m.warrantyUntil ? (
                        new Date(m.warrantyUntil) < new Date() ? (
                          <span className="text-red-500 font-medium italic">{t('asset.warrantyExpired')}</span>
                        ) : (
                          formatDate(m.warrantyUntil)
                        )
                      ) : (
                        '--'
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-500 text-xs max-w-xs truncate">
                      {m.notes || '--'}
                    </td>

                    {/* Action buttons (Right side) */}
                    <td className="px-4 py-3 whitespace-nowrap bg-white group-hover:bg-slate-50 sticky right-0 z-10 border-l border-slate-100 text-right">
                      <div className="flex items-center justify-end gap-1">
                        <RowActions onView={() => openDetail(m)} />
                      </div>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={13 + Number(branchSelectorEnabled)} className="py-10 text-center text-slate-400">
                    {t('asset.noMonitorMatch')}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Footer info */}
        <div className="px-6 py-3 border-t border-slate-100 bg-slate-50 flex items-center justify-between text-xs text-slate-500">
          <div>{t('asset.showing')} <strong>{filtered.length}</strong> {t('asset.of')} <strong>{monitors.length}</strong> {t('asset.monitor')}</div>
          <div className="text-slate-400 font-mono">public.monitors</div>
        </div>
      </div>

      <DetailModal isOpen={!!viewTarget} onClose={closeDetail} title={viewTarget?.model || ''} subtitle={viewTarget?.monitorNumber} icon={<MonitorIcon className="w-5 h-5 text-purple-600" />} fields={[
        ...(companySelectorEnabled ? [{ label: t('asset.company'), value: names.company(viewTarget?.companyId) }] : []),
        ...(branchSelectorEnabled ? [{ label: t('asset.branch'), value: names.site(viewTarget?.siteId) }] : []),
        { label: t('asset.vendor'), value: viewTarget?.brandName || '--' },
        { label: t('asset.status'), value: viewTarget?.status ? t(`status.${viewTarget.status}`, viewTarget.status) : '--' },
        { label: t('asset.size'), value: normalizeMonitorSize(viewTarget?.size) || '--' },
        { label: t('asset.resolution'), value: viewTarget?.resolution || '--' },
        { label: t('asset.employee'), value: viewTarget?.sharedName || viewTarget?.employeeName || '--' },
        { label: t('asset.department'), value: viewTarget ? departmentFor(viewTarget) || '--' : '--' },
        { label: t('asset.purchaseDate'), value: formatDate(viewTarget?.purchaseDate) },
        { label: t('asset.warranty'), value: formatDate(viewTarget?.warrantyUntil) },
        { label: t('asset.notes'), value: viewTarget?.notes || '--', span: true }
      ]} lifecycleAsset={viewTarget ? { type: 'monitor', id: viewTarget.id } : undefined} ticketLock={viewTarget?.ticketLock} onEdit={viewTarget ? () => onEditMonitor(viewTarget) : undefined} canEdit={canEdit} />
    </div>
  );
};
