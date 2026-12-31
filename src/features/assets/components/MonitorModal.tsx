import React, { useState, useEffect } from 'react';
import { X, Check, Printer, FileText, UserCheck, RotateCcw, AlertTriangle } from 'lucide-react';
import { Company, Department, Monitor, UserEmployee, AssetStatus, Site } from '../../../types';
import { useLanguage } from '../../../providers/LanguageProvider';
import { getCompanyDisplayName } from '../../../lib/company-display';
import { toDateInputValue } from '../../../lib/date-utils';
import { normalizeMonitorSize } from '../../../lib/monitor-size';
import { getNextMonitorNumber } from '../../../lib/monitor-number';
import { getEffectiveCompanyId, useSystemSettings } from '../../../providers/SystemSettingsProvider';
import { SearchableSelect } from './SearchableSelect';

interface MonitorModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (data: Partial<Monitor>) => void;
  onArchive?: () => void;
  onReturn?: () => void;
  initialData?: Monitor | null;
  initialCompanyId?: string;
  users: UserEmployee[];
  companies: Company[];
  monitors: Monitor[];
  sites: Site[];
  departments: Department[];
}

export const MonitorModal: React.FC<MonitorModalProps> = ({
  isOpen,
  onClose,
  onSave,
  onArchive,
  onReturn,
  initialData,
  initialCompanyId,
  users,
  companies,
  monitors,
  sites,
  departments
}) => {
  const { t, language } = useLanguage();
  const { companySelectorEnabled, branchSelectorEnabled, defaultCompanyId } = useSystemSettings();
  const [formData, setFormData] = useState<Partial<Monitor>>({
    companyId: initialCompanyId || defaultCompanyId,
    siteId: '',
    monitorNumber: '',
    serialNumber: '',
    purchaseDate: '',
    warrantyUntil: '',
    model: '',
    brandName: '',
    size: '24 inch',
    resolution: 'Full HD (1920 x 1080)',
    status: 'IN_STOCK',
    employeeName: '',
    department: '',
    notes: ''
  });
  const [sharedScope, setSharedScope] = useState<'COMPANY' | 'SITE' | 'DEPARTMENT' | ''>('');
  const [validationError, setValidationError] = useState('');

  useEffect(() => {
    setValidationError('');
    if (initialData) {
      const monitorData = { ...initialData };
      delete (monitorData as Monitor & { type?: string }).type;
      setFormData({
        ...monitorData,
        size: normalizeMonitorSize(initialData.size),
        companyId: getEffectiveCompanyId(initialData.companyId, defaultCompanyId, companySelectorEnabled),
        purchaseDate: toDateInputValue(initialData.purchaseDate),
        warrantyUntil: toDateInputValue(initialData.warrantyUntil)
      });
      setSharedScope(Boolean(initialData.sharedName) || (initialData.status === 'IN_USE' && !initialData.assignedUserId && !initialData.employeeName)
        ? initialData.department && initialData.department !== 'Kho IT' ? 'DEPARTMENT' : initialData.siteId ? 'SITE' : 'COMPANY'
        : '');
    } else {
      setFormData({
        companyId: initialCompanyId || defaultCompanyId,
        siteId: '',
        monitorNumber: '',
        serialNumber: '',
        purchaseDate: new Date().toISOString().split('T')[0],
        warrantyUntil: '',
        model: '',
        brandName: '',
        size: '24 inch',
        resolution: 'Full HD (1920 x 1080)',
        status: 'IN_STOCK',
        employeeName: '',
        department: '',
        notes: ''
      });
      setSharedScope('');
    }
  }, [initialData, isOpen, initialCompanyId, defaultCompanyId, companySelectorEnabled]);

  if (!isOpen) return null;

  const effectiveCompanyId = getEffectiveCompanyId(formData.companyId, defaultCompanyId, companySelectorEnabled);
  const companyCode = companies.find(company => company.id === effectiveCompanyId)?.code.toUpperCase();
  const nextMonitorNumber = getNextMonitorNumber(companyCode, monitors);
  const companySites = sites.filter(site => !effectiveCompanyId || site.companyId === effectiveCompanyId);
  const companyUsers = users.filter(user => user.status === 'ACTIVE' && (!effectiveCompanyId || user.companyId === effectiveCompanyId));
  const companyDepartments = departments.filter(department => !effectiveCompanyId || department.companyId === effectiveCompanyId);
  const selectedDepartment = companyDepartments.find(department => department.id === formData.departmentId)
    || companyDepartments.find(department => department.name === formData.department);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const monitorNumber = formData.monitorNumber?.trim() || nextMonitorNumber;
    if (!monitorNumber) {
      setValidationError(t('form.requiredMonitorNumber'));
      return;
    }
    if (!formData.serialNumber?.trim()) {
      setValidationError(t('form.requiredSerial'));
      return;
    }
    if (formData.status === 'IN_USE' && !sharedScope && !formData.employeeName?.trim()) {
      setValidationError(t('asset.validation.monitor.employeeRequired'));
      return;
    }
    if (formData.status === 'IN_USE' && sharedScope && !formData.sharedName?.trim()) {
      setValidationError(t('asset.validation.monitor.sharedNameRequired'));
      return;
    }
    if (sharedScope === 'DEPARTMENT' && !formData.department?.trim()) {
      setValidationError(t('asset.validation.monitor.departmentRequired'));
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
    if (formData.status === 'IN_USE' && !sharedScope) {
      const employee = users.find(user => user.id === formData.assignedUserId);
      if (!employee || (effectiveCompanyId && employee.companyId !== effectiveCompanyId)) {
        setValidationError(t('form.invalidCompanyUser'));
        return;
      }
    }
    setValidationError('');
    const isInStock = formData.status === 'IN_STOCK';
    onSave({
      ...formData,
      monitorNumber,
      serialNumber: formData.serialNumber?.trim(),
      companyId: effectiveCompanyId,
      employeeName: isInStock || sharedScope ? '' : formData.employeeName,
      sharedName: isInStock || !sharedScope ? '' : formData.sharedName?.trim(),
      assignedUserId: isInStock || sharedScope ? undefined : formData.assignedUserId,
      departmentId: isInStock || (!!sharedScope && sharedScope !== 'DEPARTMENT') ? '' : formData.departmentId || selectedDepartment?.id || '',
      department: isInStock || sharedScope !== 'DEPARTMENT' ? '' : formData.department,
      departmentManaged: Boolean(sharedScope)
    });
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-2xl max-h-[90vh] flex flex-col">
        <div className="p-4 border-b border-slate-200 flex items-center justify-between bg-slate-50 rounded-t-xl">
          <h3 className="font-bold text-sm text-slate-900">
            {initialData ? `${t('form.editMonitor')} (${initialData.monitorNumber})` : t('form.addMonitor')}
          </h3>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600 p-1">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 overflow-y-auto space-y-4 flex-1 text-xs">
          {validationError && <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /><span>{validationError}</span></div>}
          {companySelectorEnabled && !sharedScope && <div>
            <label className="block font-semibold text-slate-700 mb-1">{t('form.company')}</label>
            <select
              value={effectiveCompanyId}
              onChange={e => {
                const companyId = e.target.value;
                const employee = users.find(user => user.id === formData.assignedUserId);
                setFormData({
                  ...formData,
                  companyId,
                    ...(formData.siteId && sites.some(site => site.id === formData.siteId && site.companyId !== companyId) ? { siteId: '' } : {}),
                  ...(employee && employee.companyId !== companyId
                    ? { employeeName: '', assignedUserId: undefined, department: '', status: 'IN_STOCK' as AssetStatus }
                    : {})
                });
              }}
              className="w-full p-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500"
            >
              <option value="">{t('form.selectCompany')}</option>
              {companies.map(company => <option key={company.id} value={company.id}>{getCompanyDisplayName(company, language)}</option>)}
            </select>
          </div>}
          {branchSelectorEnabled && !sharedScope && <div>
            <label className="block font-semibold text-slate-700 mb-1">{t('organization.site')}</label>
            <select value={formData.siteId || ''} onChange={e => setFormData({ ...formData, siteId: e.target.value })} className="w-full p-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-purple-500">
              <option value="">{t('organization.selectSite')}</option>
              {companySites.map(site => <option key={site.id} value={site.id}>{site.name}</option>)}
            </select>
          </div>}
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">{t('form.monitorNumber')}</label>
              <input
                type="text"
                required
                value={formData.monitorNumber || nextMonitorNumber}
                onChange={e => setFormData({ ...formData, monitorNumber: e.target.value })}
                className="w-full p-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-purple-500 font-mono font-bold"
                placeholder={`${companyCode || 'CORP'}_MNT.001`}
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">{t('form.serial')}</label>
              <input
                type="text"
                required
                value={formData.serialNumber || ''}
                onChange={e => setFormData({ ...formData, serialNumber: e.target.value })}
                className="w-full p-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-purple-500 font-mono"
                placeholder="VD: CN-0123456789"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">{t('form.brand')}</label>
              <select
                value={formData.brandName || ''}
                required
                onChange={e => setFormData({ ...formData, brandName: e.target.value })}
                className="w-full p-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-purple-500"
              >
                <option value="">{t('form.selectBrand')}</option>
                <option value="Dell">Dell</option>
                <option value="LG">LG</option>
                <option value="Samsung">Samsung</option>
                <option value="ASUS">ASUS</option>
                <option value="ViewSonic">ViewSonic</option>
                <option value="Khác">{t('form.other')}</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">{t('form.model')}</label>
              <input
                type="text"
                required
                value={formData.model || ''}
                onChange={e => setFormData({ ...formData, model: e.target.value })}
                className="w-full p-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-purple-500 font-medium"
                placeholder="VD: UltraSharp U2723QE"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">{t('form.size')}</label>
              <select
                value={formData.size || '24 inch'}
                onChange={e => setFormData({ ...formData, size: e.target.value })}
                className="w-full p-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-purple-500 font-medium"
              >
                <option value="22 inch">22 inch</option>
                <option value="24 inch">24 inch</option>
                <option value="27 inch">27 inch</option>
                <option value="32 inch">32 inch</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">{t('form.resolution')}</label>
              <select
                value={formData.resolution || 'Full HD (1920 x 1080)'}
                onChange={e => setFormData({ ...formData, resolution: e.target.value })}
                className="w-full p-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-purple-500 font-medium"
              >
                <option value="HD (1366 x 768)">HD (1366 x 768)</option>
                <option value="Full HD (1920 x 1080)">Full HD (1920 x 1080)</option>
                <option value="2K QHD (2560 x 1440)">2K QHD (2560 x 1440)</option>
                <option value="4K UHD (3840 x 2160)">4K UHD (3840 x 2160)</option>
                <option value="5K (5120 x 2880)">5K (5120 x 2880)</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">{t('form.status')}</label>
              <select
                value={formData.status || 'IN_STOCK'}
                onChange={e => setFormData({ ...formData, status: e.target.value as AssetStatus })}
                className="w-full p-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-purple-500 font-semibold"
              >
                <option value="IN_STOCK">{t('form.inStock')}</option>
                <option value="IN_USE">{t('form.inUse')}</option>
                <option value="MAINTENANCE">{t('form.maintenance')}</option>
                <option value="BROKEN">{t('status.BROKEN')}</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="flex items-center gap-2 font-semibold text-slate-700 mb-2">
                <input
                  type="checkbox"
                  checked={Boolean(sharedScope)}
                  onChange={e => {
                    if (e.target.checked) {
                      setSharedScope('COMPANY');
                      setFormData({ ...formData, sharedName: '', siteId: '', department: '', departmentId: '', status: 'IN_USE' });
                    } else {
                      setSharedScope('');
                      setFormData({ ...formData, employeeName: '', sharedName: '', assignedUserId: undefined, departmentId: '', status: 'IN_STOCK' });
                    }
                  }}
                  className="rounded border-slate-300"
                />
                {t('asset.form.shared')}
              </label>
              {sharedScope && <select
                value={sharedScope}
                onChange={e => {
                  const scope = e.target.value as 'COMPANY' | 'SITE' | 'DEPARTMENT';
                  setSharedScope(scope);
                  if (scope === 'COMPANY') setFormData({ ...formData, siteId: '', department: '', departmentId: '', status: 'IN_USE' });
                  if (scope === 'SITE') setFormData({ ...formData, department: '', departmentId: '', status: 'IN_USE' });
                  if (scope === 'DEPARTMENT') setFormData({ ...formData, status: 'IN_USE' });
                }}
                className="mb-2 w-full p-2 border border-slate-300 rounded-lg bg-white focus:ring-2 focus:ring-purple-500"
              >
                <option value="COMPANY">{t('asset.form.scope.company')}</option>
                <option value="SITE" disabled={!branchSelectorEnabled}>{t('asset.form.scope.site')}</option>
                <option value="DEPARTMENT">{t('asset.form.scope.department')}</option>
              </select>}
              {sharedScope && <div className="mb-2 space-y-2 rounded-lg border border-purple-100 bg-purple-50/60 p-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">{t('asset.form.sharedMonitorName')}</label>
                  <input
                    type="text"
                    required={formData.status === 'IN_USE'}
                    value={formData.sharedName || ''}
                    onChange={e => setFormData({ ...formData, sharedName: e.target.value })}
                    className="w-full p-2 border border-slate-300 rounded-lg bg-white focus:ring-2 focus:ring-purple-500"
                    placeholder={t('asset.form.sharedMonitorNamePlaceholder')}
                  />
                </div>
                {companySelectorEnabled && <div>
                  <label className="block font-semibold text-slate-700 mb-1">{t('organization.company')}</label>
                  <select value={effectiveCompanyId} onChange={e => {
                    const companyId = e.target.value;
                    const department = departments.find(item =>
                      item.companyId === companyId &&
                      (item.id === formData.departmentId || item.name === formData.department)
                    );
                    setFormData({
                      ...formData,
                      companyId,
                      department: department?.name || '',
                      departmentId: department?.id || '',
                      ...(formData.siteId && sites.some(site => site.id === formData.siteId && site.companyId !== companyId) ? { siteId: '' } : {})
                    });
                  }} className="w-full p-2 border border-slate-300 rounded-lg bg-white">
                    <option value="">{t('form.selectCompany')}</option>
                    {companies.map(company => <option key={company.id} value={company.id}>{getCompanyDisplayName(company, language)}</option>)}
                  </select>
                </div>}
                {branchSelectorEnabled && <div>
                  <label className="block font-semibold text-slate-700 mb-1">{t('organization.site')}</label>
                  <select value={formData.siteId || ''} onChange={e => setFormData({ ...formData, siteId: e.target.value })} className="w-full p-2 border border-slate-300 rounded-lg bg-white">
                    <option value="">{t('organization.selectSite')}</option>
                    {companySites.map(site => <option key={site.id} value={site.id}>{site.name}</option>)}
                  </select>
                </div>}
              </div>}
              {!sharedScope && <>
              <label className="block font-semibold text-slate-700 mb-1">{t('form.assignedUser')}</label>
              <SearchableSelect
                value={formData.assignedUserId || ''}
                onChange={id => {
                  const emp = companyUsers.find(u => u.id === id);
                  setFormData({
                    ...formData,
                    employeeName: emp?.fullName || '',
                    assignedUserId: emp?.id,
                    department: emp ? emp.department : '',
                    departmentId: emp?.departmentId || '',
                    status: emp ? 'IN_USE' : 'IN_STOCK'
                  });
                }}
                placeholder={t('users.search')}
                noResultsLabel={t('asset.searchNoResults')}
                className="w-full p-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-purple-500"
                options={[
                  { value: '', label: t('asset.form.selectEmployee') },
                  ...companyUsers.map(user => ({
                    value: user.id,
                    label: `${user.fullName} — ${user.employeeId} (${user.department})`,
                    searchText: `${user.fullName} ${user.employeeId}`
                  }))
                ]}
              />
              </>}
            </div>
            {sharedScope === 'DEPARTMENT' && <div>
              <label className="block font-semibold text-slate-700 mb-1">{t('form.department')}</label>
              <select
                value={selectedDepartment?.id || ''}
                onChange={e => {
                  const department = companyDepartments.find(item => item.id === e.target.value);
                  setFormData({ ...formData, department: department?.name || '', departmentId: department?.id || '' });
                }}
                className="w-full p-2 border border-slate-300 rounded-lg bg-white"
              >
                <option value="">{t('organization.selectDepartment')}</option>
                {companyDepartments.map(department => <option key={department.id} value={department.id}>{department.name}</option>)}
              </select>
            </div>}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 p-3 rounded-lg border border-slate-100">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">{t('form.purchaseDate')}</label>
              <input
                type="date"
                value={formData.purchaseDate || ''}
                onChange={e => setFormData({ ...formData, purchaseDate: e.target.value })}
                className="w-full p-1.5 border border-slate-300 rounded"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">{t('form.warrantyUntil')}</label>
              <input
                type="date"
                value={formData.warrantyUntil || ''}
                onChange={e => setFormData({ ...formData, warrantyUntil: e.target.value })}
                className="w-full p-1.5 border border-slate-300 rounded font-bold text-indigo-700"
              />
            </div>
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">{t('form.notes')}</label>
            <textarea
              value={formData.notes || ''}
              onChange={e => setFormData({ ...formData, notes: e.target.value })}
              rows={2}
              className="w-full p-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-purple-500"
            />
          </div>

          <div className="sticky bottom-0 -mx-5 -mb-5 px-5 py-3 bg-white/95 backdrop-blur border-t border-slate-200 flex justify-end gap-2">
            {initialData && onArchive && (
              <button type="button" onClick={onArchive} className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-lg font-semibold">
                {t('common.archive')}
              </button>
            )}
            {initialData && onReturn && initialData.status !== 'IN_STOCK' && (
              <button type="button" onClick={onReturn} className="px-4 py-2 bg-amber-500 hover:bg-amber-600 text-white rounded-lg font-semibold">
                {t('asset.returnToStock')}
              </button>
            )}
            <button
              type="submit"
              className="px-5 py-2 bg-purple-600 hover:bg-purple-500 text-white rounded-lg font-bold shadow-md shadow-purple-500/20"
            >
              {initialData ? t('form.update') : t('form.saveMonitor')}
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

// 4. USER MODAL
