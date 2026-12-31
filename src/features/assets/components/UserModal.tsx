import React, { useState, useEffect } from 'react';
import { AlertTriangle, Plus, X } from 'lucide-react';
import { Company, Department, DesktopPC, DeskPhone, Laptop, Monitor, UserEmployee, Site } from '../../../types';
import { useLanguage } from '../../../providers/LanguageProvider';
import { toDateInputValue } from '../../../lib/date-utils';
import { getCompanyDisplayName } from '../../../lib/company-display';
import { getEffectiveCompanyId, useSystemSettings } from '../../../providers/SystemSettingsProvider';
import { SearchableSelect } from './SearchableSelect';

type AssetAssignment = {
  assetType: 'laptop' | 'pc' | 'monitor' | 'desk_phone';
  assetId: string;
};

interface UserModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (data: Partial<UserEmployee>, assignments: AssetAssignment[]) => void;
  initialData?: UserEmployee | null;
  companies: Company[];
  sites: Site[];
  departments: Department[];
  laptops: Laptop[];
  pcs: DesktopPC[];
  monitors: Monitor[];
  deskPhones: DeskPhone[];
  onOffboard?: (user: UserEmployee) => void;
  canReturnAssets?: boolean;
  onReturnAssets?: (user: UserEmployee) => void;
}

export const UserModal: React.FC<UserModalProps> = ({
  isOpen,
  onClose,
  onSave,
  initialData,
  companies,
  sites,
  departments,
  laptops,
  pcs,
  monitors,
  deskPhones,
  onOffboard,
  canReturnAssets = false,
  onReturnAssets
}) => {
  const { t, language } = useLanguage();
  const { companySelectorEnabled, branchSelectorEnabled, defaultCompanyId } = useSystemSettings();
  const defaultDepartment = departments.find(department => !defaultCompanyId || department.companyId === defaultCompanyId)?.name || '';
  const [formData, setFormData] = useState<Partial<UserEmployee>>({
    companyId: defaultCompanyId,
    siteId: '',
    employeeId: '',
    username: '',
    fullName: '',
    email: '',
    phone: '',
    jobTitle: '',
    nationality: undefined,
    department: defaultDepartment,
    startDate: new Date().toISOString().split('T')[0],
    status: 'ACTIVE',
    notes: ''
  });
  const [assetAssignments, setAssetAssignments] = useState<{ laptops: string[]; pcs: string[]; monitors: string[] }>({
    laptops: [''],
    pcs: [''],
    monitors: ['']
  });
  const [selectedDeskPhoneId, setSelectedDeskPhoneId] = useState('');
  const [validationError, setValidationError] = useState('');

  useEffect(() => {
    setValidationError('');
    if (initialData) {
      const assignedDeskPhone = deskPhones.find(phone =>
        phone.assignedUserId === initialData.id && Boolean(phone.phoneNumber?.trim())
      );
      const phoneMatches = deskPhones.filter(phone =>
        phone.phoneNumber?.trim()
        && phone.phoneNumber === initialData.phone
        && phone.companyId === initialData.companyId
      );
      const selectedPhone = assignedDeskPhone || (phoneMatches.length === 1 ? phoneMatches[0] : undefined);
      setFormData({
        ...initialData,
        phone: selectedPhone?.phoneNumber || '',
        companyId: getEffectiveCompanyId(initialData.companyId, defaultCompanyId, companySelectorEnabled),
        startDate: toDateInputValue(initialData.startDate)
      });
      setSelectedDeskPhoneId(selectedPhone?.id || '');
      const matchesEmployee = (asset: { assignedUserId?: string }) => asset.assignedUserId === initialData.id;
      const assignedLaptops = laptops.filter(matchesEmployee).map(laptop => laptop.id);
      const assignedPcs = pcs.filter(matchesEmployee).map(pc => pc.id);
      const assignedMonitors = monitors.filter(matchesEmployee).map(monitor => monitor.id);
      setAssetAssignments({
        laptops: assignedLaptops.length ? assignedLaptops : [''],
        pcs: assignedPcs.length ? assignedPcs : [''],
        monitors: assignedMonitors.length ? assignedMonitors : ['']
      });
    } else {
      setFormData({
        companyId: defaultCompanyId,
        siteId: '',
        employeeId: '',
        username: '',
        fullName: '',
        email: '',
        phone: '',
        jobTitle: '',
        nationality: undefined,
        department: defaultDepartment,
        startDate: new Date().toISOString().split('T')[0],
        status: 'ACTIVE',
        notes: ''
      });
      setSelectedDeskPhoneId('');
      setAssetAssignments({ laptops: [''], pcs: [''], monitors: [''] });
    }
  }, [initialData, isOpen, laptops, pcs, monitors, deskPhones, defaultDepartment]);

  if (!isOpen) return null;

  const effectiveCompanyId = getEffectiveCompanyId(formData.companyId, defaultCompanyId, companySelectorEnabled);
  const companySites = sites.filter(site => !effectiveCompanyId || site.companyId === effectiveCompanyId);
  const companyDepartments = departments.filter(department => !effectiveCompanyId || department.companyId === effectiveCompanyId);
  const selectedDeskPhone = deskPhones.find(phone => phone.id === selectedDeskPhoneId);
  const ticketLockNotice = (ticketCode: string, taskTitle: string) =>
    t('ticket.deviceLockedNotice').replace('{code}', ticketCode).replace('{task}', taskTitle);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.employeeId) {
      setValidationError(t('form.requiredEmployeeId'));
      return;
    }
    if (!formData.companyId) {
      setValidationError(t('form.requiredCompanyEmployee'));
      return;
    }
    const selectedDepartment = companyDepartments.find(department => department.name === formData.department);
    setValidationError('');
    onSave(
      { ...formData, companyId: effectiveCompanyId, departmentId: selectedDepartment?.id },
      [
        ...assetAssignments.laptops
          .filter(Boolean)
          .map(assetId => ({ assetType: 'laptop' as const, assetId })),
        ...assetAssignments.pcs
          .filter(Boolean)
          .map(assetId => ({ assetType: 'pc' as const, assetId })),
        ...assetAssignments.monitors
          .filter(Boolean)
          .map(assetId => ({ assetType: 'monitor' as const, assetId })),
        ...(selectedDeskPhoneId ? [{ assetType: 'desk_phone' as const, assetId: selectedDeskPhoneId }] : [])
      ]
    );
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-2xl max-h-[90vh] flex flex-col">
        <div className="p-4 border-b border-slate-200 flex items-center justify-between bg-slate-50 rounded-t-xl">
          <h3 className="font-bold text-sm text-slate-900">
            {initialData ? `${t('form.editEmployee')} (${initialData.fullName})` : t('form.addEmployee')}
          </h3>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600 p-1">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 overflow-y-auto space-y-4 flex-1 text-xs">
          {validationError && <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /><span>{validationError}</span></div>}
          {companySelectorEnabled && <div>
            <label className="block font-semibold text-slate-700 mb-1">{t('form.company')} *</label>
            <select
              required
              value={effectiveCompanyId}
              onChange={e => {
                const companyId = e.target.value;
                const currentDepartment = departments.find(department =>
                  department.name === formData.department && department.companyId === companyId
                );
                const nextDepartment = currentDepartment || departments.find(department => department.companyId === companyId);
                setSelectedDeskPhoneId('');
                setFormData({
                  ...formData,
                  companyId,
                  phone: '',
                    ...(formData.siteId && sites.some(site => site.id === formData.siteId && site.companyId !== companyId) ? { siteId: '' } : {}),
                  department: nextDepartment?.name || '',
                  departmentId: nextDepartment?.id
                });
              }}
              className="w-full p-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-emerald-500"
            >
              <option value="">{t('form.selectCompany')}</option>
              {companies.map(company => <option key={company.id} value={company.id}>{getCompanyDisplayName(company, language)}</option>)}
            </select>
          </div>}
          {branchSelectorEnabled && <div>
            <label className="block font-semibold text-slate-700 mb-1">{t('organization.site')}</label>
            <select value={formData.siteId || ''} onChange={e => setFormData({ ...formData, siteId: e.target.value })} className="w-full p-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-emerald-500">
              <option value="">{t('organization.selectSite')}</option>
              {companySites.map(site => <option key={site.id} value={site.id}>{site.name}</option>)}
            </select>
          </div>}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">{t('form.employeeId')}</label>
              <input
                type="text"
                required
                value={formData.employeeId || ''}
                onChange={e => setFormData({ ...formData, employeeId: e.target.value })}
                className="w-full p-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-emerald-500 font-mono font-bold"
                placeholder={t('form.example.employeeId')}
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">{t('form.username')}</label>
              <input
                type="text"
                value={formData.username || ''}
                onChange={e => setFormData({ ...formData, username: e.target.value })}
                className="w-full p-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-emerald-500 font-mono"
                placeholder={t('form.example.username')}
              />
            </div>
          </div>

          {/* Email & Phone right after Username */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">{t('form.email')}</label>
              <input
                type="email"
                value={formData.email || ''}
                onChange={e => setFormData({ ...formData, email: e.target.value })}
                className="w-full p-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-emerald-500"
                placeholder={t('form.example.email')}
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">{t('form.deskPhoneExtension')}</label>
              <SearchableSelect
                value={selectedDeskPhoneId}
                disabled={!!selectedDeskPhone?.ticketLock}
                onChange={deskPhoneId => {
                  const deskPhone = deskPhones.find(phone => phone.id === deskPhoneId);
                  setSelectedDeskPhoneId(deskPhone?.id || '');
                  setFormData({ ...formData, phone: deskPhone?.phoneNumber || '' });
                }}
                placeholder={t('deskPhone.search')}
                noResultsLabel={t('asset.searchNoResults')}
                className="w-full rounded-lg border border-slate-300 bg-white p-2"
                options={[
                  { value: '', label: t('deskPhone.noPhone') },
                  ...deskPhones.filter(phone =>
                    Boolean(phone.phoneNumber?.trim())
                    && (phone.status === 'IN_STOCK' || phone.assignedUserId === initialData?.id)
                    && (!phone.ticketLock || phone.id === selectedDeskPhoneId)
                    && (!effectiveCompanyId || phone.companyId === effectiveCompanyId)
                  ).map(phone => ({
                    value: phone.id,
                    label: `${phone.phoneNumber} - ${phone.deviceCode}`,
                    searchText: `${phone.phoneNumber} ${phone.deviceCode} ${phone.model}`
                  }))
                ]}
              />
              {selectedDeskPhone?.ticketLock && <p className="mt-1 text-[11px] font-medium text-amber-700">{ticketLockNotice(selectedDeskPhone.ticketLock.ticketCode, selectedDeskPhone.ticketLock.taskTitle)}</p>}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">{t('form.fullName')}</label>
              <input
                type="text"
                value={formData.fullName || ''}
                onChange={e => setFormData({ ...formData, fullName: e.target.value })}
                className="w-full p-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-emerald-500 font-bold"
                placeholder={t('form.example.fullName')}
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">{t('form.status')}</label>
              {initialData ? (
                <select
                  value={formData.status || 'ACTIVE'}
                  onChange={event => setFormData({
                    ...formData,
                    status: event.target.value === 'ON_LEAVE' ? 'ON_LEAVE' : 'ACTIVE'
                  })}
                  className="w-full p-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-emerald-500"
                >
                  <option value="ACTIVE">{t('users.statusActive')}</option>
                  <option value="ON_LEAVE">{t('users.statusOnLeave')}</option>
                </select>
              ) : (
                <div className="w-full p-2 border border-slate-200 rounded-lg bg-slate-50 text-slate-600 font-semibold">
                  {t('form.active')}
                </div>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">{t('form.jobTitle')}</label>
              <input
                type="text"
                value={formData.jobTitle || ''}
                onChange={e => setFormData({ ...formData, jobTitle: e.target.value })}
                className="w-full p-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-emerald-500"
                placeholder="VD: Senior DevOps Engineer"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">{t('form.startDate')}</label>
              <input
                type="date"
                value={formData.startDate || ''}
                onChange={e => setFormData({ ...formData, startDate: e.target.value })}
                className="w-full p-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-emerald-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">{t('form.department')}</label>
              <select
                required
                value={formData.department || ''}
                onChange={e => {
                  const department = companyDepartments.find(item => item.name === e.target.value);
                  setFormData({ ...formData, department: e.target.value, departmentId: department?.id });
                }}
                className="w-full p-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-emerald-500"
              >
                <option value="" disabled>{t('form.selectDepartment')}</option>
                {companyDepartments.map(department => <option key={department.id} value={department.name}>{department.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">{t('form.nationality')}</label>
              <input
                list="user-nationality-options"
                maxLength={64}
                placeholder="VN, KR, IN, US, JP..."
                value={formData.nationality || ''}
                onChange={e => setFormData({
                  ...formData,
                  nationality: e.target.value ? e.target.value : undefined
                })}
                className="w-full p-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-emerald-500"
              />
              <datalist id="user-nationality-options">
                <option value="VN">{t('form.nationalityVietnam')}</option>
                <option value="KR">{t('form.nationalityKorea')}</option>
                <option value="IN">{t('form.nationalityIndia')}</option>
                <option value="US">United States (US)</option>
                <option value="JP">Japan (JP)</option>
                <option value="SG">Singapore (SG)</option>
                <option value="CN">China (CN)</option>
                <option value="GB">United Kingdom (GB)</option>
              </datalist>
            </div>
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">{t('form.notes')}</label>
            <textarea
              value={formData.notes || ''}
              onChange={e => setFormData({ ...formData, notes: e.target.value })}
              rows={2}
              className="w-full p-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          <div className="space-y-2 border border-emerald-100 bg-emerald-50/40 rounded-lg p-3">
            <div>
              <label className="block font-semibold text-slate-700">{t('form.assignAssets')}</label>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
              <div className="min-w-0 space-y-2 rounded-lg border border-slate-200 bg-white p-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-700">{t('asset.type.laptop')}</h3>
                  <button
                    type="button"
                    onClick={() => setAssetAssignments(current => ({ ...current, laptops: [...current.laptops, ''] }))}
                    aria-label={t('form.addLaptopAssignment')}
                    title={t('form.addLaptopAssignment')}
                    className="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                  >
                    <Plus size={14} aria-hidden="true" />
                    {t('form.addAssignment')}
                  </button>
                </div>
                {assetAssignments.laptops.map((laptopId, index) => (
                  <div key={`laptop-${index}`} className="flex min-w-0 items-start gap-1.5">
                    <div className="min-w-0 flex-1">
                      <SearchableSelect
                        value={laptopId}
                        disabled={!!laptops.find(asset => asset.id === laptopId)?.ticketLock}
                        onChange={laptop => setAssetAssignments(current => ({
                          ...current,
                          laptops: current.laptops.map((id, itemIndex) => itemIndex === index ? laptop : id)
                        }))}
                        placeholder={t('asset.assignSearchLaptop')}
                        noResultsLabel={t('asset.searchNoResults')}
                        className="w-full rounded-lg border border-slate-300 bg-white p-2"
                        options={[
                          { value: '', label: t('form.noLaptop') },
                          ...laptops.filter(asset =>
                            (asset.status === 'IN_STOCK' || asset.id === laptopId) &&
                            (!asset.ticketLock || asset.id === laptopId) &&
                            (!effectiveCompanyId || asset.companyId === effectiveCompanyId) &&
                            !assetAssignments.laptops.some((selectedId, itemIndex) => itemIndex !== index && selectedId === asset.id)
                          ).map(asset => ({
                            value: asset.id,
                            label: `${asset.model} - ${asset.serialNumber}`,
                            searchText: asset.serialNumber
                          }))
                        ]}
                      />
                      {laptops.find(asset => asset.id === laptopId)?.ticketLock && (
                        <p className="mt-1 text-[11px] font-medium text-amber-700">
                          {ticketLockNotice(laptops.find(asset => asset.id === laptopId)!.ticketLock!.ticketCode, laptops.find(asset => asset.id === laptopId)!.ticketLock!.taskTitle)}
                        </p>
                      )}
                    </div>
                    {assetAssignments.laptops.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setAssetAssignments(current => ({
                          ...current,
                          laptops: current.laptops.filter((_, itemIndex) => itemIndex !== index)
                        }))}
                        disabled={!!laptops.find(asset => asset.id === laptopId)?.ticketLock}
                        aria-label={`${t('form.removeAssignment')} ${t('asset.type.laptop')}`}
                        title={laptops.find(asset => asset.id === laptopId)?.ticketLock
                          ? ticketLockNotice(laptops.find(asset => asset.id === laptopId)!.ticketLock!.ticketCode, laptops.find(asset => asset.id === laptopId)!.ticketLock!.taskTitle)
                          : t('form.removeAssignment')}
                        className="shrink-0 rounded-md p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:cursor-not-allowed disabled:text-amber-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
                      >
                        <X size={16} aria-hidden="true" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
              <div className="min-w-0 space-y-2 rounded-lg border border-slate-200 bg-white p-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-700">{t('asset.type.pc')}</h3>
                  <button
                    type="button"
                    onClick={() => setAssetAssignments(current => ({ ...current, pcs: [...current.pcs, ''] }))}
                    aria-label={t('form.addPcAssignment')}
                    title={t('form.addPcAssignment')}
                    className="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                  >
                    <Plus size={14} aria-hidden="true" />
                    {t('form.addAssignment')}
                  </button>
                </div>
                {assetAssignments.pcs.map((pcId, index) => (
                  <div key={`pc-${index}`} className="flex min-w-0 items-start gap-1.5">
                    <div className="min-w-0 flex-1">
                      <SearchableSelect
                        value={pcId}
                        disabled={!!pcs.find(asset => asset.id === pcId)?.ticketLock}
                        onChange={pc => setAssetAssignments(current => ({
                          ...current,
                          pcs: current.pcs.map((id, itemIndex) => itemIndex === index ? pc : id)
                        }))}
                        placeholder={t('asset.assignSearchPc')}
                        noResultsLabel={t('asset.searchNoResults')}
                        className="w-full rounded-lg border border-slate-300 bg-white p-2"
                        options={[
                          { value: '', label: t('form.noPc') },
                          ...pcs.filter(asset =>
                            (asset.status === 'IN_STOCK' || asset.id === pcId) &&
                            (!asset.ticketLock || asset.id === pcId) &&
                            (!effectiveCompanyId || asset.companyId === effectiveCompanyId) &&
                            !assetAssignments.pcs.some((selectedId, itemIndex) => itemIndex !== index && selectedId === asset.id)
                          ).map(asset => ({
                            value: asset.id,
                            label: `${asset.pcNumber} - ${asset.mainboard}`,
                            searchText: asset.pcNumber
                          }))
                        ]}
                      />
                      {pcs.find(asset => asset.id === pcId)?.ticketLock && (
                        <p className="mt-1 text-[11px] font-medium text-amber-700">
                          {ticketLockNotice(pcs.find(asset => asset.id === pcId)!.ticketLock!.ticketCode, pcs.find(asset => asset.id === pcId)!.ticketLock!.taskTitle)}
                        </p>
                      )}
                    </div>
                    {assetAssignments.pcs.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setAssetAssignments(current => ({
                          ...current,
                          pcs: current.pcs.filter((_, itemIndex) => itemIndex !== index)
                        }))}
                        disabled={!!pcs.find(asset => asset.id === pcId)?.ticketLock}
                        aria-label={`${t('form.removeAssignment')} ${t('asset.type.pc')}`}
                        title={pcs.find(asset => asset.id === pcId)?.ticketLock
                          ? ticketLockNotice(pcs.find(asset => asset.id === pcId)!.ticketLock!.ticketCode, pcs.find(asset => asset.id === pcId)!.ticketLock!.taskTitle)
                          : t('form.removeAssignment')}
                        className="shrink-0 rounded-md p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:cursor-not-allowed disabled:text-amber-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
                      >
                        <X size={16} aria-hidden="true" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
              <div className="min-w-0 space-y-2 rounded-lg border border-slate-200 bg-white p-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-700">{t('asset.type.monitor')}</h3>
                  <button
                    type="button"
                    onClick={() => setAssetAssignments(current => ({ ...current, monitors: [...current.monitors, ''] }))}
                    aria-label={t('form.addMonitorAssignment')}
                    title={t('form.addMonitorAssignment')}
                    className="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                  >
                    <Plus size={14} aria-hidden="true" />
                    {t('form.addAssignment')}
                  </button>
                </div>
                {assetAssignments.monitors.map((monitorId, index) => (
                  <div key={`monitor-${index}`} className="flex min-w-0 items-start gap-1.5">
                    <div className="min-w-0 flex-1">
                      <SearchableSelect
                        value={monitorId}
                        disabled={!!monitors.find(asset => asset.id === monitorId)?.ticketLock}
                        onChange={monitor => setAssetAssignments(current => ({
                          ...current,
                          monitors: current.monitors.map((id, itemIndex) => itemIndex === index ? monitor : id)
                        }))}
                        placeholder={t('asset.assignSearchMonitor')}
                        noResultsLabel={t('asset.searchNoResults')}
                        className="w-full rounded-lg border border-slate-300 bg-white p-2"
                        options={[
                          { value: '', label: t('form.noMonitor') },
                          ...monitors.filter(asset =>
                            (asset.status === 'IN_STOCK' || asset.id === monitorId) &&
                            (!asset.ticketLock || asset.id === monitorId) &&
                            (!effectiveCompanyId || asset.companyId === effectiveCompanyId) &&
                            !assetAssignments.monitors.some((selectedId, itemIndex) => itemIndex !== index && selectedId === asset.id)
                          ).map(asset => ({
                            value: asset.id,
                            label: `${asset.model} - ${asset.monitorNumber}`,
                            searchText: `${asset.monitorNumber} ${asset.serialNumber || ''}`
                          }))
                        ]}
                      />
                      {monitors.find(asset => asset.id === monitorId)?.ticketLock && (
                        <p className="mt-1 text-[11px] font-medium text-amber-700">
                          {ticketLockNotice(monitors.find(asset => asset.id === monitorId)!.ticketLock!.ticketCode, monitors.find(asset => asset.id === monitorId)!.ticketLock!.taskTitle)}
                        </p>
                      )}
                    </div>
                    {assetAssignments.monitors.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setAssetAssignments(current => ({
                          ...current,
                          monitors: current.monitors.filter((_, itemIndex) => itemIndex !== index)
                        }))}
                        disabled={!!monitors.find(asset => asset.id === monitorId)?.ticketLock}
                        aria-label={`${t('form.removeAssignment')} ${t('asset.type.monitor')}`}
                        title={monitors.find(asset => asset.id === monitorId)?.ticketLock
                          ? ticketLockNotice(monitors.find(asset => asset.id === monitorId)!.ticketLock!.ticketCode, monitors.find(asset => asset.id === monitorId)!.ticketLock!.taskTitle)
                          : t('form.removeAssignment')}
                        className="shrink-0 rounded-md p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:cursor-not-allowed disabled:text-amber-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
                      >
                        <X size={16} aria-hidden="true" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="sticky bottom-0 -mx-5 -mb-5 px-5 py-3 bg-white/95 backdrop-blur border-t border-slate-200 flex justify-end gap-2">
            {initialData && canReturnAssets && onReturnAssets && (
              <button
                type="button"
                onClick={() => onReturnAssets(initialData)}
                className="px-4 py-2 bg-amber-500 hover:bg-amber-600 text-white rounded-lg font-semibold"
              >
                {t('users.returnAssets')}
              </button>
            )}
            {initialData && onOffboard && initialData.status === 'ACTIVE' && (
              <button
                type="button"
                onClick={() => onOffboard(initialData)}
                className="px-4 py-2 bg-amber-500 hover:bg-amber-600 text-white rounded-lg font-semibold"
              >
                {t('form.offboard')}
              </button>
            )}
            <button
              type="submit"
              className="px-5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg font-bold shadow-md shadow-emerald-500/20"
            >
              {initialData ? t('form.update') : t('form.saveEmployee')}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg font-semibold"
            >
              {t('form.cancel')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
