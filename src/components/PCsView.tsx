import React, { useState, useEffect } from 'react';
import {
  HardDrive,
  Plus,
  Search,
  Filter,
  Download,
  UserCheck,
  FileText,
  CheckCircle2,
  AlertCircle,
  ArrowDown,
  ArrowUp,
  LockKeyhole
} from 'lucide-react';
import { Company, Department, DesktopPC, Site, AssetStatus, UserEmployee } from '../types';
import * as XLSX from 'xlsx';
import { organizationNames } from '../lib/organization';
import { RowActions } from './RowActions';
import { DetailModal } from './DetailModal';
import { formatDateForLocale } from '../lib/date-utils';
import { useSystemSettings } from '../providers/SystemSettingsProvider';
import { matchesSearch } from '../lib/search-utils';
import { getAssignedEmployeeDepartment } from '../lib/asset-department';
import { api } from '../lib/api';
import { SnapshotCalendar } from './SnapshotCalendar';
import { useLanguage } from '../providers/LanguageProvider';

interface PCsViewProps {
  pcs: DesktopPC[];
  companies: Company[];
  sites: Site[];
  departments: Department[];
  users: UserEmployee[];
  initialSearch?: string;
  detailId?: string | null;
  onOpenDetail?: (id: string) => void;
  onCloseDetail?: () => void;
  onAddPc: (companyId: string) => void;
  onCompanyFilterChange?: (companyId: string) => void;
  onEditPc: (pc: DesktopPC) => void;
  onHandover: (pc: DesktopPC) => void;
  onPrintHandoverDoc: (pc: DesktopPC) => void;
  canEdit?: boolean;
}

export const PCsView: React.FC<PCsViewProps> = ({
  pcs,
  companies,
  sites,
  departments: organizationDepartments,
  users,
  initialSearch = '',
  detailId,
  onOpenDetail,
  onCloseDetail,
  onAddPc,
  onCompanyFilterChange,
  onEditPc,
  onHandover,
  onPrintHandoverDoc,
  canEdit = true
}) => {
  const { t, language } = useLanguage();
  const formatDate = (value?: string | Date | null) => formatDateForLocale(value, language === 'vi' ? 'vi-VN' : 'en-US');
  const { companySelectorEnabled, branchSelectorEnabled, defaultFilterCompanyId } = useSystemSettings();
  const names = organizationNames(companies, sites);
  const [search, setSearch] = useState(initialSearch);
  const [selectedStatus, setSelectedStatus] = useState<string>('ALL');
  const [selectedDept, setSelectedDept] = useState<string>('ALL');
  const [selectedCompany, setSelectedCompany] = useState<string>(() => defaultFilterCompanyId || 'ALL');
  const [selectedRam, setSelectedRam] = useState<string>('ALL');
  const [selectedStorage, setSelectedStorage] = useState<string>('ALL');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('desc');
  const [viewTarget, setViewTarget] = useState<DesktopPC | null>(null);
  const [snapshotDate, setSnapshotDate] = useState('');
  const [snapshotRows, setSnapshotRows] = useState<any[] | null>(null);
  const [snapshotLoading, setSnapshotLoading] = useState(false);
  const [snapshotError, setSnapshotError] = useState('');
  const normalizeFilterValue = (value?: string | null) => String(value || '').trim().replace(/\s+/g, ' ');
  const departmentFor = (item: DesktopPC) => getAssignedEmployeeDepartment(item, users);

  const openDetail = (pc: DesktopPC) => {
    setViewTarget(pc);
    onOpenDetail?.(pc.id);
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
    const pc = pcs.find(item => item.id === detailId);
    if (pc) setViewTarget(pc);
    else onCloseDetail?.();
  }, [detailId, pcs]);

  useEffect(() => {
    if (!snapshotDate) {
      setSnapshotRows(null);
      setSnapshotError('');
      return;
    }
    setSnapshotLoading(true);
    setSnapshotError('');
    api.getAssetInventoryAtDate('pc', snapshotDate)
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

  const displayedPcs = snapshotRows === null
    ? pcs
    : snapshotRows.map(row => {
      const current = pcs.find(item => item.id === row.id || item.id === row.assetId);
      return current ? { ...current, ...row, pcNumber: row.pcNumber || current.pcNumber } : row as DesktopPC;
    });

  const filtered = displayedPcs.filter(item => {
    const matchSearch = matchesSearch([
      item.pcNumber, item.mainboard, item.cpu, item.employeeName, item.sharedName,
      item.ram, item.storage, departmentFor(item), item.macAddress
    ].join(' '), search);

    const matchStatus = selectedStatus === 'ALL' || item.status === selectedStatus;
    const matchDept = selectedDept === 'ALL' || departmentFor(item) === selectedDept;
    const matchCompany = !companySelectorEnabled || selectedCompany === 'ALL' || item.companyId === selectedCompany;
    const matchRam = selectedRam === 'ALL' || normalizeFilterValue(item.ram) === selectedRam;
    const matchStorage = selectedStorage === 'ALL' || normalizeFilterValue(item.storage) === selectedStorage;

    return matchSearch && matchStatus && matchDept && matchCompany && matchRam && matchStorage;
  });
  const pcNumberCollator = new Intl.Collator(language === 'vi' ? 'vi-VN' : 'en-US', {
    numeric: true,
    sensitivity: 'base'
  });
  const sortedPcs = [...filtered].sort((a, b) => {
    const comparison = pcNumberCollator.compare(String(a.pcNumber || ''), String(b.pcNumber || ''));
    return sortDirection === 'asc' ? comparison : -comparison;
  });
  const togglePcSort = () => setSortDirection(direction => direction === 'asc' ? 'desc' : 'asc');
  const PcSortIcon = sortDirection === 'asc' ? ArrowUp : ArrowDown;

  const departments = Array.from(new Set(
    organizationDepartments
      .filter(department => !companySelectorEnabled || selectedCompany === 'ALL' || department.companyId === selectedCompany)
      .map(department => department.name)
  ));
  const ramOptions = Array.from(new Set(displayedPcs.map(pc => normalizeFilterValue(pc.ram)).filter(Boolean)));
  const storageOptions = Array.from(new Set(displayedPcs.map(pc => normalizeFilterValue(pc.storage)).filter(Boolean)));

  useEffect(() => {
    if (selectedDept !== 'ALL' && !departments.includes(selectedDept)) setSelectedDept('ALL');
  }, [selectedCompany, selectedDept, departments.join('|')]);
  const companyPcs = displayedPcs.filter(pc =>
    !companySelectorEnabled || selectedCompany === 'ALL' || pc.companyId === selectedCompany
  );
  const inUseCount = companyPcs.filter(p => p.status === 'IN_USE').length;
  const inStockCount = companyPcs.filter(p => p.status === 'IN_STOCK').length;

  const exportPcExcel = () => {
    const exportData = sortedPcs.map((p, idx) => ({
      [t('export.column.rowNumber')]: idx + 1,
      [t('export.column.pcNumber')]: p.pcNumber,
      [t('export.column.assetType')]: p.type,
      [t('export.column.purchaseDate')]: formatDate(p.purchaseDate),
      [t('export.column.warrantyUntil')]: formatDate(p.warrantyUntil),
      [t('export.column.mainboard')]: p.mainboard,
      [t('export.column.cpu')]: p.cpu,
      [t('export.column.storage')]: p.storage,
      [t('export.column.ram')]: p.ram,
      [t('export.column.macAddress')]: p.macAddress,
      [t('export.column.operatingSystem')]: p.currentOs,
      [t('export.column.officeVersion')]: p.officeVer,
      [t('export.column.handoverDate')]: formatDate(p.hoDate),
      [t('export.column.returnDate')]: formatDate(p.returnDate),
      [t('export.column.employee')]: p.sharedName || p.employeeName,
      [t('export.column.department')]: departmentFor(p),
      [t('export.column.status')]: t(`export.status.${p.status}`, t(`status.${p.status}`)),
      [t('export.column.notes')]: p.notes
    }));

    const ws = XLSX.utils.json_to_sheet(exportData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, t('export.sheet.pcs'));
    XLSX.writeFile(wb, `${t('export.file.pcReport')}_${new Date().toISOString().split('T')[0]}.xlsx`);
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
      {/* Header & Controls */}
      <div className="bg-white p-4 sm:p-5 rounded-xl border border-slate-200 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 bg-indigo-50 rounded-lg text-indigo-600 flex items-center justify-center">
              <HardDrive className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-800">{t('asset.pcListTitle')}</h2>
              <p className="text-xs text-slate-500">{t('asset.pcListDescription')}</p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
          <div className="flex gap-2">
            <span className="px-2.5 py-1 bg-blue-50 text-blue-700 text-[10px] font-bold rounded uppercase border border-blue-100">
              {t('asset.ready')}: {inStockCount}
            </span>
            <span className="px-2.5 py-1 bg-slate-50 text-slate-700 text-[10px] font-bold rounded uppercase border border-slate-100">
              {t('asset.handedOver')}: {inUseCount}
            </span>
          </div>

          <button
            id="btn-export-pcs-xlsx"
            onClick={exportPcExcel}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-medium transition"
          >
            <Download className="w-4 h-4 text-slate-500" />
            <span>{t('asset.exportExcel')} ({filtered.length})</span>
          </button>
          {canEdit && (
            <button
              id="btn-add-pc"
              onClick={() => onAddPc(selectedCompany)}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium shadow-sm shadow-blue-200 transition"
            >
              <Plus className="w-4 h-4" />
              <span>{t('asset.addPc')}</span>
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
              placeholder={t('asset.searchPc')}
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
            <option value="DISPOSED">{t('form.disposed')}</option>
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
            <span><strong>{t('asset.snapshot')}:</strong> {t('asset.pcSnapshot').replace('{date}', formatDate(snapshotDate))}</span>
          </div>
          {snapshotError && <span className="text-rose-600">{snapshotError}</span>}
          {!snapshotLoading && !snapshotError && <span className="font-semibold">{t('asset.snapshotDevices').replace('{count}', String(displayedPcs.length))}</span>}
        </div>
      )}

      {/* Main Data Table */}
      <div className="table-page-panel bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden flex flex-col">
        <div className="max-h-[600px] overflow-auto scrollbar-thin">
          <table className="w-full text-left border-separate border-spacing-0 min-w-[1250px]">
            <thead>
              <tr className="text-[11px] uppercase font-bold text-slate-500">
                <th className="sticky top-0 z-20 border-b border-slate-200 bg-slate-50 px-4 py-3">
                  <button type="button" onClick={togglePcSort} aria-label={`${t('asset.pcNumber')}: ${t(sortDirection === 'asc' ? 'deskPhone.sortAscending' : 'deskPhone.sortDescending')}`} className="inline-flex items-center gap-1 text-left text-blue-700 hover:text-blue-800">
                    {t('asset.pcNumber')}<PcSortIcon className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </th>
                <th className="sticky top-0 z-20 border-b border-slate-200 bg-slate-50 px-4 py-3">{t('asset.status')}</th>
                <th className="sticky top-0 z-20 border-b border-slate-200 bg-slate-50 px-4 py-3">{t('asset.user')}</th>
                {branchSelectorEnabled && <th className="sticky top-0 z-20 border-b border-slate-200 bg-slate-50 px-4 py-3">{t('asset.branch')}</th>}
                <th className="sticky top-0 z-20 border-b border-slate-200 bg-slate-50 px-4 py-3">{t('asset.department')}</th>
                <th className="sticky top-0 z-20 border-b border-slate-200 bg-slate-50 px-4 py-3">{t('asset.mainboard')}</th>
                <th className="sticky top-0 z-20 border-b border-slate-200 bg-slate-50 px-4 py-3">{t('asset.configuration')}</th>
                <th className="sticky top-0 z-20 border-b border-slate-200 bg-slate-50 px-4 py-3">{t('asset.mac')}</th>
                <th className="sticky top-0 z-20 border-b border-slate-200 bg-slate-50 px-4 py-3">{t('asset.os')}</th>
                <th className="sticky top-0 z-20 border-b border-slate-200 bg-slate-50 px-4 py-3">{t('asset.office')}</th>
                <th className="sticky top-0 z-20 border-b border-slate-200 bg-slate-50 px-4 py-3">{t('asset.purchaseDate')}</th>
                <th className="sticky top-0 z-20 border-b border-slate-200 bg-slate-50 px-4 py-3">{t('asset.warrantyUntil')}</th>
                <th className="sticky top-0 z-20 border-b border-slate-200 bg-slate-50 px-4 py-3">{t('asset.handover')}</th>
                <th className="sticky top-0 z-20 border-b border-slate-200 bg-slate-50 px-4 py-3">{t('asset.return')}</th>
                <th className="sticky top-0 z-20 border-b border-slate-200 bg-slate-50 px-4 py-3">{t('asset.notes')}</th>
                <th className="sticky right-0 top-0 z-30 border-b border-l border-slate-200 bg-slate-50 px-4 py-3 text-right">{t('asset.actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filtered.length > 0 ? (
                sortedPcs.map(pc => (
                  <tr key={pc.id} className="group hover:bg-slate-50">
                    {/* Columns */}
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-900 whitespace-nowrap">
                      {pc.pcNumber}
                      {pc.ticketLock && (
                        <>
                          <LockKeyhole className="ml-1 inline h-3.5 w-3.5 text-amber-600" aria-label={t('ticket.deviceLockedNotice').replace('{code}', pc.ticketLock.ticketCode).replace('{task}', pc.ticketLock.taskTitle)} />
                        </>
                      )}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {getStatusBadge(pc.status)}
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-800 whitespace-nowrap">
                      {pc.sharedName || pc.employeeName || <span className="text-slate-400 italic font-normal">--</span>}
                    </td>
                    {branchSelectorEnabled && <td className="px-4 py-3 text-slate-600 whitespace-nowrap">{names.site(pc.siteId)}</td>}
                    <td className="px-4 py-3 text-slate-600 whitespace-nowrap">
                      {departmentFor(pc) || <span className="text-slate-400">{t('asset.itStock')}</span>}
                    </td>
                    <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                      {pc.mainboard}
                    </td>
                    <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                      <div className="text-xs">{pc.cpu} / {pc.ram} / {pc.storage}</div>
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                      {pc.macAddress}
                    </td>
                    <td className="px-4 py-3 text-slate-600 whitespace-nowrap">
                      {pc.currentOs}
                    </td>
                    <td className="px-4 py-3 text-slate-600 whitespace-nowrap">
                      {pc.officeVer}
                    </td>
                    <td className="px-4 py-3 text-slate-600 whitespace-nowrap text-xs">
                      {formatDate(pc.purchaseDate)}
                    </td>
                    <td className="px-4 py-3 text-slate-600 whitespace-nowrap text-xs">
                      {pc.warrantyUntil ? (
                        new Date(pc.warrantyUntil) < new Date() ? (
                          <span className="text-red-500 font-medium italic">{t('asset.warrantyExpired')}</span>
                        ) : (
                          formatDate(pc.warrantyUntil)
                        )
                      ) : (
                        '--'
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-600 whitespace-nowrap text-xs">
                      {formatDate(pc.hoDate)}
                    </td>
                    <td className="px-4 py-3 text-slate-600 whitespace-nowrap text-xs">
                      {formatDate(pc.returnDate)}
                    </td>
                    <td className="px-4 py-3 text-slate-500 text-xs max-w-xs truncate">
                      {pc.notes || '--'}
                    </td>

                    {/* Action buttons (Right side) */}
                    <td className="px-4 py-3 whitespace-nowrap bg-white group-hover:bg-slate-50 sticky right-0 z-10 border-l border-slate-100 text-right">
                      <div className="flex items-center justify-end gap-1">
                        {canEdit && (pc.status === 'IN_STOCK' ? (
                          <button
                            onClick={() => onHandover(pc)}
                            disabled={!!pc.ticketLock}
                            title={pc.ticketLock
                              ? t('ticket.deviceLockedNotice').replace('{code}', pc.ticketLock.ticketCode).replace('{task}', pc.ticketLock.taskTitle)
                              : t('asset.handover')}
                            className="p-1 text-slate-400 hover:text-emerald-600 disabled:cursor-not-allowed disabled:text-amber-600 rounded transition-colors"
                          >
                            {pc.ticketLock ? <LockKeyhole className="w-3.5 h-3.5" /> : <UserCheck className="w-3.5 h-3.5" />}
                          </button>
                        ) : null)}
                        <button
                          onClick={() => onPrintHandoverDoc(pc)}
                          title={t('asset.printHandover')}
                          className="p-1 text-slate-400 hover:text-indigo-600 rounded transition-colors"
                        >
                          <FileText className="w-3.5 h-3.5" />
                        </button>
                        <RowActions onView={() => openDetail(pc)} />
                      </div>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={16} className="py-10 text-center text-slate-400">
                    {t('asset.noPcMatch')}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Footer info */}
        <div className="px-6 py-3 border-t border-slate-100 bg-slate-50 flex items-center justify-between text-xs text-slate-500">
          <div>{t('asset.showing')} <strong>{filtered.length}</strong> {t('asset.of')} <strong>{pcs.length}</strong> {t('asset.pc')}</div>
          <div className="text-slate-400 font-mono">public.desktop_pcs</div>
        </div>
      </div>

      <DetailModal isOpen={!!viewTarget} onClose={closeDetail} title={viewTarget?.pcNumber || ''} subtitle={viewTarget?.type} icon={<HardDrive className="w-5 h-5 text-indigo-600" />} fields={[
        ...(companySelectorEnabled ? [{ label: t('asset.company'), value: names.company(viewTarget?.companyId) }] : []),
        ...(branchSelectorEnabled ? [{ label: t('asset.branch'), value: names.site(viewTarget?.siteId) }] : []),
        { label: t('asset.status'), value: viewTarget?.status ? t(`status.${viewTarget.status}`, viewTarget.status) : '--' },
        { label: t('asset.employee'), value: viewTarget?.sharedName || viewTarget?.employeeName || '--' },
        { label: t('asset.department'), value: viewTarget ? departmentFor(viewTarget) || '--' : '--' },
        { label: t('asset.mainboard'), value: viewTarget?.mainboard || '--' },
        { label: 'CPU', value: viewTarget?.cpu || '--' },
        { label: 'RAM', value: viewTarget?.ram || '--' },
        { label: t('asset.storageLabel'), value: viewTarget?.storage || '--' },
        { label: t('asset.mac'), value: viewTarget?.macAddress || '--' },
        { label: t('asset.purchaseDate'), value: formatDate(viewTarget?.purchaseDate) },
        { label: t('asset.warranty'), value: formatDate(viewTarget?.warrantyUntil) },
        { label: t('asset.notes'), value: viewTarget?.notes || '--', span: true }
      ]} lifecycleAsset={viewTarget ? { type: 'pc', id: viewTarget.id } : undefined} ticketLock={viewTarget?.ticketLock} onEdit={viewTarget ? () => onEditPc(viewTarget) : undefined} canEdit={canEdit} />
    </div>
  );
};
