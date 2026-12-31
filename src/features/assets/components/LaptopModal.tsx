import React, { useState, useEffect } from 'react';
import { X, Check, Printer, FileText, UserCheck, RotateCcw, AlertTriangle } from 'lucide-react';
import { Company, Department, Laptop, DesktopPC, Monitor, UserEmployee, AssetStatus, UserStatus, NetworkDevice, SoftwareLicense, Vendor, Credential, LaptopOwnershipType, Site } from '../../../types';
import { useLanguage } from '../../../providers/LanguageProvider';
import { getCompanyDisplayName } from '../../../lib/company-display';
import { getEffectiveCompanyId, useSystemSettings } from '../../../providers/SystemSettingsProvider';
import { SearchableSelect } from './SearchableSelect';

// 1. LAPTOP MODAL
interface LaptopModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (data: Partial<Laptop>) => void;
  onArchive?: () => void;
  onReturn?: () => void;
  initialData?: Laptop | null;
  initialCompanyId?: string;
  users: UserEmployee[];
  companies: Company[];
  sites: Site[];
  departments: Department[];
}

export const LaptopModal: React.FC<LaptopModalProps> = ({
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
  const { companySelectorEnabled, branchSelectorEnabled, defaultCompanyId, purchasedOwnershipEnabled, rentedOwnershipEnabled, laptopBrands } = useSystemSettings();
  const fixedOwnershipType: LaptopOwnershipType = rentedOwnershipEnabled && !purchasedOwnershipEnabled ? 'RENTED' : 'PURCHASED';
  const toDateInputValue = (value?: string) => {
    if (!value) return '';
    const text = String(value);
    return text.length >= 10 ? text.slice(0, 10) : text;
  };
  const [formData, setFormData] = useState<Partial<Laptop>>({
    companyId: initialCompanyId || defaultCompanyId,
    siteId: '',
    serialNumber: '',
    contractNo: '',
    type: 'Laptop',
    ownershipType: purchasedOwnershipEnabled || !rentedOwnershipEnabled ? 'PURCHASED' : 'RENTED',
    purchaseDate: '',
    purchaseCost: undefined,
    monthlyRentalCost: undefined,
    rentalEndDate: '',
    warrantyUntil: '',
    model: '',
    brandName: 'Dell',
    cpu: '',
    storage: '512GB SSD',
    ram: '16GB DDR5',
    macAddress: '',
    currentOs: 'Windows 11 Pro',
    officeVer: 'Office 365',
    hoDate: '',
    returnDate: '',
    employeeName: '',
    department: 'Kho IT',
    nationality: 'Việt Nam',
    status: 'IN_STOCK',
    notes: ''
  });
  const [validationError, setValidationError] = useState('');

  useEffect(() => {
    setValidationError('');
    if (initialData) {
      setFormData({
        ...initialData,
        companyId: getEffectiveCompanyId(initialData.companyId, defaultCompanyId, companySelectorEnabled),
        ownershipType: purchasedOwnershipEnabled && rentedOwnershipEnabled ? initialData.ownershipType : fixedOwnershipType,
        purchaseDate: toDateInputValue(initialData.purchaseDate),
        warrantyUntil: toDateInputValue(initialData.warrantyUntil),
        hoDate: toDateInputValue(initialData.hoDate),
        returnDate: initialData.status === 'IN_USE' ? '' : toDateInputValue(initialData.returnDate),
        rentalEndDate: toDateInputValue(initialData.rentalEndDate)
      });
    } else {
      setFormData({
        companyId: initialCompanyId || defaultCompanyId,
        siteId: '',
        serialNumber: '',
        contractNo: '',
        type: 'Laptop',
        ownershipType: purchasedOwnershipEnabled || !rentedOwnershipEnabled ? 'PURCHASED' : 'RENTED',
        purchaseDate: new Date().toISOString().split('T')[0],
        purchaseCost: undefined,
        monthlyRentalCost: undefined,
        rentalEndDate: '',
        warrantyUntil: '',
        model: '',
        brandName: 'Dell',
        cpu: 'Intel Core i5-1340P',
        storage: '512GB NVMe SSD',
        ram: '16GB DDR5',
        macAddress: '',
        currentOs: 'Windows 11 Pro 64-bit',
        officeVer: 'Microsoft 365 E3',
        hoDate: '',
        returnDate: '',
        employeeName: '',
        department: 'Kho IT',
        nationality: 'Việt Nam',
        status: 'IN_STOCK',
        notes: ''
      });
    }
  }, [initialData, isOpen, initialCompanyId, defaultCompanyId]);

  if (!isOpen) return null;

  const effectiveCompanyId = getEffectiveCompanyId(formData.companyId, defaultCompanyId, companySelectorEnabled);
  const companySites = sites.filter(site => !effectiveCompanyId || site.companyId === effectiveCompanyId);
  const companyUsers = users.filter(user => user.status === 'ACTIVE' && (!effectiveCompanyId || user.companyId === effectiveCompanyId));
  const ownershipType = purchasedOwnershipEnabled && rentedOwnershipEnabled ? formData.ownershipType || 'PURCHASED' : fixedOwnershipType;
  const isRented = ownershipType === 'RENTED';
  const laptopBrandOptions = laptopBrands;
  const currentBrand = formData.brandName || 'Dell';

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.serialNumber) {
      setValidationError(t('form.requiredSerial'));
      return;
    }
    if (formData.status === 'IN_USE' && !formData.employeeName?.trim()) {
      setValidationError(t('asset.validation.laptop.employeeRequired'));
      return;
    }
    if (ownershipType === 'PURCHASED' && (formData.monthlyRentalCost != null || formData.rentalEndDate)) {
      setValidationError(t('asset.validation.laptop.rentalNotAllowedForPurchased'));
      return;
    }
    if (ownershipType === 'PURCHASED' && !initialData && !formData.purchaseCost) {
      setValidationError(t('asset.validation.laptop.purchaseCostRequired'));
      return;
    }
    if (ownershipType === 'RENTED' && formData.purchaseDate && formData.rentalEndDate && formData.rentalEndDate < formData.purchaseDate) {
      setValidationError(t('asset.validation.laptop.rentalEndBeforeStart'));
      return;
    }
    if (formData.status === 'IN_USE') {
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
      companyId: effectiveCompanyId,
      ownershipType,
      employeeName: isInStock ? '' : formData.employeeName,
      assignedUserId: isInStock ? undefined : formData.assignedUserId,
      department: isInStock ? 'Kho IT' : formData.department,
      returnDate: formData.status === 'IN_USE' ? '' : isInStock ? (formData.returnDate || new Date().toISOString().split('T')[0]) : formData.returnDate
    });
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-3xl max-h-[90vh] flex flex-col">
        {/* Modal Header */}
        <div className="p-4 border-b border-slate-200 flex items-center justify-between bg-slate-50 rounded-t-xl">
          <h3 className="font-bold text-sm text-slate-900">
            {initialData ? `${t('form.editLaptop')} (Serial: ${initialData.serialNumber})` : t('form.addLaptop')}
          </h3>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600 p-1">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Form */}
        <form onSubmit={handleSubmit} className="p-5 overflow-y-auto space-y-4 flex-1 text-xs">
          {validationError && <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /><span>{validationError}</span></div>}
          {companySelectorEnabled && <div>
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
                    ? { employeeName: '', assignedUserId: undefined, department: 'Kho IT', status: 'IN_STOCK' as AssetStatus }
                    : {})
                });
              }}
              className="w-full p-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500"
            >
              <option value="">{t('form.selectCompany')}</option>
              {companies.map(company => <option key={company.id} value={company.id}>{getCompanyDisplayName(company, language)}</option>)}
            </select>
          </div>}
          {branchSelectorEnabled && <div>
            <label className="block font-semibold text-slate-700 mb-1">{t('organization.site')}</label>
            <select
              value={formData.siteId || ''}
              onChange={e => setFormData({ ...formData, siteId: e.target.value })}
              className="w-full p-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500"
            >
              <option value="">{t('organization.selectSite')}</option>
              {companySites.map(site => <option key={site.id} value={site.id}>{site.name}</option>)}
            </select>
          </div>}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">{t('form.serial')}</label>
              <input
                type="text"
                required
                value={formData.serialNumber || ''}
                onChange={e => setFormData({ ...formData, serialNumber: e.target.value })}
                className="w-full p-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 font-mono font-bold"
                placeholder={t('asset.form.exampleSerial')}
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">{t('form.brand')}</label>
              <select
                value={currentBrand}
                onChange={e => setFormData({ ...formData, brandName: e.target.value })}
                className="w-full p-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500"
              >
                {currentBrand && !laptopBrandOptions.includes(currentBrand) && <option value={currentBrand}>{currentBrand}</option>}
                {laptopBrandOptions.map(brand => <option key={brand} value={brand}>{brand}</option>)}
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">{t('form.model')}</label>
              <input
                type="text"
                value={formData.model || ''}
                onChange={e => setFormData({ ...formData, model: e.target.value })}
                className="w-full p-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 font-medium"
                placeholder={t('asset.form.exampleModel')}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">{t('form.type')}</label>
              <input
                type="text"
                value={formData.type || ''}
                onChange={e => setFormData({ ...formData, type: e.target.value })}
                className="w-full p-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                placeholder="VD: Ultrabook / Business"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">{t('form.cpu')}</label>
              <input
                type="text"
                value={formData.cpu || ''}
                onChange={e => setFormData({ ...formData, cpu: e.target.value })}
                className="w-full p-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                placeholder="VD: Intel Core i7-1365U"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">{t('form.ram')}</label>
              <input
                type="text"
                value={formData.ram || ''}
                onChange={e => setFormData({ ...formData, ram: e.target.value })}
                className="w-full p-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                placeholder="VD: 16GB DDR5"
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
                className="w-full p-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                placeholder="VD: 512GB NVMe SSD"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">{t('form.mac')}</label>
              <input
                type="text"
                value={formData.macAddress || ''}
                onChange={e => setFormData({ ...formData, macAddress: e.target.value })}
                className="w-full p-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 font-mono"
                placeholder="VD: 00:1A:2B:3C:4D:5E"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">{t('form.status')}</label>
              <select
                value={formData.status || 'IN_STOCK'}
                onChange={e => setFormData({ ...formData, status: e.target.value as AssetStatus, ...(e.target.value === 'IN_USE' ? { returnDate: '' } : {}) })}
                className="w-full p-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 font-semibold"
              >
                <option value="IN_STOCK">{t('form.inStock')}</option>
                <option value="IN_USE">{t('form.inUse')}</option>
                <option value="MAINTENANCE">{t('form.maintenance')}</option>
                <option value="DISPOSED">{t('form.disposed')}</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">{t('form.currentOs')}</label>
              <input
                type="text"
                value={formData.currentOs || ''}
                onChange={e => setFormData({ ...formData, currentOs: e.target.value })}
                className="w-full p-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                placeholder="VD: Windows 11 Pro"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">{t('form.officeVersion')}</label>
              <input
                type="text"
                value={formData.officeVer || ''}
                onChange={e => setFormData({ ...formData, officeVer: e.target.value })}
                className="w-full p-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                placeholder="VD: Microsoft 365 E3"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 p-3 rounded-lg border border-slate-100">
            {purchasedOwnershipEnabled && rentedOwnershipEnabled && <div className="sm:col-span-2">
              <label className="block font-semibold text-slate-700 mb-1">{t('asset.form.ownershipType')}</label>
              <select
                value={ownershipType}
                disabled={Boolean(formData.rentalContractId)}
                onChange={e => setFormData({
                  ...formData,
                  ownershipType: e.target.value as LaptopOwnershipType,
                  ...(e.target.value === 'RENTED' ? { purchaseCost: undefined } : { monthlyRentalCost: undefined, rentalEndDate: '' })
                })}
                className="w-full p-1.5 border border-slate-300 rounded focus:ring-2 focus:ring-blue-500 font-semibold"
              >
                <option value="PURCHASED">{t('asset.purchased')}</option>
                <option value="RENTED">{t('asset.rent')}</option>
              </select>
            </div>}
            <div>
              <label className="block font-semibold text-slate-700 mb-1">{isRented ? t('rentalContract.startDate') : t('form.purchaseDate')}</label>
              <input
                type="date"
                disabled={isRented}
                value={formData.purchaseDate || ''}
                onChange={e => setFormData({ ...formData, purchaseDate: e.target.value })}
                className="w-full p-1.5 border border-slate-300 rounded focus:ring-2 focus:ring-blue-500 disabled:bg-slate-100 disabled:text-slate-500"
              />
            </div>
            {isRented && <div>
              <label className="block font-semibold text-slate-700 mb-1">{t('asset.form.rentalEndDate')}</label>
              <input
                type="date"
                disabled={isRented}
                value={formData.rentalEndDate || ''}
                onChange={e => setFormData({ ...formData, rentalEndDate: e.target.value })}
                className="w-full p-1.5 border border-slate-300 rounded focus:ring-2 focus:ring-blue-500 disabled:bg-slate-100 disabled:text-slate-500"
              />
            </div>}
            <div>
              <label className="block font-semibold text-slate-700 mb-1">{t('asset.form.contractNo')}</label>
              <input
                type="text"
                value={formData.contractNo || ''}
                onChange={e => setFormData({ ...formData, contractNo: e.target.value })}
                disabled={isRented}
                className="w-full p-1.5 border border-slate-300 rounded focus:ring-2 focus:ring-blue-500 font-mono disabled:bg-slate-100 disabled:text-slate-500"
              />
            </div>
            {isRented ? (
              <>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">{t('asset.form.monthlyRentalCost')} (VND)</label>
                  <input
                    type="number"
                    min="0"
                    disabled={isRented}
                    value={formData.monthlyRentalCost ?? ''}
                    onChange={e => setFormData({ ...formData, monthlyRentalCost: e.target.value ? Number(e.target.value) : undefined })}
                    className="w-full p-1.5 border border-slate-300 rounded focus:ring-2 focus:ring-blue-500 disabled:bg-slate-100 disabled:text-slate-500"
                  />
                </div>
              </>
            ) : (
              <>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">{t('asset.form.purchaseCost')} (VND)</label>
                  <input
                    type="number"
                    min="0"
                    value={formData.purchaseCost ?? ''}
                    onChange={e => setFormData({ ...formData, purchaseCost: e.target.value ? Number(e.target.value) : undefined })}
                    className="w-full p-1.5 border border-slate-300 rounded focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">{t('form.warrantyUntil')}</label>
                  <input
                    type="date"
                    value={formData.warrantyUntil || ''}
                    onChange={e => setFormData({ ...formData, warrantyUntil: e.target.value })}
                    className="w-full p-1.5 border border-slate-300 rounded focus:ring-2 focus:ring-blue-500 font-bold text-indigo-700"
                  />
                </div>
              </>
            )}
            <div>
              <label className="block font-semibold text-slate-700 mb-1">{t('form.handoverDate')}</label>
              <input
                type="date"
                value={formData.hoDate || ''}
                onChange={e => setFormData({ ...formData, hoDate: e.target.value })}
                className="w-full p-1.5 border border-slate-300 rounded focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">{t('form.returnDate')}</label>
              <input
                type="date"
                disabled={formData.status === 'IN_USE'}
                value={formData.returnDate || ''}
                onChange={e => setFormData({ ...formData, returnDate: e.target.value })}
                className="w-full p-1.5 border border-slate-300 rounded focus:ring-2 focus:ring-blue-500 disabled:bg-slate-100 disabled:text-slate-400"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">{t('form.assignedUser')}</label>
              <SearchableSelect
                value={formData.assignedUserId || ''}
                onChange={id => {
                  const emp = companyUsers.find(u => u.id === id);
                  setFormData({
                    ...formData,
                    employeeName: emp?.fullName || '',
                    assignedUserId: emp?.id,
                    department: emp ? emp.department : 'Kho IT',
                    status: emp ? 'IN_USE' : 'IN_STOCK',
                    ...(emp ? { returnDate: '' } : {})
                  });
                }}
                placeholder={t('users.search')}
                noResultsLabel={t('asset.searchNoResults')}
                className="w-full p-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 font-medium"
                options={[
                  { value: '', label: t('asset.form.selectEmployee') },
                  ...companyUsers.map(user => ({
                    value: user.id,
                    label: `${user.fullName} — ${user.employeeId} (${user.department}, ${user.jobTitle})`,
                    searchText: `${user.fullName} ${user.employeeId}`
                  }))
                ]}
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">{t('form.department')}</label>
              <input
                type="text"
                value={formData.department || ''}
                readOnly
                className="w-full p-2 border border-slate-300 rounded-lg bg-slate-100 text-slate-600 cursor-not-allowed"
              />
            </div>
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">{t('form.notes')}</label>
            <textarea
              value={formData.notes || ''}
              onChange={e => setFormData({ ...formData, notes: e.target.value })}
              rows={2}
              className="w-full p-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500"
              placeholder={t('asset.form.laptopNotesPlaceholder')}
            />
          </div>

          {/* Modal Footer */}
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
              className="px-5 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-lg font-bold shadow-md shadow-blue-500/20"
            >
              {initialData ? t('form.update') : t('form.saveLaptop')}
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

// 2. PC MODAL
