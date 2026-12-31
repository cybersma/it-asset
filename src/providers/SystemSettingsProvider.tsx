import React, { createContext, useContext, useEffect, useState } from 'react';
import { AdminAccount, Company, SystemSetting } from '../types';

export type SystemSettingsContextValue = {
  settings: SystemSetting[];
  laptopBrands: string[];
  companySelectorEnabled: boolean;
  branchSelectorEnabled: boolean;
  defaultCompanyId: string;
  defaultFilterCompanyId: string;
  defaultCurrency: string;
  setDefaultFilterCompanyId: (companyId: string) => void;
  purchasedOwnershipEnabled: boolean;
  rentedOwnershipEnabled: boolean;
  assetRestoreEnabled: boolean;
  handoverCompanyName: string;
  handoverCompanyAddress: string;
};

const DEFAULT_CONTEXT: SystemSettingsContextValue = {
  settings: [],
  laptopBrands: ['LG', 'Lenovo', 'HP', 'Apple', 'ASUS', 'Acer', 'Dell', 'Khác'],
  companySelectorEnabled: true,
  branchSelectorEnabled: true,
  defaultCompanyId: '',
  defaultFilterCompanyId: '',
  defaultCurrency: 'VND',
  setDefaultFilterCompanyId: (_companyId: string) => {},
  purchasedOwnershipEnabled: true,
  rentedOwnershipEnabled: true,
  assetRestoreEnabled: true,
  handoverCompanyName: 'COMPANY IT DEPARTMENT',
  handoverCompanyAddress: ''
};

const SystemSettingsContext = createContext<SystemSettingsContextValue>(DEFAULT_CONTEXT);

const settingValue = (settings: SystemSetting[], key: string, fallback: string) =>
  settings.find(setting => setting.settingKey === key)?.settingValue ?? fallback;

const parseListSetting = (settings: SystemSetting[], key: string, fallback: string[]) => {
  try {
    const value = JSON.parse(settingValue(settings, key, JSON.stringify(fallback)));
    return Array.isArray(value) ? value.map(item => String(item).trim()).filter(Boolean) : fallback;
  } catch {
    return fallback;
  }
};

export const SystemSettingsProvider: React.FC<{ settings: SystemSetting[]; companies?: Company[]; account?: AdminAccount | null; children: React.ReactNode }> = ({ settings, companies = [], account, children }) => {
  const configuredDefaultFilterCompanyId = (companies.some(company => company.id === account?.companyId)
    ? account?.companyId || ''
    : '') || (companies.some(company => company.id === settingValue(settings, 'organization_default_company_id', ''))
    ? settingValue(settings, 'organization_default_company_id', '')
    : '');
  const [defaultFilterCompanyId, setDefaultFilterCompanyId] = useState(configuredDefaultFilterCompanyId);

  useEffect(() => {
    setDefaultFilterCompanyId(configuredDefaultFilterCompanyId);
  }, [account?.companyId, settings, companies]);

  return (
    <SystemSettingsContext.Provider value={{
      settings,
      laptopBrands: parseListSetting(settings, 'asset_laptop_brands', DEFAULT_CONTEXT.laptopBrands),
      companySelectorEnabled: settingValue(settings, 'organization_company_selector_enabled', 'true') !== 'false',
      branchSelectorEnabled: settingValue(settings, 'organization_branch_selector_enabled', 'true') !== 'false',
      defaultCurrency: settingValue(settings, 'default_currency', 'VND'),
      defaultFilterCompanyId,
      setDefaultFilterCompanyId,
      defaultCompanyId: companies.find(company => company.name.trim().toLowerCase() === settingValue(settings, 'company_name', '').trim().toLowerCase())?.id
        || settingValue(settings, 'organization_default_company_id', '')
        || companies[0]?.id
        || '',
      purchasedOwnershipEnabled: settingValue(settings, 'asset_ownership_purchased_enabled', 'true') !== 'false',
      rentedOwnershipEnabled: settingValue(settings, 'asset_ownership_rented_enabled', 'true') !== 'false',
      assetRestoreEnabled: settingValue(settings, 'asset_restore_enabled', 'true') !== 'false',
      handoverCompanyName: settingValue(settings, 'handover_company_name', '').trim()
        || settingValue(settings, 'company_name', '').trim()
        || DEFAULT_CONTEXT.handoverCompanyName,
      handoverCompanyAddress: settingValue(settings, 'handover_company_address', '').trim()
    }}>
      {children}
    </SystemSettingsContext.Provider>
  );
};

export const useSystemSettings = () => useContext(SystemSettingsContext);

export const getEffectiveCompanyId = (companyId: string | undefined, defaultCompanyId: string, companySelectorEnabled: boolean) =>
  companyId || defaultCompanyId || '';
