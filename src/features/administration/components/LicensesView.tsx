import React, { useEffect, useMemo, useState } from 'react';
import { Copy, KeyRound, Plus, Search, Users, KeySquare } from 'lucide-react';
import { Company, LicenseAssignmentHistory, LicenseAssignmentReportRow, SoftwareLicense, UserEmployee } from '../../../types';
import { RowActions } from '../../../components/RowActions';
import { DetailModal } from '../../../components/DetailModal';
import { useLanguage } from '../../../providers/LanguageProvider';
import { formatDateForLocale } from '../../../lib/date-utils';
import { useSystemSettings } from '../../../providers/SystemSettingsProvider';
import { api } from '../../../lib/api';
import { matchesSearch } from '../../../lib/search-utils';
import { SERVICE_BILLING_LABELS, SERVICE_LICENSE_LABELS, SERVICE_TYPE_LABELS, SERVICE_TYPE_OPTIONS } from '../../../constants';
import { SnapshotCalendar } from '../../../components/SnapshotCalendar';

interface Props {
  items: SoftwareLicense[];
  companies: Company[];
  users: UserEmployee[];
  initialSearch?: string;
  detailId?: string | null;
  onOpenDetail?: (id: string) => void;
  onCloseDetail?: () => void;
  onAdd: () => void;
  onEdit: (item: SoftwareLicense) => void;
  onCopy: (value: string) => void;
  canEdit?: boolean;
}

export const LicensesView: React.FC<Props> = ({
  items, companies, users = [], initialSearch = '', detailId, onOpenDetail, onCloseDetail,
  onAdd, onEdit, onCopy, canEdit = true
}) => {
  const { t, language } = useLanguage();
  const locale = language === 'vi' ? 'vi-VN' : 'en-US';
  const formatDate = (value?: string | Date | null) => formatDateForLocale(value, locale);
  const { companySelectorEnabled, defaultFilterCompanyId, defaultCurrency } = useSystemSettings();
  const [search, setSearch] = useState(initialSearch);
  const [serviceType, setServiceType] = useState('ALL');
  const [company, setCompany] = useState(() => defaultFilterCompanyId || 'ALL');
  const [viewTarget, setViewTarget] = useState<SoftwareLicense | null>(null);
  const [assignmentHistory, setAssignmentHistory] = useState<LicenseAssignmentHistory[]>([]);
  const [allocationDate, setAllocationDate] = useState('');
  const [allocationRows, setAllocationRows] = useState<LicenseAssignmentReportRow[] | null>(null);
  const [allocationLoading, setAllocationLoading] = useState(false);
  const [allocationError, setAllocationError] = useState<string | null>(null);
  const [allocationDepartment, setAllocationDepartment] = useState('ALL');
  const [allocationLicenseId, setAllocationLicenseId] = useState('ALL');
  const openDetail = (item: SoftwareLicense) => {
    setViewTarget(item);
    onOpenDetail?.(item.id);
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
    const item = items.find(license => license.id === detailId);
    if (item) setViewTarget(item);
    else onCloseDetail?.();
  }, [detailId, items]);

  useEffect(() => {
    if (!viewTarget) {
      setAssignmentHistory([]);
      return;
    }
    api.getLicenseAssignmentHistory(viewTarget.id).then(setAssignmentHistory).catch(() => setAssignmentHistory([]));
  }, [viewTarget]);
  useEffect(() => {
    if (!allocationDate) {
      setAllocationRows(null);
      setAllocationError(null);
      return;
    }
    setAllocationLoading(true);
    setAllocationError(null);
    api.getLicenseAssignmentsAtDate(allocationDate)
      .then(setAllocationRows)
      .catch(error => {
        setAllocationRows([]);
        setAllocationError(error.message || '');
      })
      .finally(() => setAllocationLoading(false));
  }, [allocationDate]);
  useEffect(() => {
    setAllocationDepartment('ALL');
    setAllocationLicenseId('ALL');
  }, [company]);
  const getServiceStatus = (item: SoftwareLicense) => {
    const expiration = String(item.expirationDate || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(expiration)) return 'ACTIVE';
    const today = new Date();
    const todayUtc = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
    const expirationUtc = Date.parse(`${expiration}T00:00:00Z`);
    const daysRemaining = Math.floor((expirationUtc - todayUtc) / 86400000);
    if (daysRemaining < 0) return 'EXPIRED';
    if (daysRemaining <= 30) return 'EXPIRING_SOON';
    return 'ACTIVE';
  };
  const isExpiringSoon = (item: SoftwareLicense) => getServiceStatus(item) === 'EXPIRING_SOON';
  const getActiveSeats = (item: SoftwareLicense) => getServiceStatus(item) === 'EXPIRED' ? 0 : Number(item.seatsUsed || 0);

  const filtered = useMemo(
    () =>
      items.filter(
        i =>
          matchesSearch(Object.values(i).join(' '), search) &&
              (serviceType === 'ALL' || (i.serviceType || 'DIGITAL_SOFTWARE') === serviceType) &&
              (!companySelectorEnabled || company === 'ALL' || i.companyId === company)
      ),
            [items, search, serviceType, company, companySelectorEnabled]
  );

  const serviceTypes = SERVICE_TYPE_OPTIONS;
  const serviceTypeLabel = (type?: string) =>
    t(`license.serviceType.${type || 'DIGITAL_SOFTWARE'}`, SERVICE_TYPE_LABELS[type || 'DIGITAL_SOFTWARE'] || type || '');
  const getServiceCost = (item: SoftwareLicense) => {
    const unitPrice = Number(item.unitPrice || 0);
    const quantity = Number(item.quantity || item.seatsTotal || 1);
    return item.pricingModel && item.pricingModel !== 'TOTAL_PACKAGE' && unitPrice
      ? unitPrice * quantity
      : Number(item.price || 0);
  };
  const tracksLicenseSeats = (item: SoftwareLicense) =>
    String(item.seatsTotal ?? '').trim() !== '' || Boolean(item.assignedTo);
  const getCostCycle = (item: SoftwareLicense) => item.licenseType === 'PERPETUAL' ? 'ONE_TIME' : (item.billingCycle || 'ONE_TIME');
  const getMonthlyCost = (item: SoftwareLicense) => getCostCycle(item) === 'MONTHLY' ? getServiceCost(item) : getCostCycle(item) === 'ANNUAL' ? getServiceCost(item) / 12 : 0;
  const getAnnualCost = (item: SoftwareLicense) => getCostCycle(item) === 'MONTHLY' ? getServiceCost(item) * 12 : getCostCycle(item) === 'ANNUAL' ? getServiceCost(item) : 0;
  const getOneTimeCost = (item: SoftwareLicense) => getCostCycle(item) === 'ONE_TIME' ? getServiceCost(item) : 0;
  const formatCost = (value: number) => `${value.toLocaleString(locale)} ${defaultCurrency}`;
  const companyItems = items.filter(item =>
    !companySelectorEnabled || company === 'ALL' || item.companyId === company
  );
  const monthlyCost = companyItems.reduce((sum, item) => sum + getMonthlyCost(item), 0);
  const annualCost = companyItems.reduce((sum, item) => sum + getAnnualCost(item), 0);
  const oneTimeCost = companyItems.reduce((sum, item) => sum + getOneTimeCost(item), 0);
  const getDepartmentCosts = (item: SoftwareLicense) => {
    const ids = (item.assignedTo || '').split(',').map(id => id.trim()).filter(Boolean);
    const assignedUsers = ids.map(id => users.find(user => user.employeeId === id)).filter(Boolean) as UserEmployee[];
    if (!assignedUsers.length) return '';
    const perUserCost = item.pricingModel === 'PER_USER' || item.pricingModel === 'PER_UNIT'
      ? Number(item.unitPrice || 0)
      : Number(item.seatsTotal || 0) > 0 ? Number(item.price || 0) / Number(item.seatsTotal) : 0;
    const grouped = assignedUsers.reduce<Record<string, number>>((result, user) => {
      const department = user.department || t('license.form.lastDepartment');
      result[department] = (result[department] || 0) + perUserCost;
      return result;
    }, {});
    return Object.entries(grouped).map(([department, value]) => `${department}: ${formatCost(value)}`).join(' · ');
  };

  const getAssignedNames = (assignedTo: string) => {
    if (!assignedTo) return t('license.unassigned');
    const ids = assignedTo.split(',').map(id => id.trim()).filter(Boolean);
    const names = ids.map(id => {
      const user = users.find(u => u.employeeId === id);
      return user ? user.fullName : id;
    });
    return names.join(', ');
  };
  const getHistoryName = (employeeId: string) => users.find(user => user.employeeId === employeeId)?.fullName || employeeId;
  const companyAllocationRows = allocationRows?.filter(row =>
    !companySelectorEnabled || company === 'ALL' || row.companyId === company
  ) || [];
  const allocationDepartments = Array.from(new Set(companyAllocationRows.map(row => row.departmentName).filter(Boolean) as string[])).sort();
  const allocationLicenses = Array.from(new Map(companyAllocationRows.map(row => [row.licenseId, row.softwareName])).entries()).sort((left, right) => String(left[1]).localeCompare(String(right[1])));
  const visibleAllocationRows = allocationRows?.filter(row => {
    const matchesLicense = !search || row.softwareName.toLowerCase().includes(search.toLowerCase());
    const matchesLicenseId = allocationLicenseId === 'ALL' || row.licenseId === allocationLicenseId;
    const license = items.find(item => item.id === row.licenseId);
    const matchesServiceType = serviceType === 'ALL' || (license?.serviceType || 'DIGITAL_SOFTWARE') === serviceType;
    const matchesDepartment = allocationDepartment === 'ALL' || row.departmentName === allocationDepartment;
    const matchesCompany = !companySelectorEnabled || company === 'ALL' || row.companyId === company;
    return matchesLicense && matchesLicenseId && matchesServiceType && matchesDepartment && matchesCompany;
  }) || [];

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">{t('license.title')}</h1>
          <p className="text-xs text-slate-500 mt-1">{t('license.description')}</p>
        </div>
        {canEdit && (
          <button onClick={onAdd} className="inline-flex w-[124px] items-center justify-center gap-2 px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold">
            <Plus className="w-4 h-4" /> {t('license.add')}
          </button>
        )}
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        {[
          [t('license.total'), companyItems.length],
          [t('license.totalSeats'), companyItems.reduce((s, i) => s + Number(i.seatsTotal || 0), 0)],
          [t('license.usedSeats'), companyItems.reduce((s, i) => s + Number(i.seatsUsed || 0), 0)],
          [t('license.expiring'), companyItems.filter(isExpiringSoon).length]
        ].map(([label, value]) => (
          <div key={String(label)} className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-[11px] uppercase font-bold text-slate-400">{label}</div>
            <div className="text-xl font-bold text-slate-900 mt-1">{typeof value === 'number' ? value.toLocaleString(locale) : value}</div>
          </div>
        ))}
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] uppercase font-bold text-slate-400">{t('license.costs')}</div>
          <div className="grid grid-cols-1 gap-1 mt-1 text-xs">
            <div className="flex justify-between gap-2"><span className="text-slate-500">{t('license.month')}</span><b className="text-slate-900 text-right">{formatCost(monthlyCost)}</b></div>
            <div className="flex justify-between gap-2"><span className="text-slate-500">{t('license.year')}</span><b className="text-slate-900 text-right">{formatCost(annualCost)}</b></div>
            <div className="flex justify-between gap-2"><span className="text-slate-500">{t('license.oneTime')}</span><b className="text-slate-900 text-right">{formatCost(oneTimeCost)}</b></div>
          </div>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex flex-wrap gap-2 items-center">
          <div className="relative flex-1 min-w-56">
            <Search className="absolute left-3 top-2.5 w-4 h-4 text-slate-400" />
            <input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder={t('license.search')}
              className="w-full pl-9 pr-3 py-2 border border-slate-200 rounded-lg text-xs"
            />
          </div>
          <SnapshotCalendar value={allocationDate} onChange={date => { setAllocationDate(date); setAllocationDepartment('ALL'); setAllocationLicenseId('ALL'); }} />
          <select value={serviceType} onChange={e => setServiceType(e.target.value)} className="px-3 py-2 border border-slate-200 rounded-lg text-xs">
            <option value="ALL">{t('license.allServiceTypes')}</option>
            {serviceTypes.map(type => <option key={type} value={type}>{serviceTypeLabel(type)}</option>)}
          </select>
          {allocationDate && <select value={allocationDepartment} onChange={event => setAllocationDepartment(event.target.value)} disabled={!allocationRows} className="px-3 py-2 border border-slate-200 rounded-lg text-xs disabled:bg-slate-50 disabled:text-slate-400">
            <option value="ALL">{t('license.allDepartments')}</option>
            {allocationDepartments.map(department => <option key={department} value={department}>{department}</option>)}
          </select>}
          {allocationDate && <select value={allocationLicenseId} onChange={event => setAllocationLicenseId(event.target.value)} disabled={!allocationRows} className="max-w-56 px-3 py-2 border border-slate-200 rounded-lg text-xs disabled:bg-slate-50 disabled:text-slate-400">
            <option value="ALL">{t('license.allLicenses')}</option>
            {allocationLicenses.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>}
          {companySelectorEnabled && <select value={company} onChange={e => setCompany(e.target.value)} className="px-3 py-2 border border-slate-200 rounded-lg text-xs">
            <option value="ALL">{t('license.allCompanies')}</option>
            {companies.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>}
        </div>

        {/* List */}
        <div className="divide-y divide-slate-100">
          {allocationDate && allocationLoading && <div className="p-10 text-center text-sm text-slate-500">{t('license.loadingAllocation')}</div>}
          {allocationDate && !allocationLoading && allocationError !== null && <div className="p-10 text-center text-sm text-rose-600">{allocationError || t('license.allocationLoadError')}</div>}
          {allocationDate && !allocationLoading && !allocationError && <div className="p-4">
            <div className="mb-3 text-[11px] text-slate-500">{t('license.allocationCount').replace('{count}', visibleAllocationRows.length.toLocaleString(locale)).replace('{date}', formatDate(allocationDate))}</div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] text-left text-xs">
                <thead className="text-[10px] uppercase text-slate-400"><tr><th className="pb-2 pr-3">{t('license.software')}</th><th className="pb-2 pr-3">{t('license.user')}</th><th className="pb-2 pr-3">{t('license.department')}</th><th className="pb-2 pr-3">{t('license.company')}</th><th className="pb-2">{t('license.allocationPeriod')}</th></tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {visibleAllocationRows.map(row => <tr key={row.id}>
                    <td className="py-2 pr-3 font-semibold text-slate-800">{row.softwareName}</td>
                    <td className="py-2 pr-3 text-slate-700">{getHistoryName(row.employeeId)}</td>
                    <td className="py-2 pr-3 text-slate-600">{row.departmentName || t('license.noDepartment')}</td>
                    <td className="py-2 pr-3 text-slate-600">{companies.find(item => item.id === row.companyId)?.name || '--'}</td>
                    <td className="py-2 text-slate-500">{formatDate(row.startedAt)}{row.endedAt ? ` - ${formatDate(row.endedAt)}` : ` - ${t('license.currently')}`}</td>
                  </tr>)}
                </tbody>
              </table>
            </div>
            {!visibleAllocationRows.length && <div className="py-4 text-center text-xs text-slate-400">{t('license.noAllocation')}</div>}
          </div>}
          {!allocationDate && filtered.map(item => {
            const total = Number(item.seatsTotal || 0);
            const used = Number(item.seatsUsed || 0);
            const percent = total ? Math.min(100, used / total * 100) : 0;
            const isDigitalService = (item.serviceType || 'DIGITAL_SOFTWARE') === 'DIGITAL_SOFTWARE';
            const showsSeatUsage = isDigitalService && tracksLicenseSeats(item);
            const displayStatus = getServiceStatus(item);
            return (
              <div key={item.id} className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.25fr)_minmax(180px,2.5fr)_160px_120px_80px] items-center gap-4 p-4">
                <div className="min-w-0">
                  <div className="font-bold text-sm text-slate-800">{item.softwareName}</div>
                  <div className="text-[10px] text-slate-400">{serviceTypeLabel(item.serviceType)} · {item.vendorName}</div>
                  {item.serviceDescription && <div className="text-[11px] text-slate-600 mt-1 line-clamp-2">{item.serviceDescription}</div>}
                  {item.assignedTo && displayStatus !== 'EXPIRED' && <div className="text-[11px] text-slate-600 mt-1 truncate flex items-center gap-1" title={getAssignedNames(item.assignedTo)}><Users className="w-3 h-3" />{getAssignedNames(item.assignedTo)}</div>}
                </div>
                {showsSeatUsage ? <div className="min-w-0">
                  <div className="flex justify-between text-[11px] mb-1">
                    <span>{t('license.seatsUsed')}</span><b>{displayStatus === 'EXPIRED' ? 0 : used}/{total}</b>
                  </div>
                  <div className="h-2 bg-slate-100 rounded-full">
                    <div className="h-2 bg-indigo-500 rounded-full" style={{ width: `${percent}%` }} />
                  </div>
                </div> : <div className="hidden lg:block" />}
                <div className="text-xs text-slate-600">
                  <b>{formatCost(getServiceCost(item))}</b> <span className="text-[10px]">({t(`license.option.${getCostCycle(item)}`)})</span><br />
                  {t('license.form.purchaseDate')}: <b>{formatDate(item.purchaseDate)}</b><br />
                  {t('license.expires')}: <b>{formatDate(item.expirationDate)}</b>
                </div>
                <span className={`w-fit px-2 py-1 rounded-full text-[10px] font-bold ${displayStatus === 'EXPIRED' ? 'bg-rose-50 text-rose-700' : displayStatus === 'EXPIRING_SOON' ? 'bg-amber-50 text-amber-700' : 'bg-emerald-50 text-emerald-700'}`}>
                  {t(`status.${displayStatus}`, displayStatus)}
                </span>
                <div className="flex gap-1 lg:justify-end">
                  {isDigitalService && item.licenseKey && <button onClick={() => onCopy(item.licenseKey)} className="p-1.5 text-indigo-600" title={t('license.copyKey')}>
                    <KeyRound className="w-4 h-4" />
                  </button>}
                  <RowActions onView={() => openDetail(item)} />
                </div>
              </div>
            );
          })}
          {!allocationDate && filtered.length === 0 && <div className="p-10 text-center text-sm text-slate-400">{t('license.noMatch')}</div>}
        </div>
      </div>

      {/* Detail Modal */}
      <DetailModal
        isOpen={!!viewTarget}
        onClose={closeDetail}
        title={viewTarget?.softwareName || ''}
        subtitle={serviceTypeLabel(viewTarget?.serviceType)}
        icon={<KeySquare className="w-5 h-5 text-indigo-600" />}
        fields={[
          { label: t('license.form.serviceType'), value: serviceTypeLabel(viewTarget?.serviceType) },
          ...(viewTarget?.serviceType === 'DIGITAL_SOFTWARE' || !viewTarget?.serviceType ? [{ label: t('license.type'), value: t(`license.option.${viewTarget?.licenseType}`, SERVICE_LICENSE_LABELS[viewTarget?.licenseType || ''] || viewTarget?.licenseType || '--') }] : []),
          { label: t('license.company'), value: companies.find(item => item.id === viewTarget?.companyId)?.name || '--' },
          { label: t('license.billingCycle'), value: t(`license.option.${viewTarget?.billingCycle}`, SERVICE_BILLING_LABELS[viewTarget?.billingCycle || ''] || viewTarget?.billingCycle || '--') },
          { label: t('license.form.purchaseDate'), value: formatDate(viewTarget?.purchaseDate) },
          { label: t('license.expires'), value: formatDate(viewTarget?.expirationDate) },
          ...(viewTarget && (viewTarget.serviceType === 'DIGITAL_SOFTWARE' || !viewTarget.serviceType) && tracksLicenseSeats(viewTarget) ? [
            { label: t('license.seats'), value: viewTarget ? `${getActiveSeats(viewTarget).toLocaleString(locale)}/${Number(viewTarget.seatsTotal || 0).toLocaleString(locale)}` : '--' }
          ] : []),
          { label: t('license.cost'), value: viewTarget ? `${formatCost(getServiceCost(viewTarget))} (${t(`license.option.${getCostCycle(viewTarget)}`)})` : '--' },
          ...(viewTarget && (viewTarget.serviceType === 'DIGITAL_SOFTWARE' || !viewTarget.serviceType) && tracksLicenseSeats(viewTarget) ? [
            { label: t('license.departmentCost'), value: getDepartmentCosts(viewTarget), span: true }
          ] : []),
          { label: t('license.vendor'), value: viewTarget?.vendorName || '--' },
          ...(viewTarget && (viewTarget.serviceType === 'DIGITAL_SOFTWARE' || !viewTarget.serviceType) && tracksLicenseSeats(viewTarget) ? [
            { label: t('license.assignedTo'), value: viewTarget ? (getServiceStatus(viewTarget) === 'EXPIRED' ? t('license.noUsersOnExpired') : getAssignedNames(viewTarget.assignedTo)) : '--', span: true }
          ] : []),
          ...(viewTarget && (viewTarget.serviceType === 'DIGITAL_SOFTWARE' || !viewTarget.serviceType) && tracksLicenseSeats(viewTarget) ? [{
            label: t('license.assignmentHistory'),
            value: assignmentHistory.length
              ? assignmentHistory.map(event => {
                const period = event.endedAt
                  ? `${formatDate(event.startedAt)} - ${formatDate(event.endedAt)}`
                  : `${t('license.since')} ${formatDate(event.startedAt)}`;
                const department = event.departmentName ? ` · ${event.departmentName}` : '';
                return `${getHistoryName(event.employeeId)} (${period}${department})`;
              }).join(' · ')
              : t('license.noHistory'),
            span: true
          }] : []),
          { label: t('license.notes'), value: viewTarget?.notes || '--', span: true }
        ]}
        onEdit={viewTarget ? () => onEdit(viewTarget) : undefined}
        canEdit={canEdit}
      />
    </div>
  );
};
