import React, { useState, useEffect } from 'react';
import { X, Check, Printer, FileText, UserCheck, RotateCcw, AlertTriangle } from 'lucide-react';
import { Company, Department, DesktopPC, UserEmployee, AssetStatus, Site } from '../../../types';
import { useLanguage } from '../../../providers/LanguageProvider';
import { toDateInputValue } from '../../../lib/date-utils';
import { getCompanyDisplayName } from '../../../lib/company-display';
import { getEffectiveCompanyId, useSystemSettings } from '../../../providers/SystemSettingsProvider';
import { SearchableSelect } from './SearchableSelect';

interface PcModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (data: Partial<DesktopPC>) => void;
  onArchive?: () => void;
  onReturn?: () => void;
  initialData?: DesktopPC | null;
  initialCompanyId?: string;
  users: UserEmployee[];
  companies: Company[];
  sites: Site[];
  departments: Department[];
}

export const PcModal: React.FC<PcModalProps> = ({
  isOpen,
  onClose,
  onSave,
  onArchive,
  onReturn,
  initialData,
  initialCompanyId,
  users,
  companies,
  sites,
  departments
}) => {
  const { t, language } = useLanguage();
  const { companySelectorEnabled, branchSelectorEnabled, defaultCompanyId } = useSystemSettings();
  const [formData, setFormData] = useState<Partial<DesktopPC>>({
    companyId: initialCompanyId || defaultCompanyId,
    siteId: '',
    pcNumber: '',
    type: 'Desktop PC',
    purchaseDate: '',
    warrantyUntil: '',
    mainboard: '',
    cpu: '',
    storage: '512GB SSD',
    ram: '16GB DDR4',
    macAddress: '',
    currentOs: 'Windows 11 Pro',
    officeVer: 'Office 2021 Pro',
    hoDate: '',
    returnDate: '',
    employeeName: '',
    department: '',
    status: 'IN_STOCK',
    notes: ''
  });
  const [sharedScope, setSharedScope] = useState<'COMPANY' | 'SITE' | 'DEPARTMENT' | ''>('');
  const [validationError, setValidationError] = useState('');

  useEffect(() => {
    setValidationError('');
    if (initialData) {
      setFormData({
        ...initialData,
        companyId: getEffectiveCompanyId(initialData.companyId, defaultCompanyId, companySelectorEnabled),
        purchaseDate: toDateInputValue(initialData.purchaseDate),
        warrantyUntil: toDateInputValue(initialData.warrantyUntil),
        hoDate: toDateInputValue(initialData.hoDate),
        returnDate: toDateInputValue(initialData.returnDate)
      });
      setSharedScope(Boolean(initialData.sharedName) || (initialData.status === 'IN_USE' && !initialData.assignedUserId && !initialData.employeeName)
        ? initialData.department && initialData.department !== 'Kho IT' ? 'DEPARTMENT' : initialData.siteId ? 'SITE' : 'COMPANY'
        : '');
    } else {
      setFormData({
        companyId: initialCompanyId || defaultCompanyId,
        siteId: '',
        pcNumber: '',
        type: 'Tower PC',
        purchaseDate: new Date().toISOString().split('T')[0],
        warrantyUntil: '',
        mainboard: 'ASUS Prime B760M-A',
        cpu: 'Intel Core i5-13400 (10 Cores, 16 Threads)',
        storage: '512GB NVMe SSD + 1TB HDD',
        ram: '16GB DDR4 3200MHz',
        macAddress: '',
        currentOs: 'Windows 11 Pro 64-bit',
        officeVer: 'Office 2021 Professional',
        hoDate: '',
        returnDate: '',
        employeeName: '',
        department: '',
        status: 'IN_STOCK',
        notes: ''
      });
      setSharedScope('');
    }
  }, [initialData, isOpen, initialCompanyId, defaultCompanyId, companySelectorEnabled]);

  if (!isOpen) return null;

  const effectiveCompanyId = getEffectiveCompanyId(formData.companyId, defaultCompanyId, companySelectorEnabled);
  const companySites = sites.filter(site => !effectiveCompanyId || site.companyId === effectiveCompanyId);
  const companyUsers = users.filter(user => user.status === 'ACTIVE' && (!effectiveCompanyId || user.companyId === effectiveCompanyId));
  const assignedEmployee = users.find(user => user.id === formData.assignedUserId)
    || (() => {
      const matches = users.filter(user =>
        user.fullName.trim().toLocaleLowerCase() === String(formData.employeeName || '').trim().toLocaleLowerCase()
        && (!effectiveCompanyId || user.companyId === effectiveCompanyId)
      );
      return matches.length === 1 ? matches[0] : undefined;
    })();
  const selectableUsers = assignedEmployee && !companyUsers.some(user => user.id === assignedEmployee.id)
    ? [...companyUsers, assignedEmployee]
    : companyUsers;
  const companyDepartments = departments.filter(department => !effectiveCompanyId || department.companyId === effectiveCompanyId);
  const selectedDepartment = companyDepartments.find(department => department.id === formData.departmentId)
    || companyDepartments.find(department => department.name === formData.department);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.pcNumber) {
      setValidationError(t('form.requiredPcNumber'));
      return;
    }
    if (formData.status === 'IN_USE' && !sharedScope && !formData.employeeName?.trim()) {
      setValidationError(t('asset.validation.pc.employeeRequired'));
      return;
    }
    if (formData.status === 'IN_USE' && sharedScope && !formData.sharedName?.trim()) {
      setValidationError(t('asset.validation.pc.sharedNameRequired'));
      return;
    }
    if (formData.status === 'IN_USE' && sharedScope === 'DEPARTMENT' && !formData.department?.trim()) {
      setValidationError(t('asset.validation.pc.departmentRequired'));
      return;
    }
    if (sharedScope && companySelectorEnabled && !effectiveCompanyId) {
      setValidationError(t('asset.validation.pc.companyRequired'));
      return;
    }
    if (sharedScope && sharedScope !== 'COMPANY' && branchSelectorEnabled && !formData.siteId) {
      setValidationError(t('asset.validation.pc.siteRequired'));
      return;
    }
    if (formData.status === 'IN_USE' && !sharedScope) {
      const employee = assignedEmployee;
      if (!employee || (effectiveCompanyId && employee.companyId !== effectiveCompanyId)) {
        setValidationError(t('form.invalidCompanyUser'));
        return;
      }
    }
    setValidationError('');
    const isInStock = formData.status === 'IN_STOCK';
    onSave({
      ...formData,
      companyId: effectiveCompanyId,
      employeeName: isInStock || sharedScope ? '' : assignedEmployee?.fullName || formData.employeeName,
      sharedName: isInStock || !sharedScope ? '' : formData.sharedName?.trim(),
      assignedUserId: isInStock || sharedScope ? undefined : assignedEmployee?.id || formData.assignedUserId,
      departmentId: isInStock || (!!sharedScope && sharedScope !== 'DEPARTMENT')
        ? ''
        : assignedEmployee?.departmentId || formData.departmentId || selectedDepartment?.id || '',
      department: isInStock || sharedScope ? sharedScope === 'DEPARTMENT' ? formData.department : '' : assignedEmployee?.department || formData.department,
      departmentManaged: Boolean(sharedScope),
      returnDate: isInStock ? new Date().toISOString().split('T')[0] : formData.returnDate
    });
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-3xl max-h-[90vh] flex flex-col">
        <div className="p-4 border-b border-slate-200 flex items-center justify-between bg-slate-50 rounded-t-xl">
          <h3 className="font-bold text-sm text-slate-900">
            {initialData ? `${t('form.editPc')} (${t('form.pcNumber').replace(' *', '')}: ${initialData.pcNumber})` : t('form.addPc')}
          </h3>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600 p-1">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 overflow-y-auto space-y-4 flex-1 text-xs">
          {validationError && (
            <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{validationError}</span>
            </div>
          )}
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
            <select value={formData.siteId || ''} onChange={e => setFormData({ ...formData, siteId: e.target.value })} className="w-full p-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-indigo-500">
              <option value="">{t('organization.selectSite')}</option>
              {companySites.map(site => <option key={site.id} value={site.id}>{site.name}</option>)}
            </select>
          </div>}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">{t('form.pcNumber')}</label>
              <input
                type="text"
                required
                value={formData.pcNumber || ''}
                onChange={e => setFormData({ ...formData, pcNumber: e.target.value })}
                className="w-full p-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-indigo-500 font-mono font-bold"
                placeholder="VD: PC-IT-008"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">{t('form.type')}</label>
              <input
                type="text"
                value={formData.type || ''}
                onChange={e => setFormData({ ...formData, type: e.target.value })}
                className="w-full p-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-indigo-500"
                placeholder={t('asset.form.examplePcType')}
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">{t('form.status')}</label>
              <select
                value={formData.status || 'IN_STOCK'}
                onChange={e => setFormData({ ...formData, status: e.target.value as AssetStatus })}
                className="w-full p-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-indigo-500 font-semibold"
              >
                <option value="IN_STOCK">{t('form.inStock')}</option>
                <option value="IN_USE">{t('form.inUse')}</option>
                <option value="MAINTENANCE">{t('form.maintenance')}</option>
                <option value="BROKEN">{t('status.BROKEN')}</option>
                <option value="DISPOSED">{t('form.disposed')}</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">{t('form.mainboard')}</label>
              <input
                type="text"
                value={formData.mainboard || ''}
                onChange={e => setFormData({ ...formData, mainboard: e.target.value })}
                className="w-full p-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-indigo-500 font-medium"
                placeholder="VD: ASUS Prime B760M-A"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">{t('form.processor')}</label>
              <input
                type="text"
                value={formData.cpu || ''}
                onChange={e => setFormData({ ...formData, cpu: e.target.value })}
                className="w-full p-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-indigo-500 font-medium"
                placeholder="VD: Intel Core i5-13400"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">{t('form.ram')}</label>
              <input
                type="text"
                value={formData.ram || ''}
                onChange={e => setFormData({ ...formData, ram: e.target.value })}
                className="w-full p-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-indigo-500"
                placeholder="VD: 16GB DDR4 3200MHz"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">{t('form.storage')}</label>
              <input
                type="text"
                value={formData.storage || ''}
                onChange={e => setFormData({ ...formData, storage: e.target.value })}
                className="w-full p-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-indigo-500"
                placeholder="VD: 512GB NVMe SSD"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">{t('form.mac')}</label>
              <input
                type="text"
                value={formData.macAddress || ''}
                onChange={e => setFormData({ ...formData, macAddress: e.target.value })}
                className="w-full p-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-indigo-500 font-mono"
                placeholder="VD: 14:2D:27:88:99:00"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">{t('form.currentOs')}</label>
              <input
                type="text"
                value={formData.currentOs || ''}
                onChange={e => setFormData({ ...formData, currentOs: e.target.value })}
                className="w-full p-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 bg-slate-50 p-3 rounded-lg border border-slate-100">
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
            <div>
              <label className="block font-semibold text-slate-700 mb-1">{t('form.handoverDate')}</label>
              <input
                type="date"
                value={formData.hoDate || ''}
                onChange={e => setFormData({ ...formData, hoDate: e.target.value })}
                className="w-full p-1.5 border border-slate-300 rounded"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">{t('form.returnDate')}</label>
              <input
                type="date"
                value={formData.returnDate || ''}
                onChange={e => setFormData({ ...formData, returnDate: e.target.value })}
                className="w-full p-1.5 border border-slate-300 rounded"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="flex items-center gap-2 font-semibold text-slate-700 mb-1">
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
                className="w-full p-2 border border-slate-300 rounded-lg bg-white focus:ring-2 focus:ring-blue-500"
              >
                <option value="COMPANY">{t('asset.form.scope.company')}</option>
                <option value="SITE" disabled={!branchSelectorEnabled}>{t('asset.form.scope.site')}</option>
                <option value="DEPARTMENT">{t('asset.form.scope.department')}</option>
              </select>}
              {sharedScope && <div className="mt-2 space-y-2 rounded-lg border border-blue-100 bg-blue-50/60 p-3">
                <div className="text-[11px] font-bold text-blue-800">{t('asset.form.sharedPcScope')}</div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">{t('asset.form.sharedPcName')}</label>
                  <input
                    type="text"
                    required={formData.status === 'IN_USE'}
                    value={formData.sharedName || ''}
                    onChange={e => setFormData({ ...formData, sharedName: e.target.value })}
                    className="w-full p-2 border border-slate-300 rounded-lg bg-white focus:ring-2 focus:ring-blue-500"
                    placeholder={t('asset.form.sharedPcNamePlaceholder')}
                  />
                </div>
                {companySelectorEnabled && <div>
                  <label className="block font-semibold text-slate-700 mb-1">{t('organization.company')}</label>
                  <select
                    value={effectiveCompanyId}
                    onChange={e => {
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
                    }}
                    className="w-full p-2 border border-slate-300 rounded-lg bg-white focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="">{t('form.selectCompany')}</option>
                    {companies.map(company => <option key={company.id} value={company.id}>{getCompanyDisplayName(company, language)}</option>)}
                  </select>
                </div>}
                {branchSelectorEnabled && <div>
                  <label className="block font-semibold text-slate-700 mb-1">{t('organization.site')}</label>
                  <select value={formData.siteId || ''} onChange={e => setFormData({ ...formData, siteId: e.target.value })} className="w-full p-2 border border-slate-300 rounded-lg bg-white focus:ring-2 focus:ring-indigo-500">
                    <option value="">{t('organization.selectSite')}</option>
                    {companySites.map(site => <option key={site.id} value={site.id}>{site.name}</option>)}
                  </select>
                </div>}
              </div>}
              {!sharedScope && <>
              <label className="block font-semibold text-slate-700 mb-1">{t('form.assignedUser')}</label>
              <SearchableSelect
                value={assignedEmployee?.id || formData.assignedUserId || ''}
                onChange={id => {
                  const emp = selectableUsers.find(u => u.id === id);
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
                className="w-full p-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-indigo-500 font-medium"
                options={[
                  { value: '', label: t('asset.form.selectEmployee') },
                  ...selectableUsers.map(user => ({
                    value: user.id,
                    label: `${user.fullName} — ${user.employeeId} (${user.department}, ${user.jobTitle})`,
                    searchText: `${user.fullName} ${user.employeeId}`
                  }))
                ]}
              />
              </>}
            </div>
            {sharedScope === 'DEPARTMENT' && <div>
              <label className="block font-semibold text-slate-700 mb-1">{t('form.department')}</label>
              {sharedScope === 'DEPARTMENT' ? <select
                value={selectedDepartment?.id || ''}
                onChange={e => {
                  const department = companyDepartments.find(item => item.id === e.target.value);
                  setFormData({ ...formData, department: department?.name || '', departmentId: department?.id || '' });
                }}
                className="w-full p-2 border border-slate-300 rounded-lg bg-white focus:ring-2 focus:ring-indigo-500"
              >
                <option value="">{t('organization.selectDepartment')}</option>
                {companyDepartments.map(department => <option key={department.id} value={department.id}>{department.name}</option>)}
              </select> : <input
                type="text"
                value={formData.department || ''}
                readOnly
                className="w-full p-2 border border-slate-300 rounded-lg bg-slate-100 text-slate-600 cursor-not-allowed"
              />}
            </div>}
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">{t('form.notes')}</label>
            <textarea
              value={formData.notes || ''}
              onChange={e => setFormData({ ...formData, notes: e.target.value })}
              rows={2}
              className="w-full p-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-indigo-500"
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
              className="px-5 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg font-bold shadow-md shadow-indigo-500/20"
            >
              {initialData ? t('form.update') : t('form.savePc')}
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

// 3. MONITOR MODAL
