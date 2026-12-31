import React, { useEffect, useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import { Company, Department, DeskPhone, Site, UserEmployee } from '../../../types';
import { useLanguage } from '../../../providers/LanguageProvider';
import { getCompanyDisplayName } from '../../../lib/company-display';
import { toDateInputValue } from '../../../lib/date-utils';
import { getEffectiveCompanyId, useSystemSettings } from '../../../providers/SystemSettingsProvider';
import { getNextDeskPhoneCode } from '../../../lib/desk-phone-code';
import { SearchableSelect } from './SearchableSelect';

interface DeskPhoneModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (data: Partial<DeskPhone>) => void;
  onArchive?: () => void;
  onReturn?: () => void;
  initialData?: DeskPhone | null;
  initialCompanyId?: string;
  users: UserEmployee[];
  companies: Company[];
  deskPhones: DeskPhone[];
  sites: Site[];
  departments: Department[];
}

type SharedScope = 'COMPANY' | 'SITE' | 'DEPARTMENT' | '';

export const DeskPhoneModal: React.FC<DeskPhoneModalProps> = ({
  isOpen, onClose, onSave, onArchive, onReturn, initialData, initialCompanyId, users, companies, deskPhones, sites, departments
}) => {
  const { t, language } = useLanguage();
  const { companySelectorEnabled, branchSelectorEnabled, defaultCompanyId } = useSystemSettings();
  const [formData, setFormData] = useState<Partial<DeskPhone>>({});
  const [sharedScope, setSharedScope] = useState<SharedScope>('');
  const [validationError, setValidationError] = useState('');

  useEffect(() => {
    setValidationError('');
    if (!isOpen) return;
    if (initialData) {
      setFormData({
        ...initialData,
        companyId: getEffectiveCompanyId(initialData.companyId, defaultCompanyId, companySelectorEnabled),
        purchaseDate: toDateInputValue(initialData.purchaseDate),
        warrantyUntil: toDateInputValue(initialData.warrantyUntil)
      });
      setSharedScope(initialData.sharedName
        ? initialData.department ? 'DEPARTMENT' : initialData.siteId ? 'SITE' : 'COMPANY'
        : '');
    } else {
      setFormData({
        companyId: initialCompanyId || defaultCompanyId,
        deviceCode: '',
        model: '',
        purchaseDate: new Date().toISOString().slice(0, 10),
        warrantyUntil: '',
        macAddress: '',
        phoneNumber: '',
        status: 'IN_STOCK',
        notes: ''
      });
      setSharedScope('');
    }
  }, [initialData, isOpen, companySelectorEnabled, defaultCompanyId, initialCompanyId]);

  if (!isOpen) return null;

  const effectiveCompanyId = getEffectiveCompanyId(formData.companyId, defaultCompanyId, companySelectorEnabled);
  const companyCode = companies.find(company => company.id === effectiveCompanyId)?.code;
  const nextDeviceCode = getNextDeskPhoneCode(companyCode, deskPhones);
  const companySites = sites.filter(site => !effectiveCompanyId || site.companyId === effectiveCompanyId);
  const companyUsers = users.filter(user => user.status === 'ACTIVE' && (!effectiveCompanyId || user.companyId === effectiveCompanyId));
  const companyDepartments = departments.filter(department => !effectiveCompanyId || department.companyId === effectiveCompanyId);
  const selectedDepartment = companyDepartments.find(item => item.id === formData.departmentId)
    || companyDepartments.find(item => item.name === formData.department);
  const setStatusForAllocation = (
    assignedUserId?: string,
    scope: SharedScope = sharedScope,
    currentStatus: DeskPhone['status'] = formData.status || 'IN_STOCK'
  ): DeskPhone['status'] => currentStatus === 'BROKEN' || currentStatus === 'MAINTENANCE'
    ? currentStatus
    : assignedUserId || scope ? 'IN_USE' : 'IN_STOCK';

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const deviceCode = formData.deviceCode?.trim() || nextDeviceCode;
    if (!deviceCode) {
      setValidationError(t('deskPhone.validation.deviceCodeRequired'));
      return;
    }
    if (sharedScope && !formData.sharedName?.trim()) {
      setValidationError(t('deskPhone.validation.sharedNameRequired'));
      return;
    }
    if (sharedScope === 'DEPARTMENT' && !formData.departmentId && !formData.department?.trim()) {
      setValidationError(t('deskPhone.validation.departmentRequired'));
      return;
    }
    if (sharedScope && companySelectorEnabled && !effectiveCompanyId) {
      setValidationError(t('asset.validation.monitor.companyRequired'));
      return;
    }
    if (sharedScope && sharedScope !== 'COMPANY' && branchSelectorEnabled && !formData.siteId) {
      setValidationError(t('asset.validation.monitor.siteRequired'));
      return;
    }
    if (!sharedScope && formData.assignedUserId) {
      const employee = companyUsers.find(user => user.id === formData.assignedUserId);
      if (!employee || (effectiveCompanyId && employee.companyId !== effectiveCompanyId)) {
        setValidationError(t('form.invalidCompanyUser'));
        return;
      }
    }

    const status = setStatusForAllocation(formData.assignedUserId, sharedScope, formData.status);
    onSave({
      ...formData,
      deviceCode,
      companyId: effectiveCompanyId,
      status,
      employeeName: sharedScope ? '' : formData.employeeName || '',
      sharedName: sharedScope ? formData.sharedName?.trim() : '',
      assignedUserId: sharedScope ? '' : formData.assignedUserId || '',
      departmentId: sharedScope === 'DEPARTMENT' ? formData.departmentId || selectedDepartment?.id || '' : '',
      department: sharedScope === 'DEPARTMENT' ? selectedDepartment?.name || formData.department || '' : '',
      siteId: sharedScope === 'COMPANY' ? '' : formData.siteId || ''
    });
  };

  const inputClass = 'w-full rounded-lg border border-slate-300 p-2 text-xs focus:ring-2 focus:ring-blue-500';
  const labelClass = 'mb-1 block font-semibold text-slate-700';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-900/60 p-4 backdrop-blur-sm">
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col rounded-xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between rounded-t-xl border-b border-slate-200 bg-slate-50 p-4">
          <h3 className="text-sm font-bold text-slate-900">
            {initialData ? `${t('deskPhone.form.editTitle')} (${initialData.deviceCode})` : t('deskPhone.form.addTitle')}
          </h3>
          <button type="button" onClick={onClose} aria-label={t('form.cancel')} className="p-1 text-slate-400 hover:text-slate-600">
            <X className="h-5 w-5" />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="flex-1 space-y-4 overflow-y-auto p-5 text-xs">
          {validationError && <div role="alert" className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 font-semibold text-rose-700"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /><span>{validationError}</span></div>}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className={labelClass}>{t('deskPhone.deviceCode')} *</label>
              <input required value={formData.deviceCode || nextDeviceCode} onChange={event => setFormData({ ...formData, deviceCode: event.target.value })} className={`${inputClass} font-mono font-bold`} placeholder={`${companyCode || 'CORP'}-DP.1`} />
            </div>
            <div>
              <label className={labelClass}>{t('asset.model')}</label>
              <input value={formData.model || ''} onChange={event => setFormData({ ...formData, model: event.target.value })} className={inputClass} placeholder="GrandStream GRP2601" />
            </div>
            <div>
              <label className={labelClass}>{t('asset.purchaseDate')}</label>
              <input type="date" value={formData.purchaseDate || ''} onChange={event => setFormData({ ...formData, purchaseDate: event.target.value })} className={inputClass} />
            </div>
            <div>
              <label className={labelClass}>{t('asset.warrantyUntil')}</label>
              <input type="date" value={formData.warrantyUntil || ''} onChange={event => setFormData({ ...formData, warrantyUntil: event.target.value })} className={inputClass} />
            </div>
            <div>
              <label className={labelClass}>{t('deskPhone.macAddress')}</label>
              <input value={formData.macAddress || ''} onChange={event => setFormData({ ...formData, macAddress: event.target.value })} className={`${inputClass} font-mono`} placeholder="ec74.d701.bb9b" />
            </div>
            <div>
              <label className={labelClass}>{t('deskPhone.phoneNumber')}</label>
              <input value={formData.phoneNumber || ''} onChange={event => setFormData({ ...formData, phoneNumber: event.target.value })} className={inputClass} />
            </div>
          </div>

          <div>
            <label className="mb-3 inline-flex w-fit cursor-pointer items-center gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 font-semibold text-slate-700 hover:bg-slate-100">
              <input
                type="checkbox"
                className="h-4 w-4 cursor-pointer rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                checked={Boolean(sharedScope)}
                onChange={event => {
                  if (event.target.checked) {
                    setSharedScope('COMPANY');
                    setFormData({ ...formData, sharedName: '', siteId: '', assignedUserId: undefined, employeeName: '', department: '', departmentId: '', status: setStatusForAllocation(undefined, 'COMPANY') });
                  } else {
                    setSharedScope('');
                    setFormData({ ...formData, sharedName: '', assignedUserId: undefined, employeeName: '', department: '', departmentId: '', status: setStatusForAllocation() });
                  }
                }}
              />
              {t('asset.form.shared')}
            </label>
            {sharedScope ? (
              <div className="rounded-lg border border-slate-200 p-3">
                <select
                  aria-label={t('asset.form.shared')}
                  value={sharedScope}
                  onChange={event => {
                    const scope = event.target.value as SharedScope;
                    setSharedScope(scope);
                    setFormData({
                      ...formData,
                      ...(scope === 'COMPANY' ? { siteId: '', department: '', departmentId: '' } : {}),
                      ...(scope === 'SITE' ? { department: '', departmentId: '' } : {}),
                      status: setStatusForAllocation(undefined, scope)
                    });
                  }}
                  className={`${inputClass} mb-3`}
                >
                  <option value="COMPANY">{t('asset.form.scope.company')}</option>
                  <option value="SITE" disabled={!branchSelectorEnabled}>{t('asset.form.scope.site')}</option>
                  <option value="DEPARTMENT">{t('asset.form.scope.department')}</option>
                </select>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className={labelClass}>{t('deskPhone.form.sharedName')} *</label>
                    <input required value={formData.sharedName || ''} onChange={event => setFormData({ ...formData, sharedName: event.target.value })} className={inputClass} placeholder={t('deskPhone.form.sharedNamePlaceholder')} />
                  </div>
                  {companySelectorEnabled && <div>
                    <label className={labelClass}>{t('organization.company')}</label>
                    <select value={effectiveCompanyId} onChange={event => {
                      const companyId = event.target.value;
                      setFormData({
                        ...formData,
                        companyId,
                        department: '',
                        departmentId: '',
                        ...(formData.siteId && sites.some(site => site.id === formData.siteId && site.companyId !== companyId) ? { siteId: '' } : {})
                      });
                    }} className={inputClass}>
                      <option value="">{t('form.selectCompany')}</option>
                      {companies.map(company => <option key={company.id} value={company.id}>{getCompanyDisplayName(company, language)}</option>)}
                    </select>
                  </div>}
                  {branchSelectorEnabled && sharedScope !== 'COMPANY' && <div>
                    <label className={labelClass}>{t('organization.site')}</label>
                    <select value={formData.siteId || ''} onChange={event => setFormData({ ...formData, siteId: event.target.value })} className={inputClass}>
                      <option value="">{t('organization.selectSite')}</option>
                      {companySites.map(site => <option key={site.id} value={site.id}>{site.name}</option>)}
                    </select>
                  </div>}
                  {sharedScope === 'DEPARTMENT' && <div>
                    <label className={labelClass}>{t('form.department')}</label>
                    <select value={selectedDepartment?.id || ''} onChange={event => {
                      const department = companyDepartments.find(item => item.id === event.target.value);
                      setFormData({ ...formData, department: department?.name || '', departmentId: department?.id || '' });
                    }} className={inputClass}>
                      <option value="">{t('organization.selectDepartment')}</option>
                      {companyDepartments.map(department => <option key={department.id} value={department.id}>{department.name}</option>)}
                    </select>
                  </div>}
                </div>
              </div>
            ) : (
              <div className="rounded-lg border border-slate-200 p-3">
                <label className={labelClass}>{t('form.assignedUser')}</label>
                <SearchableSelect
                  value={formData.assignedUserId || ''}
                  onChange={id => {
                    const employee = companyUsers.find(user => user.id === id);
                    setFormData({
                      ...formData,
                      assignedUserId: employee?.id,
                      employeeName: employee?.fullName || '',
                      department: employee?.department || '',
                      departmentId: employee?.departmentId || '',
                      siteId: employee?.siteId || formData.siteId,
                      status: setStatusForAllocation(employee?.id, '', formData.status)
                    });
                  }}
                  placeholder={t('users.search')}
                  noResultsLabel={t('asset.searchNoResults')}
                  className={inputClass}
                  options={[
                    { value: '', label: t('asset.form.selectEmployee') },
                    ...companyUsers.map(user => ({
                      value: user.id,
                      label: `${user.fullName} — ${user.employeeId} (${user.department})`,
                      searchText: `${user.fullName} ${user.employeeId}`
                    }))
                  ]}
                />
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className={labelClass}>{t('asset.status')}</label>
              <select
                value={setStatusForAllocation(formData.assignedUserId, sharedScope)}
                onChange={event => setFormData({ ...formData, status: event.target.value as DeskPhone['status'] })}
                className={`${inputClass} font-semibold`}
              >
                <option value={setStatusForAllocation(formData.assignedUserId, sharedScope, 'IN_STOCK')}>
                  {t(`status.${setStatusForAllocation(formData.assignedUserId, sharedScope, 'IN_STOCK')}`)}
                </option>
                <option value="MAINTENANCE">{t('status.MAINTENANCE')}</option>
                <option value="BROKEN">{t('status.BROKEN')}</option>
              </select>
            </div>
            {companySelectorEnabled && !sharedScope && <div>
              <label className={labelClass}>{t('organization.company')}</label>
              <select value={effectiveCompanyId} onChange={event => {
                const companyId = event.target.value;
                const currentUser = users.find(user => user.id === formData.assignedUserId);
                setFormData({
                  ...formData,
                  companyId,
                  ...(formData.siteId && sites.some(site => site.id === formData.siteId && site.companyId !== companyId) ? { siteId: '' } : {}),
                  ...(currentUser && currentUser.companyId !== companyId
                    ? { assignedUserId: undefined, employeeName: '', department: '', departmentId: '', status: setStatusForAllocation(undefined, '', formData.status) }
                    : {})
                });
              }} className={inputClass}>
                <option value="">{t('form.selectCompany')}</option>
                {companies.map(company => <option key={company.id} value={company.id}>{getCompanyDisplayName(company, language)}</option>)}
              </select>
            </div>}
          </div>

          <div>
            <label className={labelClass}>{t('asset.notes')}</label>
            <textarea value={formData.notes || ''} onChange={event => setFormData({ ...formData, notes: event.target.value })} className={`${inputClass} min-h-16`} />
          </div>

          <div className="sticky bottom-0 -mx-5 -mb-5 flex flex-wrap justify-end gap-2 border-t border-slate-100 bg-white/95 px-5 py-3 backdrop-blur">
            {initialData && onArchive && (
              <button type="button" onClick={onArchive} className="rounded-lg bg-rose-600 px-4 py-2 font-semibold text-white hover:bg-rose-700">
                {t('common.archive')}
              </button>
            )}
            {initialData && onReturn && initialData.status !== 'IN_STOCK' && (
              <button type="button" onClick={onReturn} className="rounded-lg bg-amber-500 px-4 py-2 font-semibold text-white hover:bg-amber-600">
                {t('asset.returnToStock')}
              </button>
            )}
            <button type="submit" className="rounded-lg bg-blue-600 px-4 py-2 font-semibold text-white hover:bg-blue-700">{t(initialData ? 'form.update' : 'form.saveDeskPhone')}</button>
            <button type="button" onClick={onClose} className="rounded-lg bg-slate-100 px-4 py-2 font-semibold text-slate-700 hover:bg-slate-200">{t('form.cancel')}</button>
          </div>
        </form>
      </div>
    </div>
  );
};
