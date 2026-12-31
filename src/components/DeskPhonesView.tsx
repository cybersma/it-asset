import React, { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowDownUp, ArrowUp, Download, Filter, LockKeyhole, Phone, Plus, Search } from 'lucide-react';
import * as XLSX from 'xlsx';
import { Company, Department, DeskPhone, Site, UserEmployee } from '../types';
import { DetailModal } from './DetailModal';
import { RowActions } from './RowActions';
import { formatDateForLocale } from '../lib/date-utils';
import { matchesSearch } from '../lib/search-utils';
import { organizationNames } from '../lib/organization';
import { getAssignedEmployeeDepartment } from '../lib/asset-department';
import { useSystemSettings } from '../providers/SystemSettingsProvider';
import { useLanguage } from '../providers/LanguageProvider';

interface DeskPhonesViewProps {
  items: DeskPhone[];
  companies: Company[];
  sites: Site[];
  departments: Department[];
  users: UserEmployee[];
  initialSearch?: string;
  detailId?: string | null;
  onOpenDetail: (id: string) => void;
  onCloseDetail: () => void;
  onAdd: (companyId: string) => void;
  onCompanyFilterChange?: (companyId: string) => void;
  onEdit: (item: DeskPhone) => void;
  canEdit?: boolean;
}

export const DeskPhonesView: React.FC<DeskPhonesViewProps> = ({
  items, companies, sites, departments, users, initialSearch = '', detailId,
  onOpenDetail, onCloseDetail, onAdd, onCompanyFilterChange, onEdit, canEdit = true
}) => {
  const { t, language } = useLanguage();
  const { companySelectorEnabled, branchSelectorEnabled, defaultFilterCompanyId } = useSystemSettings();
  const names = organizationNames(companies, sites);
  const [search, setSearch] = useState(initialSearch);
  const [selectedStatus, setSelectedStatus] = useState('ALL');
  const [selectedCompany, setSelectedCompany] = useState(defaultFilterCompanyId || 'ALL');
  const [selectedDept, setSelectedDept] = useState('ALL');
  const [sortColumn, setSortColumn] = useState<'deviceCode' | 'phoneNumber'>('deviceCode');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('desc');
  const [viewTarget, setViewTarget] = useState<DeskPhone | null>(null);

  useEffect(() => setSearch(initialSearch), [initialSearch]);
  useEffect(() => {
    if (!detailId) {
      setViewTarget(null);
      return;
    }
    const item = items.find(phone => phone.id === detailId);
    if (item) setViewTarget(item);
    else onCloseDetail();
  }, [detailId, items, onCloseDetail]);

  const departmentFor = (item: DeskPhone) => {
    return getAssignedEmployeeDepartment(item, users);
  };

  const filtered = useMemo(() => items.filter(item => {
    const matchesText = matchesSearch([
      item.deviceCode, item.model, item.phoneNumber, item.macAddress,
      item.sharedName, item.employeeName, departmentFor(item)
    ].join(' '), search);
    return matchesText
      && (selectedStatus === 'ALL' || item.status === selectedStatus)
      && (selectedDept === 'ALL' || departmentFor(item) === selectedDept)
      && (!companySelectorEnabled || selectedCompany === 'ALL' || item.companyId === selectedCompany);
  }), [items, users, search, selectedStatus, selectedDept, selectedCompany, companySelectorEnabled]);
  const sortedItems = useMemo(() => {
    const collator = new Intl.Collator(language === 'vi' ? 'vi-VN' : 'en-US', {
      numeric: true,
      sensitivity: 'base'
    });
    return [...filtered].sort((a, b) => {
      const aValue = String(a[sortColumn] || '').trim();
      const bValue = String(b[sortColumn] || '').trim();
      if (!aValue || !bValue) {
        if (!aValue && !bValue) return collator.compare(a.deviceCode, b.deviceCode);
        return aValue ? -1 : 1;
      }
      const comparison = collator.compare(aValue, bValue)
        || collator.compare(a.deviceCode, b.deviceCode);
      return sortDirection === 'asc' ? comparison : -comparison;
    });
  }, [filtered, language, sortColumn, sortDirection]);
  const formatDate = (value?: string | null) => formatDateForLocale(value, language === 'vi' ? 'vi-VN' : 'en-US');
  const availableDepartments = departments.filter(department =>
    !companySelectorEnabled || selectedCompany === 'ALL' || department.companyId === selectedCompany
  );
  useEffect(() => {
    if (selectedDept !== 'ALL' && !availableDepartments.some(department => department.name === selectedDept)) {
      setSelectedDept('ALL');
    }
  }, [selectedCompany, selectedDept, availableDepartments.map(department => department.name).join('|')]);
  const companyItems = items.filter(item =>
    !companySelectorEnabled || selectedCompany === 'ALL' || item.companyId === selectedCompany
  );
  const assignedCount = companyItems.filter(item => item.status === 'IN_USE').length;
  const stockCount = companyItems.filter(item => item.status === 'IN_STOCK').length;

  const statusBadge = (status: DeskPhone['status']) => (
    <span className={`inline-flex rounded-full px-2 py-1 text-[10px] font-semibold ${
      status === 'BROKEN' ? 'bg-rose-100 text-rose-700'
        : status === 'MAINTENANCE' ? 'bg-amber-100 text-amber-700'
        : status === 'IN_USE' ? 'bg-emerald-100 text-emerald-700' : 'bg-blue-100 text-blue-700'
    }`}>
      {t(`status.${status}`)}
    </span>
  );
  const openDetail = (item: DeskPhone) => {
    setViewTarget(item);
    onOpenDetail(item.id);
  };
  const closeDetail = () => {
    setViewTarget(null);
    onCloseDetail();
  };
  const toggleSort = (column: 'deviceCode' | 'phoneNumber') => {
    if (sortColumn === column) {
      setSortDirection(direction => direction === 'asc' ? 'desc' : 'asc');
      return;
    }
    setSortColumn(column);
    setSortDirection('asc');
  };
  const sortHeader = (column: 'deviceCode' | 'phoneNumber', label: string) => {
    const isActive = sortColumn === column;
    const directionLabel = sortDirection === 'asc' ? t('deskPhone.sortAscending') : t('deskPhone.sortDescending');
    const Icon = isActive ? sortDirection === 'asc' ? ArrowUp : ArrowDown : ArrowDownUp;
    return (
      <button
        type="button"
        onClick={() => toggleSort(column)}
        aria-label={`${label}: ${isActive ? directionLabel : t('deskPhone.sortBy')}`}
        title={`${label}: ${isActive ? directionLabel : t('deskPhone.sortBy')}`}
        className={`inline-flex items-center gap-1 text-left hover:text-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${isActive ? 'text-blue-700' : 'text-slate-500'}`}
      >
        {label}
        <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      </button>
    );
  };
  const exportExcel = () => {
    const headers = ['ID', 'Ext Number', 'Status', 'employee_name', 'department', 'Purchase Date', 'warranty_until', 'Model', 'MAC Address', 'Company'];
    const rows = sortedItems.map(item => [
      item.deviceCode,
      item.phoneNumber || '',
      item.status ? t(`export.status.${item.status}`, t(`status.${item.status}`)) : '',
      item.sharedName || item.employeeName || '',
      departmentFor(item),
      item.purchaseDate ? new Date(`${item.purchaseDate.slice(0, 10)}T00:00:00`) : '',
      item.warrantyUntil ? new Date(`${item.warrantyUntil.slice(0, 10)}T00:00:00`) : '',
      item.model || '',
      item.macAddress || '',
      companies.find(company => company.id === item.companyId)?.code
        || companies.find(company => company.id === item.companyId)?.shortName
        || companies.find(company => company.id === item.companyId)?.name
        || ''
    ]);
    const worksheet = XLSX.utils.aoa_to_sheet([headers, ...rows]);
    worksheet['!cols'] = [18, 16, 16, 24, 20, 16, 18, 24, 22, 16].map(wch => ({ wch }));
    worksheet['!autofilter'] = { ref: `A1:J${rows.length + 1}` };
    for (let row = 2; row <= rows.length + 1; row += 1) {
      for (const column of ['F', 'G']) {
        const cell = worksheet[`${column}${row}`];
        if (cell) cell.z = 'mmm-yy';
      }
    }
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Desk Phones');
    XLSX.writeFile(workbook, `Desk_Phones_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };
  return (
    <div className="table-page">
      <div className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:p-5">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-purple-50 text-purple-600"><Phone className="h-5 w-5" /></div>
          <div>
            <h2 className="text-base font-bold text-slate-800">{t('deskPhone.title')}</h2>
            <p className="text-xs text-slate-500">{t('deskPhone.description')}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded border border-blue-100 bg-blue-50 px-2.5 py-1 text-[10px] font-bold uppercase text-blue-700">{t('asset.ready')}: {stockCount}</span>
          <span className="rounded border border-slate-100 bg-slate-50 px-2.5 py-1 text-[10px] font-bold uppercase text-slate-700">{t('asset.assigned')}: {assignedCount}</span>
          <button type="button" onClick={exportExcel} className="flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50">
            <Download className="h-4 w-4" />{t('deskPhone.export')}
          </button>
          {canEdit && <>
            <button type="button" onClick={() => onAdd(selectedCompany)} className="flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white shadow-sm hover:bg-blue-700">
              <Plus className="h-4 w-4" />{t('deskPhone.add')}
            </button>
          </>}
        </div>
      </div>

      <div className={`grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm sm:grid-cols-2 ${companySelectorEnabled ? 'lg:grid-cols-4' : 'lg:grid-cols-3'}`}>
        <div className="relative">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input value={search} onChange={event => setSearch(event.target.value)} placeholder={t('deskPhone.search')} className="w-full rounded-lg bg-slate-100 py-1.5 pl-9 pr-3 text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500" />
        </div>
        <div className="flex items-center gap-2">
          <Filter className="h-4 w-4 shrink-0 text-slate-400" />
          <select value={selectedStatus} onChange={event => setSelectedStatus(event.target.value)} className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs text-slate-700">
            <option value="ALL">{t('asset.allStatuses')}</option>
            <option value="IN_USE">{t('status.IN_USE')}</option>
            <option value="IN_STOCK">{t('status.IN_STOCK')}</option>
            <option value="MAINTENANCE">{t('status.MAINTENANCE')}</option>
            <option value="BROKEN">{t('status.BROKEN')}</option>
          </select>
        </div>
        <select value={selectedDept} onChange={event => setSelectedDept(event.target.value)} className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs text-slate-700">
          <option value="ALL">{t('asset.allDepartments')}</option>
          {availableDepartments.map(department => <option key={department.id} value={department.name}>{department.name}</option>)}
        </select>
        {companySelectorEnabled && <select value={selectedCompany} onChange={event => {
          setSelectedCompany(event.target.value);
          onCompanyFilterChange?.(event.target.value);
        }} className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs text-slate-700">
          <option value="ALL">{t('asset.allCompanies')}</option>
          {companies.map(company => <option key={company.id} value={company.id}>{company.name}</option>)}
        </select>}
      </div>

      <div className="table-page-panel overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="max-h-[600px] overflow-auto scrollbar-thin">
          <table className="w-full min-w-[1100px] border-separate border-spacing-0 text-left">
            <thead>
              <tr className="text-[11px] font-bold uppercase text-slate-500">
                <th className="sticky top-0 z-20 border-b border-slate-200 bg-slate-50 px-4 py-3">{sortHeader('deviceCode', t('deskPhone.deviceCode'))}</th>
                <th className="sticky top-0 z-20 border-b border-slate-200 bg-slate-50 px-4 py-3">{t('asset.model')}</th>
                <th className="sticky top-0 z-20 border-b border-slate-200 bg-slate-50 px-4 py-3">{t('deskPhone.macAddress')}</th>
                <th className="sticky top-0 z-20 border-b border-slate-200 bg-slate-50 px-4 py-3">{sortHeader('phoneNumber', t('deskPhone.phoneNumber'))}</th>
                <th className="sticky top-0 z-20 border-b border-slate-200 bg-slate-50 px-4 py-3">{t('form.assignedUser')}</th>
                <th className="sticky top-0 z-20 border-b border-slate-200 bg-slate-50 px-4 py-3">{t('asset.department')}</th>
                <th className="sticky top-0 z-20 border-b border-slate-200 bg-slate-50 px-4 py-3">{t('asset.status')}</th>
                <th className="sticky top-0 z-20 border-b border-slate-200 bg-slate-50 px-4 py-3">{t('asset.purchaseDate')}</th>
                <th className="sticky top-0 z-20 border-b border-slate-200 bg-slate-50 px-4 py-3">{t('asset.warrantyUntil')}</th>
                <th className="sticky right-0 top-0 z-30 border-b border-l border-slate-200 bg-slate-50 px-4 py-3 text-right">{t('asset.actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {sortedItems.map(item => (
                <tr key={item.id} className="group hover:bg-slate-50">
                  <td className="whitespace-nowrap px-4 py-3 font-mono text-xs font-semibold text-slate-900">
                    {item.deviceCode}
                    {item.ticketLock && (
                      <>
                        <LockKeyhole className="ml-1 inline h-3.5 w-3.5 text-amber-600" aria-label={t('ticket.deviceLockedNotice').replace('{code}', item.ticketLock.ticketCode).replace('{task}', item.ticketLock.taskTitle)} />
                      </>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-xs font-medium text-slate-800">{item.model || '--'}</td>
                  <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-slate-600">{item.macAddress || '--'}</td>
                  <td className="whitespace-nowrap px-4 py-3 font-mono text-xs font-semibold text-slate-800">{item.phoneNumber || '--'}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-xs font-medium text-slate-700">
                    {item.sharedName || item.employeeName || t('asset.itStock')}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-600">{departmentFor(item) || t('asset.itStock')}</td>
                  <td className="whitespace-nowrap px-4 py-3">{statusBadge(item.status)}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-600">{formatDate(item.purchaseDate)}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-600">
                    {item.warrantyUntil && new Date(item.warrantyUntil) < new Date()
                      ? <span className="font-medium italic text-red-500">{t('asset.warrantyExpired')}</span>
                      : formatDate(item.warrantyUntil)}
                  </td>
                  <td className="sticky right-0 whitespace-nowrap border-l border-slate-100 bg-white px-4 py-3 text-right group-hover:bg-slate-50">
                    <RowActions onView={() => openDetail(item)} />
                  </td>
                </tr>
              ))}
              {sortedItems.length === 0 && <tr><td colSpan={10} className="py-10 text-center text-xs text-slate-400">{t('deskPhone.noResults')}</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="flex items-center justify-between border-t border-slate-100 bg-slate-50 px-6 py-3 text-xs text-slate-500">
          <span>{t('asset.showing')} <strong>{sortedItems.length}</strong> {t('asset.of')} <strong>{items.length}</strong> {t('deskPhone.countLabel')}</span>
          <span className="font-mono text-slate-400">public.desk_phones</span>
        </div>
      </div>

      <DetailModal
        isOpen={Boolean(viewTarget)}
        onClose={closeDetail}
        title={viewTarget?.model || t('deskPhone.title')}
        subtitle={viewTarget?.deviceCode}
        icon={<Phone className="h-5 w-5 text-purple-600" />}
        fields={[
          ...(companySelectorEnabled ? [{ label: t('organization.company'), value: names.company(viewTarget?.companyId) }] : []),
          ...(branchSelectorEnabled ? [{ label: t('asset.branch'), value: names.site(viewTarget?.siteId) }] : []),
          { label: t('deskPhone.deviceCode'), value: viewTarget?.deviceCode || '--' },
          { label: t('asset.model'), value: viewTarget?.model || '--' },
          { label: t('deskPhone.phoneNumber'), value: viewTarget?.phoneNumber || '--' },
          { label: t('deskPhone.macAddress'), value: viewTarget?.macAddress || '--' },
          { label: t('asset.status'), value: viewTarget?.status ? t(`status.${viewTarget.status}`) : '--' },
          { label: t('form.assignedUser'), value: viewTarget?.sharedName || viewTarget?.employeeName || t('asset.itStock') },
          { label: t('asset.department'), value: viewTarget ? departmentFor(viewTarget) || '--' : '--' },
          { label: t('asset.purchaseDate'), value: formatDate(viewTarget?.purchaseDate) },
          { label: t('asset.warranty'), value: formatDate(viewTarget?.warrantyUntil) },
          { label: t('asset.notes'), value: viewTarget?.notes || '--', span: true }
        ]}
        lifecycleAsset={viewTarget ? { type: 'desk_phone', id: viewTarget.id } : undefined}
        ticketLock={viewTarget?.ticketLock}
        onEdit={viewTarget ? () => onEdit(viewTarget) : undefined}
        canEdit={canEdit}
      />
    </div>
  );
};
